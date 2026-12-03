# Nusa Bale v2

Aplikasi penyewaan, inventaris, dan keuangan **Pokdarwis Nusa Bale – Pulau Miang**.
HTML + JavaScript tanpa proses build, di-hosting di GitHub Pages, database Supabase.

## Fitur
| Modul | Isi |
|---|---|
| Login & peran | Anggota (petugas), Bendahara, Admin. Akun baru nonaktif sampai diaktifkan admin. |
| Inventaris | Barang, kategori, satuan (jam/hari/sesi/unit), harga, stok, rusak, riwayat harga. |
| Sewa | Banyak barang per transaksi, cek stok otomatis, bayar bertahap, pengembalian (baik/rusak/hilang), denda, batal, struk WhatsApp. |
| Setoran | Petugas menyetor uang yang diterima; bendahara memverifikasi atau menolak. Setoran terverifikasi otomatis masuk kas. |
| Kas | Kas masuk/keluar + foto nota, wajib diverifikasi pengurus lain. Saldo hanya dari transaksi terverifikasi. |
| Laporan | Harian, bulanan, tahunan; per petugas, per barang; unduh Excel; cetak/PDF dengan kolom tanda tangan. |
| Offline | Bisa dipasang di HP. Tanpa sinyal, **sewa baru** dan **catat kas** (tanpa foto) disimpan di HP lalu dikirim otomatis saat sinyal kembali. Transaksi yang ditolak server (mis. stok sudah habis) ditandai untuk dicek ulang. |

## Aturan keamanan & keuangan
- Semua perubahan data lewat fungsi database (RPC) yang memeriksa peran; tabel hanya bisa dibaca.
- Harga tersimpan di setiap transaksi; perubahan harga tidak mengubah transaksi lama.
- Tidak ada yang bisa memverifikasi setoran atau kas yang ia catat sendiri.
- Kas keluar ditolak bila saldo tidak cukup. Data terverifikasi tidak bisa diubah; koreksi lewat transaksi baru.
- ID transaksi dibuat di HP, jadi tombol simpan yang tertekan dua kali / sinyal putus tidak membuat data ganda.
- Semua tindakan penting tercatat di `log_audit` (bisa dilihat bendahara & admin).

## Pemasangan
1. **Supabase** (proyek baru di org Pokdarwis) › SQL Editor, jalankan berurutan:
   1. `supabase/01-skema.sql`
   2. `supabase/02-penyimpanan-bukti.sql`
2. **Authentication › Sign In / Providers**: matikan *Allow new users to sign up*.
3. **Authentication › URL Configuration**: Site URL = alamat GitHub Pages aplikasi.
4. **Authentication › Users › Add user › Create new user** untuk akun admin (centang Auto Confirm), lalu jalankan `supabase/03-admin-pertama.sql` dengan email tersebut.
5. Isi `config.js` dengan Project URL dan anon/publishable key (Project Settings › API).
6. Opsional: isi secret `SUPABASE_URL` & `SUPABASE_ANON_KEY` di GitHub agar workflow *Jaga Supabase tetap aktif* berjalan.

Anggota lain: buat akunnya di Authentication › Users, lalu admin mengaktifkan & memilih peran dari menu **Anggota** di aplikasi.

## Struktur
```
index.html, css/app.css, sw.js, manifest.webmanifest
js/app.js        login, sesi, navigasi
js/db.js         koneksi Supabase
js/ui.js         alat bantu tampilan
js/antrean.js    antrean offline & sinkronisasi
js/halaman/*.js  beranda, sewa, inventaris, setoran, kas, laporan, anggota, profil
supabase/        SQL (01–03) + uji/ (hanya untuk Postgres lokal)
```

## Pengujian database (lokal)
```
createdb nb
psql -d nb -f supabase/uji/00-stub-lokal.sql -f supabase/01-skema.sql
psql -d nb -f supabase/uji/10-uji-alur.sql
```
