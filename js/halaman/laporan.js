import { sb, ambil } from '../db.js';
import { h, kosongkan, rupiah, tanggal, waktu, hariIni, toast, kosong, METODE } from '../ui.js';

let mode = 'bulanan';
let nilai = { harian: hariIni(), bulanan: hariIni().slice(0, 7), tahunan: hariIni().slice(0, 4) };

const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** Rentang periode dalam WITA: { awal, akhir } (ISO, akhir eksklusif) + tanggal kas */
function rentang() {
  let a, b, judul;
  if (mode === 'harian') {
    a = nilai.harian;
    const d = new Date(a + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1);
    b = d.toISOString().slice(0, 10);
    judul = tanggal(a + 'T12:00:00+08:00', { weekday: 'long', month: 'long' });
  } else if (mode === 'bulanan') {
    const [y, m] = nilai.bulanan.split('-').map(Number);
    a = `${nilai.bulanan}-01`;
    b = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    judul = `${NAMA_BULAN[m - 1]} ${y}`;
  } else {
    const y = Number(nilai.tahunan);
    a = `${y}-01-01`; b = `${y + 1}-01-01`;
    judul = `Tahun ${y}`;
  }
  return { tglAwal: a, tglAkhir: b, awal: `${a}T00:00:00+08:00`, akhir: `${b}T00:00:00+08:00`, judul };
}

