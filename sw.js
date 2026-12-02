/* Service worker: офлайн-кеш оболочки приложения. Версию менять при каждом релизе. */
const VERSION = 'dragproto-dev';   // в CI перезаписывается на SHA коммита (tools/stamp-sw.mjs)
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './css/fonts.css',
  './js/ui/carSvg.js',
  './js/ui/carArt.js',
  './assets/cars/hero-t1.webp',
  './assets/cars/hero-t2.webp',
  './assets/cars/hero-t3.webp',
  './assets/cars/hero-t4.webp',
  './assets/cars/hero-t5.webp',
  './assets/cars/side-t1.webp',
  './assets/cars/side-t2.webp',
  './assets/cars/side-t3.webp',
  './assets/cars/side-t4.webp',
  './assets/cars/side-t5.webp',
  './js/main.js',
  './js/state.js',
  './js/data/cars.js',
  './js/data/careers.js',
  './js/data/story.js',
  './js/data/tracks.js',
  './assets/cars/index.json',
  './js/sim/engine.js',
  './js/ui/race.js',
  './js/ui/seg.js',
  './js/ui/audio.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png',
  './fonts/russo-cyrillic.woff2',
  './fonts/russo-latin.woff2',
  './fonts/inter-400-cyrillic.woff2',
  './fonts/inter-400-latin.woff2',
  './fonts/inter-600-cyrillic.woff2',
  './fonts/inter-600-latin.woff2',
  './fonts/mono-700-cyrillic.woff2',
  './fonts/mono-700-latin.woff2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => Promise.allSettled(ASSETS.map((a) => c.add(a))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;

  // навигация: сеть → кеш (чтобы обновления прилетали сразу)
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // код (css/js): сначала сеть — иначе правки интерфейса приезжают только со второй загрузки
  if (/\.(css|js)$/.test(new URL(req.url).pathname)) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // статика: отдаём из кеша, но параллельно обновляем (stale-while-revalidate)
  e.respondWith((async () => {
    const cached = await caches.match(req);
    const network = fetch(req).then((res) => {
      if (res && res.status === 200) {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    });
    if (cached) {
      network.catch(() => {});
      return cached;
    }
    return network.catch(() => cached);
  })());
});
