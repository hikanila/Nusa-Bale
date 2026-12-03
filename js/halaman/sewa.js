import { sb, rpc, ambil, simpanCache, bacaCache } from '../db.js';
import { kirimAtauAntre, panelAntrean } from '../antrean.js';
import {
  h, kosongkan, rupiah, waktu, uuid, nilaiDatetimeLocal, modal, toast, proses, field,
  lencana, lencanaStatusBayar, lencanaVerifikasi, kosong, memuat, METODE
} from '../ui.js';

export async function render(el, ctx, param) {
  if (param[0] === 'baru') return formBaru(el, ctx);
  if (param[0]) return detail(el, ctx, param[0]);
  return daftar(el, ctx);
}

// =====================================================================
// DAFTAR
// =====================================================================
const TAB = [
  ['berlangsung', 'Berlangsung'],
  ['belum_lunas', 'Belum lunas'],
  ['selesai', 'Selesai'],
  ['semua', 'Semua']
];
let tabAktif = 'berlangsung';

async function daftar(el) {
  const wadah = h('div');
  const cari = h('input', { type: 'search', placeholder: 'Cari nama penyewa atau kode…', class: 'cari' });
  const tab = h('div', { class: 'tab' });
  let data = [];

  const gambar = () => {
    const q = cari.value.trim().toLowerCase();
    const tampil = q ? data.filter((s) => (s.nama_penyewa + ' ' + s.kode).toLowerCase().includes(q)) : data;
    kosongkan(wadah, tampil.length
      ? h('div', { class: 'daftar' }, tampil.map(itemSewa))
      : kosong(q ? 'Tidak ditemukan.' : 'Belum ada transaksi.'));
  };

  const muat = async () => {
    kosongkan(tab, ...TAB.map(([id, label]) => h('button', {
      type: 'button', class: id === tabAktif ? 'aktif' : '',
      onclick: () => { tabAktif = id; muat(); }
    }, label)));
    kosongkan(wadah, memuat());

    let q = sb.from('v_sewa')
      .select('id, kode, nama_penyewa, waktu_mulai, estimasi_kembali, status, total, sisa, status_bayar, terlambat, nama_petugas')
      .order('waktu_mulai', { ascending: false })
      .limit(300);
    if (tabAktif === 'berlangsung') q = q.eq('status', 'berlangsung');
    if (tabAktif === 'selesai') q = q.eq('status', 'selesai');
    if (tabAktif === 'belum_lunas') q = q.neq('status', 'batal').gt('sisa', 0);
    data = await ambil(q);
    gambar();
  };

  cari.addEventListener('input', gambar);

  kosongkan(el,
    h('div', { class: 'baris-judul' },
      h('h2', { class: 'judul' }, 'Transaksi Sewa'),
      h('a', { href: '#sewa/baru', class: 'tombol' }, '＋ Sewa baru')),
    panelAntrean(),
    tab, cari, wadah);

  await muat();
}

function itemSewa(s) {
  return h('a', { class: 'item', href: '#sewa/' + s.id },
    h('div', { class: 'item-atas' },
      h('div', null,
        h('div', { class: 'item-judul' }, s.nama_penyewa),
        h('div', { class: 'item-ket' }, `${s.kode} · ${waktu(s.waktu_mulai)} · ${s.nama_petugas}`)),
      h('div', null,
        h('div', { class: 'item-nilai' }, rupiah(s.total)),
        Number(s.sisa) > 0 ? h('div', { class: 'item-ket kanan merah' }, 'sisa ' + rupiah(s.sisa)) : null)),
    h('div', { class: 'item-lencana' },
      lencanaStatus(s.status),
      s.status !== 'batal' ? lencanaStatusBayar(s.status_bayar) : null,
      s.terlambat ? lencana('Terlambat', 'merah') : null));
}

function lencanaStatus(s) {
  const peta = { berlangsung: ['Berlangsung', 'biru'], selesai: ['Selesai', 'hijau'], batal: ['Batal', 'abu'] };
  const [t, j] = peta[s] || [s, ''];
  return lencana(t, j);
}

// =====================================================================
// FORMULIR SEWA BARU
// =====================================================================
function hitungDurasi(satuan, mulai, kembali) {
  const ms = kembali - mulai;
  if (!(ms > 0)) return 1;
  if (satuan === 'jam') return Math.max(1, Math.ceil(ms / 3600000));
  if (satuan === 'hari') return Math.max(1, Math.ceil(ms / 86400000));
  return 1;
}

