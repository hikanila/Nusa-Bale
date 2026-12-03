-- ⚠️ HANYA UNTUK PENGUJIAN DI POSTGRES LOKAL.
\set ON_ERROR_STOP on
\set QUIET on

create schema uji;
grant usage on schema uji to anon, authenticated;

create function uji.gagal(p_sql text, p_pola text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm !~* p_pola then
      raise exception 'GAGAL: % → error "%" tidak cocok pola "%"', p_sql, sqlerrm, p_pola;
    end if;
    raise notice 'OK (ditolak): %', p_pola;
    return;
  end;
  raise exception 'GAGAL: % seharusnya ditolak (%)', p_sql, p_pola;
end $$;

create function uji.sama(p_a anyelement, p_b anyelement, p_label text) returns void language plpgsql as $$
begin
  if p_a is distinct from p_b then
    raise exception 'GAGAL: % → dapat %, harap %', p_label, p_a, p_b;
  end if;
  raise notice 'OK: % = %', p_label, p_a;
end $$;
grant execute on all functions in schema uji to anon, authenticated;

-- Pengguna uji
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a', 'ketua@x.id', '{"nama_lengkap":"Ketua"}'),
 ('00000000-0000-0000-0000-00000000000b', 'bendahara@x.id', '{"nama_lengkap":"Bendahara"}'),
 ('00000000-0000-0000-0000-00000000000c', 'cici@x.id', '{}'),
 ('00000000-0000-0000-0000-00000000000d', 'dodi@x.id', '{}');

select uji.sama((select count(*) from public.profil_anggota where not aktif and peran='anggota'), 4::bigint, 'profil otomatis nonaktif');
select uji.sama((select nama_lengkap from public.profil_anggota where id='00000000-0000-0000-0000-00000000000c'), 'cici', 'nama dari email');

-- Admin pertama (SQL Editor)
update public.profil_anggota set peran='admin', aktif=true where id='00000000-0000-0000-0000-00000000000a';

-- ===== ADMIN =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
set role authenticated;
select public.atur_anggota('00000000-0000-0000-0000-00000000000b','bendahara',true);
select public.atur_anggota('00000000-0000-0000-0000-00000000000c','anggota',true);
select uji.gagal($$select public.atur_anggota('00000000-0000-0000-0000-00000000000a','anggota',true)$$, 'tidak dapat menurunkan');
select public.simpan_barang(null,'Alat snorkeling','Selam','jam',10000,5,0,true);
select public.simpan_barang(null,'Kano','Air','sesi',50000,2,0,true);
select uji.gagal($$select public.simpan_barang(null,'X','A','jam',1000,1,0,true)$$, 'nama');
select uji.gagal($$select public.simpan_barang(null,'Pelampung','A','jam',1000,1,3,true)$$, 'rusak tidak boleh melebihi');
reset role;

-- ===== ANGGOTA (Cici) =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
set role authenticated;
select uji.gagal($$update public.profil_anggota set peran='admin' where id=auth.uid()$$, 'permission denied');
select uji.gagal($$insert into public.barang(nama,harga_sewa,stok_total) values ('Hack',0,9)$$, 'permission denied');
select uji.gagal($$select public.atur_anggota('00000000-0000-0000-0000-00000000000c','admin',true)$$, 'Hanya admin');
select uji.gagal($$select public.simpan_barang(null,'Tenda','A','hari',1000,1,0,true)$$, 'Hanya admin');
select uji.gagal($$select public._bayar(gen_random_uuid(),gen_random_uuid(),1,'tunai',null,auth.uid())$$, 'permission denied');

-- Sewa 1: snorkel 3 × 2 jam + kano 1 sesi = 60.000 + 50.000 = 110.000, bayar DP 50.000
select public.buat_sewa(
  '11111111-0000-0000-0000-000000000001','Rombongan Pak Andi','0812',
  now(), now() + interval '2 hours',
  jsonb_build_array(
    jsonb_build_object('barang_id',(select id from public.barang where nama='Alat snorkeling'),'jumlah',3,'durasi',2),
    jsonb_build_object('barang_id',(select id from public.barang where nama='Kano'),'jumlah',1,'durasi',1)),
  null,'22222222-0000-0000-0000-000000000001',50000,'tunai');
-- Kirim ulang (sinyal putus) → tidak dobel
select public.buat_sewa(
  '11111111-0000-0000-0000-000000000001','Rombongan Pak Andi','0812',
  now(), now() + interval '2 hours',
  jsonb_build_array(
    jsonb_build_object('barang_id',(select id from public.barang where nama='Alat snorkeling'),'jumlah',3,'durasi',2),
    jsonb_build_object('barang_id',(select id from public.barang where nama='Kano'),'jumlah',1,'durasi',1)),
  null,'22222222-0000-0000-0000-000000000001',50000,'tunai');
select uji.sama((select count(*) from public.transaksi_sewa), 1::bigint, 'idempoten: 1 transaksi');
select uji.sama((select count(*) from public.pembayaran_sewa), 1::bigint, 'idempoten: 1 pembayaran');
select uji.sama((select total from public.v_sewa), 110000::numeric, 'total sewa');
select uji.sama((select sisa from public.v_sewa), 60000::numeric, 'sisa setelah DP');
select uji.sama((select status_bayar from public.v_sewa), 'sebagian', 'status bayar');
select uji.sama((select tersedia from public.v_stok_barang where nama='Alat snorkeling'), 2, 'snorkel tersedia');
select uji.sama((select kode like 'NB%-0001' from public.transaksi_sewa limit 1), true, 'kode transaksi');

select uji.gagal($$select public.buat_sewa(gen_random_uuid(),'Bu Rina',null,now(),now()+interval '1 hour',
  jsonb_build_array(jsonb_build_object('barang_id',(select id from public.barang where nama='Alat snorkeling'),'jumlah',3,'durasi',1)))$$,
  'Stok Alat snorkeling tidak cukup: tersedia 2');
select uji.gagal($$select public.buat_sewa(gen_random_uuid(),'Bu Rina',null,now(),now()-interval '1 hour',
  jsonb_build_array(jsonb_build_object('barang_id',(select id from public.barang where nama='Kano'),'jumlah',1,'durasi',1)))$$,
  'setelah waktu mulai');
select uji.gagal($$select public.bayar_sewa(gen_random_uuid(),'11111111-0000-0000-0000-000000000001',70000,'tunai')$$, 'melebihi sisa tagihan \(sisa Rp60000\)');
select public.bayar_sewa('22222222-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001',60000,'transfer');
select uji.sama((select status_bayar from public.v_sewa), 'lunas', 'lunas setelah transfer');
reset role;

-- ===== ADMIN: ubah harga & stok =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
set role authenticated;
select public.simpan_barang(id,nama,kategori,satuan,15000,stok_total,stok_rusak,aktif) from public.barang where nama='Alat snorkeling';
select uji.sama((select harga_satuan from public.rincian_sewa where nama_barang='Alat snorkeling'), 10000::numeric, 'harga lama tetap di transaksi');
select uji.sama((select count(*) from public.riwayat_harga r join public.barang b on b.id=r.barang_id where b.nama='Alat snorkeling'), 2::bigint, 'riwayat harga');
select uji.gagal($$select public.simpan_barang(id,nama,kategori,satuan,harga_sewa,2,0,aktif) from public.barang where nama='Alat snorkeling'$$, 'lebih kecil dari jumlah yang sedang disewa');
reset role;

-- ===== PENGEMBALIAN (Cici) =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
set role authenticated;
select uji.gagal($$select public.kembalikan_sewa('11111111-0000-0000-0000-000000000001',
  (select jsonb_agg(jsonb_build_object('id',id,'baik',1)) from public.rincian_sewa), 0)$$, 'harus =');
select public.kembalikan_sewa('11111111-0000-0000-0000-000000000001',
  (select jsonb_agg(case when nama_barang='Kano'
     then jsonb_build_object('id',id,'baik',0,'rusak',0,'hilang',1)
     else jsonb_build_object('id',id,'baik',2,'rusak',1,'hilang',0) end) from public.rincian_sewa),
  25000, 'Satu masker retak, kano hanyut');
select uji.sama((select status from public.transaksi_sewa), 'selesai', 'status selesai');
select uji.sama((select stok_rusak from public.barang where nama='Alat snorkeling'), 1, 'snorkel rusak +1');
select uji.sama((select tersedia from public.v_stok_barang where nama='Alat snorkeling'), 4, 'snorkel tersedia setelah kembali');
select uji.sama((select stok_total from public.barang where nama='Kano'), 1, 'kano hilang → stok total -1');
select uji.sama((select sisa from public.v_sewa), 25000::numeric, 'sisa = biaya tambahan');
select uji.gagal($$select public.kembalikan_sewa('11111111-0000-0000-0000-000000000001','[]'::jsonb,0)$$, 'sudah berstatus selesai');

-- Setoran Cici: 50.000 tunai + 60.000 transfer
select public.ajukan_setoran('33333333-0000-0000-0000-000000000001',
  array['22222222-0000-0000-0000-000000000001','22222222-0000-0000-0000-000000000002']::uuid[], 'Setoran sore');
select public.ajukan_setoran('33333333-0000-0000-0000-000000000001',
  array['22222222-0000-0000-0000-000000000001','22222222-0000-0000-0000-000000000002']::uuid[], 'Setoran sore');
select uji.sama((select count(*) from public.setoran_petugas), 1::bigint, 'setoran idempoten');
select uji.sama((select jumlah from public.setoran_petugas), 110000::numeric, 'jumlah setoran');
select uji.gagal($$select public.ajukan_setoran(gen_random_uuid(), array['22222222-0000-0000-0000-000000000001']::uuid[])$$, 'sudah disetor');
select uji.gagal($$select public.periksa_setoran('33333333-0000-0000-0000-000000000001', true)$$, 'Hanya bendahara');
reset role;

-- ===== BENDAHARA =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
set role authenticated;
select public.periksa_setoran('33333333-0000-0000-0000-000000000001', true);
select uji.sama((select (public.ringkasan()->>'saldo_kas')::numeric), 110000::numeric, 'saldo kas');
select uji.gagal($$select public.periksa_setoran('33333333-0000-0000-0000-000000000001', true)$$, 'sudah diperiksa');
-- Bendahara menerima pelunasan lalu mencoba memverifikasi setorannya sendiri
select public.bayar_sewa('22222222-0000-0000-0000-000000000003','11111111-0000-0000-0000-000000000001',25000,'qris');
select public.ajukan_setoran('33333333-0000-0000-0000-000000000002', array['22222222-0000-0000-0000-000000000003']::uuid[]);
select uji.gagal($$select public.periksa_setoran('33333333-0000-0000-0000-000000000002', true)$$, 'pengurus lain');
-- Kas keluar yang dicatat sendiri
select public.catat_kas('44444444-0000-0000-0000-000000000009', current_date, 'keluar', 'Operasional', 'Beli bensin', 10000);
select uji.gagal($$select public.periksa_kas('44444444-0000-0000-0000-000000000009', true)$$, 'pengurus lain');
reset role;

-- ===== ADMIN memverifikasi setoran bendahara =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
set role authenticated;
select public.periksa_setoran('33333333-0000-0000-0000-000000000002', true);
select uji.sama((select (public.ringkasan()->>'saldo_kas')::numeric), 135000::numeric, 'saldo 135.000');
select uji.sama((select status_bayar from public.v_sewa), 'lunas', 'lunas');
select uji.gagal($$select public.periksa_kas('44444444-0000-0000-0000-000000000009', false)$$, 'Alasan penolakan');
select public.periksa_kas('44444444-0000-0000-0000-000000000009', false, 'Tidak ada nota');
reset role;

-- ===== KAS: Cici mencatat, bendahara memeriksa =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
set role authenticated;
select public.catat_kas('44444444-0000-0000-0000-000000000001', current_date, 'keluar', 'Perawatan', 'Ganti masker snorkel', 200000);
select public.catat_kas('44444444-0000-0000-0000-000000000002', current_date, 'keluar', 'Perawatan', 'Lem kano', 30000);
select uji.gagal($$select public.catat_kas(gen_random_uuid(), current_date + 5, 'keluar', 'X', 'Besok', 1000)$$, 'Tanggal tidak valid');
select uji.gagal($$select public.catat_kas(gen_random_uuid(), current_date, 'keluar', 'X', 'Desimal', 10.5)$$, 'bilangan bulat');
reset role;

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
set role authenticated;
select uji.gagal($$select public.periksa_kas('44444444-0000-0000-0000-000000000001', true)$$, 'Saldo kas tidak cukup');
select public.periksa_kas('44444444-0000-0000-0000-000000000001', false, 'Melebihi saldo, ajukan bertahap');
select public.periksa_kas('44444444-0000-0000-0000-000000000002', true);
select uji.sama((select (public.ringkasan()->>'saldo_kas')::numeric), 105000::numeric, 'saldo setelah kas keluar');
select uji.sama((select count(*) > 0 from public.log_audit), true, 'bendahara lihat log');
reset role;

-- ===== Pembatalan & setoran ditolak =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
set role authenticated;
select public.buat_sewa('11111111-0000-0000-0000-000000000003','Pak Budi',null,now(),now()+interval '1 day',
  jsonb_build_array(jsonb_build_object('barang_id',(select id from public.barang where nama='Kano'),'jumlah',1,'durasi',1)));
select uji.sama((select tersedia from public.v_stok_barang where nama='Kano'), 0, 'kano habis disewa');
select uji.gagal($$select public.batalkan_sewa('11111111-0000-0000-0000-000000000003','')$$, 'Alasan');
select public.batalkan_sewa('11111111-0000-0000-0000-000000000003','Cuaca buruk');
select uji.sama((select tersedia from public.v_stok_barang where nama='Kano'), 1, 'stok kembali setelah batal');

select public.buat_sewa('11111111-0000-0000-0000-000000000004','Ibu Sari',null,now(),now()+interval '3 hours',
  jsonb_build_array(jsonb_build_object('barang_id',(select id from public.barang where nama='Alat snorkeling'),'jumlah',1,'durasi',3)),
  null,'22222222-0000-0000-0000-000000000004',45000,'tunai');
select uji.sama((select total from public.v_sewa where id='11111111-0000-0000-0000-000000000004'), 45000::numeric, 'pakai harga baru 15.000');
select uji.gagal($$select public.batalkan_sewa('11111111-0000-0000-0000-000000000004','Salah input')$$, 'sudah memiliki pembayaran');
select public.ajukan_setoran('33333333-0000-0000-0000-000000000003', array['22222222-0000-0000-0000-000000000004']::uuid[]);
select uji.sama((select count(*) from public.log_audit), 0::bigint, 'anggota tidak lihat log');
reset role;

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
set role authenticated;
select public.periksa_setoran('33333333-0000-0000-0000-000000000003', false, 'Uang kurang Rp5.000');
select uji.sama((select setoran_id from public.pembayaran_sewa where id='22222222-0000-0000-0000-000000000004'), null::uuid, 'pembayaran bebas lagi setelah ditolak');
select uji.sama((select (public.ringkasan()->>'belum_disetor')::numeric), 45000::numeric, 'belum disetor');
select uji.sama((select (public.ringkasan()->>'sewa_berlangsung')::int), 1, 'sewa berlangsung');
reset role;

-- ===== Akun nonaktif & anon =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
set role authenticated;
select uji.sama((select count(*) from public.barang), 0::bigint, 'nonaktif tidak lihat barang');
select uji.sama((select count(*) from public.profil_anggota), 1::bigint, 'nonaktif hanya lihat profil sendiri');
select uji.sama(public.peran_saya(), null::text, 'peran nonaktif null');
select uji.gagal($$select public.ringkasan()$$, 'belum aktif');
select uji.gagal($$select public.buat_sewa(gen_random_uuid(),'X Y',null,now(),now()+interval '1 hour','[]')$$, 'belum aktif');
reset role;

select set_config('request.jwt.claim.sub','',false);
set role anon;
select uji.gagal($$select * from public.barang$$, 'permission denied');
select uji.gagal($$select public.ringkasan()$$, 'permission denied');
select uji.sama(public.ping() >= 0, true, 'ping anon');
reset role;

\echo '===== SEMUA UJI LULUS ====='
