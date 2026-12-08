/* Offline-Cache: immer zuerst die neueste Version vom Netz holen, offline aus dem Cache. */
const CACHE = 'ra-rechnungen-v4';
const ASSETS = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/pdf.js', 'js/mail.js', 'js/excel.js', 'vendor/fflate.min.js', 'manifest.webmanifest',
  'vendor/pdf-lib.min.js', 'vendor/fontkit.umd.min.js', 'vendor/qrcode.js', 'vendor/xlsx.mini.min.js',
  'fonts/Carlito-Regular.ttf', 'fonts/Carlito-Bold.ttf', 'fonts/LiberationSans-Regular.ttf', 'fonts/LiberationSans-Bold.ttf',
  'assets/logo-white.png', 'assets/logo-black.png', 'assets/logo-dj-bar.png', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c =>
    fetch(e.request, { cache: 'no-cache' })
      .then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })
      .catch(() => c.match(e.request, { ignoreSearch: true }))));
});