async function formBaru(el, ctx) {
  let barang;
  let dariCache = null;
  try {
    barang = await ambil(sb.from('v_stok_barang')
      .select('id, nama, kategori, satuan, harga_sewa, tersedia')
      .eq('aktif', true).order('kategori').order('nama'));
    simpanCache('barang', barang);
  } catch (e) {
    const c = bacaCache('barang');
    if (!e.jaringan || !c) throw e;
    barang = c.data;
    dariCache = c.waktu;
  }

  if (!barang.length) {
    kosongkan(el, h('a', { class: 'tombol sekunder kecil', href: '#sewa' }, '← Kembali'),
      h('div', { class: 'info peringatan' }, 'Belum ada barang aktif. ',
        ctx.profil.peran === 'admin' ? h('a', { href: '#inventaris' }, 'Tambahkan barang dulu.') : 'Minta admin menambahkan barang.'));
    return;
  }

  // ID dibuat sekali; bila simpan gagal lalu dicoba lagi, ID tetap sama → tidak dobel.
  const idTransaksi = uuid();
  const idBayar = uuid();
  const peta = Object.fromEntries(barang.map((b) => [b.id, b]));

  const sekarang = new Date();
  const nama = h('input', { required: true, minlength: 2, maxlength: 80, autocomplete: 'off' });
  const telepon = h('input', { type: 'tel', inputmode: 'tel', maxlength: 20, placeholder: 'Opsional' });
  const mulai = h('input', { type: 'datetime-local', required: true, value: nilaiDatetimeLocal(sekarang) });
  const kembali = h('input', { type: 'datetime-local', required: true, value: nilaiDatetimeLocal(new Date(sekarang.getTime() + 2 * 3600000)) });
  const catatan = h('textarea', { maxlength: 500, placeholder: 'Opsional' });
  const daftarItem = h('div');
  const totalEl = h('span', null, 'Rp0');
  const bayar = h('input', { type: 'number', inputmode: 'numeric', min: 0, step: 1, value: 0 });
  const metode = h('select', null, Object.entries(METODE).map(([v, t]) => h('option', { value: v }, t)));
  const tombolSimpan = h('button', { type: 'submit', class: 'penuh' }, 'Simpan transaksi');

  const baris = [];

  const hitungTotal = () => {
    let total = 0;
    for (const b of baris) total += b.subtotal();
    totalEl.textContent = rupiah(total);
    return total;
  };

  const tambahBaris = () => {
    const pilih = h('select', { required: true },
      h('option', { value: '' }, '— Pilih barang —'),
      barang.map((b) => h('option', { value: b.id, disabled: b.tersedia <= 0 },
        `${b.nama} · ${rupiah(b.harga_sewa)}/${b.satuan} · sisa ${b.tersedia}`)));
    const jumlah = h('input', { type: 'number', inputmode: 'numeric', min: 1, step: 1, value: 1, required: true });
    const durasi = h('input', { type: 'number', inputmode: 'decimal', min: 0.5, step: 0.5, value: 1, required: true });
    const labelDurasi = h('span', null, 'Durasi');
    const sub = h('div', { class: 'subtotal' }, 'Rp0');
    let durasiManual = false;

    const obj = {
      pilih, jumlah, durasi,
      barang: () => peta[pilih.value],
      subtotal: () => {
        const b = peta[pilih.value];
        if (!b) return 0;
        return Math.round(b.harga_sewa * (Number(jumlah.value) || 0) * (b.satuan === 'unit' ? 1 : (Number(durasi.value) || 0)));
      },
      perbarui: () => {
        const b = peta[pilih.value];
        if (b) {
          labelDurasi.textContent = b.satuan === 'unit' ? 'Durasi (–)' : `Durasi (${b.satuan})`;
          durasi.disabled = b.satuan === 'unit';
          jumlah.max = b.tersedia;
          if (!durasiManual) {
            durasi.value = hitungDurasi(b.satuan, new Date(mulai.value), new Date(kembali.value));
          }
        }
        sub.textContent = rupiah(obj.subtotal());
        hitungTotal();
      }
    };

    pilih.addEventListener('change', () => { durasiManual = false; obj.perbarui(); });
    jumlah.addEventListener('input', obj.perbarui);
    durasi.addEventListener('input', () => { durasiManual = true; obj.perbarui(); });

    const kotak = h('div', { class: 'item-sewa' },
      h('div', { class: 'item-sewa-atas' },
        h('strong', { class: 'kecil' }, 'Barang'),
        h('button', {
          type: 'button', class: 'tombol-ikon', 'aria-label': 'Hapus barang',
          onclick: () => {
            if (baris.length === 1) { toast('Minimal satu barang.', true); return; }
            baris.splice(baris.indexOf(obj), 1); kotak.remove(); hitungTotal();
          }
        }, '🗑')),
      pilih,
      h('div', { class: 'tiga-kolom' },
        field('Jumlah', jumlah),
        h('label', { class: 'field' }, labelDurasi, durasi),
        sub));

    baris.push(obj);
    daftarItem.append(kotak);
  };

  const ubahWaktu = () => baris.forEach((b) => b.perbarui());
  mulai.addEventListener('change', ubahWaktu);
  kembali.addEventListener('change', ubahWaktu);

  tambahBaris();

  const form = h('form', { class: 'kartu' },
    h('h3', null, 'Penyewa'),
    field('Nama ketua rombongan', nama),
    field('Nomor telepon/WA', telepon),
    h('div', { class: 'dua-kolom waktu' },
      field('Mulai', mulai),
      field('Estimasi kembali', kembali)),

    h('h3', { style: 'margin-top:20px' }, 'Barang disewa'),
    daftarItem,
    h('button', { type: 'button', class: 'sekunder kecil', style: 'margin-top:10px', onclick: tambahBaris }, '＋ Tambah barang'),
    h('div', { class: 'total-besar' }, h('span', null, 'Total'), totalEl),

    h('h3', { style: 'margin-top:20px' }, 'Pembayaran sekarang'),
    h('div', { class: 'dua-kolom' },
      field('Jumlah dibayar', bayar),
      field('Metode', metode)),
    h('div', { class: 'pilihan-cepat' },
      h('button', { type: 'button', class: 'garis kecil', onclick: () => { bayar.value = hitungTotal(); } }, 'Lunas'),
      h('button', { type: 'button', class: 'garis kecil', onclick: () => { bayar.value = 0; } }, 'Belum bayar')),

    field('Catatan', catatan),
    tombolSimpan);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tMulai = new Date(mulai.value);
    const tKembali = new Date(kembali.value);
    if (!(tKembali > tMulai)) { toast('Estimasi kembali harus setelah waktu mulai.', true); return; }
    if (baris.some((b) => !b.barang())) { toast('Pilih barang pada setiap baris.', true); return; }
    const ids = baris.map((b) => b.pilih.value);
    if (new Set(ids).size !== ids.length) { toast('Barang yang sama dipilih dua kali. Gabungkan jumlahnya.', true); return; }
    for (const b of baris) {
      if (Number(b.jumlah.value) > b.barang().tersedia) {
        toast(`Stok ${b.barang().nama} hanya tersisa ${b.barang().tersedia}.`, true); return;
      }
    }
    const total = hitungTotal();
    const dibayar = Math.round(Number(bayar.value) || 0);
    if (dibayar > total) { toast('Pembayaran melebihi total.', true); return; }

    await proses(tombolSimpan, async () => {
      const hasil = await kirimAtauAntre('buat_sewa', {
        p_id: idTransaksi,
        p_nama_penyewa: nama.value.trim(),
        p_telepon: telepon.value.trim() || null,
        p_waktu_mulai: tMulai.toISOString(),
        p_estimasi_kembali: tKembali.toISOString(),
        p_rincian: baris.map((b) => ({
          barang_id: b.pilih.value,
          jumlah: Number(b.jumlah.value),
          durasi: Number(b.durasi.value) || 1
        })),
        p_catatan: catatan.value.trim() || null,
        p_bayar_id: idBayar,
        p_bayar_jumlah: dibayar,
        p_bayar_metode: metode.value
      }, { jenis: 'Sewa baru', judul: nama.value.trim(), jumlah: total });
      if (hasil === 'antre') {
        toast('Tidak ada sinyal. Transaksi disimpan di HP dan akan dikirim otomatis.');
        location.hash = '#sewa';
      } else {
        toast('Transaksi tersimpan.');
        location.hash = '#sewa/' + idTransaksi;
      }
    }).catch(() => {});
  });

  kosongkan(el,
    h('a', { class: 'tombol sekunder kecil', href: '#sewa', style: 'margin-bottom:12px' }, '← Batal'),
    h('h2', { class: 'judul', style: 'margin-bottom:12px' }, 'Sewa Baru'),
    dariCache ? h('div', { class: 'info peringatan kecil' },
      `📡 Offline. Data stok dari ${waktu(dariCache)} dan bisa berbeda dengan kondisi sekarang. `,
      'Stok diperiksa ulang saat transaksi dikirim; bila tidak cukup, transaksi ditandai ditolak.') : null,
    form);
}

