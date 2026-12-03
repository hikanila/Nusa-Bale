import { sb, rpc, ambil } from '../db.js';
import { kirimAtauAntre, panelAntrean } from '../antrean.js';
import {
  h, kosongkan, rupiah, tanggal, waktu, hariIni, uuid, modal, toast, proses, field, konfirmasi,
  lencanaVerifikasi, kosong
} from '../ui.js';

export const KATEGORI = {
  masuk: ['Pendapatan sewa', 'Iuran anggota', 'Bantuan/Hibah', 'Donasi', 'Lainnya'],
  keluar: ['Perawatan barang', 'Pembelian barang', 'Operasional', 'Konsumsi', 'Honor/Upah', 'Kebersihan', 'Lainnya']
};

let bulan = hariIni().slice(0, 7);
let saring = 'semua';

export async function render(el, ctx) {
  const { profil } = ctx;
  const pengurus = ['bendahara', 'admin'].includes(profil.peran);
  const segarkan = () => render(el, ctx);

  const [y, m] = bulan.split('-').map(Number);
  const awal = `${bulan}-01`;
  const akhir = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);

  const [r, data, menunggu] = await Promise.all([
    rpc('ringkasan'),
    ambil(sb.from('v_kas').select('*').gte('tanggal', awal).lt('tanggal', akhir)
      .order('tanggal', { ascending: false }).order('dibuat_pada', { ascending: false })),
    ambil(sb.from('v_kas').select('*').eq('status', 'menunggu').order('dibuat_pada'))
  ]);

  const ok = data.filter((k) => k.status === 'terverifikasi');
  const masuk = ok.filter((k) => k.jenis === 'masuk').reduce((a, k) => a + Number(k.jumlah), 0);
  const keluar = ok.filter((k) => k.jenis === 'keluar').reduce((a, k) => a + Number(k.jumlah), 0);

  const tampil = data.filter((k) =>
    saring === 'semua' || (saring === 'menunggu' ? k.status === 'menunggu' : (k.jenis === saring && k.status !== 'ditolak')));

  const pilihBulan = h('input', {
    type: 'month', value: bulan, max: hariIni().slice(0, 7), style: 'max-width:180px',
    onchange: (e) => { if (e.target.value) { bulan = e.target.value; segarkan(); } }
  });

  kosongkan(el,
    h('div', { class: 'baris-judul' },
      h('h2', { class: 'judul' }, 'Kas'),
      h('button', { type: 'button', onclick: () => formKas(profil, segarkan) }, '＋ Catat kas')),
    panelAntrean(),

    h('div', { class: 'grid-angka' },
      h('div', { class: 'kartu kotak-angka' }, h('div', { class: 'ket' }, '💰 Saldo kas saat ini'), h('div', { class: 'nilai' }, rupiah(r.saldo_kas))),
      h('div', { class: 'kartu kotak-angka' }, h('div', { class: 'ket' }, '⬇️ Masuk bulan ini'), h('div', { class: 'nilai' }, rupiah(masuk))),
      h('div', { class: 'kartu kotak-angka' }, h('div', { class: 'ket' }, '⬆️ Keluar bulan ini'), h('div', { class: 'nilai' }, rupiah(keluar))),
      h('div', { class: 'kartu kotak-angka' }, h('div', { class: 'ket' }, '⏳ Menunggu verifikasi'), h('div', { class: 'nilai' }, String(menunggu.length)))),

    pengurus && menunggu.length ? h('section', { class: 'bagian' },
      h('h3', null, `Perlu diverifikasi (${menunggu.length})`),
      h('div', { class: 'daftar' }, menunggu.map((k) => itemKas(k, aksiVerifikasi(k, profil, segarkan))))) : null,

    h('section', { class: 'bagian' },
      h('div', { class: 'baris-judul' }, h('h3', null, 'Riwayat'), pilihBulan),
      h('div', { class: 'tab' }, [['semua', 'Semua'], ['masuk', 'Masuk'], ['keluar', 'Keluar'], ['menunggu', 'Menunggu']].map(([v, t]) =>
        h('button', { type: 'button', class: saring === v ? 'aktif' : '', onclick: () => { saring = v; segarkan(); } }, t))),
      tampil.length ? h('div', { class: 'daftar' }, tampil.map((k) => itemKas(k))) : kosong('Tidak ada transaksi pada periode ini.')),

    h('div', { class: 'info kecil' },
      'Saldo kas hanya menghitung transaksi yang sudah diverifikasi. Setoran petugas yang diverifikasi otomatis tercatat sebagai kas masuk. ',
      'Transaksi yang sudah diverifikasi tidak dapat diubah; koreksi dilakukan dengan transaksi baru.'));
}

