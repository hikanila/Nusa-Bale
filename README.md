# Nusa Bale
Aplikasi penyewaan, inventaris, dan keuangan Pokdarwis Nusa Bale Pulau Miang.

## Struktur
- `index.html` – tampilan aplikasi
- `app.js` – logika (login, peran, anggota, profil)
- `config.js` – URL & anon key Supabase (aman dipublikasikan; data dilindungi RLS)
- `supabase/` – SQL yang dijalankan berurutan di Supabase SQL Editor

## Menyiapkan
1. Jalankan `supabase/01-tahap1-keamanan.sql` per bagian.
2. Isi `config.js`.
3. Supabase › Authentication › URL Configuration: Site URL = alamat GitHub Pages aplikasi.
4. Matikan pendaftaran umum; akun dibuat/diundang admin dari Authentication › Users.

## Peran
- **anggota** – mencatat sewa & pembayaran
- **bendahara** – verifikasi setoran & kas, laporan
- **admin** – mengelola anggota, barang, harga
