// Service worker Nusa Bale: aplikasi tetap bisa dibuka saat sinyal hilang.
// Naikkan VERSI setiap kali ada perubahan besar agar cache diperbarui.
const VERSI = 'nusabale-v2.1.0';
const INTI = [
  './', 'index.html', 'config.js', 'manifest.webmanifest', 'css/app.css',
  'logo.jpeg', 'ikon-192.png', 'ikon-512.png',
  'js/app.js', 'js/db.js', 'js/ui.js', 'js/antrean.js',
  'js/halaman/beranda.js', 'js/halaman/sewa.js', 'js/halaman/inventaris.js',
  'js/halaman/setoran.js', 'js/halaman/kas.js', 'js/halaman/laporan.js',
  'js/halaman/anggota.js', 'js/halaman/profil.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSI).then((c) => c.addAll(INTI)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((k) => Promise.all(k.filter((n) => n !== VERSI).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Data Supabase selalu langsung ke server (tidak di-cache).
  if (url.hostname.endsWith('supabase.co')) return;

  // Pustaka CDN: pakai cache dulu.
  if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(
      caches.match(req).then((c) => c || fetch(req).then((r) => {
        const salin = r.clone();
        caches.open(VERSI).then((cache) => cache.put(req, salin));
        return r;
      }))
    );
    return;
  }

  // File aplikasi: ambil versi terbaru dari jaringan, cadangan dari cache.
  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(req).then((r) => {
        const salin = r.clone();
        caches.open(VERSI).then((cache) => cache.put(req, salin));
        return r;
      }).catch(() => caches.match(req, { ignoreSearch: true }).then((c) => c || caches.match('index.html')))
    );
  }
});