function itemKas(k, aksi) {
  const tanda = k.jenis === 'masuk' ? '+' : '−';
  return h('div', { class: 'item' },
    h('div', { class: 'item-atas' },
      h('div', null,
        h('div', { class: 'item-judul' }, k.keterangan),
        h('div', { class: 'item-ket' }, `${tanggal(k.tanggal)} · ${k.kategori} · dicatat ${k.nama_pencatat}`)),
      h('div', { class: 'item-nilai', style: `color:${k.jenis === 'masuk' ? 'var(--hijau)' : 'var(--merah)'}` }, tanda + rupiah(k.jumlah))),
    h('div', { class: 'item-lencana' },
      lencanaVerifikasi(k.status),
      k.sumber === 'setoran' ? h('span', { class: 'lencana biru' }, 'Dari setoran') : null,
      k.bukti_path ? h('button', { type: 'button', class: 'tautan kecil', style: 'padding:0 4px', onclick: () => lihatBukti(k) }, '📎 Bukti') : null),
    k.status === 'ditolak' ? h('div', { class: 'item-ket merah' }, `Ditolak ${k.nama_pemeriksa}: ${k.alasan_tolak}`) : null,
    k.status === 'terverifikasi' && k.sumber === 'manual' ? h('div', { class: 'item-ket' }, `Diverifikasi ${k.nama_pemeriksa} · ${waktu(k.diperiksa_pada)}`) : null,
    aksi);
}

function aksiVerifikasi(k, profil, segarkan) {
  if (k.pencatat_id === profil.id) {
    return h('div', { class: 'item-ket', style: 'margin-top:6px' }, 'Dicatat oleh Anda – diverifikasi pengurus lain.');
  }
  return h('div', { class: 'baris-tombol kiri', style: 'margin-top:10px' },
    h('button', {
      type: 'button', class: 'kecil',
      onclick: async (e) => {
        const tombol = e.currentTarget;
        const ok = await konfirmasi('Verifikasi kas',
          `${k.jenis === 'masuk' ? 'Kas masuk' : 'Kas keluar'} ${rupiah(k.jumlah)} – ${k.keterangan}. Pastikan bukti dan jumlahnya sesuai.`, 'Verifikasi');
        if (!ok) return;
        await proses(tombol, async () => {
          await rpc('periksa_kas', { p_id: k.id, p_setuju: true });
          toast('Transaksi kas terverifikasi.');
          segarkan();
        }).catch(() => {});
      }
    }, '✓ Verifikasi'),
    h('button', {
      type: 'button', class: 'kecil garis', style: 'color:var(--merah)',
      onclick: () => {
        const alasan = h('textarea', { required: true, minlength: 3, maxlength: 300 });
        const tombol = h('button', { type: 'submit', class: 'bahaya' }, 'Tolak');
        const form = h('form', null, field('Alasan penolakan', alasan), h('div', { class: 'baris-tombol' }, tombol));
        const tutup = modal('Tolak transaksi kas', form);
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          await proses(tombol, async () => {
            await rpc('periksa_kas', { p_id: k.id, p_setuju: false, p_alasan: alasan.value.trim() });
            tutup(); toast('Transaksi kas ditolak.'); segarkan();
          }).catch(() => {});
        });
      }
    }, 'Tolak'));
}

