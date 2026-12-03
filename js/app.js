// Nusa Bale – kerangka aplikasi: login, sesi, navigasi.
import { sb, konfigurasiValid, pesanGalat, adalahGalatJaringan, simpanCache, bacaCache } from './db.js';
import { h, kosongkan, toast, field } from './ui.js';
import { aturPemilik, sinkronkan, dengar, panelAntrean } from './antrean.js';
import { formKas } from './halaman/kas.js';

const $ = (id) => document.getElementById(id);

const HALAMAN = {
  beranda:    { judul: 'Beranda',            modul: './halaman/beranda.js' },
  sewa:       { judul: 'Transaksi Sewa',     modul: './halaman/sewa.js' },
  inventaris: { judul: 'Inventaris Barang',  modul: './halaman/inventaris.js' },
  setoran:    { judul: 'Setoran Petugas',    modul: './halaman/setoran.js' },
  kas:        { judul: 'Kas Masuk/Keluar',   modul: './halaman/kas.js' },
  laporan:    { judul: 'Laporan Keuangan',   modul: './halaman/laporan.js' },
  anggota:    { judul: 'Anggota',            modul: './halaman/anggota.js', peran: ['admin'] },
  profil:     { judul: 'Profil Saya',        modul: './halaman/profil.js' },
  menu:       { judul: 'Menu',               modul: null }
};

// Tautan undangan/reset dari email membawa type=invite|recovery.
let perluSandiBaru = /type=(invite|recovery)/.test(location.hash + location.search);

const ctx = { profil: null, ringkasanUlang: null };

// ---------------------------------------------------------------------
// Layar di luar aplikasi
// ---------------------------------------------------------------------
function layar(...isi) {
  $('navigasi').hidden = true;
  $('info-pengguna').hidden = !ctx.profil && !$('nama-pengguna').textContent;
  kosongkan($('isi'), h('div', { class: 'layar-tengah' }, ...isi));
}

function layarKonfigurasi() {
  layar(h('div', { class: 'info peringatan' },
    h('strong', null, '⚠️ Aplikasi belum terhubung ke Supabase'), h('br'),
    'Isi SUPABASE_URL dan SUPABASE_ANON_KEY di file config.js.'));
}

function layarLogin() {
  const pesan = h('div', { class: 'pesan', role: 'status' });
  const email = h('input', { type: 'email', autocomplete: 'username', required: true });
  const sandi = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const tombol = h('button', { type: 'submit', class: 'penuh' }, 'Masuk');

  const form = h('form', { class: 'kartu kotak-login' },
    h('h2', null, 'Masuk'),
    h('p', { class: 'teks-redup' }, 'Gunakan akun yang dibuat oleh admin Pokdarwis.'),
    field('Email', email),
    field('Kata sandi', sandi),
    tombol,
    h('button', {
      type: 'button', class: 'tautan',
      onclick: async () => {
        if (!email.value.trim()) { pesan.textContent = 'Isi email terlebih dahulu.'; pesan.className = 'pesan galat'; return; }
        const { error } = await sb.auth.resetPasswordForEmail(email.value.trim(), {
          redirectTo: location.origin + location.pathname
        });
        pesan.textContent = error ? pesanGalat(error) : 'Jika email terdaftar, tautan atur ulang kata sandi sudah dikirim.';
        pesan.className = 'pesan ' + (error ? 'galat' : 'sukses');
      }
    }, 'Lupa kata sandi?'),
    pesan);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    tombol.disabled = true;
    pesan.textContent = '';
    const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: sandi.value });
    tombol.disabled = false;
    if (error) { pesan.textContent = pesanGalat(error); pesan.className = 'pesan galat'; }
  });

  $('info-pengguna').hidden = true;
  layar(form);
}

function layarSandiBaru() {
  const pesan = h('div', { class: 'pesan', role: 'status' });
  const sandi = h('input', { type: 'password', autocomplete: 'new-password', minlength: 8, required: true });
  const form = h('form', { class: 'kartu kotak-login' },
    h('h2', null, 'Buat kata sandi'),
    h('p', { class: 'teks-redup' }, 'Minimal 8 karakter. Simpan baik-baik.'),
    field('Kata sandi baru', sandi),
    h('button', { type: 'submit', class: 'penuh' }, 'Simpan kata sandi'),
    pesan);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: sandi.value });
    if (error) { pesan.textContent = pesanGalat(error); pesan.className = 'pesan galat'; return; }
    perluSandiBaru = false;
    history.replaceState(null, '', location.pathname);
    toast('Kata sandi tersimpan.');
    const { data } = await sb.auth.getSession();
    tanganiSesi(data.session);
  });
  layar(form);
}

