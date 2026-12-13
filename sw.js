/* Gatlin TV Network service worker: cache media on-device so repeat
   rotations reuse videos instead of re-downloading them. */
const CACHE = 'gatlin-tv-media-v1';

self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isMedia(url) {
  return url.pathname.includes('/tv-event-images/') &&
    /\.(mp4|webp|png|jpg|jpeg)$/i.test(url.pathname);
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !isMedia(url)) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    let resp = await cache.match(url.href);
    if (!resp) {
      const net = await fetch(url.href);
      if (net.ok) { cache.put(url.href, net.clone()); resp = net; }
      else return net;
    }
    const range = e.request.headers.get('range');
    if (range) {
      const buf = await resp.clone().arrayBuffer();
      const m = /bytes=(\d+)-(\d*)/.exec(range);
      if (m) {
        const start = parseInt(m[1], 10);
        const end = m[2] ? Math.min(parseInt(m[2], 10), buf.byteLength - 1) : buf.byteLength - 1;
        return new Response(buf.slice(start, end + 1), {
          status: 206,
          headers: {
            'Content-Type': resp.headers.get('Content-Type') || 'video/mp4',
            'Content-Range': 'bytes ' + start + '-' + end + '/' + buf.byteLength,
            'Content-Length': String(end - start + 1),
            'Accept-Ranges': 'bytes'
          }
        });
      }
    }
    return resp;
  })());
});
