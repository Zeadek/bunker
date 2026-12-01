const CACHE_NAME = 'bunker-p2p-v2';
const PRECACHE_URLS = ['./', './index.html', './manifest.json', './icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function networkFirstWithTimeout(request, timeoutMs) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  const controller = new AbortController();
  const timer = cached ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const response = await fetch(request, { signal: controller.signal });
    if (timer) clearTimeout(timer);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    if (timer) clearTimeout(timer);
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const fallback = await cache.match('./index.html');
      if (fallback) return fallback;
    }
    throw new Error('Offline and not cached');
  }
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Give slow 2G/E connections up to 4.5s for navigation/assets if cached copy exists
  const timeoutMs = event.request.mode === 'navigate' ? 4000 : 5000;
  event.respondWith(networkFirstWithTimeout(event.request, timeoutMs));
});
