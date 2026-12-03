-- =====================================================================
-- NUSA BALE – TAHAP 1: KEAMANAN & PENGGUNA
-- Jalankan di Supabase > SQL Editor, BAGIAN PER BAGIAN (jangan sekaligus).
--
-- ASUMSI KOLOM profil_anggota (cek dulu di BAGIAN 0, sesuaikan bila beda):
--   id            uuid  PK, = auth.users.id
--   nama_lengkap  text
--   peran         text  ('anggota' | 'bendahara' | 'admin')
--   aktif         boolean
-- =====================================================================


-- =====================================================================
-- BAGIAN 0 – PEMERIKSAAN (hanya membaca, aman)
-- =====================================================================

-- 0a. Kolom profil_anggota
select column_name, data_type, column_default, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'profil_anggota'
order by ordinal_position;

-- 0b. Definisi peran_saya() yang sudah ada (perhatikan tipe return-nya)
select pg_get_functiondef('public.peran_saya'::regproc);

-- 0c. Semua kebijakan RLS yang sudah ada di 7 tabel
--     PENTING: kebijakan PERMISSIVE digabung dengan OR. Satu kebijakan
--     yang longgar (mis. using (true)) membuka seluruh tabel.
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, cmd;


-- =====================================================================
-- BAGIAN 1 – NILAI BAWAAN & BATASAN KOLOM
-- =====================================================================

alter table public.profil_anggota alter column peran set default 'anggota';
alter table public.profil_anggota alter column aktif set default false;
-- aktif = false: akun baru TIDAK bisa melihat data apa pun
-- sampai admin mengaktifkannya.

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profil_anggota_peran_cek'
  ) then
    alter table public.profil_anggota
      add constraint profil_anggota_peran_cek
      check (peran in ('anggota', 'bendahara', 'admin'));
  end if;
end $$;


-- =====================================================================
-- BAGIAN 2 – FUNGSI PERAN
-- peran_saya() mengembalikan NULL bila akun belum aktif,
-- sehingga semua kebijakan yang memakai peran_saya() otomatis menolak.
-- (Jika BAGIAN 0b menunjukkan tipe return bukan text, perintah ini
--  akan gagal dengan aman — kabari saya hasil 0b.)
-- =====================================================================

create or replace function public.peran_saya()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.peran
  from public.profil_anggota p
  where p.id = auth.uid()
    and p.aktif = true
$$;

revoke execute on function public.peran_saya() from public, anon;
grant  execute on function public.peran_saya() to authenticated;


-- =====================================================================
-- BAGIAN 3 – PROFIL OTOMATIS SAAT PENDAFTARAN
-- =====================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profil_anggota (id, nama_lengkap, peran, aktif)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'nama_lengkap'), ''),
      split_part(new.email, '@', 1)
    ),
    'anggota',   -- peran SELALU anggota, metadata dari klien diabaikan
    false        -- menunggu aktivasi admin
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Isi profil untuk akun yang SUDAH terdaftar sebelum trigger ada
insert into public.profil_anggota (id, nama_lengkap, peran, aktif)
select u.id, split_part(u.email, '@', 1), 'anggota', false
from auth.users u
on conflict (id) do nothing;


-- =====================================================================
-- BAGIAN 4 – KUNCI TABEL profil_anggota
-- (ini SQL yang tertunda di "posisi terakhir pengerjaan")
-- Pengguna biasa hanya boleh MEMBACA. Semua perubahan lewat fungsi
-- di BAGIAN 5 yang memeriksa peran.
-- =====================================================================

revoke all    on table public.profil_anggota from anon;
revoke insert, update, delete on table public.profil_anggota from authenticated;
grant  select on table public.profil_anggota to authenticated;

alter table public.profil_anggota enable row level security;

-- Hapus kebijakan lama profil_anggota yang longgar setelah ditinjau di 0c:
-- drop policy if exists "<nama_kebijakan_lama>" on public.profil_anggota;

drop policy if exists profil_baca on public.profil_anggota;
create policy profil_baca on public.profil_anggota
  for select to authenticated
  using (
    id = auth.uid()                  -- selalu boleh lihat profil sendiri
    or public.peran_saya() is not null  -- anggota aktif boleh lihat nama rekan
  );


