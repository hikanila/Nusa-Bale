import { sb, rpc, ambil } from '../db.js';
import { h, kosongkan, toast, proses, kosong } from '../ui.js';

const PERAN = [['anggota', 'Anggota'], ['bendahara', 'Bendahara'], ['admin', 'Admin']];

export async function render(el, ctx) {
  const data = await ambil(sb.from('profil_anggota')
    .select('id, nama_lengkap, peran, aktif, dibuat_pada')
    .order('aktif').order('nama_lengkap'));
  const segarkan = () => render(el, ctx);
  const baru = data.filter((a) => !a.aktif);

  kosongkan(el,
    h('h2', { class: 'judul', style: 'margin-bottom:12px' }, 'Anggota'),
    h('div', { class: 'info kecil' },
      h('strong', null, 'Menambah anggota: '),
      'buka Supabase › Authentication › Users › Add user › Create new user (isi email & kata sandi, centang Auto Confirm). ',
      'Akun lalu muncul di sini sebagai nonaktif. Pilih peran, centang Aktif, lalu Simpan.'),
    baru.length ? h('div', { class: 'info peringatan kecil' }, `${baru.length} akun menunggu diaktifkan.`) : null,
    data.length ? h('div', { class: 'daftar' }, data.map((a) => barisAnggota(a, ctx.profil, segarkan))) : kosong('Belum ada anggota.'));
}

function barisAnggota(a, saya, segarkan) {
  const diri = a.id === saya.id;
  const peran = h('select', { disabled: diri, 'aria-label': 'Peran' },
    PERAN.map(([v, t]) => h('option', { value: v, selected: v === a.peran }, t)));
  const aktif = h('input', { type: 'checkbox', checked: a.aktif, disabled: diri, 'aria-label': 'Aktif' });
  const tombol = h('button', { type: 'button', class: 'kecil' }, 'Simpan');
  tombol.addEventListener('click', () => proses(tombol, async () => {
    await rpc('atur_anggota', { p_id: a.id, p_peran: peran.value, p_aktif: aktif.checked });
    toast(`Tersimpan: ${a.nama_lengkap}`);
    segarkan();
  }).catch(() => {}));

  return h('div', { class: 'item' },
    h('div', { class: 'item-atas' },
      h('div', null,
        h('div', { class: 'item-judul' }, a.nama_lengkap || '(tanpa nama)'),
        h('div', { class: 'item-ket' }, diri ? 'Akun Anda' : (a.aktif ? 'Aktif' : 'Belum aktif'))),
      a.aktif ? null : h('span', { class: 'lencana kuning' }, 'Nonaktif')),
    diri ? null : h('div', { style: 'display:flex;gap:10px;align-items:center;margin-top:10px;flex-wrap:wrap' },
      h('div', { style: 'flex:1;min-width:130px' }, peran),
      h('label', { style: 'display:flex;gap:6px;align-items:center' }, aktif, 'Aktif'),
      tombol));
}
