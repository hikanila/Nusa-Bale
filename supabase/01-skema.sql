-- =====================================================================
-- NUSA BALE v2 – SKEMA DATABASE LENGKAP
-- Untuk proyek Supabase BARU (kosong). Jalankan sekali di SQL Editor.
--
-- Prinsip:
--   1. Semua tabel hanya bisa DIBACA langsung oleh anggota aktif.
--   2. Semua PERUBAHAN data lewat fungsi (RPC) yang memeriksa peran,
--      menghitung uang & stok, dan mencatat log audit.
--   3. ID transaksi dibuat di perangkat (UUID) sehingga pengiriman ulang
--      (sinyal putus, tombol ditekan dua kali) tidak membuat data ganda.
--   4. Data keuangan tidak pernah dihapus atau diubah setelah diverifikasi;
--      koreksi dilakukan dengan transaksi baru.
--   5. Tanggal laporan memakai zona waktu WITA (Asia/Makassar).
-- =====================================================================

begin;

-- =====================================================================
-- 1. TABEL
-- =====================================================================

create table public.profil_anggota (
  id            uuid primary key references auth.users (id) on delete cascade,
  nama_lengkap  text not null default '',
  peran         text not null default 'anggota'
                check (peran in ('anggota', 'bendahara', 'admin')),
  aktif         boolean not null default false,
  dibuat_pada   timestamptz not null default now()
);

create table public.barang (
  id           uuid primary key default gen_random_uuid(),
  nama         text not null check (length(trim(nama)) between 2 and 80),
  kategori     text not null default 'Umum',
  satuan       text not null default 'jam'
               check (satuan in ('jam', 'hari', 'sesi', 'unit')),
  harga_sewa   numeric(12, 0) not null check (harga_sewa >= 0),
  stok_total   int not null check (stok_total >= 0),
  stok_rusak   int not null default 0 check (stok_rusak >= 0),
  aktif        boolean not null default true,
  dibuat_pada  timestamptz not null default now(),
  diubah_pada  timestamptz not null default now(),
  constraint barang_rusak_maks check (stok_rusak <= stok_total)
);

create table public.riwayat_harga (
  id           bigint generated always as identity primary key,
  barang_id    uuid not null references public.barang (id),
  harga_lama   numeric(12, 0),
  harga_baru   numeric(12, 0) not null,
  diubah_oleh  uuid not null references public.profil_anggota (id),
  waktu        timestamptz not null default now()
);

create sequence public.kode_sewa_seq;

create table public.transaksi_sewa (
  id                uuid primary key,          -- dibuat di perangkat
  kode              text not null unique,
  nama_penyewa      text not null,
  telepon           text,
  petugas_id        uuid not null references public.profil_anggota (id),
  waktu_mulai       timestamptz not null,
  estimasi_kembali  timestamptz not null,
  waktu_kembali     timestamptz,
  status            text not null default 'berlangsung'
                    check (status in ('berlangsung', 'selesai', 'batal')),
  biaya_sewa        numeric(12, 0) not null default 0,
  biaya_tambahan    numeric(12, 0) not null default 0 check (biaya_tambahan >= 0),
  total             numeric(12, 0) generated always as (biaya_sewa + biaya_tambahan) stored,
  catatan           text,
  alasan_batal      text,
  dikembalikan_oleh uuid references public.profil_anggota (id),
  dibuat_pada       timestamptz not null default now(),
  constraint sewa_waktu_valid check (estimasi_kembali > waktu_mulai)
);

create table public.rincian_sewa (
  id             uuid primary key default gen_random_uuid(),
  transaksi_id   uuid not null references public.transaksi_sewa (id),
  barang_id      uuid not null references public.barang (id),
  nama_barang    text not null,                -- salinan saat transaksi
  satuan         text not null,                -- salinan saat transaksi
  harga_satuan   numeric(12, 0) not null,      -- harga saat transaksi
  jumlah         int not null check (jumlah > 0),
  durasi         numeric(6, 2) not null check (durasi > 0),
  subtotal       numeric(12, 0) generated always as (round(harga_satuan * jumlah * durasi)) stored,
  jumlah_baik    int check (jumlah_baik >= 0),
  jumlah_rusak   int check (jumlah_rusak >= 0),
  jumlah_hilang  int check (jumlah_hilang >= 0),
  unique (transaksi_id, barang_id)
);

create table public.setoran_petugas (
  id                 uuid primary key,         -- dibuat di perangkat
  petugas_id         uuid not null references public.profil_anggota (id),
  jumlah             numeric(12, 0) not null check (jumlah > 0),
  daftar_pembayaran  uuid[] not null,          -- arsip, tetap ada walau ditolak
  waktu              timestamptz not null default now(),
  catatan            text,
  status             text not null default 'menunggu'
                     check (status in ('menunggu', 'terverifikasi', 'ditolak')),
  diperiksa_oleh     uuid references public.profil_anggota (id),
  diperiksa_pada     timestamptz,
  alasan_tolak       text
);

