const CACHE_NAME = 'seriesgym-v1';

const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './src/css/tokens.css',
  './src/css/base.css',
  './src/css/components.css',
  './src/js/config.js',
  './src/js/main.js',
  './src/js/core/format.js',
  './src/js/core/settings.js',
  './src/js/core/timer.js',
  './src/js/core/workout.js',
  './src/js/core/session-tracker.js',
  './src/js/core/stats.js',
  './src/js/storage/settings-store.js',
  './src/js/storage/session-store.js',
  './src/js/storage/history-store.js',
  './src/js/platform/audio.js',
  './src/js/platform/haptics.js',
  './src/js/platform/wake-lock.js',
  './src/js/platform/notifications.js',
  './src/js/ui/render.js',
  './src/js/ui/history-view.js',
  './src/js/pwa/register-sw.js',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/maskable-512.png',
  './assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;

    if (request.mode === 'navigate') {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
    }

    return new Response('Sin conexión', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(networkFirst(request));
});
