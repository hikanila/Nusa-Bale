import { sb, rpc, ambil } from '../db.js';
import { panelAntrean } from '../antrean.js';
import { h, kosongkan, rupiah, waktu, lencanaStatusBayar, lencana, kosong } from '../ui.js';

export async function render(el, ctx) {
  const { profil } = ctx;
  const pengurus = ['bendahara', 'admin'].includes(profil.peran);

  const [r, berlangsung] = await Promise.all([
    rpc('ringkasan'),
    ambil(sb.from('v_sewa').select('id, kode, nama_penyewa, estimasi_kembali, total, sisa, status_bayar, terlambat')
      .eq('status', 'berlangsung').order('estimasi_kembali', { ascending: true }).limit(8))
  ]);

  const uangDiPetugas = Number(r.belum_disetor) + Number(r.menunggu_verifikasi);

  const kotak = (ket, nilai, sub) => h('div', { class: 'kartu kotak-angka' },
    h('div', { class: 'ket' }, ket), h('div', { class: 'nilai' }, nilai), sub ? h('div', { class: 'sub' }, sub) : null);

  const peringatan = [];
  if (r.sewa_terlambat > 0) {
    peringatan.push(h('a', { href: '#sewa', class: 'merah' },
      `⏰ ${r.sewa_terlambat} sewa melewati estimasi kembali`, h('span', null, '›')));
  }
  if (Number(r.saya_belum_disetor) > 0) {
    peringatan.push(h('a', { href: '#setoran' },
      `💵 Uang Anda belum disetor: ${rupiah(r.saya_belum_disetor)}`, h('span', null, '›')));
  }
  if (pengurus && r.setoran_menunggu > 0) {
    peringatan.push(h('a', { href: '#setoran', class: 'biru' },
      `✅ ${r.setoran_menunggu} setoran menunggu verifikasi`, h('span', null, '›')));
  }
  if (pengurus && r.kas_menunggu > 0) {
    peringatan.push(h('a', { href: '#kas', class: 'biru' },
      `🧾 ${r.kas_menunggu} transaksi kas menunggu verifikasi`, h('span', null, '›')));
  }

  kosongkan(el,
    h('div', { class: 'baris-judul' },
      h('h2', { class: 'judul' }, `Halo, ${profil.nama_lengkap?.split(' ')[0] || 'Anggota'} 👋`),
      h('a', { href: '#sewa/baru', class: 'tombol' }, '＋ Sewa baru')),

    h('div', { class: 'grid-angka' },
      kotak('💰 Saldo kas', rupiah(r.saldo_kas), 'Hanya transaksi terverifikasi'),
      kotak('📈 Pendapatan sewa', rupiah(r.pendapatan_bulan_ini), 'Bulan ini'),
      kotak('👥 Uang di petugas', rupiah(uangDiPetugas),
        Number(r.menunggu_verifikasi) > 0 ? `${rupiah(r.menunggu_verifikasi)} menunggu verifikasi` : 'Belum diverifikasi'),
      kotak('🧾 Tagihan tersisa', rupiah(r.tagihan_tersisa), 'Belum dibayar penyewa')),

    peringatan.length ? h('div', { class: 'peringatan-list' }, peringatan) : null,
    h('div', { style: 'margin-top:18px' }, panelAntrean()),

    h('section', { class: 'bagian' },
      h('div', { class: 'baris-judul' },
        h('h3', null, `Sedang disewa (${r.sewa_berlangsung})`),
        h('a', { href: '#sewa', class: 'kecil' }, 'Lihat semua')),
      berlangsung.length
        ? h('div', { class: 'daftar' }, berlangsung.map((s) =>
          h('a', { class: 'item', href: '#sewa/' + s.id },
            h('div', { class: 'item-atas' },
              h('div', null,
                h('div', { class: 'item-judul' }, s.nama_penyewa),
                h('div', { class: 'item-ket' }, `${s.kode} · kembali ${waktu(s.estimasi_kembali)}`)),
              h('div', { class: 'item-nilai' }, rupiah(s.total))),
            h('div', { class: 'item-lencana' },
              lencanaStatusBayar(s.status_bayar),
              s.terlambat ? lencana('Terlambat', 'merah') : null))))
        : kosong('Tidak ada barang yang sedang disewa.'))
  );
}
