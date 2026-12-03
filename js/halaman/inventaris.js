import { sb, rpc, ambil } from '../db.js';
import { h, kosongkan, rupiah, tanggal, modal, toast, proses, field, lencana, kosong, SATUAN } from '../ui.js';

let tampilNonaktif = false;

export async function render(el, ctx) {
  const admin = ctx.profil.peran === 'admin';
  const data = await ambil(sb.from('v_stok_barang').select('*').order('kategori').order('nama'));
  const tampil = data.filter((b) => tampilNonaktif || b.aktif);
  const segarkan = () => render(el, ctx);

  const kelompok = {};
  for (const b of tampil) (kelompok[b.kategori] ||= []).push(b);

  kosongkan(el,
    h('div', { class: 'baris-judul' },
      h('h2', { class: 'judul' }, 'Inventaris Barang'),
      admin ? h('button', { type: 'button', onclick: () => formBarang(null, segarkan) }, '＋ Barang') : null),

    h('label', { class: 'item pilih', style: 'margin-bottom:12px' },
      h('input', { type: 'checkbox', checked: tampilNonaktif, onchange: (e) => { tampilNonaktif = e.target.checked; segarkan(); } }),
      h('div', { class: 'kecil' }, 'Tampilkan barang nonaktif')),

    tampil.length ? Object.entries(kelompok).map(([kat, isi]) => h('section', { class: 'bagian', style: 'margin-top:14px' },
      h('h3', null, kat),
      h('div', { class: 'daftar' }, isi.map((b) => {
        const kartu = h(admin ? 'button' : 'div', {
          class: 'item', type: admin ? 'button' : null,
          style: admin ? 'width:100%;text-align:left;font-weight:normal;display:block;min-height:0' : null,
          onclick: admin ? () => formBarang(b, segarkan) : null
        },
          h('div', { class: 'item-atas' },
            h('div', null,
              h('div', { class: 'item-judul' }, b.nama),
              h('div', { class: 'item-ket' }, `${rupiah(b.harga_sewa)} / ${b.satuan}`)),
            h('div', { class: 'kanan' },
              h('div', { class: 'item-nilai', style: 'color:var(--hijau)' }, `${b.tersedia} tersedia`),
              h('div', { class: 'item-ket' }, `dari ${b.stok_total}`))),
          h('div', { class: 'item-lencana' },
            b.disewa ? lencana(`${b.disewa} disewa`, 'biru') : null,
            b.stok_rusak ? lencana(`${b.stok_rusak} rusak`, 'merah') : null,
            !b.aktif ? lencana('Nonaktif') : null,
            b.tersedia <= 0 && b.aktif ? lencana('Habis', 'kuning') : null));
        return kartu;
      }))))
      : kosong(admin ? 'Belum ada barang. Tekan "＋ Barang" untuk menambahkan.' : 'Belum ada barang.'));
}

async function formBarang(b, selesai) {
  const nama = h('input', { required: true, minlength: 2, maxlength: 80, value: b?.nama || '' });
  const kategori = h('input', { maxlength: 40, value: b?.kategori || '', placeholder: 'Mis. Snorkeling, Perahu, Gazebo', list: 'daftar-kategori' });
  const satuan = h('select', null, Object.keys(SATUAN).map((s) =>
    h('option', { value: s, selected: (b?.satuan || 'jam') === s }, 'per ' + s)));
  const harga = h('input', { type: 'number', inputmode: 'numeric', min: 0, step: 1, required: true, value: b?.harga_sewa ?? '' });
  const total = h('input', { type: 'number', inputmode: 'numeric', min: 0, step: 1, required: true, value: b?.stok_total ?? 1 });
  const rusak = h('input', { type: 'number', inputmode: 'numeric', min: 0, step: 1, value: b?.stok_rusak ?? 0 });
  const aktif = h('input', { type: 'checkbox', checked: b ? b.aktif : true });
  const tombol = h('button', { type: 'submit' }, 'Simpan');
  const riwayat = h('div');

  const kategoriAda = await ambil(sb.from('barang').select('kategori')).catch(() => []);
  const datalist = h('datalist', { id: 'daftar-kategori' },
    [...new Set(kategoriAda.map((k) => k.kategori))].map((k) => h('option', { value: k })));

  const form = h('form', null,
    datalist,
    field('Nama barang', nama),
    field('Kategori', kategori),
    h('div', { class: 'dua-kolom' },
      field('Harga sewa (Rp)', harga),
      field('Satuan', satuan, '"unit" = harga tetap per barang')),
    h('div', { class: 'dua-kolom' },
      field('Stok total', total),
      field('Rusak', rusak, 'Tidak bisa disewakan')),
    b ? h('div', { class: 'item-ket', style: 'margin-top:8px' }, `Sedang disewa: ${b.disewa}`) : null,
    h('label', { class: 'item pilih', style: 'margin-top:12px' }, aktif, h('div', null, 'Aktif (bisa disewakan)')),
    b ? h('div', { class: 'info kecil' }, 'Perubahan harga hanya berlaku untuk transaksi baru. Transaksi lama tetap memakai harga lama.') : null,
    h('div', { class: 'baris-tombol' }, tombol),
    riwayat);

  const tutup = modal(b ? 'Ubah barang' : 'Barang baru', form);

  if (b) {
    ambil(sb.from('riwayat_harga').select('harga_lama, harga_baru, waktu').eq('barang_id', b.id).order('waktu', { ascending: false }).limit(10))
      .then((r) => {
        if (!r.length) return;
        kosongkan(riwayat, h('h3', { style: 'margin-top:16px' }, 'Riwayat harga'),
          h('table', null, h('tbody', null, r.map((x) => h('tr', null,
            h('td', null, tanggal(x.waktu)),
            h('td', { class: 'angka' }, x.harga_lama == null ? 'Harga awal' : rupiah(x.harga_lama) + ' →'),
            h('td', { class: 'angka tebal' }, rupiah(x.harga_baru)))))));
      }).catch(() => {});
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    await proses(tombol, async () => {
      await rpc('simpan_barang', {
        p_id: b?.id || null,
        p_nama: nama.value.trim(),
        p_kategori: kategori.value.trim(),
        p_satuan: satuan.value,
        p_harga: Math.round(Number(harga.value)),
        p_stok_total: Math.round(Number(total.value)),
        p_stok_rusak: Math.round(Number(rusak.value) || 0),
        p_aktif: aktif.checked
      });
      tutup();
      toast('Barang tersimpan.');
      selesai();
    }).catch(() => {});
  });
}
