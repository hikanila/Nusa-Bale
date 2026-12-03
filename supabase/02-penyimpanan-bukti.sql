-- =====================================================================
-- NUSA BALE v2 – PENYIMPANAN FOTO BUKTI KAS
-- Jalankan setelah 01-skema.sql.
-- Bucket privat: hanya anggota aktif yang bisa melihat & mengunggah.
-- Setiap orang mengunggah ke folder miliknya sendiri: bukti/<id_pengguna>/...
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bukti', 'bukti', false, 1048576,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists bukti_unggah on storage.objects;
create policy bukti_unggah on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'bukti'
    and (select public.peran_saya()) is not null
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists bukti_baca on storage.objects;
create policy bukti_baca on storage.objects
  for select to authenticated
  using (
    bucket_id = 'bukti'
    and (select public.peran_saya()) is not null
  );

-- Agar unggah ulang (saat sinyal putus) bisa menimpa foto miliknya sendiri
drop policy if exists bukti_timpa on storage.objects;
create policy bukti_timpa on storage.objects
  for update to authenticated
  using (
    bucket_id = 'bukti'
    and (select public.peran_saya()) is not null
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