create table public.pembayaran_sewa (
  id            uuid primary key,              -- dibuat di perangkat
  transaksi_id  uuid not null references public.transaksi_sewa (id),
  jumlah        numeric(12, 0) not null check (jumlah > 0),
  metode        text not null check (metode in ('tunai', 'transfer', 'qris', 'lainnya')),
  penerima_id   uuid not null references public.profil_anggota (id),
  waktu         timestamptz not null default now(),
  catatan       text,
  setoran_id    uuid references public.setoran_petugas (id)
);

create table public.transaksi_kas (
  id              uuid primary key,            -- dibuat di perangkat
  tanggal         date not null,
  jenis           text not null check (jenis in ('masuk', 'keluar')),
  kategori        text not null,
  keterangan      text not null,
  jumlah          numeric(12, 0) not null check (jumlah > 0),
  pencatat_id     uuid not null references public.profil_anggota (id),
  bukti_path      text,
  sumber          text not null default 'manual' check (sumber in ('manual', 'setoran')),
  setoran_id      uuid unique references public.setoran_petugas (id),
  status          text not null default 'menunggu'
                  check (status in ('menunggu', 'terverifikasi', 'ditolak')),
  diperiksa_oleh  uuid references public.profil_anggota (id),
  diperiksa_pada  timestamptz,
  alasan_tolak    text,
  dibuat_pada     timestamptz not null default now()
);

create table public.log_audit (
  id         bigint generated always as identity primary key,
  waktu      timestamptz not null default now(),
  pelaku     uuid,
  tabel      text not null,
  baris_id   text,
  aksi       text not null,
  data_lama  jsonb,
  data_baru  jsonb
);

create index on public.rincian_sewa (barang_id);
create index on public.transaksi_sewa (status);
create index on public.transaksi_sewa (waktu_mulai);
create index on public.pembayaran_sewa (transaksi_id);
create index on public.pembayaran_sewa (penerima_id) where setoran_id is null;
create index on public.transaksi_kas (tanggal);
create index on public.setoran_petugas (status);


-- =====================================================================
-- 2. FUNGSI BANTU (internal, tidak bisa dipanggil dari aplikasi)
-- =====================================================================

-- Peran pengguna aktif; NULL bila belum login / belum aktif.
create function public.peran_saya()
returns text
language sql stable security definer set search_path = ''
as $$
  select p.peran from public.profil_anggota p
  where p.id = auth.uid() and p.aktif
$$;

create function public._wajib_aktif()
returns public.profil_anggota
language plpgsql stable security definer set search_path = ''
as $$
declare
  v public.profil_anggota;
begin
  select * into v from public.profil_anggota where id = auth.uid();
  if v.id is null or not v.aktif then
    raise exception 'Akun belum aktif atau belum login' using errcode = '42501';
  end if;
  return v;
end;
$$;

create function public._audit(p_tabel text, p_id text, p_aksi text, p_lama jsonb, p_baru jsonb)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.log_audit (pelaku, tabel, baris_id, aksi, data_lama, data_baru)
  values (auth.uid(), p_tabel, p_id, p_aksi, p_lama, p_baru);
$$;

create function public._hari_ini()
returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Asia/Makassar')::date $$;

create function public._saldo_kas()
returns numeric
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(case when jenis = 'masuk' then jumlah else -jumlah end), 0)
  from public.transaksi_kas where status = 'terverifikasi'
$$;

create function public._sedang_disewa(p_barang uuid)
returns int
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(r.jumlah), 0)::int
  from public.rincian_sewa r
  join public.transaksi_sewa t on t.id = r.transaksi_id
  where r.barang_id = p_barang and t.status = 'berlangsung'
$$;

