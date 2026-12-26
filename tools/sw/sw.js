/* Poker Crash offline cache. VERSION and FILES are filled in by the build. */
const prefix = `poker-crash:${self.registration.scope}:`;
const cacheName = prefix + VERSION;

self.addEventListener('install', (event) => {
  // No skipWaiting: an update takes over on the next launch, never mid-game.
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith(prefix) && n !== cacheName).map((n) => caches.delete(n)))),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(cacheName).then(async (cache) => {
      const page = request.mode === 'navigate';
      // Query strings (?seed=) never name a different file.
      const hit = await cache.match(page ? './index.html' : request, { ignoreSearch: true, ignoreVary: true });
      return hit ?? fetch(request);
    }),
  );
});