// =====================================================================
// DETAIL
// =====================================================================
async function detail(el, ctx, id) {
  const [s, rincian, bayar] = await Promise.all([
    ambil(sb.from('v_sewa').select('*').eq('id', id).maybeSingle()),
    ambil(sb.from('rincian_sewa').select('*').eq('transaksi_id', id).order('nama_barang')),
    ambil(sb.from('v_pembayaran').select('*').eq('transaksi_id', id).order('waktu'))
  ]);

  if (!s) {
    kosongkan(el, h('a', { class: 'tombol sekunder kecil', href: '#sewa' }, '← Kembali'), kosong('Transaksi tidak ditemukan.'));
    return;
  }

  const { profil } = ctx;
  const pengurus = ['bendahara', 'admin'].includes(profil.peran);
  const bolehBatal = s.status === 'berlangsung' && bayar.length === 0 && (pengurus || s.petugas_id === profil.id);
  const segarkan = () => detail(el, ctx, id);

  const info = (k, v) => h('div', { class: 'baris-info' }, h('span', null, k), h('span', null, v));

  const tabelRincian = h('div', { class: 'tabel-wadah' }, h('table', null,
    h('thead', null, h('tr', null,
      h('th', null, 'Barang'), h('th', { class: 'angka' }, 'Jml'), h('th', { class: 'angka' }, 'Durasi'),
      h('th', { class: 'angka' }, 'Harga'), h('th', { class: 'angka' }, 'Subtotal'))),
    h('tbody', null, rincian.map((r) => [
      h('tr', null,
        h('td', null, r.nama_barang),
        h('td', { class: 'angka' }, r.jumlah),
        h('td', { class: 'angka' }, r.satuan === 'unit' ? '–' : `${Number(r.durasi)} ${r.satuan}`),
        h('td', { class: 'angka' }, rupiah(r.harga_satuan)),
        h('td', { class: 'angka' }, rupiah(r.subtotal))),
      r.jumlah_baik != null ? h('tr', null, h('td', { colspan: 5, class: 'kecil teks-redup' },
        `Kembali: ${r.jumlah_baik} baik` +
        (r.jumlah_rusak ? `, ${r.jumlah_rusak} rusak` : '') +
        (r.jumlah_hilang ? `, ${r.jumlah_hilang} hilang` : ''))) : null
    ]))));

  const daftarBayar = bayar.length
    ? h('div', { class: 'daftar' }, bayar.map((p) => h('div', { class: 'item' },
      h('div', { class: 'item-atas' },
        h('div', null,
          h('div', { class: 'item-judul' }, `${METODE[p.metode]} · ${p.nama_penerima}`),
          h('div', { class: 'item-ket' }, waktu(p.waktu) + (p.catatan ? ' · ' + p.catatan : ''))),
        h('div', { class: 'item-nilai' }, rupiah(p.jumlah))),
      h('div', { class: 'item-lencana' }, lencanaVerifikasi(p.status_setoran)))))
    : kosong('Belum ada pembayaran.');

  const aksi = [];
  if (s.status !== 'batal' && Number(s.sisa) > 0) {
    aksi.push(h('button', { type: 'button', onclick: () => modalBayar(s, segarkan) }, '💵 Terima pembayaran'));
  }
  if (s.status === 'berlangsung') {
    aksi.push(h('button', { type: 'button', class: 'sekunder', onclick: () => modalKembali(s, rincian, segarkan) }, '↩️ Barang kembali'));
  }
  if (s.telepon || s.status !== 'batal') {
    aksi.push(h('button', { type: 'button', class: 'garis', onclick: () => bagikan(s, rincian, bayar) }, s.telepon ? '📲 Kirim struk WA' : '📋 Salin struk'));
  }
  if (bolehBatal) {
    aksi.push(h('button', { type: 'button', class: 'garis', style: 'color:var(--merah)', onclick: () => modalBatal(s, segarkan) }, 'Batalkan'));
  }

  kosongkan(el,
    h('a', { class: 'tombol sekunder kecil', href: '#sewa', style: 'margin-bottom:12px' }, '← Daftar sewa'),
    h('div', { class: 'baris-judul' },
      h('div', null,
        h('h2', { class: 'judul' }, s.nama_penyewa),
        h('div', { class: 'teks-redup kecil' }, s.kode)),
      h('div', { class: 'item-lencana' },
        lencanaStatus(s.status),
        s.status !== 'batal' ? lencanaStatusBayar(s.status_bayar) : null,
        s.terlambat ? lencana('Terlambat', 'merah') : null)),

    aksi.length ? h('div', { class: 'baris-tombol kiri', style: 'margin:0 0 14px' }, aksi) : null,

    s.status === 'batal' ? h('div', { class: 'info bahaya' }, h('strong', null, 'Dibatalkan: '), s.alasan_batal) : null,

    h('div', { class: 'kartu' },
      info('Telepon', s.telepon ? h('a', { href: 'tel:' + s.telepon }, s.telepon) : '–'),
      info('Petugas', s.nama_petugas),
      info('Mulai', waktu(s.waktu_mulai)),
      info('Estimasi kembali', waktu(s.estimasi_kembali)),
      s.waktu_kembali ? info('Dikembalikan', waktu(s.waktu_kembali)) : null,
      s.catatan ? info('Catatan', s.catatan) : null),

    h('section', { class: 'bagian' },
      h('h3', null, 'Rincian barang'),
      h('div', { class: 'kartu' }, tabelRincian,
        h('div', { style: 'margin-top:10px' },
          info('Biaya sewa', rupiah(s.biaya_sewa)),
          Number(s.biaya_tambahan) > 0 ? info('Biaya tambahan', rupiah(s.biaya_tambahan)) : null,
          h('div', { class: 'baris-info total' }, h('span', null, 'Total'), h('span', null, rupiah(s.total))),
          info('Sudah dibayar', rupiah(s.dibayar)),
          h('div', { class: 'baris-info' + (Number(s.sisa) > 0 ? ' merah' : '') },
            h('span', null, 'Sisa'), h('span', null, rupiah(s.sisa)))))),

    h('section', { class: 'bagian' },
      h('h3', null, 'Pembayaran'),
      daftarBayar));
}

