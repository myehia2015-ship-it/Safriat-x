// Service Worker — سفريات اكس
// الاستراتيجية:
//   • ملفات التطبيق الثابتة (HTML / CSS / JS / الأيقونات / manifest) → Cache First
//   • أي طلب على Firebase أو على SDK بتاعه → الشبكة دايمًا، ومفيش تخزين لردوده هنا
//   • لو المستخدم أوفلاين ومفيش نسخة متخزنة → صفحة عربية بسيطة
// ⚠️ لازم ترفع CACHE_VERSION مع كل نشر، وإلا المستخدمين هيفضلوا على النسخة القديمة
const CACHE_VERSION = 'sx-static-v13';
const CACHE_PREFIX = 'sx-static-';
const OLD_CACHE_PREFIXES = ['safariat-x-']; // أسماء الكاش القديمة اللي تتمسح في activate

const ASSETS = [
  './',
  './index.html',
  './privacy.html',
  './app.js',
  './styles.css',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './car-sedan.webp',
  './car-mpv.webp',
  './car-minibus.webp',
  './car-h1.webp',
  './brand-lockup.webp'
];

// صفحة "مفيش نت" — مكتوبة هنا عشان مفيش ملف إضافي في المشروع
// نفس ألوان التطبيق الحالية (--bg / --accent / --text من styles.css)
const OFFLINE_HTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>سفريات اكس - مفيش نت</title>
<style>
  html,body{margin:0;height:100%;}
  body{background:#f4f7fb;color:#1b2733;font-family:'Cairo',system-ui,-apple-system,'Segoe UI',sans-serif;
       display:flex;align-items:center;justify-content:center;text-align:center;padding:1.5rem;box-sizing:border-box;}
  .box{max-width:22rem;background:#ffffff;border:1px solid rgba(47,120,196,0.25);border-radius:16px;
       padding:1.8rem 1.4rem;box-shadow:0 4px 24px rgba(47,120,196,0.12);}
  .icon{color:#2f78c4;margin-bottom:0.9rem;}
  h1{font-size:1.15rem;margin:0 0 0.6rem;color:#2f78c4;}
  p{font-size:0.9rem;line-height:1.8;color:#66758a;margin:0 0 1.4rem;}
  button{background:linear-gradient(135deg,#2f78c4,#6aa6e3);color:#fff;border:none;border-radius:14px;
         padding:0.85rem 1.8rem;font-family:inherit;font-size:0.95rem;font-weight:700;cursor:pointer;width:100%;}
</style>
</head>
<body>
  <div class="box">
    <div class="icon">
      <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 20h.01"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/><path d="M5 12.86a10 10 0 0 1 5.17-2.69"/><path d="M19 12.86a10 10 0 0 0-2.01-1.52"/><path d="M2 8.82a15 15 0 0 1 4.18-2.64"/><path d="M22 8.82a15 15 0 0 0-11.29-3.76"/><path d="M2 2l20 20"/>
      </svg>
    </div>
    <h1>مفيش اتصال بالإنترنت</h1>
    <p>التطبيق محتاج نت عشان يجيب الأسعار ويحجز. اتأكد من الشبكة وجرب تاني.</p>
    <button onclick="location.reload()">جرب تاني</button>
  </div>
</body>
</html>`;

function offlineResponse() {
  return new Response(OFFLINE_HTML, {
    status: 503,
    statusText: 'Offline',
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

// أي حاجة ليها علاقة بـ Firebase أو بالـ SDK بتاعه: شبكة بس، من غير كاش
function isFirebaseRequest(url) {
  const h = url.hostname;
  return h.indexOf('firebaseio.com') !== -1 ||
         h.indexOf('firebaseapp.com') !== -1 ||
         h.indexOf('firebaseinstallations.googleapis.com') !== -1 ||
         h.indexOf('identitytoolkit.googleapis.com') !== -1 ||
         h.indexOf('securetoken.googleapis.com') !== -1 ||
         h.indexOf('firebasestorage.googleapis.com') !== -1 ||
         h.indexOf('gstatic.com') !== -1;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => k !== CACHE_VERSION &&
        (k.indexOf(CACHE_PREFIX) === 0 || OLD_CACHE_PREFIXES.some((p) => k.indexOf(p) === 0)))
        .map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;                 // حفظ الحجز (PUT/POST) بيعدي على الشبكة
  const url = new URL(req.url);
  if (isFirebaseRequest(url)) return;               // Firebase: شبكة بس، مفيش كاش لردوده
  if (url.origin !== self.location.origin) return;  // خرائط/Photon/unpkg/Pipedream: سيبها للشبكة

  // التنقل بين الصفحات: Cache First، ولو مفيش نسخة → صفحة "مفيش نت" بالعربي
  if (req.mode === 'navigate') {
    // صفحة المكتب ثلاثي الأبعاد: شبكة الأول، ومنرجعش لـ index.html لو مفيش نت
    if (url.pathname.indexOf('office.html') !== -1) {
      event.respondWith(
        fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const clone = res.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(req, clone)).catch(() => {});
            }
            return res;
          })
          .catch(() => caches.match(req).then((cached) => cached || offlineResponse()))
      );
      return;
    }
    // صفحات الموقع: شبكة الأول عشان أي تعديل يوصل فورًا، والكاش بديل لو مفيش نت
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req)
          .then((cached) => cached || caches.match('./index.html'))
          .then((cached) => cached || offlineResponse()))
    );
    return;
  }

  // باقي ملفات التطبيق: Cache First، وأي نسخة جديدة بنخزنها
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      }).catch(() => Response.error());
    })
  );
});