-- Pembayaran (dipakai oleh buat_sewa & bayar_sewa)
create function public._bayar(
  p_id uuid, p_transaksi uuid, p_jumlah numeric, p_metode text,
  p_catatan text, p_penerima uuid
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_t public.transaksi_sewa;
  v_dibayar numeric;
begin
  if p_id is null then raise exception 'ID pembayaran wajib diisi'; end if;
  if exists (select 1 from public.pembayaran_sewa where id = p_id) then
    return;  -- sudah tersimpan sebelumnya (kirim ulang)
  end if;
  if p_jumlah is null or p_jumlah <= 0 or p_jumlah <> round(p_jumlah) then
    raise exception 'Jumlah pembayaran harus bilangan bulat lebih dari 0';
  end if;
  if p_metode not in ('tunai', 'transfer', 'qris', 'lainnya') then
    raise exception 'Metode pembayaran tidak valid';
  end if;

  select * into v_t from public.transaksi_sewa where id = p_transaksi for update;
  if v_t.id is null then raise exception 'Transaksi tidak ditemukan'; end if;
  if v_t.status = 'batal' then raise exception 'Transaksi sudah dibatalkan'; end if;

  select coalesce(sum(jumlah), 0) into v_dibayar
  from public.pembayaran_sewa where transaksi_id = p_transaksi;

  if p_jumlah > v_t.total - v_dibayar then
    raise exception 'Pembayaran melebihi sisa tagihan (sisa Rp%)', v_t.total - v_dibayar;
  end if;

  insert into public.pembayaran_sewa (id, transaksi_id, jumlah, metode, penerima_id, catatan)
  values (p_id, p_transaksi, p_jumlah, p_metode, p_penerima, nullif(trim(p_catatan), ''));
end;
$$;


-- =====================================================================
-- 3. PENGGUNA
-- =====================================================================

create function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profil_anggota (id, nama_lengkap, peran, aktif)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'nama_lengkap'), ''),
             split_part(new.email, '@', 1)),
    'anggota',
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.atur_anggota(p_id uuid, p_peran text, p_aktif boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_saya public.profil_anggota := public._wajib_aktif();
  v_lama public.profil_anggota;
begin
  if v_saya.peran <> 'admin' then
    raise exception 'Hanya admin yang dapat mengatur anggota';
  end if;
  if p_peran not in ('anggota', 'bendahara', 'admin') then
    raise exception 'Peran tidak valid';
  end if;
  if p_id = v_saya.id and (p_peran <> 'admin' or not p_aktif) then
    raise exception 'Admin tidak dapat menurunkan atau menonaktifkan akunnya sendiri';
  end if;

  select * into v_lama from public.profil_anggota where id = p_id for update;
  if v_lama.id is null then raise exception 'Anggota tidak ditemukan'; end if;

  update public.profil_anggota set peran = p_peran, aktif = p_aktif where id = p_id;
  perform public._audit('profil_anggota', p_id::text, 'atur_anggota',
    to_jsonb(v_lama), jsonb_build_object('peran', p_peran, 'aktif', p_aktif));
end;
$$;

create function public.ubah_nama_saya(p_nama text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if length(trim(coalesce(p_nama, ''))) not between 2 and 80 then
    raise exception 'Nama harus 2–80 karakter';
  end if;
  update public.profil_anggota set nama_lengkap = trim(p_nama) where id = auth.uid();
end;
$$;


-- =====================================================================
-- 4. INVENTARIS & HARGA
-- =====================================================================

create function public.simpan_barang(
  p_id uuid, p_nama text, p_kategori text, p_satuan text,
  p_harga numeric, p_stok_total int, p_stok_rusak int, p_aktif boolean
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_saya public.profil_anggota := public._wajib_aktif();
  v_lama public.barang;
  v_disewa int;
  v_id uuid;
begin
  if v_saya.peran <> 'admin' then
    raise exception 'Hanya admin yang dapat mengelola barang';
  end if;
  if p_harga is null or p_harga < 0 or p_harga <> round(p_harga) then
    raise exception 'Harga sewa harus bilangan bulat ≥ 0';
  end if;
  if p_stok_total is null or p_stok_total < 0 or coalesce(p_stok_rusak, 0) < 0 then
    raise exception 'Stok tidak boleh negatif';
  end if;
  if coalesce(p_stok_rusak, 0) > p_stok_total then
    raise exception 'Jumlah rusak tidak boleh melebihi stok total';
  end if;

  if p_id is null then
    insert into public.barang (nama, kategori, satuan, harga_sewa, stok_total, stok_rusak, aktif)
    values (trim(p_nama), coalesce(nullif(trim(p_kategori), ''), 'Umum'), p_satuan,
            p_harga, p_stok_total, coalesce(p_stok_rusak, 0), coalesce(p_aktif, true))
    returning id into v_id;

    insert into public.riwayat_harga (barang_id, harga_lama, harga_baru, diubah_oleh)
    values (v_id, null, p_harga, v_saya.id);

    perform public._audit('barang', v_id::text, 'tambah', null,
      (select to_jsonb(b) from public.barang b where b.id = v_id));
    return v_id;
  end if;

  select * into v_lama from public.barang where id = p_id for update;
  if v_lama.id is null then raise exception 'Barang tidak ditemukan'; end if;

  v_disewa := public._sedang_disewa(p_id);
  if p_stok_total - coalesce(p_stok_rusak, 0) < v_disewa then
    raise exception 'Stok baik (%) lebih kecil dari jumlah yang sedang disewa (%)',
      p_stok_total - coalesce(p_stok_rusak, 0), v_disewa;
  end if;

  update public.barang set
    nama        = trim(p_nama),
    kategori    = coalesce(nullif(trim(p_kategori), ''), 'Umum'),
    satuan      = p_satuan,
    harga_sewa  = p_harga,
    stok_total  = p_stok_total,
    stok_rusak  = coalesce(p_stok_rusak, 0),
    aktif       = coalesce(p_aktif, true),
    diubah_pada = now()
  where id = p_id;

  if v_lama.harga_sewa <> p_harga then
    insert into public.riwayat_harga (barang_id, harga_lama, harga_baru, diubah_oleh)
    values (p_id, v_lama.harga_sewa, p_harga, v_saya.id);
  end if;

  perform public._audit('barang', p_id::text, 'ubah', to_jsonb(v_lama),
    (select to_jsonb(b) from public.barang b where b.id = p_id));
  return p_id;
end;
$$;


-- =====================================================================
-- 5. PENYEWAAN
-- p_rincian: [{"barang_id": "...", "jumlah": 2, "durasi": 3}, ...]
-- =====================================================================

create function public.buat_sewa(
  p_id uuid,
  p_nama_penyewa text,
  p_telepon text,
  p_waktu_mulai timestamptz,
  p_estimasi_kembali timestamptz,
  p_rincian jsonb,
  p_catatan text default null,
  p_bayar_id uuid default null,
  p_bayar_jumlah numeric default 0,
  p_bayar_metode text default 'tunai'
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_saya public.profil_anggota := public._wajib_aktif();
  v_item jsonb;
  v_b public.barang;
  v_jumlah int;
  v_durasi numeric;
  v_tersedia int;
  v_kode text;
begin
  if p_id is null then raise exception 'ID transaksi wajib diisi'; end if;
  if exists (select 1 from public.transaksi_sewa where id = p_id) then
    return p_id;  -- sudah tersimpan sebelumnya (kirim ulang)
  end if;

  if length(trim(coalesce(p_nama_penyewa, ''))) < 2 then
    raise exception 'Nama ketua rombongan wajib diisi';
  end if;
  if p_waktu_mulai is null or p_estimasi_kembali is null
     or p_estimasi_kembali <= p_waktu_mulai then
    raise exception 'Estimasi kembali harus setelah waktu mulai';
  end if;
  if jsonb_typeof(p_rincian) <> 'array' or jsonb_array_length(p_rincian) = 0 then
    raise exception 'Pilih minimal satu barang';
  end if;
  if jsonb_array_length(p_rincian) <> (
    select count(distinct e ->> 'barang_id') from jsonb_array_elements(p_rincian) e
  ) then
    raise exception 'Barang yang sama tercantum lebih dari sekali';
  end if;

  -- Kunci baris barang (urut id agar tidak deadlock) sebelum cek stok
  perform 1 from public.barang
  where id in (select (e ->> 'barang_id')::uuid from jsonb_array_elements(p_rincian) e)
  order by id
  for update;

  v_kode := 'NB' || to_char(now() at time zone 'Asia/Makassar', 'YYMMDD')
            || '-' || lpad(nextval('public.kode_sewa_seq')::text, 4, '0');

  insert into public.transaksi_sewa (
    id, kode, nama_penyewa, telepon, petugas_id,
    waktu_mulai, estimasi_kembali, catatan
  ) values (
    p_id, v_kode, trim(p_nama_penyewa), nullif(trim(p_telepon), ''), v_saya.id,
    p_waktu_mulai, p_estimasi_kembali, nullif(trim(p_catatan), '')
  );

  for v_item in select * from jsonb_array_elements(p_rincian) loop
    select * into v_b from public.barang where id = (v_item ->> 'barang_id')::uuid;
    if v_b.id is null or not v_b.aktif then
      raise exception 'Barang tidak ditemukan atau tidak aktif';
    end if;

    v_jumlah := (v_item ->> 'jumlah')::int;
    v_durasi := case when v_b.satuan = 'unit' then 1 else (v_item ->> 'durasi')::numeric end;
    if v_jumlah is null or v_jumlah <= 0 then
      raise exception 'Jumlah % harus lebih dari 0', v_b.nama;
    end if;
    if v_durasi is null or v_durasi <= 0 then
      raise exception 'Durasi % harus lebih dari 0', v_b.nama;
    end if;

    v_tersedia := v_b.stok_total - v_b.stok_rusak - public._sedang_disewa(v_b.id);
    if v_jumlah > v_tersedia then
      raise exception 'Stok % tidak cukup: tersedia %, diminta %', v_b.nama, v_tersedia, v_jumlah;
    end if;

    insert into public.rincian_sewa (
      transaksi_id, barang_id, nama_barang, satuan, harga_satuan, jumlah, durasi
    ) values (
      p_id, v_b.id, v_b.nama, v_b.satuan, v_b.harga_sewa, v_jumlah, v_durasi
    );
  end loop;

  update public.transaksi_sewa
  set biaya_sewa = (select coalesce(sum(subtotal), 0) from public.rincian_sewa where transaksi_id = p_id)
  where id = p_id;

  if coalesce(p_bayar_jumlah, 0) > 0 then
    perform public._bayar(coalesce(p_bayar_id, gen_random_uuid()), p_id,
                          p_bayar_jumlah, p_bayar_metode, null, v_saya.id);
  end if;

  perform public._audit('transaksi_sewa', p_id::text, 'buat', null,
    (select to_jsonb(t) from public.transaksi_sewa t where t.id = p_id));
  return p_id;
end;
$$;

create function public.bayar_sewa(
  p_id uuid, p_transaksi_id uuid, p_jumlah numeric,
  p_metode text default 'tunai', p_catatan text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_saya public.profil_anggota := public._wajib_aktif();
begin
  perform public._bayar(p_id, p_transaksi_id, p_jumlah, p_metode, p_catatan, v_saya.id);
end;
$$;

-- p_rincian: [{"id": "<rincian_id>", "baik": 2, "rusak": 0, "hilang": 0}, ...]
create function public.kembalikan_sewa(
  p_transaksi_id uuid, p_rincian jsonb,
  p_biaya_tambahan numeric default 0, p_catatan text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_saya public.profil_anggota := public._wajib_aktif();
  v_t public.transaksi_sewa;
  v_r public.rincian_sewa;
  v_in jsonb;
  v_baik int; v_rusak int; v_hilang int;
begin
  select * into v_t from public.transaksi_sewa where id = p_transaksi_id for update;
  if v_t.id is null then raise exception 'Transaksi tidak ditemukan'; end if;
  if v_t.status <> 'berlangsung' then
    raise exception 'Transaksi sudah berstatus %', v_t.status;
  end if;
  if coalesce(p_biaya_tambahan, 0) < 0 or p_biaya_tambahan <> round(p_biaya_tambahan) then
    raise exception 'Biaya tambahan harus bilangan bulat ≥ 0';
  end if;

  perform 1 from public.barang
  where id in (select barang_id from public.rincian_sewa where transaksi_id = p_transaksi_id)
  order by id for update;

  for v_r in select * from public.rincian_sewa where transaksi_id = p_transaksi_id loop
    select e into v_in from jsonb_array_elements(p_rincian) e
    where e ->> 'id' = v_r.id::text;
    if v_in is null then
      raise exception 'Kondisi pengembalian % belum diisi', v_r.nama_barang;
    end if;

    v_baik   := coalesce((v_in ->> 'baik')::int, 0);
    v_rusak  := coalesce((v_in ->> 'rusak')::int, 0);
    v_hilang := coalesce((v_in ->> 'hilang')::int, 0);

    if v_baik < 0 or v_rusak < 0 or v_hilang < 0
       or v_baik + v_rusak + v_hilang <> v_r.jumlah then
      raise exception 'Jumlah baik + rusak + hilang untuk % harus = %', v_r.nama_barang, v_r.jumlah;
    end if;

    update public.rincian_sewa
    set jumlah_baik = v_baik, jumlah_rusak = v_rusak, jumlah_hilang = v_hilang
    where id = v_r.id;

    if v_rusak > 0 or v_hilang > 0 then
      update public.barang
      set stok_rusak = stok_rusak + v_rusak,
          stok_total = stok_total - v_hilang,
          diubah_pada = now()
      where id = v_r.barang_id;
    end if;
  end loop;

  update public.transaksi_sewa set
    status = 'selesai',
    waktu_kembali = now(),
    dikembalikan_oleh = v_saya.id,
    biaya_tambahan = coalesce(p_biaya_tambahan, 0),
    catatan = concat_ws(E'\n', catatan, nullif(trim(p_catatan), ''))
  where id = p_transaksi_id;

  perform public._audit('transaksi_sewa', p_transaksi_id::text, 'kembalikan',
    to_jsonb(v_t), (select to_jsonb(t) from public.transaksi_sewa t where t.id = p_transaksi_id));
end;
$$;

create function public.batalkan_sewa(p_transaksi_id uuid, p_alasan text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_saya public.profil_anggota := public._wajib_aktif();
  v_t public.transaksi_sewa;
begin
  select * into v_t from public.transaksi_sewa where id = p_transaksi_id for update;
  if v_t.id is null then raise exception 'Transaksi tidak ditemukan'; end if;
  if v_t.status <> 'berlangsung' then
    raise exception 'Hanya transaksi yang sedang berlangsung yang dapat dibatalkan';
  end if;
  if v_saya.peran = 'anggota' and v_t.petugas_id <> v_saya.id then
    raise exception 'Hanya petugas pencatat, bendahara, atau admin yang dapat membatalkan';
  end if;
  if exists (select 1 from public.pembayaran_sewa where transaksi_id = p_transaksi_id) then
    raise exception 'Transaksi sudah memiliki pembayaran sehingga tidak dapat dibatalkan';
  end if;
  if length(trim(coalesce(p_alasan, ''))) < 3 then
    raise exception 'Alasan pembatalan wajib diisi';
  end if;

  update public.transaksi_sewa
  set status = 'batal', alasan_batal = trim(p_alasan)
  where id = p_transaksi_id;

  perform public._audit('transaksi_sewa', p_transaksi_id::text, 'batal',
    to_jsonb(v_t), jsonb_build_object('alasan', trim(p_alasan)));
end;
$$;


-- =====================================================================
-- 6. SETORAN PETUGAS
-- =====================================================================

create function public.ajukan_setoran(p_id uuid, p_pembayaran_ids uuid[], p_catatan text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_saya public.profil_anggota := public._wajib_aktif();
  v_n int;
  v_jumlah numeric;
begin
  if p_id is null then raise exception 'ID setoran wajib diisi'; end if;
  if exists (select 1 from public.setoran_petugas where id = p_id) then return; end if;
  if coalesce(cardinality(p_pembayaran_ids), 0) = 0 then
    raise exception 'Pilih minimal satu pembayaran untuk disetor';
  end if;

  perform 1 from public.pembayaran_sewa
  where id = any (p_pembayaran_ids) order by id for update;

  select count(*), coalesce(sum(jumlah), 0) into v_n, v_jumlah
  from public.pembayaran_sewa
  where id = any (p_pembayaran_ids)
    and penerima_id = v_saya.id
    and setoran_id is null;

  if v_n <> cardinality(array(select distinct unnest(p_pembayaran_ids))) then
    raise exception 'Ada pembayaran yang bukan milik Anda atau sudah disetor';
  end if;

  insert into public.setoran_petugas (id, petugas_id, jumlah, daftar_pembayaran, catatan)
  values (p_id, v_saya.id, v_jumlah,
          array(select distinct unnest(p_pembayaran_ids)), nullif(trim(p_catatan), ''));

  update public.pembayaran_sewa set setoran_id = p_id where id = any (p_pembayaran_ids);

  perform public._audit('setoran_petugas', p_id::text, 'ajukan', null,
    jsonb_build_object('jumlah', v_jumlah, 'pembayaran', p_pembayaran_ids));
end;
$$;

create function public.periksa_setoran(p_setoran_id uuid, p_setuju boolean, p_alasan text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_saya public.profil_anggota := public._wajib_aktif();
  v_s public.setoran_petugas;
  v_nama text;
begin
  if v_saya.peran not in ('bendahara', 'admin') then
    raise exception 'Hanya bendahara atau admin yang dapat memeriksa setoran';
  end if;

  select * into v_s from public.setoran_petugas where id = p_setoran_id for update;
  if v_s.id is null then raise exception 'Setoran tidak ditemukan'; end if;
  if v_s.status <> 'menunggu' then
    raise exception 'Setoran sudah diperiksa (%)', v_s.status;
  end if;
  if v_s.petugas_id = v_saya.id then
    raise exception 'Setoran Anda sendiri harus diperiksa oleh pengurus lain';
  end if;

  if p_setuju then
    update public.setoran_petugas
    set status = 'terverifikasi', diperiksa_oleh = v_saya.id, diperiksa_pada = now()
    where id = p_setoran_id;

    select nama_lengkap into v_nama from public.profil_anggota where id = v_s.petugas_id;

    insert into public.transaksi_kas (
      id, tanggal, jenis, kategori, keterangan, jumlah, pencatat_id,
      sumber, setoran_id, status, diperiksa_oleh, diperiksa_pada
    ) values (
      gen_random_uuid(), public._hari_ini(), 'masuk', 'Pendapatan sewa',
      'Setoran ' || coalesce(v_nama, 'petugas'), v_s.jumlah, v_saya.id,
      'setoran', p_setoran_id, 'terverifikasi', v_saya.id, now()
    );
  else
    if length(trim(coalesce(p_alasan, ''))) < 3 then
      raise exception 'Alasan penolakan wajib diisi';
    end if;
    update public.setoran_petugas
    set status = 'ditolak', diperiksa_oleh = v_saya.id, diperiksa_pada = now(),
        alasan_tolak = trim(p_alasan)
    where id = p_setoran_id;

    -- Pembayaran kembali menjadi "belum disetor" agar bisa diajukan ulang
    update public.pembayaran_sewa set setoran_id = null where setoran_id = p_setoran_id;
  end if;

  perform public._audit('setoran_petugas', p_setoran_id::text,
    case when p_setuju then 'verifikasi' else 'tolak' end,
    to_jsonb(v_s), jsonb_build_object('alasan', p_alasan));
end;
$$;


-- =====================================================================
-- 7. KAS
-- =====================================================================

create function public.catat_kas(
  p_id uuid, p_tanggal date, p_jenis text, p_kategori text,
  p_keterangan text, p_jumlah numeric, p_bukti_path text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_saya public.profil_anggota := public._wajib_aktif();
begin
  if p_id is null then raise exception 'ID transaksi kas wajib diisi'; end if;
  if exists (select 1 from public.transaksi_kas where id = p_id) then return; end if;
  if p_jenis not in ('masuk', 'keluar') then raise exception 'Jenis kas tidak valid'; end if;
  if p_jumlah is null or p_jumlah <= 0 or p_jumlah <> round(p_jumlah) then
    raise exception 'Jumlah harus bilangan bulat lebih dari 0';
  end if;
  if length(trim(coalesce(p_keterangan, ''))) < 3 then
    raise exception 'Keterangan wajib diisi';
  end if;
  if p_tanggal is null or p_tanggal > public._hari_ini() then
    raise exception 'Tanggal tidak valid';
  end if;

  insert into public.transaksi_kas (
    id, tanggal, jenis, kategori, keterangan, jumlah, pencatat_id, bukti_path
  ) values (
    p_id, p_tanggal, p_jenis, coalesce(nullif(trim(p_kategori), ''), 'Lainnya'),
    trim(p_keterangan), p_jumlah, v_saya.id, nullif(trim(p_bukti_path), '')
  );

  perform public._audit('transaksi_kas', p_id::text, 'catat', null,
    (select to_jsonb(k) from public.transaksi_kas k where k.id = p_id));
end;
$$;

create function public.periksa_kas(p_id uuid, p_setuju boolean, p_alasan text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_saya public.profil_anggota := public._wajib_aktif();
  v_k public.transaksi_kas;
  v_saldo numeric;
begin
  if v_saya.peran not in ('bendahara', 'admin') then
    raise exception 'Hanya bendahara atau admin yang dapat memverifikasi kas';
  end if;

  -- Satu verifikasi kas pada satu waktu agar saldo tidak terhitung ganda
  perform pg_advisory_xact_lock(hashtext('nusabale_kas'));

  select * into v_k from public.transaksi_kas where id = p_id for update;
  if v_k.id is null then raise exception 'Transaksi kas tidak ditemukan'; end if;
  if v_k.status <> 'menunggu' then
    raise exception 'Transaksi kas sudah diperiksa (%)', v_k.status;
  end if;
  if v_k.pencatat_id = v_saya.id then
    raise exception 'Transaksi yang Anda catat sendiri harus diverifikasi pengurus lain';
  end if;

  if p_setuju then
    if v_k.jenis = 'keluar' then
      v_saldo := public._saldo_kas();
      if v_k.jumlah > v_saldo then
        raise exception 'Saldo kas tidak cukup (saldo Rp%)', v_saldo;
      end if;
    end if;
    update public.transaksi_kas
    set status = 'terverifikasi', diperiksa_oleh = v_saya.id, diperiksa_pada = now()
    where id = p_id;
  else
    if length(trim(coalesce(p_alasan, ''))) < 3 then
      raise exception 'Alasan penolakan wajib diisi';
    end if;
    update public.transaksi_kas
    set status = 'ditolak', diperiksa_oleh = v_saya.id, diperiksa_pada = now(),
        alasan_tolak = trim(p_alasan)
    where id = p_id;
  end if;

  perform public._audit('transaksi_kas', p_id::text,
    case when p_setuju then 'verifikasi' else 'tolak' end,
    to_jsonb(v_k), jsonb_build_object('alasan', p_alasan));
end;
$$;


-- =====================================================================
-- 8. RINGKASAN DASHBOARD
-- =====================================================================

create function public.ringkasan()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_saya public.profil_anggota := public._wajib_aktif();
  v_bulan timestamptz := date_trunc('month', now() at time zone 'Asia/Makassar') at time zone 'Asia/Makassar';
begin
  return jsonb_build_object(
    'saldo_kas', public._saldo_kas(),
    'pendapatan_bulan_ini', (
      select coalesce(sum(total), 0) from public.transaksi_sewa
      where status <> 'batal' and waktu_mulai >= v_bulan),
    'diterima_bulan_ini', (
      select coalesce(sum(jumlah), 0) from public.pembayaran_sewa where waktu >= v_bulan),
    'belum_disetor', (
      select coalesce(sum(jumlah), 0) from public.pembayaran_sewa where setoran_id is null),
    'menunggu_verifikasi', (
      select coalesce(sum(jumlah), 0) from public.setoran_petugas where status = 'menunggu'),
    'saya_belum_disetor', (
      select coalesce(sum(jumlah), 0) from public.pembayaran_sewa
      where setoran_id is null and penerima_id = v_saya.id),
    'tagihan_tersisa', (
      select coalesce(sum(t.total - coalesce(b.dibayar, 0)), 0)
      from public.transaksi_sewa t
      left join (select transaksi_id, sum(jumlah) dibayar from public.pembayaran_sewa group by 1) b
        on b.transaksi_id = t.id
      where t.status <> 'batal'),
    'sewa_berlangsung', (
      select count(*) from public.transaksi_sewa where status = 'berlangsung'),
    'sewa_terlambat', (
      select count(*) from public.transaksi_sewa
      where status = 'berlangsung' and estimasi_kembali < now()),
    'setoran_menunggu', (
      select count(*) from public.setoran_petugas where status = 'menunggu'),
    'kas_menunggu', (
      select count(*) from public.transaksi_kas where status = 'menunggu')
  );
end;
$$;

-- Untuk GitHub Actions agar proyek gratis tidak dijeda karena sepi
-- (tidak membuka data apa pun)
create function public.ping()
returns int
language sql stable security invoker set search_path = ''
as $$ select 1 $$;


-- =====================================================================
-- 9. VIEW (mengikuti RLS pemanggil)
-- =====================================================================

create view public.v_sewa with (security_invoker = true) as
select
  t.*,
  p.nama_lengkap as nama_petugas,
  coalesce(b.dibayar, 0) as dibayar,
  case when t.status = 'batal' then 0 else t.total - coalesce(b.dibayar, 0) end as sisa,
  case
    when t.status = 'batal' then 'batal'
    when coalesce(b.dibayar, 0) >= t.total then 'lunas'
    when coalesce(b.dibayar, 0) = 0 then 'belum'
    else 'sebagian'
  end as status_bayar,
  (t.status = 'berlangsung' and now() > t.estimasi_kembali) as terlambat
from public.transaksi_sewa t
join public.profil_anggota p on p.id = t.petugas_id
left join (
  select transaksi_id, sum(jumlah) as dibayar
  from public.pembayaran_sewa group by transaksi_id
) b on b.transaksi_id = t.id;

create view public.v_stok_barang with (security_invoker = true) as
select
  b.*,
  coalesce(s.disewa, 0)::int as disewa,
  (b.stok_total - b.stok_rusak - coalesce(s.disewa, 0))::int as tersedia
from public.barang b
left join (
  select r.barang_id, sum(r.jumlah) as disewa
  from public.rincian_sewa r
  join public.transaksi_sewa t on t.id = r.transaksi_id
  where t.status = 'berlangsung'
  group by r.barang_id
) s on s.barang_id = b.id;

create view public.v_pembayaran with (security_invoker = true) as
select
  pb.*,
  t.kode, t.nama_penyewa,
  p.nama_lengkap as nama_penerima,
  coalesce(s.status, 'belum') as status_setoran
from public.pembayaran_sewa pb
join public.transaksi_sewa t on t.id = pb.transaksi_id
join public.profil_anggota p on p.id = pb.penerima_id
left join public.setoran_petugas s on s.id = pb.setoran_id;

create view public.v_setoran with (security_invoker = true) as
select
  s.*,
  p.nama_lengkap as nama_petugas,
  q.nama_lengkap as nama_pemeriksa
from public.setoran_petugas s
join public.profil_anggota p on p.id = s.petugas_id
left join public.profil_anggota q on q.id = s.diperiksa_oleh;

create view public.v_kas with (security_invoker = true) as
select
  k.*,
  p.nama_lengkap as nama_pencatat,
  q.nama_lengkap as nama_pemeriksa
from public.transaksi_kas k
join public.profil_anggota p on p.id = k.pencatat_id
left join public.profil_anggota q on q.id = k.diperiksa_oleh;


-- =====================================================================
-- 10. HAK AKSES & RLS
-- =====================================================================

-- Tabel & view: tidak ada yang bisa menulis langsung; anggota aktif hanya membaca.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;  -- dibatasi RLS di bawah

do $$
declare t text;
begin
  foreach t in array array[
    'profil_anggota', 'barang', 'riwayat_harga', 'transaksi_sewa', 'rincian_sewa',
    'setoran_petugas', 'pembayaran_sewa', 'transaksi_kas', 'log_audit'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  foreach t in array array[
    'barang', 'riwayat_harga', 'transaksi_sewa', 'rincian_sewa',
    'setoran_petugas', 'pembayaran_sewa', 'transaksi_kas'
  ] loop
    execute format(
      'create policy anggota_aktif_baca on public.%I for select to authenticated
         using ((select public.peran_saya()) is not null)', t);
  end loop;
end $$;

create policy profil_baca on public.profil_anggota
  for select to authenticated
  using (id = (select auth.uid()) or (select public.peran_saya()) is not null);

create policy log_baca on public.log_audit
  for select to authenticated
  using ((select public.peran_saya()) in ('admin', 'bendahara'));

-- Fungsi: tutup semua, lalu buka yang memang dipanggil aplikasi.
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.peran_saya(),
  public.atur_anggota(uuid, text, boolean),
  public.ubah_nama_saya(text),
  public.simpan_barang(uuid, text, text, text, numeric, int, int, boolean),
  public.buat_sewa(uuid, text, text, timestamptz, timestamptz, jsonb, text, uuid, numeric, text),
  public.bayar_sewa(uuid, uuid, numeric, text, text),
  public.kembalikan_sewa(uuid, jsonb, numeric, text),
  public.batalkan_sewa(uuid, text),
  public.ajukan_setoran(uuid, uuid[], text),
  public.periksa_setoran(uuid, boolean, text),
  public.catat_kas(uuid, date, text, text, text, numeric, text),
  public.periksa_kas(uuid, boolean, text),
  public.ringkasan()
to authenticated;

grant execute on function public.ping() to anon, authenticated;

-- Fungsi baru di masa depan tidak otomatis terbuka
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

commit;
