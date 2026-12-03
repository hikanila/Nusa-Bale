// Koneksi Supabase + pesan galat yang mudah dipahami.

const cfg = window.NUSABALE_CONFIG || {};

export const konfigurasiValid = !!(
  window.supabase && cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY &&
  !/GANTI/.test(cfg.SUPABASE_URL) && !/GANTI/.test(cfg.SUPABASE_ANON_KEY)
);

export const sb = konfigurasiValid
  ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
  : null;

export function adalahGalatJaringan(err) {
  const m = (err && (err.message || err.details)) || String(err || '');
  return !navigator.onLine || /Failed to fetch|NetworkError|Load failed|network|fetch failed/i.test(m);
}

function galat(error) {
  const e = new Error(pesanGalat(error));
  e.jaringan = adalahGalatJaringan(error);
  return e;
}

export function pesanGalat(err) {
  const m = (err && (err.message || err.error_description)) || String(err);
  if (/Invalid login credentials/i.test(m)) return 'Email atau kata sandi salah.';
  if (/Email not confirmed/i.test(m)) return 'Email belum dikonfirmasi.';
  if (/rate limit/i.test(m)) return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Tidak ada koneksi internet. Coba lagi saat sinyal tersedia.';
  if (/JWT expired/i.test(m)) return 'Sesi berakhir. Silakan masuk lagi.';
  if (/permission denied/i.test(m)) return 'Anda tidak memiliki izin untuk tindakan ini.';
  if (/should be different/i.test(m)) return 'Kata sandi baru harus berbeda dari yang lama.';
  if (/Password should be at least/i.test(m)) return 'Kata sandi terlalu pendek.';
  // Pesan dari fungsi database sudah berbahasa Indonesia; rapikan angka RpNNNN.
  return m.replace(/Rp(\d{4,})/g, (_, n) => 'Rp' + Number(n).toLocaleString('id-ID'));
}

/** Panggil fungsi database; lempar Error berbahasa Indonesia bila gagal. */
export async function rpc(nama, args = {}) {
  const { data, error } = await sb.rpc(nama, args);
  if (error) throw galat(error);
  return data;
}

/** Jalankan query builder; lempar Error bila gagal. */
export async function ambil(query) {
  const { data, error } = await query;
  if (error) throw galat(error);
  return data;
}

// ---------- Cache sederhana untuk dipakai saat offline ----------
export function simpanCache(kunci, data) {
  try { localStorage.setItem('nusabale_cache_' + kunci, JSON.stringify({ waktu: Date.now(), data })); } catch { /* abaikan */ }
}

export function bacaCache(kunci) {
  try { return JSON.parse(localStorage.getItem('nusabale_cache_' + kunci)); } catch { return null; }
}