async function lihatBukti(k) {
  const { data, error } = await sb.storage.from('bukti').createSignedUrl(k.bukti_path, 300);
  if (error) { toast('Gagal membuka bukti.', true); return; }
  modal('Bukti transaksi', h('img', { src: data.signedUrl, alt: 'Bukti ' + k.keterangan, style: 'width:100%;border-radius:12px' }));
}

// ---------------------------------------------------------------------
// Formulir catat kas
// ---------------------------------------------------------------------
async function kompresGambar(file) {
  const bmp = await createImageBitmap(file);
  const maks = 1280;
  const skala = Math.min(1, maks / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * skala);
  c.height = Math.round(bmp.height * skala);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, gagal) => c.toBlob((b) => (b ? ok(b) : gagal(new Error('Gagal memproses foto'))), 'image/jpeg', 0.7));
}

export function formKas(profil, selesai) {
  const idKas = uuid();
  const tgl = h('input', { type: 'date', required: true, value: hariIni(), max: hariIni() });
  const jenis = h('select', null, h('option', { value: 'keluar' }, 'Kas keluar (pengeluaran)'), h('option', { value: 'masuk' }, 'Kas masuk (pemasukan)'));
  const kategori = h('select');
  const isiKategori = () => kosongkan(kategori, ...KATEGORI[jenis.value].map((k) => h('option', { value: k }, k)));
  jenis.addEventListener('change', isiKategori);
  isiKategori();
  const ket = h('input', { required: true, minlength: 3, maxlength: 200, placeholder: 'Mis. Beli lem untuk perbaikan kano' });
  const jumlah = h('input', { type: 'number', inputmode: 'numeric', min: 1, step: 1, required: true });
  const foto = h('input', { type: 'file', accept: 'image/*', capture: 'environment' });
  const tombol = h('button', { type: 'submit' }, 'Simpan');

  const form = h('form', null,
    field('Jenis', jenis),
    h('div', { class: 'dua-kolom' }, field('Tanggal', tgl), field('Kategori', kategori)),
    field('Keterangan', ket),
    field('Jumlah (Rp)', jumlah),
    field('Foto nota/bukti', foto, 'Opsional, tapi sangat dianjurkan untuk pengeluaran'),
    h('p', { class: 'teks-redup kecil' }, 'Transaksi akan menunggu verifikasi bendahara sebelum masuk saldo kas.'),
    h('div', { class: 'baris-tombol' }, tombol));

  const tutup = modal('Catat kas', form);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (foto.files[0] && !navigator.onLine) {
      toast('Foto nota butuh sinyal. Hapus foto untuk menyimpan offline, atau tunggu sinyal.', true);
      return;
    }
    await proses(tombol, async () => {
      let path = null;
      if (foto.files[0]) {
        const blob = await kompresGambar(foto.files[0]);
        path = `${profil.id}/${idKas}.jpg`;
        const { error } = await sb.storage.from('bukti').upload(path, blob, { contentType: 'image/jpeg', upsert: true });
        if (error) throw new Error('Gagal mengunggah foto: ' + error.message);
      }
      const hasil = await kirimAtauAntre('catat_kas', {
        p_id: idKas, p_tanggal: tgl.value, p_jenis: jenis.value, p_kategori: kategori.value,
        p_keterangan: ket.value.trim(), p_jumlah: Math.round(Number(jumlah.value)), p_bukti_path: path
      }, { jenis: jenis.value === 'masuk' ? 'Kas masuk' : 'Kas keluar', judul: ket.value.trim(), jumlah: Math.round(Number(jumlah.value)) });
      tutup();
      toast(hasil === 'antre'
        ? 'Tidak ada sinyal. Disimpan di HP dan akan dikirim otomatis.'
        : 'Transaksi kas dicatat. Menunggu verifikasi.');
      selesai();
    }).catch(() => {});
  });
}
