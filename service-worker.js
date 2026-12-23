/* THE GRATEFUL COLLECTIVE: network-first worker; it never forces a page reload. */
const GC_CACHE = 'grateful-collective-shell-v24-related-panel-child-index-fix';
const GC_ASSETS = ['./index.html', './manifest.webmanifest', './gc-192.png', './gc-512.png'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(GC_CACHE);
    const urls = GC_ASSETS.map(path => new URL(path, self.registration.scope).href);
    await cache.addAll(urls);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('grateful-collective-') && key !== GC_CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        const cache = await caches.open(GC_CACHE);
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch (error) {
      const cached = await caches.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const indexUrl = new URL('./index.html', self.registration.scope).href;
        const index = await caches.match(indexUrl);
        if (index) return index;
      }
      return new Response('This page is unavailable offline.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
