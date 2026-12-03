import { rpc } from '../db.js';
import { sb } from '../db.js';
import { h, kosongkan, toast, proses, field } from '../ui.js';

const NAMA_PERAN = { anggota: 'Anggota (petugas)', bendahara: 'Bendahara', admin: 'Admin' };

export async function render(el, ctx) {
  const { profil } = ctx;
  const { data: { user } } = await sb.auth.getUser();

  const nama = h('input', { required: true, minlength: 2, maxlength: 80, value: profil.nama_lengkap || '' });
  const tNama = h('button', { type: 'submit' }, 'Simpan nama');
  const fNama = h('form', { class: 'kartu' },
    h('h3', null, 'Data diri'),
    h('p', { class: 'teks-redup kecil' }, `${user?.email || ''} · ${NAMA_PERAN[profil.peran]}`),
    field('Nama lengkap', nama),
    h('div', { class: 'baris-tombol' }, tNama));
  fNama.addEventListener('submit', async (e) => {
    e.preventDefault();
    await proses(tNama, async () => {
      await rpc('ubah_nama_saya', { p_nama: nama.value.trim() });
      profil.nama_lengkap = nama.value.trim();
      document.getElementById('nama-pengguna').textContent = profil.nama_lengkap;
      toast('Nama tersimpan.');
    }).catch(() => {});
  });

  const sandi = h('input', { type: 'password', autocomplete: 'new-password', minlength: 8, required: true });
  const ulang = h('input', { type: 'password', autocomplete: 'new-password', minlength: 8, required: true });
  const tSandi = h('button', { type: 'submit' }, 'Ganti kata sandi');
  const fSandi = h('form', { class: 'kartu' },
    h('h3', null, 'Kata sandi'),
    field('Kata sandi baru (min. 8 karakter)', sandi),
    field('Ulangi kata sandi', ulang),
    h('div', { class: 'baris-tombol' }, tSandi));
  fSandi.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sandi.value !== ulang.value) { toast('Kata sandi tidak sama.', true); return; }
    await proses(tSandi, async () => {
      const { error } = await sb.auth.updateUser({ password: sandi.value });
      if (error) throw new Error(error.message);
      sandi.value = ulang.value = '';
      toast('Kata sandi berhasil diganti.');
    }).catch(() => {});
  });

  kosongkan(el,
    h('h2', { class: 'judul', style: 'margin-bottom:12px' }, 'Profil Saya'),
    fNama, fSandi,
    h('div', { class: 'baris-tombol kiri' },
      h('button', { type: 'button', class: 'garis', style: 'color:var(--merah)', onclick: () => ctx.keluar() }, 'Keluar dari aplikasi')),
    h('p', { class: 'teks-redup kecil', style: 'margin-top:20px' }, 'Nusa Bale v2 · Pokdarwis Nusa Bale Pulau Miang'));
}
