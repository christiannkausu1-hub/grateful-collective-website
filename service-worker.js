/* THE GRATEFUL COLLECTIVE: origin-isolated, network-first app worker. */
const GC_CACHE = 'grateful-collective-v161-origin-isolated';
// Keep these versioned CSS URLs in sync with index.html when either stylesheet changes.
const GC_ASSETS = [
  './index.html',
  './manifest.webmanifest',
  './gc-192.png',
  './gc-512.png',
  './gc-mobile-compact.css?v=2',
  './gc-mobile-native.css?v=6',
  './gc-app-v1.js?v=4'
];
const GC_CACHE_FIRST_PATHS = new Set([
  '/gc-mobile-compact.css',
  '/gc-mobile-native.css',
  '/gc-app-v1.js'
]);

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
    // This origin belongs only to THE GRATEFUL COLLECTIVE. Purge every older
    // cache, including leftovers created by the accidentally served My Finances app.
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key !== GC_CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(GC_CACHE);

    // The two CSS files have versioned URLs in index.html. Serve the cached
    // response immediately on repeat visits instead of waiting for the network.
    if (GC_CACHE_FIRST_PATHS.has(url.pathname)) {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response && response.ok) await cache.put(request, response.clone());
      return response;
    }

    try {
      // Always go to the network for page navigations. Do not reuse a browser
      // HTTP-cache copy of a previous app's login page.
      const response = await fetch(
        request,
        request.mode === 'navigate' ? { cache: 'no-store' } : undefined
      );
      // Keep only static same-origin resources as offline fallbacks. The
      // HTML navigation itself is never written into a request-specific cache.
      if (response && response.ok && request.mode !== 'navigate') {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch (error) {
      // Fallback is deliberately scoped to this app's own cache; never match
      // a response left behind by another app on the same origin.
      const cached = await cache.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const indexUrl = new URL('./index.html', self.registration.scope).href;
        const index = await cache.match(indexUrl);
        if (index) return index;
      }
      return new Response('This page is unavailable offline.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