export async function render(el, ctx) {
  const segarkan = () => render(el, ctx);
  const p = rentang();

  const masukan = mode === 'harian'
    ? h('input', { type: 'date', value: nilai.harian, max: hariIni() })
    : mode === 'bulanan'
      ? h('input', { type: 'month', value: nilai.bulanan, max: hariIni().slice(0, 7) })
      : h('input', { type: 'number', min: 2024, max: Number(hariIni().slice(0, 4)), value: nilai.tahunan });
  masukan.style.maxWidth = '200px';
  masukan.addEventListener('change', () => { if (masukan.value) { nilai[mode] = masukan.value; segarkan(); } });

  const isi = h('div', null, h('div', { class: 'kosong' }, 'Menyusun laporan…'));

  kosongkan(el,
    h('div', { class: 'baris-judul tidak-cetak' }, h('h2', { class: 'judul' }, 'Laporan Keuangan')),
    h('div', { class: 'tab tidak-cetak' }, [['harian', 'Harian'], ['bulanan', 'Bulanan'], ['tahunan', 'Tahunan']].map(([v, t]) =>
      h('button', { type: 'button', class: mode === v ? 'aktif' : '', onclick: () => { mode = v; segarkan(); } }, t))),
    h('div', { class: 'tidak-cetak', style: 'margin-bottom:12px' }, masukan),
    isi);

  const [sewa, bayar, setoran, kas, kasSebelum, perBarang] = await Promise.all([
    ambil(sb.from('v_sewa').select('kode, nama_penyewa, nama_petugas, waktu_mulai, status, total, dibayar, sisa, status_bayar')
      .gte('waktu_mulai', p.awal).lt('waktu_mulai', p.akhir).order('waktu_mulai')),
    ambil(sb.from('v_pembayaran').select('kode, nama_penyewa, nama_penerima, penerima_id, waktu, metode, jumlah, status_setoran')
      .gte('waktu', p.awal).lt('waktu', p.akhir).order('waktu')),
    ambil(sb.from('v_setoran').select('nama_petugas, waktu, jumlah, status, nama_pemeriksa')
      .gte('waktu', p.awal).lt('waktu', p.akhir).order('waktu')),
    ambil(sb.from('v_kas').select('tanggal, jenis, kategori, keterangan, jumlah, status, nama_pencatat, nama_pemeriksa, sumber')
      .gte('tanggal', p.tglAwal).lt('tanggal', p.tglAkhir).order('tanggal')),
    ambil(sb.from('transaksi_kas').select('jenis, jumlah').eq('status', 'terverifikasi').lt('tanggal', p.tglAwal)),
    ambil(sb.from('rincian_sewa').select('nama_barang, jumlah, subtotal, transaksi_sewa!inner(waktu_mulai, status)')
      .gte('transaksi_sewa.waktu_mulai', p.awal).lt('transaksi_sewa.waktu_mulai', p.akhir)
      .neq('transaksi_sewa.status', 'batal'))
  ]);

  // ---------- Hitung ----------
  const jml = (arr, f = (x) => x.jumlah) => arr.reduce((a, x) => a + Number(f(x) || 0), 0);
  const sewaAktif = sewa.filter((s) => s.status !== 'batal');
  const kasOk = kas.filter((k) => k.status === 'terverifikasi');
  const saldoAwal = jml(kasSebelum, (k) => (k.jenis === 'masuk' ? k.jumlah : -k.jumlah));
  const kasMasuk = jml(kasOk.filter((k) => k.jenis === 'masuk'));
  const kasKeluar = jml(kasOk.filter((k) => k.jenis === 'keluar'));

  const R = {
    jumlahSewa: sewaAktif.length,
    batal: sewa.length - sewaAktif.length,
    pendapatan: jml(sewaAktif, (s) => s.total),
    diterima: jml(bayar),
    piutang: jml(sewaAktif, (s) => s.sisa),
    setoranOk: jml(setoran.filter((s) => s.status === 'terverifikasi')),
    saldoAwal, kasMasuk, kasKeluar,
    saldoAkhir: saldoAwal + kasMasuk - kasKeluar
  };

  const perMetode = {};
  for (const b of bayar) perMetode[b.metode] = (perMetode[b.metode] || 0) + Number(b.jumlah);

  const perPetugas = {};
  for (const b of bayar) {
    const x = (perPetugas[b.nama_penerima] ||= { diterima: 0, belum: 0 });
    x.diterima += Number(b.jumlah);
    if (b.status_setoran !== 'terverifikasi') x.belum += Number(b.jumlah);
  }

  const barang = {};
  for (const r of perBarang) {
    const x = (barang[r.nama_barang] ||= { unit: 0, pendapatan: 0, transaksi: 0 });
    x.unit += r.jumlah; x.pendapatan += Number(r.subtotal); x.transaksi += 1;
  }

  const perKategori = {};
  for (const k of kasOk) {
    const key = `${k.jenis}|${k.kategori}`;
    perKategori[key] = (perKategori[key] || 0) + Number(k.jumlah);
  }

  // ---------- Tampilkan ----------
  const info = (k, v, kelas = '') => h('div', { class: 'baris-info ' + kelas }, h('span', null, k), h('span', null, v));
  const tabel = (kepala, baris, kaki) => h('div', { class: 'tabel-wadah' }, h('table', null,
    h('thead', null, h('tr', null, kepala.map(([t, a]) => h('th', { class: a ? 'angka' : null }, t)))),
    h('tbody', null, baris.map((b) => h('tr', null, b.map((c, i) => h('td', { class: kepala[i][1] ? 'angka' : null }, c))))),
    kaki ? h('tfoot', null, h('tr', null, kaki.map((c, i) => h('td', { class: kepala[i]?.[1] ? 'angka' : null }, c)))) : null));

  const bagian = (judul, ...anak) => h('section', { class: 'bagian' }, h('h3', null, judul), h('div', { class: 'kartu' }, ...anak));

  kosongkan(isi,
    h('div', { class: 'baris-tombol kiri tidak-cetak', style: 'margin:0 0 6px' },
      h('button', { type: 'button', onclick: () => unduhExcel(p, R, sewa, bayar, setoran, kas, barang) }, '⬇️ Unduh Excel'),
      h('button', { type: 'button', class: 'sekunder', onclick: () => window.print() }, '🖨️ Cetak / PDF')),

    h('div', { class: 'kepala-cetak' },
      h('h1', null, 'LAPORAN KEUANGAN POKDARWIS NUSA BALE'),
      h('div', null, 'Pulau Miang'),
      h('div', null, 'Periode: ' + p.judul),
      h('small', null, 'Dicetak ' + waktu(new Date()) + ' oleh ' + ctx.profil.nama_lengkap)),

    h('h2', { class: 'judul tidak-cetak', style: 'margin:10px 0 0' }, p.judul),

    bagian('Ringkasan',
      info('Jumlah transaksi sewa', `${R.jumlahSewa}` + (R.batal ? ` (+${R.batal} batal)` : '')),
      info('Pendapatan sewa', rupiah(R.pendapatan)),
      info('Pembayaran diterima', rupiah(R.diterima)),
      ...Object.entries(perMetode).map(([m, v]) => info('  · ' + METODE[m], rupiah(v), 'kecil')),
      info('Sisa tagihan (dari transaksi periode ini)', rupiah(R.piutang)),
      info('Setoran terverifikasi', rupiah(R.setoranOk))),

    bagian('Kas',
      info('Saldo awal', rupiah(R.saldoAwal)),
      info('Kas masuk', '+' + rupiah(R.kasMasuk)),
      info('Kas keluar', '−' + rupiah(R.kasKeluar)),
      h('div', { class: 'baris-info total' }, h('span', null, 'Saldo akhir'), h('span', null, rupiah(R.saldoAkhir))),
      Object.keys(perKategori).length ? tabel([['Kategori'], ['Jenis'], ['Jumlah', 1]],
        Object.entries(perKategori).sort().map(([k, v]) => { const [j, kat] = k.split('|'); return [kat, j === 'masuk' ? 'Masuk' : 'Keluar', rupiah(v)]; })) : null,
      h('p', { class: 'kecil teks-redup' }, 'Hanya transaksi kas yang sudah diverifikasi.')),

    bagian('Per petugas',
      Object.keys(perPetugas).length
        ? tabel([['Petugas'], ['Diterima', 1], ['Belum terverifikasi', 1]],
          Object.entries(perPetugas).map(([n, x]) => [n, rupiah(x.diterima), rupiah(x.belum)]))
        : kosong('Tidak ada penerimaan.')),

    bagian('Per barang',
      Object.keys(barang).length
        ? tabel([['Barang'], ['Transaksi', 1], ['Unit', 1], ['Pendapatan', 1]],
          Object.entries(barang).sort((a, b) => b[1].pendapatan - a[1].pendapatan)
            .map(([n, x]) => [n, x.transaksi, x.unit, rupiah(x.pendapatan)]))
        : kosong('Tidak ada penyewaan.')),

    bagian(`Transaksi sewa (${sewa.length})`,
      sewa.length ? tabel([['Kode'], ['Penyewa'], ['Status'], ['Total', 1], ['Sisa', 1]],
        sewa.map((s) => [s.kode, s.nama_penyewa, s.status === 'batal' ? 'Batal' : s.status_bayar, rupiah(s.total), rupiah(s.sisa)]),
        ['Jumlah', '', '', rupiah(R.pendapatan), rupiah(R.piutang)]) : kosong('Tidak ada transaksi.')),

    bagian(`Transaksi kas (${kas.length})`,
      kas.length ? tabel([['Tanggal'], ['Keterangan'], ['Status'], ['Jumlah', 1]],
        kas.map((k) => [tanggal(k.tanggal), `${k.kategori} – ${k.keterangan}`, k.status, (k.jenis === 'masuk' ? '+' : '−') + rupiah(k.jumlah)]))
        : kosong('Tidak ada transaksi kas.')),

    tandaTangan());
}

