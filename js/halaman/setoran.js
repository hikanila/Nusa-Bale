import { sb, rpc, ambil } from '../db.js';
import {
  h, kosongkan, rupiah, waktu, uuid, modal, toast, proses, field, konfirmasi,
  lencanaVerifikasi, kosong, METODE
} from '../ui.js';

export async function render(el, ctx) {
  const { profil } = ctx;
  const pengurus = ['bendahara', 'admin'].includes(profil.peran);
  const segarkan = () => render(el, ctx);

  const [milikSaya, menunggu, riwayat, belumSemua] = await Promise.all([
    ambil(sb.from('v_pembayaran').select('*').eq('penerima_id', profil.id).is('setoran_id', null).order('waktu')),
    ambil(sb.from('v_setoran').select('*').eq('status', 'menunggu').order('waktu')),
    ambil(sb.from('v_setoran').select('*').neq('status', 'menunggu').order('waktu', { ascending: false }).limit(50)),
    pengurus
      ? ambil(sb.from('v_pembayaran').select('penerima_id, nama_penerima, jumlah, metode').is('setoran_id', null))
      : Promise.resolve([])
  ]);

  kosongkan(el,
    h('h2', { class: 'judul', style: 'margin-bottom:14px' }, 'Setoran Petugas'),
    bagianSaya(milikSaya, segarkan),
    bagianMenunggu(menunggu, profil, pengurus, segarkan),
    pengurus ? bagianPerPetugas(belumSemua) : null,
    h('section', { class: 'bagian' },
      h('h3', null, 'Riwayat setoran'),
      riwayat.length ? h('div', { class: 'daftar' }, riwayat.map((s) => itemSetoran(s))) : kosong('Belum ada riwayat.')));
}

// ---------------------------------------------------------------------
function bagianSaya(data, segarkan) {
  const idSetoran = uuid();
  const pilihan = new Set(data.map((p) => p.id));
  const totalEl = h('strong');
  const catatan = h('input', { maxlength: 200, placeholder: 'Catatan (opsional)' });
  const tombol = h('button', { type: 'button', class: 'penuh' });

  const hitung = () => {
    const total = data.filter((p) => pilihan.has(p.id)).reduce((a, p) => a + Number(p.jumlah), 0);
    totalEl.textContent = rupiah(total);
    tombol.textContent = `Ajukan setoran ${rupiah(total)}`;
    tombol.disabled = pilihan.size === 0;
  };

  tombol.addEventListener('click', async () => {
    const total = data.filter((p) => pilihan.has(p.id)).reduce((a, p) => a + Number(p.jumlah), 0);
    const ok = await konfirmasi('Ajukan setoran?',
      `Anda menyerahkan ${rupiah(total)} (${pilihan.size} pembayaran) kepada bendahara. Bendahara akan memeriksa dan memverifikasi.`,
      'Ya, ajukan');
    if (!ok) return;
    await proses(tombol, async () => {
      await rpc('ajukan_setoran', {
        p_id: idSetoran, p_pembayaran_ids: [...pilihan], p_catatan: catatan.value.trim() || null
      });
      toast('Setoran diajukan. Menunggu verifikasi bendahara.');
      segarkan();
    }).catch(() => {});
  });

  if (!data.length) {
    return h('div', { class: 'kartu' },
      h('h3', null, 'Uang di tangan saya'),
      h('p', { class: 'teks-redup', style: 'margin:6px 0 0' }, '✅ Semua uang yang Anda terima sudah disetor.'));
  }

  const tunai = data.filter((p) => p.metode === 'tunai').reduce((a, p) => a + Number(p.jumlah), 0);

  const kartu = h('div', { class: 'kartu' },
    h('div', { class: 'baris-judul', style: 'margin-bottom:6px' },
      h('h3', null, 'Uang di tangan saya'), totalEl),
    h('p', { class: 'teks-redup kecil', style: 'margin:0 0 10px' },
      `Tunai ${rupiah(tunai)} · Non-tunai ${rupiah(data.reduce((a, p) => a + Number(p.jumlah), 0) - tunai)}. ` +
      'Pembayaran transfer/QRIS juga disetor agar bendahara mencocokkan dengan rekening.'),
    h('div', { class: 'daftar' }, data.map((p) => {
      const cek = h('input', {
        type: 'checkbox', checked: true,
        onchange: (e) => { e.target.checked ? pilihan.add(p.id) : pilihan.delete(p.id); hitung(); }
      });
      return h('label', { class: 'item pilih' }, cek,
        h('div', null,
          h('div', { class: 'item-atas' },
            h('div', { class: 'item-judul' }, p.nama_penyewa),
            h('div', { class: 'item-nilai' }, rupiah(p.jumlah))),
          h('div', { class: 'item-ket' }, `${p.kode} · ${METODE[p.metode]} · ${waktu(p.waktu)}`)));
    })),
    field('Catatan', catatan),
    tombol);

  hitung();
  return kartu;
}