-- =====================================================================
-- BAGIAN 5 – LOG AUDIT + FUNGSI PENGELOLAAN ANGGOTA
-- =====================================================================

create table if not exists public.log_audit (
  id         bigint generated always as identity primary key,
  waktu      timestamptz not null default now(),
  pelaku     uuid        not null default auth.uid(),
  tabel      text        not null,
  baris_id   text,
  aksi       text        not null,
  data_lama  jsonb,
  data_baru  jsonb
);

alter table public.log_audit enable row level security;
revoke all on table public.log_audit from anon, authenticated;
grant select on table public.log_audit to authenticated;

drop policy if exists log_baca on public.log_audit;
create policy log_baca on public.log_audit
  for select to authenticated
  using (public.peran_saya() in ('admin', 'bendahara'));


-- 5a. Admin mengatur peran & status aktif anggota
create or replace function public.atur_anggota(
  p_id    uuid,
  p_peran text,
  p_aktif boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lama jsonb;
begin
  if public.peran_saya() is distinct from 'admin' then
    raise exception 'Hanya admin yang dapat mengatur anggota';
  end if;

  if p_peran not in ('anggota', 'bendahara', 'admin') then
    raise exception 'Peran tidak valid: %', p_peran;
  end if;

  -- Cegah admin mengunci dirinya sendiri
  if p_id = auth.uid() and (p_peran <> 'admin' or p_aktif = false) then
    raise exception 'Admin tidak dapat menurunkan atau menonaktifkan akunnya sendiri';
  end if;

  select to_jsonb(p) into v_lama
  from public.profil_anggota p where p.id = p_id;

  if v_lama is null then
    raise exception 'Anggota tidak ditemukan';
  end if;

  update public.profil_anggota
  set peran = p_peran, aktif = p_aktif
  where id = p_id;

  insert into public.log_audit (tabel, baris_id, aksi, data_lama, data_baru)
  values ('profil_anggota', p_id::text, 'atur_anggota', v_lama,
          jsonb_build_object('peran', p_peran, 'aktif', p_aktif));
end;
$$;

revoke execute on function public.atur_anggota(uuid, text, boolean) from public, anon;
grant  execute on function public.atur_anggota(uuid, text, boolean) to authenticated;


-- 5b. Pengguna mengubah nama tampilannya sendiri (tidak bisa ubah peran)
create or replace function public.ubah_nama_saya(p_nama text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Belum login';
  end if;
  if length(trim(coalesce(p_nama, ''))) < 2 then
    raise exception 'Nama terlalu pendek';
  end if;

  update public.profil_anggota
  set nama_lengkap = trim(p_nama)
  where id = auth.uid();
end;
$$;

revoke execute on function public.ubah_nama_saya(text) from public, anon;
grant  execute on function public.ubah_nama_saya(text) to authenticated;


-- =====================================================================
-- BAGIAN 6 – ADMIN PERTAMA (jalankan SEKALI, ganti email)
-- Dijalankan dari SQL Editor sebagai postgres, jadi melewati RLS.
-- =====================================================================

update public.profil_anggota
set peran = 'admin', aktif = true
where id = (select id from auth.users where email = 'GANTI_EMAIL_ADMIN@gmail.com');

-- Bendahara (setelah akunnya mendaftar):
-- update public.profil_anggota
-- set peran = 'bendahara', aktif = true
-- where id = (select id from auth.users where email = 'GANTI_EMAIL_BENDAHARA@gmail.com');


-- =====================================================================
-- BAGIAN 7 – UJI HAK AKSES (berjalan dalam transaksi lalu dibatalkan)
-- Ganti <UUID_ANGGOTA> dengan id akun berperan anggota.
-- =====================================================================

begin;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"<UUID_ANGGOTA>","role":"authenticated"}';

  select public.peran_saya();                       -- harus: anggota

  update public.profil_anggota set peran = 'admin'
  where id = auth.uid();                            -- harus GAGAL: permission denied

  select public.atur_anggota(auth.uid(), 'admin', true); -- harus GAGAL: hanya admin
rollback;

-- Ulangi dengan akun yang aktif = false: peran_saya() harus NULL
-- dan select * from profil_anggota hanya mengembalikan baris miliknya.
