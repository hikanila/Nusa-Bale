-- =====================================================================
-- NUSA BALE v2 – MENETAPKAN ADMIN PERTAMA
-- 1. Buat akun dulu: Authentication › Users › Add user › Create new user
--    (isi email & kata sandi, centang "Auto Confirm User").
-- 2. Ganti email di bawah, lalu jalankan.
-- Setelah ada admin, anggota lain diatur dari menu "Anggota" di aplikasi.
-- =====================================================================

update public.profil_anggota
set peran = 'admin', aktif = true
where id = (select id from auth.users where email = 'GANTI_EMAIL_ADMIN@gmail.com');

-- Periksa hasilnya (harus muncul 1 baris dengan peran admin & aktif true)
select p.nama_lengkap, u.email, p.peran, p.aktif
from public.profil_anggota p
join auth.users u on u.id = p.id;
