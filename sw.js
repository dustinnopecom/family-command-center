/* Gatlin TV Network service worker: cache poster/image media on-device so
   repeat rotations reuse images instead of re-downloading them.

   Videos are deliberately NOT intercepted. The v1 worker fetched the whole
   MP4 before responding on a cache miss (and loaded the whole file into
   memory to answer range requests), which blocked streaming start and
   caused black cards on fresh load. Letting the browser handle video
   natively gives proper range streaming; the HTTP cache still applies.
   Bumping the cache name makes activate() delete the old v1 cache
   (including its stored videos) on existing TVs. */
const CACHE = 'gatlin-tv-media-v2';
const MAX_ENTRIES = 80;

self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isCacheableImage(url) {
  return url.pathname.includes('/tv-event-images/') &&
    /\.(webp|png|jpg|jpeg)$/i.test(url.pathname);
}

async function trimCache(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_ENTRIES; i++) {
    await cache.delete(keys[i]);
  }
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  /* Never intercept video or range requests: native streaming only. */
  if (e.request.method !== 'GET' || url.origin !== self.location.origin ||
      e.request.headers.get('range') || !isCacheableImage(url)) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(url.href);
    if (hit) return hit;
    const net = await fetch(e.request);
    if (net.ok) {
      await cache.put(url.href, net.clone());
      trimCache(cache);
    }
    return net;
  })());
});
