// Service Worker بسيط لـ سفريات اكس - كاش أساسي للملفات الثابتة
const CACHE_NAME = 'safariat-x-v14';
const ASSETS = [
  './',
  './index.html',
  './app.js',
  './styles.css',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  // شبكة أولاً للـ API، كاش للصفحات الثابتة
  if (event.request.url.includes('firebase') || event.request.url.includes('gstatic') ||
      event.request.url.includes('tiles.openfreemap.org') || event.request.url.includes('photon.komoot.io') ||
      event.request.method !== 'GET') {
    return; // سيب الشبكة تتعامل
  }
  // الصفحة نفسها: الشبكة أولاً عشان أي تحديث يظهر فوراً، والكاش احتياطي لو مفيش نت
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', clone));
        return res;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      return cached || fetch(event.request).then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return res;
      }).catch(() => cached);
    })
  );
});
