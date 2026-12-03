// Alat bantu tampilan: elemen, format, toast, modal.
// Semua teks dari database dimasukkan sebagai textContent (aman dari XSS).

export const TZ = 'Asia/Makassar';

/** Buat elemen: h('div', {class: 'x', onclick: fn}, 'teks', anak, ...) */
export function h(tag, attrs, ...anak) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'required') el[k] = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  tambah(el, anak);
  return el;
}

function tambah(el, anak) {
  for (const a of anak) {
    if (a == null || a === false) continue;
    if (Array.isArray(a)) tambah(el, a);
    else el.append(a instanceof Node ? a : document.createTextNode(String(a)));
  }
}

export function kosongkan(el, ...anak) {
  el.replaceChildren();
  tambah(el, anak);
}

// ---------- Format ----------
const fmtRp = new Intl.NumberFormat('id-ID');
export const rupiah = (n) => 'Rp' + fmtRp.format(Math.round(Number(n) || 0));
export const angka = (n) => fmtRp.format(Number(n) || 0);

export function tanggal(d, opsi = {}) {
  if (!d) return '–';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', ...opsi
  }).format(new Date(d));
}

export function waktu(d) {
  if (!d) return '–';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  }).format(new Date(d));
}

/** Tanggal hari ini (WITA) dalam format YYYY-MM-DD */
export function hariIni() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

/** Nilai untuk <input type="datetime-local"> dari Date (waktu perangkat) */
export function nilaiDatetimeLocal(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const x = [...b].map((v) => v.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

export const SATUAN = { jam: 'jam', hari: 'hari', sesi: 'sesi', unit: 'unit' };
export const METODE = { tunai: 'Tunai', transfer: 'Transfer', qris: 'QRIS', lainnya: 'Lainnya' };

export function lencana(teks, jenis = '') {
  return h('span', { class: 'lencana ' + jenis }, teks);
}

export function lencanaStatusBayar(s) {
  const peta = { lunas: ['Lunas', 'hijau'], sebagian: ['Sebagian', 'kuning'], belum: ['Belum bayar', 'merah'], batal: ['Batal', 'abu'] };
  const [t, j] = peta[s] || [s, ''];
  return lencana(t, j);
}

export function lencanaVerifikasi(s) {
  const peta = { menunggu: ['Menunggu', 'kuning'], terverifikasi: ['Terverifikasi', 'hijau'], ditolak: ['Ditolak', 'merah'], belum: ['Belum disetor', 'abu'] };
  const [t, j] = peta[s] || [s, ''];
  return lencana(t, j);
}

// ---------- Toast ----------
let toastTimer;
export function toast(teks, galat = false) {
  const t = document.getElementById('toast');
  t.textContent = teks;
  t.className = galat ? 'galat' : '';
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, galat ? 6000 : 3500);
}

// ---------- Modal ----------
/** Tampilkan modal. isi: elemen. Mengembalikan fungsi tutup(). */
export function modal(judul, isi, saatTutup) {
  const lapis = h('div', { class: 'modal-lapis', role: 'dialog', 'aria-modal': 'true' });
  let tertutup = false;
  const tutup = () => {
    if (tertutup) return;
    tertutup = true;
    lapis.remove();
    if (!document.querySelector('.modal-lapis')) document.body.classList.remove('modal-terbuka');
    if (saatTutup) saatTutup();
  };
  const kotak = h('div', { class: 'modal' },
    h('div', { class: 'modal-kepala' },
      h('h3', null, judul),
      h('button', { type: 'button', class: 'tombol-ikon', 'aria-label': 'Tutup', onclick: tutup }, '✕')),
    isi);
  lapis.append(kotak);
  lapis.addEventListener('click', (e) => { if (e.target === lapis) tutup(); });
  document.body.append(lapis);
  document.body.classList.add('modal-terbuka');
  const pertama = kotak.querySelector('input, select, textarea');
  if (pertama) setTimeout(() => pertama.focus(), 50);
  return tutup;
}

export function konfirmasi(judul, pesan, labelYa = 'Ya, lanjutkan', bahaya = false) {
  return new Promise((selesai) => {
    let jawab = false;
    const tutup = modal(judul, h('div', null,
      h('p', { class: 'teks-redup' }, pesan),
      h('div', { class: 'baris-tombol' },
        h('button', { type: 'button', class: 'sekunder', onclick: () => tutup() }, 'Batal'),
        h('button', { type: 'button', class: bahaya ? 'bahaya' : '', onclick: () => { jawab = true; tutup(); } }, labelYa))),
      () => selesai(jawab));
  });
}

/** Jalankan fn dengan tombol dinonaktifkan; tampilkan galat sebagai toast. */
export async function proses(tombol, fn) {
  const teks = tombol?.textContent;
  if (tombol) { tombol.disabled = true; tombol.textContent = 'Memproses…'; }
  try {
    return await fn();
  } catch (e) {
    toast(e.message || String(e), true);
    throw e;
  } finally {
    if (tombol) { tombol.disabled = false; tombol.textContent = teks; }
  }
}

export function kosong(pesan) {
  return h('div', { class: 'kosong' }, pesan);
}

export function memuat() {
  return h('div', { class: 'kosong' }, 'Memuat…');
}

/** Field formulir berlabel */
export function field(label, input, bantuan) {
  return h('label', { class: 'field' },
    h('span', null, label), input, bantuan ? h('small', null, bantuan) : null);
}
