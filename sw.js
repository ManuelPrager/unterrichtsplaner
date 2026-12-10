// Service Worker: speichert NUR den App-Code für den Offline-Start.
// Daten (OneDrive, Anmeldung) werden hier nie zwischengespeichert.
const CACHE = 'planer-v9';
const FILES = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './vendor/msal-browser.min.js',
  './js/app.js', './js/config.js', './js/util.js', './js/dates.js', './js/store.js',
  './js/auth.js', './js/sync.js', './js/theme.js', './js/drag.js', './js/files.js', './js/views/dialogs.js', './js/views/today.js', './js/students.js', './js/tabelle.js',
  './js/views/susnotes.js', './js/views/ideas.js', './js/views/classes.js', './js/ferien.js', './js/views/countdown.js', './js/views/layout.js', './js/views/talks.js', './js/views/raster.js', './js/views/overview.js', './js/views/jahresplan.js', './js/views/planblock.js', './js/jahresplan.js', './js/planimport.js',
  './js/views/common.js', './js/views/week.js', './js/views/lesson.js', './js/views/template.js', './js/views/settings.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Netz zuerst (immer die neueste Version), bei fehlendem Netz aus dem Speicher
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))),
  );
});
