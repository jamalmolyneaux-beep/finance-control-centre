// Offline support: always fetch the latest app when online; fall back to the saved copy offline.
// Bump VERSION when releasing so phones pick up the new files.
const VERSION = 'fcc-v1.10.0';
const FILES = [
  "./",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "index.html",
  "manifest.webmanifest",
  "src/app/core.js",
  "src/app/demo.js",
  "src/app/evidence.js",
  "src/app/forms.js",
  "src/app/main.js",
  "src/app/store.js",
  "src/app/ui.js",
  "src/app/views/biz-views.js",
  "src/app/views/common.js",
  "src/app/views/debts.js",
  "src/app/views/main-views.js",
  "src/app/views/record.js",
  "src/app/views/reports.js",
  "src/app/views/search.js",
  "src/app/views/settings.js",
  "src/app/views/setup.js",
  "src/app/views/transactions.js",
  "src/engine/budget.js",
  "src/engine/business.js",
  "src/engine/debts.js",
  "src/engine/defaults.js",
  "src/engine/exporter.js",
  "src/engine/index.js",
  "src/engine/investments.js",
  "src/engine/ledger.js",
  "src/engine/savings.js",
  "src/engine/search.js",
  "src/engine/snapshots.js",
  "src/engine/tax.js",
  "src/engine/transactions.js",
  "src/engine/util.js",
  "src/styles.css",
  "vendor/pdfjs/pdf.min.js",
  "vendor/pdfjs/pdf.worker.min.js"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin !== location.origin) {
    // Fonts and the optional receipt reader: cache after first use.
    e.respondWith(caches.open(VERSION + '-ext').then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; })));
    return;
  }
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const offline = () => c.match(e.request, { ignoreSearch: true });
    const timeout = new Promise((res) => setTimeout(res, 4000));
    const net = fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; });
    // Network first; if it's slow (> 4s) or fails, use the saved copy.
    const r = await Promise.race([net.catch(() => null), timeout.then(() => null)]);
    if (r) return r;
    return (await offline()) || net;
  }));
});
