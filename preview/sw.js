const CACHE = 'aman-v88';
const SHELL = ['./', './index.html', './app.js', './manifest-v2.webmanifest',
  './fonts/Cairo-400.ttf', './fonts/Cairo-600.ttf', './fonts/Cairo-700.ttf', './fonts/Cairo-800.ttf',
  './icons/icon-192-v2.png', './icons/icon-512-v2.png', './icons/maskable-192-v2.png', './icons/maskable-512-v2.png', './icons/apple-touch-icon-v2.png', './icons/favicon-32-v2.png', './icons/header-logo.png', './icons/badge-96-v3.png', './icons/notif-192-v3.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => {}));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isData = url.pathname.endsWith('/data') || url.pathname.endsWith('data.json');
  const isShell = url.origin === location.origin && (/\/$|index\.html$|app\.js$|sw\.js$|manifest\.webmanifest$/.test(url.pathname));
  if (isData) {
    const forced = url.searchParams.has('t');
    if (forced) {
      // user-initiated refresh: go to the network so a real failure surfaces instead of silent cache
      e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); return r; }));
      return;
    }
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); return r; }).catch(() => caches.match(req)));
    return;
  }
  if (isShell) {
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); return r; }).catch(() => caches.match(req).then(m => m || caches.match('./index.html'))));
    return;
  }
  e.respondWith(caches.match(req).then(m => m || fetch(req).then(r => {
    if (r.ok && url.origin === location.origin) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
    return r;
  }).catch(() => caches.match('./index.html'))));
});