function layarNonaktif() {
  layar(h('div', { class: 'info peringatan' },
    h('strong', null, '⏳ Akun Anda belum diaktifkan'), h('br'),
    'Hubungi admin Pokdarwis Nusa Bale untuk mengaktifkan akun dan menetapkan peran.'));
}

// ---------------------------------------------------------------------
// Sesi
// ---------------------------------------------------------------------
async function tanganiSesi(session) {
  if (!session) {
    // Offline dan sesi belum bisa diperbarui: pakai profil terakhir agar tetap bisa mencatat.
    const cache = bacaCache('profil');
    if (!navigator.onLine && cache?.data?.aktif) {
      masukAplikasi(cache.data, true);
      return;
    }
    ctx.profil = null;
    aturPemilik(null);
    $('nama-pengguna').textContent = '';
    layarLogin();
    return;
  }
  if (perluSandiBaru) { layarSandiBaru(); return; }

  const { data, error } = await sb.from('profil_anggota')
    .select('id, nama_lengkap, peran, aktif')
    .eq('id', session.user.id)
    .maybeSingle();

  if (error) {
    const cache = bacaCache('profil');
    if (adalahGalatJaringan(error) && cache?.data?.id === session.user.id && cache.data.aktif) {
      masukAplikasi(cache.data, true);
      return;
    }
    layar(h('div', { class: 'info peringatan' }, 'Gagal memuat profil: ' + pesanGalat(error),
      h('div', { class: 'baris-tombol' }, h('button', { onclick: () => tanganiSesi(session) }, 'Coba lagi'))));
    return;
  }

  if (data) simpanCache('profil', data);
  if (!data || !data.aktif) {
    ctx.profil = data;
    $('nama-pengguna').textContent = data?.nama_lengkap || session.user.email;
    $('peran-pengguna').textContent = 'nonaktif';
    $('info-pengguna').hidden = false;
    layarNonaktif();
    return;
  }
  masukAplikasi(data, false);
}

function masukAplikasi(profil, dariCache) {
  ctx.profil = profil;
  ctx.dariCache = dariCache;
  $('nama-pengguna').textContent = profil.nama_lengkap;
  $('peran-pengguna').textContent = profil.peran;
  $('info-pengguna').hidden = false;
  aturPemilik(profil.id);
  susunNavigasi();
  rute();
  if (!dariCache) sinkronkan({ diam: true });
}

// ---------------------------------------------------------------------
// Navigasi
// ---------------------------------------------------------------------
const NAV = [
  ['beranda', '🏠', 'Beranda'],
  ['sewa', '📝', 'Sewa'],
  ['setoran', '💵', 'Setoran'],
  ['kas', '🏦', 'Kas'],
  ['menu', '☰', 'Menu']
];

function susunNavigasi() {
  kosongkan($('navigasi'), ...NAV.map(([id, ikon, label]) =>
    h('a', { href: '#' + id, dataset: { nav: id } }, h('span', { class: 'ikon' }, ikon), h('span', null, label))));
  $('navigasi').hidden = false;
}

function bolehAkses(nama) {
  const def = HALAMAN[nama];
  return def && (!def.peran || def.peran.includes(ctx.profil.peran));
}

function halamanMenu(el) {
  const item = [
    ['sewa', '📝', 'Transaksi Sewa', 'Catat sewa, pembayaran, pengembalian'],
    ['inventaris', '🤿', 'Inventaris Barang', 'Barang, stok, kondisi, dan tarif'],
    ['setoran', '💵', 'Setoran Petugas', 'Setor uang & verifikasi bendahara'],
    ['kas', '🏦', 'Kas Masuk/Keluar', 'Pemasukan dan pengeluaran organisasi'],
    ['laporan', '📊', 'Laporan Keuangan', 'Harian, bulanan, tahunan + Excel/PDF'],
    ['anggota', '👥', 'Anggota', 'Peran dan status akun'],
    ['profil', '👤', 'Profil Saya', 'Nama, kata sandi, keluar']
  ].filter(([id]) => bolehAkses(id));

  kosongkan(el, h('nav', { class: 'menu-grid' }, ...item.map(([id, ikon, judul, ket]) =>
    h('a', { href: '#' + id },
      h('span', { class: 'ikon-menu' }, ikon),
      h('span', null, h('strong', null, judul), h('small', null, ket))))));
}

