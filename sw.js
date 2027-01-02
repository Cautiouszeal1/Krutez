// Krutez service worker: lets the site be installed and open while offline.
// Pages and files are always fetched fresh first; a saved copy is used only when the network fails,
// so a new release can never be mixed with old files. Live data (/api/) is never saved.
const CACHE = "krutez-v7";
const SHELL = ['/', '/explorer', '/dashboard', '/explorer.css', '/explorer.js', '/explorer-tools.js', '/explorer-more.js', '/daily-lib.js', '/explorer-money.js', '/explorer-daily.js', '/explorer-ai.js', '/explorer-safe.js', '/markets.html', '/markets.js', '/markets.css', '/widget.html', '/widget.js', '/verify-lib.js', '/verify.wasm', '/qr.js', '/theme.js', '/ga.js', '/pwa.js', '/mark.png', '/favicon.png', '/font.woff2', '/icon-192.png', '/manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => null)))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(r).then(res => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); }
    return res;
  }).catch(() => caches.match(r).then(hit => hit || (r.mode === 'navigate' ? caches.match(u.pathname.startsWith('/explorer') ? '/explorer' : '/') : undefined)).then(x => x || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } }))));
});