function modalBayar(s, selesai) {
  const idBayar = uuid();
  const jumlah = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: s.sisa, step: 1, value: s.sisa, required: true });
  const metode = h('select', null, Object.entries(METODE).map(([v, t]) => h('option', { value: v }, t)));
  const catatan = h('input', { maxlength: 200, placeholder: 'Opsional' });
  const tombol = h('button', { type: 'submit' }, 'Simpan pembayaran');

  const form = h('form', null,
    h('p', { class: 'teks-redup' }, `Sisa tagihan ${rupiah(s.sisa)}`),
    field('Jumlah', jumlah),
    field('Metode', metode),
    field('Catatan', catatan),
    h('div', { class: 'baris-tombol' }, tombol));

  const tutup = modal('Terima pembayaran', form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    await proses(tombol, async () => {
      await rpc('bayar_sewa', {
        p_id: idBayar, p_transaksi_id: s.id, p_jumlah: Math.round(Number(jumlah.value)),
        p_metode: metode.value, p_catatan: catatan.value.trim() || null
      });
      tutup();
      toast('Pembayaran tersimpan.');
      selesai();
    }).catch(() => {});
  });
}

function modalKembali(s, rincian, selesai) {
  const masukan = rincian.map((r) => {
    const baik = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: r.jumlah, value: r.jumlah });
    const rusak = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: r.jumlah, value: 0 });
    const hilang = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: r.jumlah, value: 0 });
    return { r, baik, rusak, hilang };
  });
  const biaya = h('input', { type: 'number', inputmode: 'numeric', min: 0, step: 1, value: 0 });
  const catatan = h('textarea', { maxlength: 500, placeholder: 'Mis. kondisi kerusakan, alasan denda' });
  const tombol = h('button', { type: 'submit' }, 'Simpan pengembalian');

  const jamTelat = s.terlambat ? Math.ceil((Date.now() - new Date(s.estimasi_kembali)) / 3600000) : 0;

  const form = h('form', null,
    jamTelat ? h('div', { class: 'info peringatan' }, `Terlambat sekitar ${jamTelat} jam dari estimasi.`) : null,
    masukan.map(({ r, baik, rusak, hilang }) => h('div', { class: 'item-sewa' },
      h('strong', null, `${r.nama_barang} (${r.jumlah})`),
      h('div', { class: 'tiga-kolom' },
        field('Baik', baik), field('Rusak', rusak), field('Hilang', hilang)))),
    field('Biaya tambahan (denda/kerusakan)', biaya, 'Ditambahkan ke total tagihan penyewa'),
    field('Catatan', catatan),
    h('div', { class: 'baris-tombol' }, tombol));

  const tutup = modal('Barang kembali', form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    for (const { r, baik, rusak, hilang } of masukan) {
      const n = Number(baik.value) + Number(rusak.value) + Number(hilang.value);
      if (n !== r.jumlah) { toast(`${r.nama_barang}: baik + rusak + hilang harus ${r.jumlah}.`, true); return; }
    }
    await proses(tombol, async () => {
      await rpc('kembalikan_sewa', {
        p_transaksi_id: s.id,
        p_rincian: masukan.map(({ r, baik, rusak, hilang }) => ({
          id: r.id, baik: Number(baik.value), rusak: Number(rusak.value), hilang: Number(hilang.value)
        })),
        p_biaya_tambahan: Math.round(Number(biaya.value) || 0),
        p_catatan: catatan.value.trim() || null
      });
      tutup();
      toast('Pengembalian tersimpan.');
      selesai();
    }).catch(() => {});
  });
}