function tandaTangan() {
  const kolom = (jabatan) => h('div', { style: 'text-align:center;flex:1' },
    h('div', null, jabatan), h('div', { style: 'height:60px' }), h('div', null, '(………………………)'));
  return h('div', { class: 'kepala-cetak', style: 'margin-top:30px' },
    h('div', { style: 'display:flex;gap:20px' }, kolom('Ketua Pokdarwis'), kolom('Bendahara')));
}

// ---------------------------------------------------------------------
// Ekspor Excel (SheetJS dimuat hanya saat dibutuhkan)
// ---------------------------------------------------------------------
function muatSheetJS() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((ok, gagal) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    s.onload = () => ok(window.XLSX);
    s.onerror = () => gagal(new Error('Gagal memuat pustaka Excel. Periksa koneksi.'));
    document.head.append(s);
  });
}

async function unduhExcel(p, R, sewa, bayar, setoran, kas, barang) {
  try {
    const X = await muatSheetJS();
    const wb = X.utils.book_new();
    const tambah = (nama, baris) => {
      const ws = X.utils.aoa_to_sheet(baris);
      ws['!cols'] = baris[0].map((_, i) => ({ wch: Math.min(40, Math.max(10, ...baris.map((b) => String(b[i] ?? '').length + 2))) }));
      X.utils.book_append_sheet(wb, ws, nama);
    };
    const tgl = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Makassar', dateStyle: 'short', timeStyle: 'short' }).format(new Date(d));

    tambah('Ringkasan', [
      ['Laporan Keuangan Pokdarwis Nusa Bale – Pulau Miang'],
      ['Periode', p.judul],
      [],
      ['Jumlah transaksi sewa', R.jumlahSewa],
      ['Transaksi batal', R.batal],
      ['Pendapatan sewa', R.pendapatan],
      ['Pembayaran diterima', R.diterima],
      ['Sisa tagihan', R.piutang],
      ['Setoran terverifikasi', R.setoranOk],
      [],
      ['Saldo kas awal', R.saldoAwal],
      ['Kas masuk', R.kasMasuk],
      ['Kas keluar', R.kasKeluar],
      ['Saldo kas akhir', R.saldoAkhir]
    ]);
    tambah('Transaksi Sewa', [['Kode', 'Waktu mulai', 'Penyewa', 'Petugas', 'Status', 'Status bayar', 'Total', 'Dibayar', 'Sisa'],
      ...sewa.map((s) => [s.kode, tgl(s.waktu_mulai), s.nama_penyewa, s.nama_petugas, s.status, s.status_bayar, Number(s.total), Number(s.dibayar), Number(s.sisa)])]);
    tambah('Pembayaran', [['Waktu', 'Kode', 'Penyewa', 'Penerima', 'Metode', 'Jumlah', 'Status setoran'],
      ...bayar.map((b) => [tgl(b.waktu), b.kode, b.nama_penyewa, b.nama_penerima, METODE[b.metode], Number(b.jumlah), b.status_setoran])]);
    tambah('Setoran', [['Waktu', 'Petugas', 'Jumlah', 'Status', 'Pemeriksa'],
      ...setoran.map((s) => [tgl(s.waktu), s.nama_petugas, Number(s.jumlah), s.status, s.nama_pemeriksa || ''])]);
    tambah('Kas', [['Tanggal', 'Jenis', 'Kategori', 'Keterangan', 'Jumlah', 'Status', 'Pencatat', 'Pemeriksa', 'Sumber'],
      ...kas.map((k) => [k.tanggal, k.jenis, k.kategori, k.keterangan, Number(k.jumlah), k.status, k.nama_pencatat, k.nama_pemeriksa || '', k.sumber])]);
    tambah('Per Barang', [['Barang', 'Transaksi', 'Unit', 'Pendapatan'],
      ...Object.entries(barang).map(([n, x]) => [n, x.transaksi, x.unit, x.pendapatan])]);

    const nama = `Laporan Nusa Bale ${p.judul.replace(/[^\w\s-]/g, '')}.xlsx`;
    X.writeFile(wb, nama);
  } catch (e) {
    toast(e.message || String(e), true);
  }
}
