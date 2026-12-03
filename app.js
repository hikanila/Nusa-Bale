// =====================================================================
// Nusa Bale – Tahap 1: login, peran, pengaturan anggota, profil
// Membutuhkan SQL supabase/01-tahap1-keamanan.sql sudah dijalankan.
// =====================================================================
(function () {
  'use strict';

  const PERAN = ['anggota', 'bendahara', 'admin'];
  const MODUL_SEGERA = {
    sewa: '📝 Transaksi Sewa',
    inventaris: '🤿 Inventaris Barang',
    setoran: '💵 Setoran Petugas',
    kas: '🏦 Kas Masuk/Keluar',
    laporan: '📊 Laporan Keuangan'
  };

  const $ = (id) => document.getElementById(id);
  const LAYAR = ['layar-memuat', 'layar-konfigurasi', 'layar-login', 'layar-sandi-baru', 'layar-nonaktif', 'aplikasi'];

  // Tautan undangan/reset dari email membawa type=invite / type=recovery di URL.
  // Dibaca sebelum supabase-js membersihkan URL.
  const urlAwal = location.hash + location.search;
  let perluSandiBaru = /type=(invite|recovery)/.test(urlAwal);

  let sb = null;
  let profil = null;

  // ---------- Utilitas ----------
  function tampilkanLayar(id) {
    LAYAR.forEach((l) => { $(l).hidden = l !== id; });
  }

  function pesan(el, teks, jenis) {
    el.textContent = teks || '';
    el.className = 'pesan' + (jenis ? ' ' + jenis : '');
  }

  let toastTimer = null;
  function toast(teks, galat) {
    const t = $('toast');
    t.textContent = teks;
    t.className = galat ? 'galat' : '';
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
  }

  function terjemahkanGalat(err) {
    const m = (err && err.message) || String(err);
    if (/Invalid login credentials/i.test(m)) return 'Email atau kata sandi salah.';
    if (/Email not confirmed/i.test(m)) return 'Email belum dikonfirmasi. Cek kotak masuk email Anda.';
    if (/rate limit/i.test(m)) return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Tidak ada koneksi internet.';
    if (/should be different/i.test(m)) return 'Kata sandi baru harus berbeda dari yang lama.';
    return m;
  }

  async function denganTombol(tombol, fn) {
    tombol.disabled = true;
    try { await fn(); } finally { tombol.disabled = false; }
  }

  // ---------- Inisialisasi ----------
  function konfigurasiValid(c) {
    return c && c.SUPABASE_URL && c.SUPABASE_ANON_KEY &&
      !/GANTI/.test(c.SUPABASE_URL) && !/GANTI/.test(c.SUPABASE_ANON_KEY);
  }

  async function mulai() {
    const cfg = window.NUSABALE_CONFIG;
    if (!window.supabase || !konfigurasiValid(cfg)) {
      tampilkanLayar('layar-konfigurasi');
      return;
    }

    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);

    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') perluSandiBaru = true;
      // Tunda agar tidak memanggil Supabase di dalam callback auth.
      setTimeout(() => tanganiSesi(session), 0);
    });

    pasangFormulir();
  }

  async function tanganiSesi(session) {
    if (!session) {
      profil = null;
      $('info-pengguna').hidden = true;
      tampilkanLayar('layar-login');
      return;
    }

    if (perluSandiBaru) {
      tampilkanLayar('layar-sandi-baru');
      return;
    }

    const { data, error } = await sb
      .from('profil_anggota')
      .select('id, nama_lengkap, peran, aktif')
      .eq('id', session.user.id)
      .maybeSingle();

    if (error || !data) {
      profil = null;
      tampilkanHeader(session.user.email, null);
      tampilkanLayar('layar-nonaktif');
      if (error) toast('Gagal memuat profil: ' + terjemahkanGalat(error), true);
      return;
    }

    profil = data;
    tampilkanHeader(data.nama_lengkap || session.user.email, data.aktif ? data.peran : 'nonaktif');

    if (!data.aktif) {
      tampilkanLayar('layar-nonaktif');
      return;
    }

    terapkanHakAkses();
    tampilkanLayar('aplikasi');
    rute();
  }

  function tampilkanHeader(nama, peran) {
    $('nama-pengguna').textContent = nama;
    $('peran-pengguna').textContent = peran || 'nonaktif';
    $('info-pengguna').hidden = false;
  }

  function terapkanHakAkses() {
    document.querySelectorAll('[data-peran]').forEach((el) => {
      const boleh = el.dataset.peran.split(',').map((s) => s.trim());
      el.hidden = !boleh.includes(profil.peran);
    });
  }

  // ---------- Navigasi ----------
  function rute() {
    if (!profil || !profil.aktif) return;

    let hal = location.hash.replace('#', '') || 'beranda';
    if (hal.includes('=')) hal = 'beranda'; // sisa token dari URL email

    let tampil = hal;
    if (MODUL_SEGERA[hal]) {
      tampil = 'segera';
      $('judul-segera').textContent = MODUL_SEGERA[hal];
    } else if (hal === 'anggota' && profil.peran !== 'admin') {
      tampil = 'beranda';
    } else if (!['beranda', 'anggota', 'profil'].includes(hal)) {
      tampil = 'beranda';
    }

    document.querySelectorAll('[data-halaman]').forEach((s) => {
      s.hidden = s.dataset.halaman !== tampil;
    });
    window.scrollTo(0, 0);

    if (tampil === 'anggota') muatAnggota();
    if (tampil === 'profil') $('input-nama').value = profil.nama_lengkap || '';
  }

  window.addEventListener('hashchange', rute);

  // ---------- Pengaturan anggota (admin) ----------
  async function muatAnggota() {
    const tbody = $('daftar-anggota');
    tbody.replaceChildren(barisInfo('Memuat…'));

    const { data, error } = await sb
      .from('profil_anggota')
      .select('id, nama_lengkap, peran, aktif')
      .order('aktif', { ascending: true })
      .order('nama_lengkap', { ascending: true });

    if (error) {
      tbody.replaceChildren(barisInfo('Gagal memuat: ' + terjemahkanGalat(error)));
      return;
    }
    if (!data.length) {
      tbody.replaceChildren(barisInfo('Belum ada anggota.'));
      return;
    }
    tbody.replaceChildren(...data.map(barisAnggota));
  }

  function barisInfo(teks) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 4;
    td.textContent = teks;
    tr.append(td);
    return tr;
  }

  function barisAnggota(a) {
    const tr = document.createElement('tr');
    const diriSendiri = a.id === profil.id;

    const tdNama = document.createElement('td');
    tdNama.textContent = a.nama_lengkap || '(tanpa nama)';
    if (diriSendiri) {
      const s = document.createElement('div');
      s.className = 'anda';
      s.textContent = 'Akun Anda';
      tdNama.append(s);
    }

    const tdPeran = document.createElement('td');
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Peran ' + (a.nama_lengkap || ''));
    PERAN.forEach((p) => {
      const o = document.createElement('option');
      o.value = p;
      o.textContent = p.charAt(0).toUpperCase() + p.slice(1);
      o.selected = p === a.peran;
      sel.append(o);
    });
    sel.disabled = diriSendiri;
    tdPeran.append(sel);

    const tdAktif = document.createElement('td');
    const cek = document.createElement('input');
    cek.type = 'checkbox';
    cek.checked = !!a.aktif;
    cek.disabled = diriSendiri;
    cek.setAttribute('aria-label', 'Aktif');
    tdAktif.append(cek);

    const tdAksi = document.createElement('td');
    if (!diriSendiri) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Simpan';
      btn.className = 'tombol-sekunder';
      btn.addEventListener('click', () => denganTombol(btn, async () => {
        const { error } = await sb.rpc('atur_anggota', {
          p_id: a.id, p_peran: sel.value, p_aktif: cek.checked
        });
        if (error) { toast('Gagal: ' + terjemahkanGalat(error), true); return; }
        toast('Tersimpan: ' + (a.nama_lengkap || 'anggota'));
        muatAnggota();
      }));
      tdAksi.append(btn);
    }

    tr.append(tdNama, tdPeran, tdAktif, tdAksi);
    return tr;
  }

  // ---------- Formulir ----------
  function pasangFormulir() {
    $('form-login').addEventListener('submit', (e) => {
      e.preventDefault();
      const btn = e.submitter || e.target.querySelector('button[type=submit]');
      const el = $('pesan-login');
      denganTombol(btn, async () => {
        pesan(el, '');
        const { error } = await sb.auth.signInWithPassword({
          email: $('login-email').value.trim(),
          password: $('login-sandi').value
        });
        if (error) pesan(el, terjemahkanGalat(error), 'galat');
        else $('login-sandi').value = '';
      });
    });

    $('tombol-lupa').addEventListener('click', (e) => {
      const email = $('login-email').value.trim();
      const el = $('pesan-login');
      if (!email) { pesan(el, 'Isi email terlebih dahulu.', 'galat'); return; }
      denganTombol(e.currentTarget, async () => {
        const { error } = await sb.auth.resetPasswordForEmail(email, {
          redirectTo: location.origin + location.pathname
        });
        if (error) pesan(el, terjemahkanGalat(error), 'galat');
        else pesan(el, 'Jika email terdaftar, tautan atur ulang kata sandi sudah dikirim.', 'sukses');
      });
    });

    $('form-sandi-baru').addEventListener('submit', (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button[type=submit]');
      const el = $('pesan-sandi-baru');
      denganTombol(btn, async () => {
        const { error } = await sb.auth.updateUser({ password: $('sandi-baru').value });
        if (error) { pesan(el, terjemahkanGalat(error), 'galat'); return; }
        $('sandi-baru').value = '';
        perluSandiBaru = false;
        history.replaceState(null, '', location.pathname);
        toast('Kata sandi tersimpan.');
        const { data } = await sb.auth.getSession();
        tanganiSesi(data.session);
      });
    });

    $('form-nama').addEventListener('submit', (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button[type=submit]');
      const el = $('pesan-nama');
      const nama = $('input-nama').value.trim();
      denganTombol(btn, async () => {
        const { error } = await sb.rpc('ubah_nama_saya', { p_nama: nama });
        if (error) { pesan(el, terjemahkanGalat(error), 'galat'); return; }
        profil.nama_lengkap = nama;
        $('nama-pengguna').textContent = nama;
        pesan(el, 'Nama tersimpan.', 'sukses');
      });
    });

    $('form-ganti-sandi').addEventListener('submit', (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button[type=submit]');
      const el = $('pesan-ganti-sandi');
      denganTombol(btn, async () => {
        const { error } = await sb.auth.updateUser({ password: $('ganti-sandi').value });
        if (error) { pesan(el, terjemahkanGalat(error), 'galat'); return; }
        $('ganti-sandi').value = '';
        pesan(el, 'Kata sandi berhasil diganti.', 'sukses');
      });
    });

    $('tombol-muat-anggota').addEventListener('click', muatAnggota);

    $('tombol-keluar').addEventListener('click', async () => {
      await sb.auth.signOut();
      location.hash = '';
    });
  }

  mulai();
})();