// ---------------------------------------------------------------------
function bagianMenunggu(data, profil, pengurus, segarkan) {
  const tampil = pengurus ? data : data.filter((s) => s.petugas_id === profil.id);
  if (!tampil.length && !pengurus) return null;

  return h('section', { class: 'bagian' },
    h('h3', null, pengurus ? `Menunggu verifikasi (${tampil.length})` : 'Setoran saya yang menunggu'),
    tampil.length ? h('div', { class: 'daftar' }, tampil.map((s) => {
      const milikSendiri = s.petugas_id === profil.id;
      const aksi = pengurus && !milikSendiri ? h('div', { class: 'baris-tombol kiri', style: 'margin-top:10px' },
        h('button', { type: 'button', class: 'kecil', onclick: (e) => terima(s, e.currentTarget, segarkan) }, '✓ Uang diterima'),
        h('button', { type: 'button', class: 'kecil garis', style: 'color:var(--merah)', onclick: () => tolak(s, segarkan) }, 'Tolak'))
        : (pengurus && milikSendiri ? h('div', { class: 'item-ket', style: 'margin-top:6px' }, 'Setoran Anda sendiri diperiksa oleh pengurus lain.') : null);
      return itemSetoran(s, aksi);
    })) : kosong('Tidak ada setoran yang menunggu.'));
}

async function terima(s, tombol, segarkan) {
  const ok = await konfirmasi('Verifikasi setoran',
    `Pastikan uang ${rupiah(s.jumlah)} dari ${s.nama_petugas} sudah Anda terima (tunai dihitung, transfer/QRIS sudah masuk rekening). Jumlah ini akan masuk ke kas.`,
    'Ya, sudah diterima');
  if (!ok) return;
  await proses(tombol, async () => {
    await rpc('periksa_setoran', { p_setoran_id: s.id, p_setuju: true });
    toast('Setoran terverifikasi dan masuk kas.');
    segarkan();
  }).catch(() => {});
}

function tolak(s, segarkan) {
  const alasan = h('textarea', { required: true, minlength: 3, maxlength: 300, placeholder: 'Mis. uang kurang Rp5.000' });
  const tombol = h('button', { type: 'submit', class: 'bahaya' }, 'Tolak setoran');
  const form = h('form', null,
    h('p', { class: 'teks-redup' }, 'Pembayaran di setoran ini akan kembali menjadi "belum disetor" sehingga petugas bisa mengajukan ulang.'),
    field('Alasan', alasan),
    h('div', { class: 'baris-tombol' }, tombol));
  const tutup = modal(`Tolak setoran ${s.nama_petugas}`, form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    await proses(tombol, async () => {
      await rpc('periksa_setoran', { p_setoran_id: s.id, p_setuju: false, p_alasan: alasan.value.trim() });
      tutup();
      toast('Setoran ditolak.');
      segarkan();
    }).catch(() => {});
  });
}

