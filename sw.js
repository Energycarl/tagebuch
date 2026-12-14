/*
 * Service Worker: macht die App offline nutzbar.
 * Strategie: Alle App-Dateien werden beim Installieren zwischengespeichert
 * und danach aus dem Cache geliefert (cache first).
 *
 * WICHTIG bei Updates: CACHE_VERSION erhöhen, sonst sieht das iPhone die
 * neuen Dateien nicht. Danach die App einmal schließen und neu öffnen.
 */
const CACHE_VERSION = 'v1';
const CACHE_NAME = `elvanse-tagebuch-${CACHE_VERSION}`;

// Relative Pfade, damit die App auch unter https://name.github.io/repo/ läuft
const FILES = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/app.js',
  './js/util.js',
  './js/ui.js',
  './js/store.js',
  './js/defaults.js',
  './js/stats.js',
  './js/views/heute.js',
  './js/views/essen.js',
  './js/views/todos.js',
  './js/views/verlauf.js',
  './js/views/einstellungen.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  // Alte Cache-Versionen aufräumen
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('elvanse-tagebuch-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).catch(() => {
        // Offline und nicht im Cache: bei Seitenaufrufen die App-Startseite liefern
        if (req.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      });
    })
  );
});
