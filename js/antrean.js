// Antrean offline: transaksi yang gagal terkirim karena tidak ada sinyal
// disimpan di HP lalu dikirim otomatis saat sinyal kembali.
// Aman dikirim ulang karena setiap transaksi punya ID tetap (fungsi database idempoten).
import { sb, pesanGalat, adalahGalatJaringan } from './db.js';
import { h, kosongkan, rupiah, waktu, toast, konfirmasi } from './ui.js';

const KUNCI = 'nusabale_antrean_v1';
const pendengar = new Set();
let pemilikAktif = null;

function baca() {
  try { return JSON.parse(localStorage.getItem(KUNCI)) || []; } catch { return []; }
}

function tulis(a) {
  try { localStorage.setItem(KUNCI, JSON.stringify(a)); } catch { /* penyimpanan penuh */ }
  pendengar.forEach((fn) => fn(milikSaya()));
}

/** Hanya antrean milik pengguna yang sedang login (HP bisa dipakai bergantian). */
export function milikSaya() {
  return baca().filter((x) => x.pemilik === pemilikAktif);
}

export function aturPemilik(id) {
  pemilikAktif = id;
  pendengar.forEach((fn) => fn(milikSaya()));
}

export function dengar(fn) {
  pendengar.add(fn);
  fn(milikSaya());
  return () => pendengar.delete(fn);
}

function tambah(item) {
  const a = baca();
  if (!a.some((x) => x.id === item.id)) {
    a.push({ ...item, pemilik: pemilikAktif, dibuat: new Date().toISOString(), status: 'menunggu' });
    tulis(a);
  }
}

function hapus(id) {
  tulis(baca().filter((x) => x.id !== id));
}

/**
 * Kirim ke server; bila gagal karena jaringan, simpan di antrean.
 * Mengembalikan 'terkirim' atau 'antre'. Galat lain dilempar.
 */
export async function kirimAtauAntre(fungsi, args, info) {
  if (navigator.onLine) {
    const { error } = await sb.rpc(fungsi, args);
    if (!error) return 'terkirim';
    if (!adalahGalatJaringan(error)) throw new Error(pesanGalat(error));
  }
  tambah({ id: args.p_id, fungsi, args, ...info });
  return 'antre';
}

let berjalan = false;

/** Kirim semua antrean milik pengguna ini secara berurutan. */
export async function sinkronkan({ diam = false } = {}) {
  if (berjalan || !navigator.onLine || !pemilikAktif) return 0;
  const daftar = milikSaya().filter((x) => x.status === 'menunggu');
  if (!daftar.length) return 0;
  const { data: sesi } = await sb.auth.getSession();
  if (sesi.session?.user?.id !== pemilikAktif) return 0; // tunggu login/sesi diperbarui

  berjalan = true;
  let berhasil = 0;
  let gagal = 0;
  try {
    for (const item of daftar) {
      const { error } = await sb.rpc(item.fungsi, item.args);
      if (!error) { hapus(item.id); berhasil++; continue; }
      if (adalahGalatJaringan(error)) break; // sinyal hilang lagi; coba nanti
      if (/JWT|permission denied|belum login|belum aktif/i.test(error.message || '')) break; // masalah sesi, bukan data
      const a = baca();
      const x = a.find((y) => y.id === item.id);
      if (x) { x.status = 'gagal'; x.pesan = pesanGalat(error); }
      tulis(a);
      gagal++;
    }
  } finally {
    berjalan = false;
  }

  if (!diam || berhasil || gagal) {
    if (berhasil) toast(`${berhasil} transaksi offline berhasil dikirim.`);
    if (gagal) toast(`${gagal} transaksi offline ditolak server. Periksa daftar antrean.`, true);
  }
  return berhasil;
}

export function cobaLagi(id) {
  const a = baca();
  const x = a.find((y) => y.id === id);
  if (x) { x.status = 'menunggu'; delete x.pesan; }
  tulis(a);
  return sinkronkan();
}

/** Panel daftar antrean (dipakai di beranda, sewa, kas). */
export function panelAntrean() {
  const el = h('div');
  const gambar = (daftar) => {
    if (!daftar.length) { kosongkan(el); return; }
    kosongkan(el, h('section', { class: 'bagian', style: 'margin-top:0;margin-bottom:18px' },
      h('div', { class: 'baris-judul', style: 'margin-bottom:8px' },
        h('h3', null, `⏳ Belum terkirim (${daftar.length})`),
        navigator.onLine && daftar.some((x) => x.status === 'menunggu') ? h('button', { type: 'button', class: 'kecil sekunder', onclick: () => sinkronkan() }, 'Kirim sekarang') : null),
      h('div', { class: 'daftar' }, daftar.map((x) => h('div', { class: 'item', style: 'border-style:dashed' },
        h('div', { class: 'item-atas' },
          h('div', null,
            h('div', { class: 'item-judul' }, x.judul),
            h('div', { class: 'item-ket' }, `${x.jenis} · disimpan ${waktu(x.dibuat)}`)),
          x.jumlah != null ? h('div', { class: 'item-nilai' }, rupiah(x.jumlah)) : null),
        x.status === 'gagal'
          ? h('div', null,
            h('div', { class: 'item-ket merah', style: 'margin-top:6px' }, '✗ ' + x.pesan),
            h('div', { class: 'baris-tombol kiri', style: 'margin-top:8px' },
              h('button', { type: 'button', class: 'kecil sekunder', onclick: () => cobaLagi(x.id) }, 'Coba lagi'),
              h('button', {
                type: 'button', class: 'kecil garis', style: 'color:var(--merah)',
                onclick: async () => {
                  if (await konfirmasi('Hapus dari antrean?', `"${x.judul}" tidak akan dikirim ke server. Catat ulang bila perlu.`, 'Hapus', true)) hapus(x.id);
                }
              }, 'Hapus')))
          : h('div', { class: 'item-lencana' }, h('span', { class: 'lencana kuning' }, navigator.onLine ? 'Mengirim…' : 'Menunggu sinyal')))))));
  };
  const lepas = dengar(gambar);
  // Lepas pendengar saat panel dibuang dari halaman
  const amati = new MutationObserver(() => { if (!el.isConnected) { lepas(); amati.disconnect(); } });
  setTimeout(() => amati.observe(document.getElementById('isi'), { childList: true }), 0);
  return el;
}
