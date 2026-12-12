/* MinaMix · service worker
   Estrategia Cache-First para todos los activos estáticos.
   Rutas relativas para funcionar en GitHub Pages (subdirectorio incluido). */

const CACHE_NAME = 'minamix-v1.2.1';

const ASSETS = [
  './',
  './index.html',
  './css/styles.css',
  './js/main.js',
  './js/app.js',
  './js/game.js',
  './js/board.js',
  './js/config.js',
  './js/generator.js',
  './js/solver.js',
  './js/rng.js',
  './js/logic-worker.js',
  './js/themes.js',
  './js/audio.js',
  './js/stats.js',
  './js/particles.js',
  './js/abacus.js',
  './js/consent.js',
  './js/persistence.js',
  './js/pwa.js',
  './js/ui/render.js',
  './js/ui/dialogs.js',
  './js/ui/consent.js',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      caches
        .match(new URL('./index.html', self.registration.scope).href)
        .then(
          (cached) =>
            cached ||
            fetch(request).catch(() => caches.match(new URL('./index.html', self.registration.scope).href)),
        ),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request));
    }),
  );
});