let ruteAktif = 0;
async function rute() {
  if (!ctx.profil?.aktif) return;
  const nomor = ++ruteAktif;
  document.querySelectorAll('.modal-lapis').forEach((m) => m.remove());
  document.body.classList.remove('modal-terbuka');

  let [nama, ...param] = location.hash.replace(/^#/, '').split('/');
  if (!nama || nama.includes('=')) nama = 'beranda';
  if (!bolehAkses(nama)) nama = 'beranda';

  document.querySelectorAll('[data-nav]').forEach((a) => {
    const aktif = a.dataset.nav === nama ||
      (a.dataset.nav === 'menu' && ['inventaris', 'laporan', 'anggota', 'profil', 'menu'].includes(nama));
    a.classList.toggle('aktif', aktif);
  });

  const def = HALAMAN[nama];
  document.title = `${def.judul} | Nusa Bale`;
  const el = $('isi');
  kosongkan(el, h('div', { class: 'kosong' }, 'Memuat…'));
  window.scrollTo(0, 0);

  if (!def.modul) { halamanMenu(el); return; }

  try {
    const mod = await import(def.modul);
    if (nomor !== ruteAktif) return;
    kosongkan(el);
    await mod.render(el, ctx, param);
  } catch (e) {
    if (nomor !== ruteAktif) return;
    if (e.jaringan) { halamanLuring(el); return; }
    kosongkan(el, h('div', { class: 'info peringatan' },
      h('strong', null, 'Gagal memuat halaman'), h('br'), e.message || String(e),
      h('div', { class: 'baris-tombol' }, h('button', { onclick: rute }, 'Coba lagi'))));
  }
}

function halamanLuring(el) {
  kosongkan(el,
    h('div', { class: 'info peringatan' },
      h('strong', null, '📡 Tidak ada sinyal'), h('br'),
      'Halaman ini butuh internet. Anda tetap bisa mencatat sewa dan kas; data disimpan di HP lalu dikirim otomatis saat sinyal kembali.'),
    h('div', { class: 'baris-tombol kiri', style: 'margin:0 0 18px' },
      h('a', { class: 'tombol', href: '#sewa/baru' }, '＋ Sewa baru'),
      h('button', {
        type: 'button', class: 'sekunder',
        onclick: () => formKas(ctx.profil, () => {})
      }, '＋ Catat kas'),
      h('button', { type: 'button', class: 'garis', onclick: rute }, 'Muat ulang')),
    panelAntrean());
}

ctx.muatUlang = rute;
ctx.keluar = async () => {
  try { localStorage.removeItem('nusabale_cache_profil'); } catch { /* abaikan */ }
  await sb.auth.signOut();
  location.hash = '';
};

// ---------------------------------------------------------------------
// Status koneksi
// ---------------------------------------------------------------------
function perbaruiKoneksi() {
  $('luring').hidden = navigator.onLine;
}

window.addEventListener('online', async () => {
  perbaruiKoneksi();
  toast('Koneksi kembali tersedia.');
  if (!sb) return;
  if (ctx.dariCache) {
    // Perbarui sesi & profil dari server
    const { data } = await sb.auth.getSession();
    if (data.session) await tanganiSesi(data.session);
  }
  await sinkronkan();
  if (ctx.profil?.aktif) rute();
});
window.addEventListener('offline', perbaruiKoneksi);

setInterval(() => { if (ctx.profil?.aktif) sinkronkan({ diam: true }); }, 60000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ctx.profil?.aktif) sinkronkan({ diam: true });
});

dengar((daftar) => {
  const el = $('pita-antrean');
  el.hidden = daftar.length === 0;
  const gagal = daftar.filter((x) => x.status === 'gagal').length;
  el.textContent = gagal
    ? `⚠️ ${gagal} transaksi offline ditolak server – periksa di Beranda`
    : `⏳ ${daftar.length} transaksi belum terkirim – akan dikirim saat ada sinyal`;
  el.classList.toggle('gagal', gagal > 0);
});

// ---------------------------------------------------------------------
// Mulai
// ---------------------------------------------------------------------
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

perbaruiKoneksi();
$('tombol-keluar').addEventListener('click', () => ctx.keluar());

if (!konfigurasiValid) {
  layarKonfigurasi();
} else {
  window.addEventListener('hashchange', rute);
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') perluSandiBaru = true;
    if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') return;
    setTimeout(() => tanganiSesi(session), 0);
  });
}