function modalBatal(s, selesai) {
  const alasan = h('textarea', { required: true, minlength: 3, maxlength: 300 });
  const tombol = h('button', { type: 'submit', class: 'bahaya' }, 'Batalkan transaksi');
  const form = h('form', null,
    h('p', { class: 'teks-redup' }, 'Transaksi tetap tersimpan dengan status Batal dan barang kembali tersedia.'),
    field('Alasan pembatalan', alasan),
    h('div', { class: 'baris-tombol' }, tombol));
  const tutup = modal('Batalkan ' + s.kode, form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    await proses(tombol, async () => {
      await rpc('batalkan_sewa', { p_transaksi_id: s.id, p_alasan: alasan.value.trim() });
      tutup();
      toast('Transaksi dibatalkan.');
      selesai();
    }).catch(() => {});
  });
}

function bagikan(s, rincian, bayar) {
  const baris = [
    '*NUSA BALE – Pokdarwis Pulau Miang*',
    `Kode: ${s.kode}`,
    `Penyewa: ${s.nama_penyewa}`,
    `Mulai: ${waktu(s.waktu_mulai)}`,
    `Kembali: ${waktu(s.waktu_kembali || s.estimasi_kembali)}`,
    '',
    ...rincian.map((r) => `• ${r.nama_barang} ${r.jumlah}×` +
      (r.satuan === 'unit' ? '' : ` ${Number(r.durasi)} ${r.satuan}`) + ` = ${rupiah(r.subtotal)}`),
    Number(s.biaya_tambahan) > 0 ? `• Biaya tambahan = ${rupiah(s.biaya_tambahan)}` : null,
    '',
    `Total: ${rupiah(s.total)}`,
    `Dibayar: ${rupiah(s.dibayar)}`,
    Number(s.sisa) > 0 ? `Sisa: ${rupiah(s.sisa)}` : 'Status: LUNAS',
    '',
    'Terima kasih telah berkunjung ke Pulau Miang 🏝️'
  ].filter((x) => x !== null).join('\n');

  if (s.telepon) {
    let no = s.telepon.replace(/\D/g, '');
    if (no.startsWith('0')) no = '62' + no.slice(1);
    window.open(`https://wa.me/${no}?text=${encodeURIComponent(baris)}`, '_blank', 'noopener');
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(baris).then(() => toast('Struk disalin.'), () => toast('Gagal menyalin.', true));
  }
}