// ---------------------------------------------------------------------
function bagianPerPetugas(data) {
  const per = {};
  for (const p of data) {
    const x = (per[p.penerima_id] ||= { nama: p.nama_penerima, tunai: 0, non: 0 });
    if (p.metode === 'tunai') x.tunai += Number(p.jumlah); else x.non += Number(p.jumlah);
  }
  const baris = Object.values(per).sort((a, b) => (b.tunai + b.non) - (a.tunai + a.non));

  return h('section', { class: 'bagian' },
    h('h3', null, 'Uang belum disetor per petugas'),
    baris.length ? h('div', { class: 'kartu tabel-wadah' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Petugas'), h('th', { class: 'angka' }, 'Tunai'),
        h('th', { class: 'angka' }, 'Non-tunai'), h('th', { class: 'angka' }, 'Total'))),
      h('tbody', null, baris.map((x) => h('tr', null,
        h('td', null, x.nama), h('td', { class: 'angka' }, rupiah(x.tunai)),
        h('td', { class: 'angka' }, rupiah(x.non)), h('td', { class: 'angka tebal' }, rupiah(x.tunai + x.non))))),
      h('tfoot', null, h('tr', null, h('td', null, 'Jumlah'),
        h('td', { class: 'angka' }, rupiah(baris.reduce((a, x) => a + x.tunai, 0))),
        h('td', { class: 'angka' }, rupiah(baris.reduce((a, x) => a + x.non, 0))),
        h('td', { class: 'angka' }, rupiah(baris.reduce((a, x) => a + x.tunai + x.non, 0)))))))
      : kosong('Semua uang sudah disetor.'));
}

function itemSetoran(s, aksi) {
  return h('div', { class: 'item' },
    h('div', { class: 'item-atas' },
      h('div', null,
        h('div', { class: 'item-judul' }, s.nama_petugas),
        h('div', { class: 'item-ket' }, `${waktu(s.waktu)} · ${s.daftar_pembayaran.length} pembayaran` + (s.catatan ? ' · ' + s.catatan : ''))),
      h('div', { class: 'item-nilai' }, rupiah(s.jumlah))),
    h('div', { class: 'item-lencana' },
      lencanaVerifikasi(s.status),
      h('button', { type: 'button', class: 'tautan kecil', style: 'padding:0 4px', onclick: () => rincianSetoran(s) }, 'Rincian')),
    s.status === 'ditolak' ? h('div', { class: 'item-ket merah' }, `Ditolak ${s.nama_pemeriksa}: ${s.alasan_tolak}`) : null,
    s.status === 'terverifikasi' ? h('div', { class: 'item-ket' }, `Diverifikasi ${s.nama_pemeriksa} · ${waktu(s.diperiksa_pada)}`) : null,
    aksi);
}

async function rincianSetoran(s) {
  const isi = h('div', null, h('div', { class: 'kosong' }, 'Memuat…'));
  modal('Rincian setoran', isi);
  try {
    const data = await ambil(sb.from('v_pembayaran').select('*').in('id', s.daftar_pembayaran).order('waktu'));
    kosongkan(isi,
      h('p', { class: 'teks-redup' }, `${s.nama_petugas} · ${waktu(s.waktu)}`),
      h('div', { class: 'tabel-wadah' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Transaksi'), h('th', null, 'Metode'), h('th', { class: 'angka' }, 'Jumlah'))),
        h('tbody', null, data.map((p) => h('tr', null,
          h('td', null, h('a', { href: '#sewa/' + p.transaksi_id }, p.kode), h('br'),
            h('small', { class: 'teks-redup' }, p.nama_penyewa)),
          h('td', null, METODE[p.metode]),
          h('td', { class: 'angka' }, rupiah(p.jumlah))))),
        h('tfoot', null, h('tr', null, h('td', { colspan: 2 }, 'Total'), h('td', { class: 'angka' }, rupiah(s.jumlah)))))));
  } catch (e) {
    kosongkan(isi, h('p', { class: 'merah' }, e.message));
  }
}
