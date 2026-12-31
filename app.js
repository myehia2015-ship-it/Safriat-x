// ========== FIREBASE CONFIG ==========
const firebaseConfig = {
  apiKey: "AIzaSyAaMwKKhC5MSVsFlPuv7FKEBAJnGq7_DH8",
  authDomain: "safariat-x.firebaseapp.com",
  databaseURL: "https://safariat-x-default-rtdb.firebaseio.com",
  projectId: "safariat-x",
  storageBucket: "safariat-x.firebasestorage.app",
  messagingSenderId: "683181081137",
  appId: "1:683181081137:web:b4f51e26645b6485d98b10",
  measurementId: "G-ZW5QLHQTVR"
};

let firebaseReady = false;
let db = null;
let auth = null;
try {
  firebase.initializeApp(firebaseConfig);

  // ========== APP CHECK (reCAPTCHA Enterprise) ==========
  // معزول في try/catch مستقل: لو فشل، الموقع يكمل شغل عادي بدل ما يقف بالكامل
  try {
    const appCheck = firebase.appCheck();
    appCheck.activate(
      new firebase.appCheck.ReCaptchaEnterpriseProvider('6LeUpqItAAAAAJjBFRWxuMcmP-igWL2G-J8-L2AF'),
      true // isTokenAutoRefreshEnabled
    );
  } catch (appCheckErr) {
    console.error('App Check init error (booking will continue without it):', appCheckErr);
  }

  db = firebase.database();
  auth = firebase.auth();
  firebaseReady = true;
} catch (e) {
  console.error('Firebase init error:', e);
  firebaseReady = false;
}

// ========== طبقة كاش للبيانات الثابتة (localStorage) ==========
// بتخزن بس بيانات بتتغير نادرًا (إعدادات وأسعار). ممنوع تمامًا تتخزن هنا:
// الحجوزات، بيانات المستخدمين، طلبات السواقين، أي بيانات من لوحة الأدمن،
// وأي سعر نهائي لحجز — السعر النهائي بيتحسب ويتأكد وقت الحجز نفسه.
const SX_CACHE_PREFIX = 'sx_cache_';
const SX_CACHE_TTL_MS = 60 * 60 * 1000; // ساعة واحدة للإعدادات والأسعار

// بترجع { t: وقت التخزين, v: القيمة } أو null. النسخة التالفة بتتشال وبتتجاهل.
function sxCacheRead(key) {
  const k = SX_CACHE_PREFIX + key;
  let raw = null;
  try { raw = localStorage.getItem(k); } catch (e) { return null; } // localStorage ممنوع / مساحة ممتلئة
  if (!raw) return null;
  let entry = null;
  try { entry = JSON.parse(raw); } catch (e) { entry = null; }
  if (!entry || typeof entry !== 'object' || typeof entry.t !== 'number' || !('v' in entry)) {
    try { localStorage.removeItem(k); } catch (e) {}
    return null;
  }
  return entry;
}

function sxCacheWrite(key, value) {
  try {
    localStorage.setItem(SX_CACHE_PREFIX + key, JSON.stringify({ t: Date.now(), v: value }));
    return true;
  } catch (e) {
    return false; // مساحة ممتلئة / وضع خاص: التطبيق يكمل عادي من غير كاش
  }
}

// getCached(key, fetchFn, ttlMs) — بترجع Promise دايمًا:
// - نسخة أحدث من ttlMs → ترجعها فورًا من غير أي طلب شبكة
// - نسخة قديمة → ترجع القديمة فورًا وتحدّث في الخلفية
// - مفيش نسخة → تسحب من Firebase وتخزنها، ولو السحب فشل ترجع null (التطبيق يكمل بالمدمج)
function getCached(key, fetchFn, ttlMs) {
  const ttl = (typeof ttlMs === 'number') ? ttlMs : SX_CACHE_TTL_MS;
  const entry = sxCacheRead(key);
  if (entry && (Date.now() - entry.t) < ttl) return Promise.resolve(entry.v);
  if (entry) {
    Promise.resolve().then(fetchFn).then((fresh) => {
      if (fresh !== undefined && fresh !== null) sxCacheWrite(key, fresh);
    }).catch((err) => {
      console.info('[cache] تحديث ' + key + ' فشل:', err && (err.code || err.message));
    });
    return Promise.resolve(entry.v);
  }
  return Promise.resolve().then(fetchFn).then((fresh) => {
    if (fresh !== undefined && fresh !== null) sxCacheWrite(key, fresh);
    return (fresh === undefined) ? null : fresh;
  }).catch((err) => {
    console.info('[cache] سحب ' + key + ' فشل:', err && (err.code || err.message));
    return null;
  });
}

// مسح الكاش يدويًا من الكونسول: sxCacheClear()
function sxCacheClear() {
  let n = 0;
  try {
    Object.keys(localStorage).forEach((k) => {
      if (k.indexOf(SX_CACHE_PREFIX) === 0) { localStorage.removeItem(k); n++; }
    });
  } catch (e) {}
  console.info('[cache] اتمسح ' + n + ' مفتاح');
  return n;
}

// عرض اللي متخزن دلوقتي وعمره بالدقايق: sxCacheInfo()
function sxCacheInfo() {
  const out = [];
  try {
    Object.keys(localStorage).forEach((k) => {
      if (k.indexOf(SX_CACHE_PREFIX) !== 0) return;
      const entry = sxCacheRead(k.slice(SX_CACHE_PREFIX.length));
      out.push({ key: k, ageMinutes: entry ? Math.round((Date.now() - entry.t) / 60000) : null });
    });
  } catch (e) {}
  if (console.table) console.table(out); else console.log(out);
  return out;
}
window.sxCacheClear = sxCacheClear;
window.sxCacheInfo = sxCacheInfo;

// ========== إعدادات/أسعار من Firebase (اختياري) ==========
// القيم الافتراضية مدمجة في الكود (CAR_RATES / distances / cityDistances تحت).
// لو عايز تغيّر الأسعار من غير نشر، حط العقد ده تحت /settings في Firebase
// (مع السماح بالقراءة في الـ Rules)، والتطبيق هيقراه مرة كل ساعة.
//   carRates: { 'سيدان': { short: 8.5, long: 7 }, '7 ركاب': { short: 10, long: 10 }, '14 راكب': { short: 12, long: 12 } }
//   longTripKm, airportMinPrice, roadFactor
//   distances / cityDistances: نفس شكل الجداول اللي تحت بالظبط
// أي قيمة شكلها غلط بتترمي، والتطبيق يكمل بالمدمج.
const SX_SETTINGS_PATH = 'settings'; // خليها null لو مش عايز القراءة دي خالص

function sxIsNum(v, min, max) {
  return typeof v === 'number' && isFinite(v) && v >= min && v <= max;
}

// بيدمج جدول مسافات ({ 'من': { 'إلى': كم } }) في الجدول المدمج — القيم الرقمية المعقولة بس
function sxMergeDistanceTable(target, incoming) {
  if (!incoming || typeof incoming !== 'object') return 0;
  let n = 0;
  Object.keys(incoming).forEach((from) => {
    const row = incoming[from];
    if (!row || typeof row !== 'object') return;
    if (!target[from] || typeof target[from] !== 'object') target[from] = {};
    Object.keys(row).forEach((to) => {
      if (sxIsNum(row[to], 1, 5000)) { target[from][to] = row[to]; n++; }
    });
  });
  return n;
}

async function loadStaticSettings() {
  try {
    if (!SX_SETTINGS_PATH || !firebaseReady || !db) return null;
    await waitForAuth(5000);
    const settings = await getCached(SX_SETTINGS_PATH,
      () => db.ref(SX_SETTINGS_PATH).once('value').then((snap) => snap.val()),
      SX_CACHE_TTL_MS);
    if (!settings || typeof settings !== 'object') return null;

    let changed = 0;
    const rates = settings.carRates;
    if (rates && typeof rates === 'object') {
      Object.keys(CAR_RATES).forEach((car) => {
        const r = rates[car];
        if (!r || typeof r !== 'object') return;
        if (sxIsNum(r.short, 1, 200)) { CAR_RATES[car].short = r.short; changed++; }
        if (sxIsNum(r.long, 1, 200)) { CAR_RATES[car].long = r.long; changed++; }
      });
    }
    if (sxIsNum(settings.longTripKm, 50, 2000)) { LONG_TRIP_KM = settings.longTripKm; changed++; }
    if (sxIsNum(settings.airportMinPrice, 0, 50000)) { AIRPORT_MIN_PRICE = settings.airportMinPrice; changed++; }
    if (sxIsNum(settings.roadFactor, 1, 3)) { ROAD_FACTOR = settings.roadFactor; changed++; }
    changed += sxMergeDistanceTable(distances, settings.distances);
    changed += sxMergeDistanceTable(cityDistances, settings.cityDistances);

    if (changed) {
      console.info('[settings] اتطبق ' + changed + ' قيمة من Firebase');
      // نحدّث السعر المعروض لو المستخدم مختار وجهة بالفعل
      if (typeof autoCalcPrice === 'function') autoCalcPrice();
    }
    return settings;
  } catch (e) {
    console.info('[settings] مقدرناش نقرا الإعدادات، بنكمل بالقيم المدمجة:', e && (e.code || e.message));
    return null;
  }
}

// ========== نظام الأدوار: عميل (anonymous) / سائق / أدمن ==========
// window.__currentRole: null (لسه مش معروف) | 'client' | 'driver' | 'admin'
window.__currentRole = null;
window.__authReady = false; // بيبقى true أول ما نعرف حالة auth + role بشكل نهائي

function refreshCurrentRole(user) {
  if (!user) {
    window.__currentRole = null;
    window.__authReady = true;
    return Promise.resolve(null);
  }
  if (user.isAnonymous) {
    window.__currentRole = 'client';
    window.__authReady = true;
    return Promise.resolve('client');
  }
  // مستخدم حقيقي (إيميل/باسورد) - نتحقق من /roles/{uid} في الداتابيز
  return db.ref('roles/' + user.uid).once('value')
    .then((snap) => {
      const role = snap.val(); // 'admin' أو 'driver' أو null
      window.__currentRole = role || null;
      window.__authReady = true;
      return window.__currentRole;
    })
    .catch((err) => {
      console.error('تعذر قراءة role المستخدم:', err);
      window.__currentRole = null;
      window.__authReady = true;
      return null;
    });
}

if (firebaseReady) {
  auth.onAuthStateChanged((user) => {
    window.__authReady = false;
    if (!user) {
      // مفيش مستخدم مسجل خالص -> نسجله كـ anonymous تلقائيًا (عميل)
      auth.signInAnonymously().catch((err) => {
        console.error('فشل تسجيل الدخول التلقائي:', err);
        window.__authReady = true;
      });
      return; // هيدخل تاني onAuthStateChanged بعد ما signInAnonymously تنجح
    }
    refreshCurrentRole(user);
  });
}

// اختصار مخفي: 5 ضغطات على اللوجو خلال ثانيتين تفتح تسجيل دخول الأدمن
let __logoTapCount = 0;
let __logoTapTimer = null;
function handleLogoTap() {
  __logoTapCount++;
  if (__logoTapTimer) clearTimeout(__logoTapTimer);
  __logoTapTimer = setTimeout(() => { __logoTapCount = 0; }, 2000);
  if (__logoTapCount >= 5) {
    __logoTapCount = 0;
    clearTimeout(__logoTapTimer);
    openAdminPanel();
  }
}

// MAP INIT
// خرائط MapLibre GL بستايل OpenFreeMap: مجانية للاستخدام التجاري، من غير مفتاح
// ولا حساب ولا كارت. البحث من Photon (بحث عن أي مكان/عنوان فوق بيانات OpenStreetMap).
const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const PHOTON_URL = 'https://photon.komoot.io/api/';
// حدود مصر (غرب-جنوب-شرق-شمال) عشان البحث ميرجعش أماكن بره البلد
const EG_BBOX = '24.5,22.0,36.9,31.7';
let map, userMarker;
let currentInput = 'to';
let selectedLocation = '';
// أسعار الكيلومتر لكل نوع عربية. السيدان: الرحلة اللي فوق 300 كم بتتحسب كلها بـ7 ج.م/كم (قرار المالك)
let LONG_TRIP_KM = 300; // ممكن تتغير من /settings في Firebase (شوف loadStaticSettings)
const CAR_RATES = {
  'سيدان':    { short: 8.5, long: 7 },
  '7 ركاب':   { short: 10,  long: 10 },
  '14 راكب':  { short: 16,  long: 16 },
};
// الحد الأدنى لأي رحلة جوه نفس المحافظة (نقطة الالتقاء ونقطة الإنزال في نفس المحافظة)
let SAME_GOV_MIN_PRICE = 500; // ممكن تتغير من /settings

// Init main map (MapLibre GL + OpenFreeMap - مجاني، من غير مفتاح ولا حساب)
let mapInitStarted = false;
let mapsReady = false;

// Init main map
let fromMarker = null;
let destMarkerGlobal = null;
let userLat = 30.0444, userLng = 31.2357;
let fromMapPickCoords = null; // إحداثيات الانطلاق لو اتحددت ببحث أو بدبوس على الخريطة
let fromGovHint = null;       // المحافظة اللي المكان تابع ليها (لو اسمه مش في القايمة)
let destGovHint = null;

function addMapMarker(lat, lng, title) {
  if (!map) return null;
  const el = document.createElement('div');
  el.style.cssText = 'width:18px;height:18px;background:#2f78c4;border-radius:50%;border:3px solid #fff;box-shadow:0 0 12px rgba(47,120,196,0.8);cursor:pointer;';
  if (title) el.title = title;
  return new maplibregl.Marker({ element: el, anchor: 'center' })
    .setLngLat([lng, lat])
    .addTo(map);
}

function removeMarker(m) {
  if (m) { try { m.remove(); } catch (e) {} }
}

function setMapView(lat, lng, zoom) {
  if (!map) return;
  if (zoom) map.jumpTo({ center: [lng, lat], zoom: zoom });
  else map.jumpTo({ center: [lng, lat] });
}

function fitTwoPoints(lat1, lng1, lat2, lng2) {
  if (!map) return;
  const b = new maplibregl.LngLatBounds([lng1, lat1], [lng1, lat1]);
  b.extend([lng2, lat2]);
  map.fitBounds(b, { padding: { top: 80, bottom: 30, left: 40, right: 40 }, maxZoom: 14 });
}

let activePopup = null;
function markerPopup(marker, html) {
  if (!map || !marker) return;
  if (activePopup) { try { activePopup.remove(); } catch (e) {} }
  activePopup = new maplibregl.Popup({ offset: 16, closeButton: false, className: 'sx-popup', maxWidth: '230px' })
    .setLngLat(marker.getLngLat())
    .setHTML(html)
    .addTo(map);
}

// الخريطة بتكتب الاسم بالإنجليزي والعربي مع بعض (Cairo القاهرة). بنخليها بالعربي بس
function localizeMapLabels() {
  if (!map) return;
  try {
    map.getStyle().layers.forEach(l => {
      if (l.type !== 'symbol' || !l.layout) return;
      if (!JSON.stringify(l.layout['text-field'] || '').includes('name:nonlatin')) return;
      map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:nonlatin'], ['get', 'name']]);
    });
  } catch (e) { console.warn('label localize failed', e); }
}

// لو الخريطة مش اتحملت (متصفح قديم من غير WebGL أو شبكة): الصفحة تكمل شغل عادي
function showMapFallback() {
  mapsReady = false;
  const el = document.getElementById('map');
  if (el) {
    el.innerHTML = '<div style="height:100%;display:flex;align-items:center;justify-content:center;padding:1.5rem;text-align:center;color:#eee;background:#1a1a1a;font-size:0.9rem;line-height:1.7;">الخريطة مش متاحة دلوقتي<br>تقدر تختار وجهتك من القايمة عادي</div>';
  }
}

function initMap() {
  if (mapInitStarted) return;
  mapInitStarted = true;

  document.getElementById('location-text').textContent = '📡 جاري تحديد موقعك...';
  document.getElementById('from-text').textContent = 'جاري تحديد موقعك...';

  try {
    if (!window.maplibregl) throw new Error('maplibre not loaded');
    // بلجن RTL: من غيره أسماء الأماكن العربي بتظهر حروفها معكوسة على الخريطة.
    // بلجن مجاني من jsDelivr (من غير مفتاح). لو مااتحملش الخريطة تفضل شغالة والحجز عادي.
    try {
      if (maplibregl.getRTLTextPluginStatus() === 'unavailable') {
        maplibregl.setRTLTextPlugin('https://cdn.jsdelivr.net/npm/@mapbox/mapbox-gl-rtl-text@0.2.3/mapbox-gl-rtl-text.min.js', true);
      }
    } catch (e) { console.warn('rtl plugin not set', e); }
    map = new maplibregl.Map({
      container: 'map',
      style: MAP_STYLE_URL,
      center: [userLng, userLat],
      zoom: 12,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    // الهيدر فوق الخريطة: بندفع مركز الخريطة لتحت شوية عشان الدبابيس
    // والكلام اللي فوقها ميروحش تحت الهيدر
    map.setPadding({ top: 56, bottom: 10, left: 20, right: 20 });
    map.on('style.load', localizeMapLabels);
    mapsReady = true;
  } catch (e) {
    console.error('Map init error:', e);
    showMapFallback();
  }
  startGeolocation();
}

function startGeolocation() {
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(pos => {
      userLat = pos.coords.latitude;
      userLng = pos.coords.longitude;
      setMapView(userLat, userLng, 15);

      const nearest = getNearestGov(userLat, userLng);
      removeMarker(fromMarker);
      fromMarker = addMapMarker(userLat, userLng, 'موقعك');

      document.getElementById('location-text').textContent = '📍 ' + nearest;
      document.getElementById('from-text').textContent = nearest;
      document.getElementById('from-text').style.color = 'var(--text)';
      document.getElementById('from-gps-icon').textContent = '✓';
      autoCalcPrice();
    }, () => {
      document.getElementById('location-text').textContent = '⚠️ فعّل الموقع من إعدادات المتصفح';
      document.getElementById('from-text').textContent = 'اختار نقطة الانطلاق';
      document.getElementById('from-text').style.color = '';
      showToast('⚠️ الموقع مش مفعّل، فعّله من إعدادات المتصفح أو اختار نقطة الانطلاق بنفسك');
    }, { enableHighAccuracy: true, timeout: 10000 });
  } else {
    document.getElementById('location-text').textContent = '⚠️ المتصفح مش بيدعم تحديد الموقع';
    document.getElementById('from-text').textContent = 'اختار نقطة الانطلاق';
    document.getElementById('from-text').style.color = '';
  }
}

function getNearestGov(lat, lng) {
  let nearest = 'القاهرة';
  let minDist = Infinity;
  for (const [name, coords] of Object.entries(govCoords)) {
    const d = Math.sqrt(Math.pow(lat - coords[0], 2) + Math.pow(lng - coords[1], 2));
    if (d < minDist) { minDist = d; nearest = name; }
  }
  return nearest;
}

function openFromModal() {
  currentInput = 'from';
  document.getElementById('modal-title').textContent = 'اختار مدينة الانطلاق';
  ensurePinRow('from');
  const sugBox = document.getElementById('modal-suggestions');
  const gpsBtnId = 'gps-suggestion';
  if (!document.getElementById(gpsBtnId)) {
    const gpsDiv = document.createElement('div');
    gpsDiv.id = gpsBtnId;
    gpsDiv.className = 'suggestion';
    gpsDiv.style.background = 'rgba(47,120,196,0.12)';
    gpsDiv.style.borderRadius = '10px';
    gpsDiv.style.marginBottom = '0.5rem';
    gpsDiv.innerHTML = `<span class="sug-icon">📡</span><div><div class="sug-text" style="color:#2f78c4;font-weight:700;">تحديد تلقائي من GPS</div><div class="sug-sub">موقعك الحالي</div></div>`;
    gpsDiv.onclick = () => {
      useGPSForFrom();
      document.getElementById('input-modal').classList.remove('visible');
    };
    sugBox.insertBefore(gpsDiv, sugBox.firstChild);
  }
  document.getElementById('input-modal').classList.add('visible');
  document.getElementById('modal-input').value = '';
  filterSuggestions('');
}

function useGPSForFrom() {
  if (!navigator.geolocation) {
    showToast('الـ GPS مش شغال على جهازك');
    return;
  }
  showToast('📡 جاري تحديد موقعك...');
  navigator.geolocation.getCurrentPosition(pos => {
    userLat = pos.coords.latitude;
    userLng = pos.coords.longitude;
    const nearest = getNearestGov(userLat, userLng);
    document.getElementById('from-text').textContent = nearest;
    document.getElementById('from-text').style.color = 'var(--text)';
    document.getElementById('from-gps-icon').textContent = '✓';
    document.getElementById('location-text').textContent = '📍 ' + nearest;
    removeMarker(fromMarker);
    fromMarker = addMapMarker(userLat, userLng, 'موقعك');
    markerPopup(fromMarker, `<b>📍 موقعك: ${nearest}</b><br><br>
      <button onclick="openGoogleMaps(${userLat},${userLng})"
        class="gmap-btn">
        افتح في Google Maps
      </button>`);
    setMapView(userLat, userLng, 15);
    autoCalcPrice();
    showToast('✅ تم تحديد موقعك: ' + nearest);
  }, () => {
    showToast('❌ مقدرناش نحدد موقعك، اختاره بنفسك');
  }, { enableHighAccuracy: true, timeout: 8000 });
}

// وضع "ظبط نقطة الانطلاق بدقة": بيثبت دبوس في نص الخريطة والمستخدم بيحرك الخريطة تحته
// (بالظبط زي أوبر/كريم) عشان يوصل لمكانه الفعلي لو الـ GPS مش دقيق 100%
let fineTuneMode = false;
const FT_ICON_CROSS = '<svg style="color:#0f766e" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>';
const FT_ICON_CHECK = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';
function toggleFineTune() {
  if (!map) { showToast('⚠️ الخريطة لسه بتحمّل، استنى لحظة'); return; }
  const pin = document.getElementById('center-pin');
  const btn = document.getElementById('fine-tune-btn');
  fineTuneMode = !fineTuneMode;

  if (fineTuneMode) {
    { removeMarker(fromMarker); fromMarker = null; }
    pin.classList.add('active');
    btn.innerHTML = FT_ICON_CHECK;
    btn.classList.add('active');
    btn.setAttribute('aria-label', 'تأكيد نقطة الانطلاق');
    setMapView(userLat, userLng, 17);
    map.on('movestart', onFineTuneMoveStart);
    map.on('moveend', onFineTuneMoveEnd);
    showToast('📍 حرّك الخريطة عشان تظبط نقطة الانطلاق بالظبط');
  } else {
    map.off('movestart', onFineTuneMoveStart);
    map.off('moveend', onFineTuneMoveEnd);
    pin.classList.remove('active', 'dragging');

    const center = map.getCenter();
    userLat = center.lat;
    userLng = center.lng;
    const nearest = getNearestGov(userLat, userLng);
    document.getElementById('from-text').textContent = nearest;
    document.getElementById('from-text').style.color = 'var(--text)';
    document.getElementById('from-gps-icon').textContent = '✓';
    document.getElementById('location-text').textContent = '📍 ' + nearest;

    fromMarker = addMapMarker(userLat, userLng, 'موقعك');
    btn.innerHTML = FT_ICON_CROSS;
    btn.classList.remove('active');
    btn.setAttribute('aria-label', 'ظبط نقطة الانطلاق بدقة');
    autoCalcPrice();
    showToast('✅ اتحددت نقطة انطلاقك بدقة');
  }
}
function onFineTuneMoveStart() { document.getElementById('center-pin').classList.add('dragging'); }
function onFineTuneMoveEnd() { document.getElementById('center-pin').classList.remove('dragging'); }

function centerMapOnGov(name) {
  const coords = placeCoords(name);
  if (!map || !coords) return;

  removeMarker(fromMarker);
  fromMarker = addMapMarker(coords[0], coords[1], name);
  markerPopup(fromMarker, `
    <b>📍 الانطلاق: ${name}</b><br><br>
    <button onclick="openGoogleMaps(${coords[0]},${coords[1]},'${name}')" 
      class="gmap-btn">
      افتح في Google Maps
    </button>
  `);
  setMapView(coords[0], coords[1], 9);
  userLat = coords[0];
  userLng = coords[1];
}

function showBothMarkers(toName) {
  const destCoords = placeCoords(toName);
  if (!map || !destCoords) return;

  removeMarker(destMarkerGlobal);
  destMarkerGlobal = addMapMarker(destCoords[0], destCoords[1], toName);
  markerPopup(destMarkerGlobal, `
    <b>🎯 الوجهة: ${toName}</b><br><br>
    <button onclick="openGoogleMaps(${destCoords[0]},${destCoords[1]},'${toName}')"
      class="gmap-btn">
      افتح في Google Maps
    </button>
  `);

  if (userLat && userLng) {
    fitTwoPoints(userLat, userLng, destCoords[0], destCoords[1]);
  } else {
    setMapView(destCoords[0], destCoords[1], 9);
  }
}

// TOAST NOTIFICATION
function showToast(msg) {
  let toast = document.getElementById('toast-msg');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast-msg';
    toast.style.cssText = 'position:fixed;top:5rem;left:50%;transform:translateX(-50%);pointer-events:none;width:max-content;max-width:90vw;background:#222;color:#fff;padding:0.7rem 1.2rem;border-radius:50px;font-size:0.9rem;font-weight:600;z-index:9999;box-shadow:0 4px 20px rgba(0,0,0,0.4);transition:opacity 0.3s;white-space:normal;text-align:center;font-family:Cairo,sans-serif;border:1px solid rgba(47,120,196,0.3);';
    document.body.appendChild(toast);
  }
  toast.style.top = '5rem'; toast.style.bottom = 'auto';
  toast.textContent = msg;
  toast.style.opacity = '1';
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { toast.style.opacity = '0'; }, 2500);
}

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('screen-' + name).classList.add('active');
  if (name === 'home' && !map) initMap();
  if (name === 'trips') renderTrips();
}

function renderTrips() {
  const list = document.getElementById('trips-list');
  const noTrips = document.getElementById('no-trips');
  if (!bookings || bookings.length === 0) {
    list.innerHTML = '';
    noTrips.style.display = 'block';
    return;
  }
  noTrips.style.display = 'none';
  const carIcon = { 'سيدان':'🚗', '7 ركاب':'🚙', '14 راكب':'🚌', 'VIP':'⭐' };
  list.innerHTML = [...bookings].reverse().map(b => {
    const isCancelled = b.status === 'ملغي';
    const statusColor = isCancelled ? 'var(--accent2)' : 'var(--accent)';
    const statusLabel = isCancelled ? 'ملغاة ✗' : (b.status === 'جديد' ? 'جديد 🕐' : 'مكتملة ✓');
    const icon = carIcon[b.car] || '🚗';
    return `
      <div class="trip-card">
        <div class="trip-icon ${isCancelled ? 'cancelled' : 'completed'}">${icon}</div>
        <div class="trip-info">
          <div class="trip-route">${b.from} ← ${b.to}</div>
          <div class="trip-date">${b.time} • ${b.car} • ${b.km}</div>
        </div>
        <div>
          <div class="trip-price">${isCancelled ? '--' : b.price}</div>
          <div style="font-size:0.68rem;color:${statusColor};text-align:left">${statusLabel}</div>
        </div>
      </div>`;
  }).join('');
}

// جدول المسافات الحقيقية بين المحافظات (بالكيلومتر)
const distances = {
  'القاهرة':        { 'الإسكندرية':220,'الجيزة':20,'الشرقية':90,'الدقهلية':120,'البحيرة':180,'المنوفية':80,'القليوبية':30,'الغربية':110,'كفر الشيخ':160,'دمياط':195,'بورسعيد':170,'الإسماعيلية':120,'السويس':135,'سيناء الشمالية':230,'سيناء الجنوبية':400,'البحر الأحمر':320,'الفيوم':100,'بني سويف':130,'المنيا':245,'أسيوط':380,'سوهاج':465,'قنا':580,'الأقصر':650,'أسوان':880,'مطروح':490,'الوادي الجديد':550 },
  'الإسكندرية':    { 'القاهرة':220,'الجيزة':230,'الشرقية':290,'الدقهلية':200,'البحيرة':60,'المنوفية':150,'القليوبية':240,'الغربية':140,'كفر الشيخ':100,'دمياط':230,'بورسعيد':320,'الإسماعيلية':310,'السويس':340,'سيناء الشمالية':410,'سيناء الجنوبية':590,'البحر الأحمر':510,'الفيوم':300,'بني سويف':330,'المنيا':440,'أسيوط':575,'سوهاج':660,'قنا':775,'الأقصر':840,'أسوان':1070,'مطروح':300,'الوادي الجديد':680 },
  'الجيزة':        { 'القاهرة':20,'الإسكندرية':230,'الشرقية':100,'الدقهلية':130,'البحيرة':190,'المنوفية':90,'القليوبية':40,'الغربية':120,'كفر الشيخ':170,'دمياط':205,'بورسعيد':180,'الإسماعيلية':130,'السويس':145,'سيناء الشمالية':240,'سيناء الجنوبية':410,'البحر الأحمر':330,'الفيوم':85,'بني سويف':115,'المنيا':230,'أسيوط':365,'سوهاج':450,'قنا':565,'الأقصر':635,'أسوان':865,'مطروح':475,'الوادي الجديد':535 },
  'مطار القاهرة':  { 'القاهرة':25,'الإسكندرية':240,'الجيزة':30,'الشرقية':95,'الدقهلية':135,'البحيرة':170,'المنوفية':85,'القليوبية':40,'الغربية':120,'كفر الشيخ':155,'دمياط':195,'بورسعيد':195,'الإسماعيلية':130,'السويس':145,'سيناء الشمالية':330,'سيناء الجنوبية':445,'البحر الأحمر':545,'الفيوم':135,'بني سويف':155,'المنيا':305,'أسيوط':425,'سوهاج':515,'قنا':595,'الأقصر':660,'أسوان':895,'مطروح':550,'الوادي الجديد':740,'مطار سفنكس':70,'مطار برج العرب':240 },
  'مطار سفنكس':    { 'القاهرة':45,'الإسكندرية':220,'الجيزة':40,'الشرقية':150,'الدقهلية':175,'البحيرة':150,'المنوفية':100,'القليوبية':70,'الغربية':140,'كفر الشيخ':170,'دمياط':245,'بورسعيد':260,'الإسماعيلية':200,'السويس':205,'سيناء الشمالية':400,'سيناء الجنوبية':480,'البحر الأحمر':565,'الفيوم':90,'بني سويف':125,'المنيا':265,'أسيوط':395,'سوهاج':495,'قنا':590,'الأقصر':650,'أسوان':880,'مطروح':500,'الوادي الجديد':690,'مطار القاهرة':70,'مطار برج العرب':210 },
  'مطار برج العرب':{ 'القاهرة':230,'الإسكندرية':50,'الجيزة':230,'الشرقية':245,'الدقهلية':210,'البحيرة':80,'المنوفية':165,'القليوبية':205,'الغربية':165,'كفر الشيخ':155,'دمياط':270,'بورسعيد':325,'الإسماعيلية':325,'السويس':380,'سيناء الشمالية':510,'سيناء الجنوبية':685,'البحر الأحمر':770,'الفيوم':275,'بني سويف':320,'المنيا':430,'أسيوط':570,'سوهاج':680,'قنا':790,'الأقصر':845,'أسوان':1070,'مطروح':310,'الوادي الجديد':795,'مطار القاهرة':240,'مطار سفنكس':210 },
  'الشرقية':       { 'القاهرة':90,'الإسكندرية':290,'الجيزة':100,'الدقهلية':80,'البحيرة':200,'المنوفية':100,'القليوبية':70,'الغربية':130,'كفر الشيخ':160,'دمياط':140,'بورسعيد':100,'الإسماعيلية':80,'السويس':110,'سيناء الشمالية':160,'سيناء الجنوبية':380,'البحر الأحمر':280,'الفيوم':190,'بني سويف':220,'المنيا':335,'أسيوط':470,'سوهاج':555,'قنا':670,'الأقصر':740,'أسوان':970,'مطروح':510,'الوادي الجديد':580 },
  'الدقهلية':      { 'القاهرة':120,'الإسكندرية':200,'الجيزة':130,'الشرقية':80,'البحيرة':160,'المنوفية':90,'القليوبية':100,'الغربية':80,'كفر الشيخ':90,'دمياط':60,'بورسعيد':130,'الإسماعيلية':150,'السويس':200,'سيناء الشمالية':250,'سيناء الجنوبية':470,'البحر الأحمر':370,'الفيوم':220,'بني سويف':250,'المنيا':365,'أسيوط':500,'سوهاج':585,'قنا':700,'الأقصر':770,'أسوان':1000,'مطروح':430,'الوادي الجديد':610 },
  'البحيرة':       { 'القاهرة':180,'الإسكندرية':60,'الجيزة':190,'الشرقية':200,'الدقهلية':160,'المنوفية':110,'القليوبية':190,'الغربية':90,'كفر الشيخ':80,'دمياط':195,'بورسعيد':290,'الإسماعيلية':280,'السويس':310,'سيناء الشمالية':380,'سيناء الجنوبية':560,'البحر الأحمر':480,'الفيوم':270,'بني سويف':300,'المنيا':415,'أسيوط':550,'سوهاج':635,'قنا':750,'الأقصر':820,'أسوان':1050,'مطروح':260,'الوادي الجديد':655 },
  'المنوفية':      { 'القاهرة':80,'الإسكندرية':150,'الجيزة':90,'الشرقية':100,'الدقهلية':90,'البحيرة':110,'القليوبية':70,'الغربية':50,'كفر الشيخ':100,'دمياط':155,'بورسعيد':230,'الإسماعيلية':200,'السويس':230,'سيناء الشمالية':300,'سيناء الجنوبية':480,'البحر الأحمر':400,'الفيوم':175,'بني سويف':205,'المنيا':320,'أسيوط':455,'سوهاج':540,'قنا':655,'الأقصر':725,'أسوان':955,'مطروح':380,'الوادي الجديد':560 },
  'القليوبية':     { 'القاهرة':30,'الإسكندرية':240,'الجيزة':40,'الشرقية':70,'الدقهلية':100,'البحيرة':190,'المنوفية':70,'الغربية':110,'كفر الشيخ':150,'دمياط':175,'بورسعيد':155,'الإسماعيلية':120,'السويس':155,'سيناء الشمالية':220,'سيناء الجنوبية':420,'البحر الأحمر':330,'الفيوم':125,'بني سويف':155,'المنيا':270,'أسيوط':405,'سوهاج':490,'قنا':605,'الأقصر':675,'أسوان':905,'مطروح':480,'الوادي الجديد':565 },
  'الغربية':       { 'القاهرة':110,'الإسكندرية':140,'الجيزة':120,'الشرقية':130,'الدقهلية':80,'البحيرة':90,'المنوفية':50,'القليوبية':110,'كفر الشيخ':70,'دمياط':135,'بورسعيد':240,'الإسماعيلية':220,'السويس':260,'سيناء الشمالية':330,'سيناء الجنوبية':510,'البحر الأحمر':430,'الفيوم':205,'بني سويف':235,'المنيا':350,'أسيوط':485,'سوهاج':570,'قنا':685,'الأقصر':755,'أسوان':985,'مطروح':340,'الوادي الجديد':590 },
  'كفر الشيخ':     { 'القاهرة':160,'الإسكندرية':100,'الجيزة':170,'الشرقية':160,'الدقهلية':90,'البحيرة':80,'المنوفية':100,'القليوبية':150,'الغربية':70,'دمياط':120,'بورسعيد':220,'الإسماعيلية':240,'السويس':280,'سيناء الشمالية':340,'سيناء الجنوبية':540,'البحر الأحمر':460,'الفيوم':255,'بني سويف':285,'المنيا':400,'أسيوط':535,'سوهاج':620,'قنا':735,'الأقصر':805,'أسوان':1035,'مطروح':280,'الوادي الجديد':640 },
  'دمياط':         { 'القاهرة':195,'الإسكندرية':230,'الجيزة':205,'الشرقية':140,'الدقهلية':60,'البحيرة':195,'المنوفية':155,'القليوبية':175,'الغربية':135,'كفر الشيخ':120,'بورسعيد':75,'الإسماعيلية':140,'السويس':190,'سيناء الشمالية':215,'سيناء الجنوبية':460,'البحر الأحمر':360,'الفيوم':295,'بني سويف':325,'المنيا':440,'أسيوط':575,'سوهاج':660,'قنا':775,'الأقصر':845,'أسوان':1075,'مطروح':425,'الوادي الجديد':685 },
  'بورسعيد':       { 'القاهرة':170,'الإسكندرية':320,'الجيزة':180,'الشرقية':100,'الدقهلية':130,'البحيرة':290,'المنوفية':230,'القليوبية':155,'الغربية':240,'كفر الشيخ':220,'دمياط':75,'الإسماعيلية':75,'السويس':115,'سيناء الشمالية':130,'سيناء الجنوبية':380,'البحر الأحمر':290,'الفيوم':270,'بني سويف':300,'المنيا':420,'أسيوط':555,'سوهاج':640,'قنا':755,'الأقصر':825,'أسوان':1055,'مطروح':500,'الوادي الجديد':665 },
  'الإسماعيلية':   { 'القاهرة':120,'الإسكندرية':310,'الجيزة':130,'الشرقية':80,'الدقهلية':150,'البحيرة':280,'المنوفية':200,'القليوبية':120,'الغربية':220,'كفر الشيخ':240,'دمياط':140,'بورسعيد':75,'السويس':50,'سيناء الشمالية':100,'سيناء الجنوبية':320,'البحر الأحمر':230,'الفيوم':220,'بني سويف':250,'المنيا':370,'أسيوط':505,'سوهاج':590,'قنا':705,'الأقصر':775,'أسوان':1005,'مطروح':480,'الوادي الجديد':615 },
  'السويس':        { 'القاهرة':135,'الإسكندرية':340,'الجيزة':145,'الشرقية':110,'الدقهلية':200,'البحيرة':310,'المنوفية':230,'القليوبية':155,'الغربية':260,'كفر الشيخ':280,'دمياط':190,'بورسعيد':115,'الإسماعيلية':50,'سيناء الشمالية':80,'سيناء الجنوبية':300,'البحر الأحمر':200,'الفيوم':235,'بني سويف':265,'المنيا':385,'أسيوط':520,'سوهاج':605,'قنا':720,'الأقصر':790,'أسوان':1020,'مطروح':500,'الوادي الجديد':630 },
  'سيناء الشمالية':{ 'القاهرة':230,'الإسكندرية':410,'الجيزة':240,'الشرقية':160,'الدقهلية':250,'البحيرة':380,'المنوفية':300,'القليوبية':220,'الغربية':330,'كفر الشيخ':340,'دمياط':215,'بورسعيد':130,'الإسماعيلية':100,'السويس':80,'سيناء الجنوبية':250,'البحر الأحمر':280,'الفيوم':330,'بني سويف':360,'المنيا':480,'أسيوط':615,'سوهاج':700,'قنا':815,'الأقصر':885,'أسوان':1115,'مطروح':580,'الوادي الجديد':725 },
  'سيناء الجنوبية':{ 'القاهرة':400,'الإسكندرية':590,'الجيزة':410,'الشرقية':380,'الدقهلية':470,'البحيرة':560,'المنوفية':480,'القليوبية':420,'الغربية':510,'كفر الشيخ':540,'دمياط':460,'بورسعيد':380,'الإسماعيلية':320,'السويس':300,'سيناء الشمالية':250,'البحر الأحمر':280,'الفيوم':500,'بني سويف':530,'المنيا':650,'أسيوط':785,'سوهاج':870,'قنا':985,'الأقصر':1055,'أسوان':1285,'مطروح':750,'الوادي الجديد':895 },
  'البحر الأحمر':  { 'القاهرة':320,'الإسكندرية':510,'الجيزة':330,'الشرقية':280,'الدقهلية':370,'البحيرة':480,'المنوفية':400,'القليوبية':330,'الغربية':430,'كفر الشيخ':460,'دمياط':360,'بورسعيد':290,'الإسماعيلية':230,'السويس':200,'سيناء الشمالية':280,'سيناء الجنوبية':280,'الفيوم':420,'بني سويف':390,'المنيا':450,'أسيوط':520,'سوهاج':580,'قنا':620,'الأقصر':650,'أسوان':750,'مطروح':680,'الوادي الجديد':520 },
  'الفيوم':        { 'القاهرة':100,'الإسكندرية':300,'الجيزة':85,'الشرقية':190,'الدقهلية':220,'البحيرة':270,'المنوفية':175,'القليوبية':125,'الغربية':205,'كفر الشيخ':255,'دمياط':295,'بورسعيد':270,'الإسماعيلية':220,'السويس':235,'سيناء الشمالية':330,'سيناء الجنوبية':500,'البحر الأحمر':420,'بني سويف':60,'المنيا':170,'أسيوط':305,'سوهاج':390,'قنا':505,'الأقصر':575,'أسوان':805,'مطروح':445,'الوادي الجديد':460 },
  'بني سويف':      { 'القاهرة':130,'الإسكندرية':330,'الجيزة':115,'الشرقية':220,'الدقهلية':250,'البحيرة':300,'المنوفية':205,'القليوبية':155,'الغربية':235,'كفر الشيخ':285,'دمياط':325,'بورسعيد':300,'الإسماعيلية':250,'السويس':265,'سيناء الشمالية':360,'سيناء الجنوبية':530,'البحر الأحمر':390,'الفيوم':60,'المنيا':115,'أسيوط':250,'سوهاج':335,'قنا':450,'الأقصر':520,'أسوان':750,'مطروح':480,'الوادي الجديد':405 },
  'المنيا':        { 'القاهرة':245,'الإسكندرية':440,'الجيزة':230,'الشرقية':335,'الدقهلية':365,'البحيرة':415,'المنوفية':320,'القليوبية':270,'الغربية':350,'كفر الشيخ':400,'دمياط':440,'بورسعيد':420,'الإسماعيلية':370,'السويس':385,'سيناء الشمالية':480,'سيناء الجنوبية':650,'البحر الأحمر':450,'الفيوم':170,'بني سويف':115,'أسيوط':135,'سوهاج':220,'قنا':335,'الأقصر':405,'أسوان':635,'مطروح':580,'الوادي الجديد':295 },
  'أسيوط':         { 'القاهرة':380,'الإسكندرية':575,'الجيزة':365,'الشرقية':470,'الدقهلية':500,'البحيرة':550,'المنوفية':455,'القليوبية':405,'الغربية':485,'كفر الشيخ':535,'دمياط':575,'بورسعيد':555,'الإسماعيلية':505,'السويس':520,'سيناء الشمالية':615,'سيناء الجنوبية':785,'البحر الأحمر':520,'الفيوم':305,'بني سويف':250,'المنيا':135,'سوهاج':90,'قنا':205,'الأقصر':275,'أسوان':505,'مطروح':700,'الوادي الجديد':175 },
  'سوهاج':         { 'القاهرة':465,'الإسكندرية':660,'الجيزة':450,'الشرقية':555,'الدقهلية':585,'البحيرة':635,'المنوفية':540,'القليوبية':490,'الغربية':570,'كفر الشيخ':620,'دمياط':660,'بورسعيد':640,'الإسماعيلية':590,'السويس':605,'سيناء الشمالية':700,'سيناء الجنوبية':870,'البحر الأحمر':580,'الفيوم':390,'بني سويف':335,'المنيا':220,'أسيوط':90,'قنا':115,'الأقصر':185,'أسوان':415,'مطروح':785,'الوادي الجديد':200 },
  'قنا':            { 'القاهرة':580,'الإسكندرية':775,'الجيزة':565,'الشرقية':670,'الدقهلية':700,'البحيرة':750,'المنوفية':655,'القليوبية':605,'الغربية':685,'كفر الشيخ':735,'دمياط':775,'بورسعيد':755,'الإسماعيلية':705,'السويس':720,'سيناء الشمالية':815,'سيناء الجنوبية':985,'البحر الأحمر':620,'الفيوم':505,'بني سويف':450,'المنيا':335,'أسيوط':205,'سوهاج':115,'الأقصر':70,'أسوان':300,'مطروح':900,'الوادي الجديد':280 },
  'الأقصر':        { 'القاهرة':650,'الإسكندرية':840,'الجيزة':635,'الشرقية':740,'الدقهلية':770,'البحيرة':820,'المنوفية':725,'القليوبية':675,'الغربية':755,'كفر الشيخ':805,'دمياط':845,'بورسعيد':825,'الإسماعيلية':775,'السويس':790,'سيناء الشمالية':885,'سيناء الجنوبية':1055,'البحر الأحمر':650,'الفيوم':575,'بني سويف':520,'المنيا':405,'أسيوط':275,'سوهاج':185,'قنا':70,'أسوان':230,'مطروح':970,'الوادي الجديد':340 },
  'أسوان':          { 'القاهرة':880,'الإسكندرية':1070,'الجيزة':865,'الشرقية':970,'الدقهلية':1000,'البحيرة':1050,'المنوفية':955,'القليوبية':905,'الغربية':985,'كفر الشيخ':1035,'دمياط':1075,'بورسعيد':1055,'الإسماعيلية':1005,'السويس':1020,'سيناء الشمالية':1115,'سيناء الجنوبية':1285,'البحر الأحمر':750,'الفيوم':805,'بني سويف':750,'المنيا':635,'أسيوط':505,'سوهاج':415,'قنا':300,'الأقصر':230,'مطروح':1200,'الوادي الجديد':560 },
  'مطروح':         { 'القاهرة':490,'الإسكندرية':300,'الجيزة':475,'الشرقية':510,'الدقهلية':430,'البحيرة':260,'المنوفية':380,'القليوبية':480,'الغربية':340,'كفر الشيخ':280,'دمياط':425,'بورسعيد':500,'الإسماعيلية':480,'السويس':500,'سيناء الشمالية':580,'سيناء الجنوبية':750,'البحر الأحمر':680,'الفيوم':445,'بني سويف':480,'المنيا':580,'أسيوط':700,'سوهاج':785,'قنا':900,'الأقصر':970,'أسوان':1200,'الوادي الجديد':870 },
  'الوادي الجديد':  { 'القاهرة':550,'الإسكندرية':680,'الجيزة':535,'الشرقية':580,'الدقهلية':610,'البحيرة':655,'المنوفية':560,'القليوبية':565,'الغربية':590,'كفر الشيخ':640,'دمياط':685,'بورسعيد':665,'الإسماعيلية':615,'السويس':630,'سيناء الشمالية':725,'سيناء الجنوبية':895,'البحر الأحمر':520,'الفيوم':460,'بني سويف':405,'المنيا':295,'أسيوط':175,'سوهاج':200,'قنا':280,'الأقصر':340,'أسوان':560,'مطروح':870 }
};

// ===== المدن =====
// كل مدينة مربوطة بمحافظتها: السعر بيتحسب من جدول المحافظات اللي فوق،
// والإحداثيات بتتحدد بيها على الخريطة. عشان كده السعر ثابت سواء اختار المدينة من القايمة أو المحافظة.
const cities = [
  { n: 'القاهرة', g: 'القاهرة', c: [30.0444, 31.2357] },
  { n: 'الجيزة', g: 'الجيزة', c: [29.9871, 31.2118] },
  { n: '6 أكتوبر', g: 'الجيزة', c: [29.9285, 30.9188] },
  { n: 'الشيخ زايد', g: 'الجيزة', c: [30.0483, 30.9832] },
  { n: 'البدرشين', g: 'الجيزة', c: [29.8513, 31.2744] },
  { n: 'الإسكندرية', g: 'الإسكندرية', c: [31.1992, 29.8952] },
  { n: 'سيدي كرير', g: 'الإسكندرية', c: [31.0163, 29.6354] },
  { n: 'برج العرب', g: 'الإسكندرية', c: [30.8981, 29.5424] },
  { n: 'العامرية', g: 'الإسكندرية', c: [31.0086, 29.8033] },
  { n: 'بنها', g: 'القليوبية', c: [30.4625, 31.1841] },
  { n: 'شبرا الخيمة', g: 'القليوبية', c: [30.1286, 31.2422] },
  { n: 'قليوب', g: 'القليوبية', c: [30.1789, 31.2064] },
  { n: 'القناطر الخيرية', g: 'القليوبية', c: [30.1966, 31.1339] },
  { n: 'الزقازيق', g: 'الشرقية', c: [30.5853, 31.5035] },
  { n: 'العاشر من رمضان', g: 'الشرقية', c: [30.29, 31.7493] },
  { n: 'بلبيس', g: 'الشرقية', c: [30.4188, 31.5646] },
  { n: 'فاقوس', g: 'الشرقية', c: [30.7264, 31.7984] },
  { n: 'منيا القمح', g: 'الشرقية', c: [30.5119, 31.3465] },
  { n: 'المنصورة', g: 'الدقهلية', c: [31.0376, 31.3865] },
  { n: 'ميت غمر', g: 'الدقهلية', c: [30.7169, 31.2578] },
  { n: 'طلخا', g: 'الدقهلية', c: [31.0522, 31.3732] },
  { n: 'بلقاس', g: 'الدقهلية', c: [31.2131, 31.3575] },
  { n: 'طنطا', g: 'الغربية', c: [30.7834, 30.9983] },
  { n: 'المحلة الكبرى', g: 'الغربية', c: [30.9724, 31.1683] },
  { n: 'كفر الزيات', g: 'الغربية', c: [30.8206, 30.8158] },
  { n: 'زفتى', g: 'الغربية', c: [30.7153, 31.2471] },
  { n: 'سمنود', g: 'الغربية', c: [30.9647, 31.2466] },
  { n: 'شبين الكوم', g: 'المنوفية', c: [30.5545, 31.0098] },
  { n: 'منوف', g: 'المنوفية', c: [30.4665, 30.934] },
  { n: 'قويسنا', g: 'المنوفية', c: [30.5457, 31.1343] },
  { n: 'أشمون', g: 'المنوفية', c: [30.2956, 30.9761] },
  { n: 'السادات', g: 'المنوفية', c: [30.3653, 30.5076] },
  { n: 'تلا', g: 'المنوفية', c: [30.68, 30.9434] },
  { n: 'دمنهور', g: 'البحيرة', c: [31.0375, 30.4711] },
  { n: 'كفر الدوار', g: 'البحيرة', c: [31.1328, 30.1335] },
  { n: 'رشيد', g: 'البحيرة', c: [31.4014, 30.4184] },
  { n: 'إيتاي البارود', g: 'البحيرة', c: [30.887, 30.6647] },
  { n: 'كوم حمادة', g: 'البحيرة', c: [30.7589, 30.7003] },
  { n: 'كفر الشيخ', g: 'كفر الشيخ', c: [31.3815, 30.8514] },
  { n: 'دسوق', g: 'كفر الشيخ', c: [31.1282, 30.6462] },
  { n: 'فوه', g: 'كفر الشيخ', c: [31.2049, 30.5488] },
  { n: 'بيلا', g: 'كفر الشيخ', c: [31.1728, 31.221] },
  { n: 'دمياط', g: 'دمياط', c: [31.4167, 31.8214] },
  { n: 'رأس البر', g: 'دمياط', c: [31.5132, 31.8337] },
  { n: 'فارسكور', g: 'دمياط', c: [31.3355, 31.7204] },
  { n: 'بورسعيد', g: 'بورسعيد', c: [31.2632, 32.3055] },
  { n: 'الإسماعيلية', g: 'الإسماعيلية', c: [30.6044, 32.2771] },
  { n: 'فايد', g: 'الإسماعيلية', c: [30.3285, 32.3008] },
  { n: 'القنطرة غرب', g: 'الإسماعيلية', c: [30.8551, 32.3096] },
  { n: 'السويس', g: 'السويس', c: [29.9745, 32.5371] },
  { n: 'العين السخنة', g: 'السويس', c: [29.6396, 32.3057] },
  { n: 'العريش', g: 'سيناء الشمالية', c: [31.1515, 33.8311] },
  { n: 'بئر العبد', g: 'سيناء الشمالية', c: [31.0181, 33.0117] },
  { n: 'نخل', g: 'سيناء الشمالية', c: [29.9115, 33.746] },
  { n: 'رفح', g: 'سيناء الشمالية', c: [31.2877, 34.2363] },
  { n: 'شرم الشيخ', g: 'سيناء الجنوبية', c: [27.8644, 34.2954] },
  { n: 'دهب', g: 'سيناء الجنوبية', c: [28.4964, 34.5146] },
  { n: 'نويبع', g: 'سيناء الجنوبية', c: [29.035, 34.6617] },
  { n: 'الطور', g: 'سيناء الجنوبية', c: [28.2417, 33.6236] },
  { n: 'سانت كاترين', g: 'سيناء الجنوبية', c: [28.5675, 33.9536] },
  { n: 'رأس سدر', g: 'سيناء الجنوبية', c: [29.5935, 32.7185] },
  { n: 'أبو رديس', g: 'سيناء الجنوبية', c: [28.9036, 33.1875] },
  { n: 'الغردقة', g: 'البحر الأحمر', c: [27.2226, 33.8307] },
  { n: 'سفاجا', g: 'البحر الأحمر', c: [26.7633, 33.9384] },
  { n: 'القصير', g: 'البحر الأحمر', c: [26.1048, 34.2798] },
  { n: 'مرسى علم', g: 'البحر الأحمر', c: [25.07, 34.8938] },
  { n: 'رأس غارب', g: 'البحر الأحمر', c: [28.3594, 33.0778] },
  { n: 'الفيوم', g: 'الفيوم', c: [29.3074, 30.84] },
  { n: 'سنورس', g: 'الفيوم', c: [29.4137, 30.868] },
  { n: 'طامية', g: 'الفيوم', c: [29.4802, 30.9635] },
  { n: 'بني سويف', g: 'بني سويف', c: [29.073, 31.0983] },
  { n: 'الواسطى', g: 'بني سويف', c: [29.3378, 31.2056] },
  { n: 'المنيا', g: 'المنيا', c: [28.2125, 30.9124] },
  { n: 'ملوي', g: 'المنيا', c: [27.7319, 30.8411] },
  { n: 'بني مزار', g: 'المنيا', c: [28.4962, 30.8029] },
  { n: 'سمالوط', g: 'المنيا', c: [28.311, 30.7104] },
  { n: 'مغاغة', g: 'المنيا', c: [28.6462, 30.8408] },
  { n: 'أسيوط', g: 'أسيوط', c: [27.1833, 31.1854] },
  { n: 'منفلوط', g: 'أسيوط', c: [27.3114, 30.9722] },
  { n: 'ديروط', g: 'أسيوط', c: [27.5586, 30.8078] },
  { n: 'أبنوب', g: 'أسيوط', c: [27.2692, 31.1517] },
  { n: 'سوهاج', g: 'سوهاج', c: [26.7625, 32.091] },
  { n: 'جرجا', g: 'سوهاج', c: [26.3374, 31.8912] },
  { n: 'طهطا', g: 'سوهاج', c: [26.7676, 31.4956] },
  { n: 'أخميم', g: 'سوهاج', c: [26.5627, 31.7434] },
  { n: 'قنا', g: 'قنا', c: [26.2408, 32.9084] },
  { n: 'نجع حمادي', g: 'قنا', c: [26.049, 32.2416] },
  { n: 'قوص', g: 'قنا', c: [25.9157, 32.763] },
  { n: 'الأقصر', g: 'الأقصر', c: [25.7021, 32.6472] },
  { n: 'إسنا', g: 'الأقصر', c: [25.2937, 32.5532] },
  { n: 'أرمنت', g: 'الأقصر', c: [25.6023, 32.4721] },
  { n: 'أسوان', g: 'أسوان', c: [24.0911, 32.8973] },
  { n: 'كوم أمبو', g: 'أسوان', c: [24.4762, 32.9495] },
  { n: 'إدفو', g: 'أسوان', c: [24.9803, 32.8747] },
  { n: 'أبو سمبل', g: 'أسوان', c: [22.3372, 31.6258] },
  { n: 'مرسى مطروح', g: 'مطروح', c: [31.3529, 27.2395] },
  { n: 'العلمين', g: 'مطروح', c: [30.8339, 28.9493] },
  { n: 'الضبعة', g: 'مطروح', c: [31.0289, 28.4444] },
  { n: 'الساحل الشمالي', g: 'مطروح', c: [30.9000, 28.9000] },
  { n: 'مارينا العلمين', g: 'مطروح', c: [30.8368, 28.9838] },
  { n: 'سيدي عبد الرحمن', g: 'مطروح', c: [30.9668, 28.7392] },
  { n: 'رأس الحكمة', g: 'مطروح', c: [31.0847, 28.0285] },
  { n: 'الحمام', g: 'مطروح', c: [30.8810, 29.3695] },
  { n: 'سيدي براني', g: 'مطروح', c: [31.6113, 25.9258] },
  { n: 'سيوة', g: 'مطروح', c: [29.2035, 25.5192] },
  { n: 'السلوم', g: 'مطروح', c: [31.5516, 25.1542] },
  { n: 'الخارجة', g: 'الوادي الجديد', c: [25.4419, 30.5581] },
  { n: 'الداخلة', g: 'الوادي الجديد', c: [25.5121, 29.2582] },
  { n: 'الفرافرة', g: 'الوادي الجديد', c: [27.0588, 27.9684] },
];

// معامل تحويل المسافة على الخط المستقيم لمسافة الطريق (الطريق دايمًا أطول من الخط المستقيم)
let ROAD_FACTOR = 1.3; // ممكن تتغير من /settings

// مسافات خاصة بمدن معينة بتكسب على جدول المحافظات - المالك قررها بالرقم
// (شرم الشيخ أبعد من مركز جنوب سيناء اللي الجدول مبني عليه)
const cityDistances = {
  'شرم الشيخ': { 'القاهرة': 500 },
  // الساحل الشمالي: المسافة الفعلية بالعربية من القاهرة أقل من جدول مطروح (490 كم)
  // الأرقام مدورة من مسارات OSRM بالعربية (router.project-osrm.org) من وسط القاهرة
  'الساحل الشمالي': { 'القاهرة': 260 },
  'مارينا العلمين': { 'القاهرة': 260 },
  'العلمين':       { 'القاهرة': 260 },
  'الحمام':        { 'القاهرة': 250 },
  'سيدي عبد الرحمن': { 'القاهرة': 290 },
  'الضبعة':        { 'القاهرة': 315 },
  'رأس الحكمة':    { 'القاهرة': 355 },
};

const cityByName = {};
const cityCoords = {};
cities.forEach(c => { cityByName[c.n] = c; cityCoords[c.n] = c.c; });

// اسم المكان زي ما هو في جدول الأسعار: المدينة بترجع لمحافظتها
function priceKey(name) {
  const c = cityByName[name];
  return c ? c.g : name;
}

// إحداثيات أي مكان في القايمة (مدينة أو محافظة)
function placeCoords(name) {
  return cityCoords[name] || govCoords[name] || null;
}

function coordsOf(name) {
  const c = placeCoords(name);
  return c ? { lat: c[0], lng: c[1] } : null;
}

// توحيد شكل الحروف العربي عشان البحث يلاقي "الاسكندريه" و"الإسكندرية" و"طنطا"
function normAr(s) {
  return (s || '').replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ').trim();
}

function getDistance(from, to) {
  if (from === to) return 0;
  // أولاً: مسافة خاصة بمدينة لو متسجلة (بتكسب على جدول المحافظات)
  if (cityDistances[from] && cityDistances[from][to]) return cityDistances[from][to];
  if (cityDistances[to] && cityDistances[to][from]) return cityDistances[to][from];
  const f = priceKey(from);
  const t = priceKey(to);
  if (distances[f] && distances[f][t]) return distances[f][t];
  if (distances[t] && distances[t][f]) return distances[t][f];
  // نفس المحافظة (مدينتين جواها) أو اسم مش في الجدول: نحسب من الإحداثيات
  const a = placeCoords(from);
  const b = placeCoords(to);
  if (a && b) return Math.round(calcRealDistance(a[0], a[1], b[0], b[1]) * ROAD_FACTOR);
  return null;
}

let lastComputedPriceValue = null; // آخر سعر رقمي محسوب فعليًا - بيتبعت مع الحجز عشان تتأكد فايربيز منه
let destMapPickCoords = null; // إحداثيات الوجهة لو اتحددت بالضغط على الخريطة (مش من قائمة المحافظات)

function autoCalcPrice() {
  const from = document.getElementById('from-text').textContent.trim();
  const to = document.getElementById('to-text').textContent.trim();
  const priceCard = document.getElementById('price-card');

  if (!to || to === 'اختار وجهتك') {
    priceCard.style.display = 'none';
    lastComputedPriceValue = null;
    return;
  }

  let km = getDistance(from, to);

  if (km === null || km === undefined) {
    // مكان مش في جدول المحافظات (بحث أو دبوس على الخريطة)
    const a = fromMapPickCoords || (userLat && userLng ? { lat: userLat, lng: userLng } : null);
    const b = destMapPickCoords || coordsOf(to);
    // بين محافظتين مختلفتين: مسافة الجدول (زي السعر المنشور).
    // جوه نفس المحافظة: المسافة الحقيقية من الإحداثيات.
    const aKey = fromMapPickCoords ? (fromGovHint || from) : from;
    const bKey = destMapPickCoords ? (destGovHint || to) : to;
    const tableKm = (aKey && bKey) ? getDistance(aKey, bKey) : null;
    if (tableKm) {
      km = tableKm;
    } else if (a && b) {
      km = Math.round(calcRealDistance(a.lat, a.lng, b.lat, b.lng) * ROAD_FACTOR);
    } else {
      priceCard.style.display = 'none';
      lastComputedPriceValue = null;
      return;
    }
  }
  if (km === 0) {
    // نفس النقطة: مينفعش تطلع صفر — بتاخد الحد الأدنى لنفس المحافظة
    priceCard.style.display = 'block';
    document.getElementById('km-display').textContent = '0 كم';
    document.getElementById('price-est').textContent = SAME_GOV_MIN_PRICE.toLocaleString() + ' ج.م';
    document.getElementById('time-display').textContent = '0 دقيقة';
    document.getElementById('price-detail').textContent = 'نفس المحافظة — الحد الأدنى ' + SAME_GOV_MIN_PRICE.toLocaleString() + ' ج.م';
    lastComputedPriceValue = SAME_GOV_MIN_PRICE;
    return;
  }
  // سعر الكيلو حسب نوع العربية والمسافة: السيدان فوق 300 كم بينزل لـ7 ج.م/كم على الرحلة كلها
  // selectedRateKey: العيلة اللي بتحدد السعر (الـH1 مكتوب عليه 7 ركاب بس سعره زي الـ14 راكب)
  const rateDef = CAR_RATES[selectedRateKey] || CAR_RATES[selectedCarType];
  const rate = km > LONG_TRIP_KM ? rateDef.long : rateDef.short;
  let total = Math.round(km * rate);
  const sameGov = govOf(from) === govOf(to);
  if (isAirportRoute(from, to)) {
    // جوه نفس محافظة المطار: الحد الأدنى 500. من/إلى محافظة تانية: 800
    total = Math.max(total, sameGov ? SAME_GOV_MIN_PRICE : AIRPORT_MIN_PRICE);
  }
  // أي رحلة جوه نفس المحافظة سعرها ميقلش عن الحد الأدنى
  if (sameGov) {
    total = Math.max(total, SAME_GOV_MIN_PRICE);
  }
  const mins = Math.round(km * 0.8); // 0.8 دقيقة/كم ≈ 75 كم/س، أقرب للواقع من 1.2 (القاهرة-إسكندرية ~3 ساعات)
  priceCard.style.display = 'block';
  document.getElementById('km-display').textContent = km + ' كم';
  document.getElementById('price-est').textContent = total.toLocaleString() + ' ج.م';
  document.getElementById('time-display').textContent = mins + ' دقيقة';
  document.getElementById('price-detail').textContent = km + ' كم × ' + rate + ' ج.م/كم = ' + total.toLocaleString() + ' ج.م';
  lastComputedPriceValue = total;
}

// أي رحلة من/إلى مطار سعرها ميقلش عن الحد الأدنى ده حتى لو السعر بالكيلومتر طلع أقل
const AIRPORT_NAMES = ['مطار القاهرة', 'مطار سفنكس', 'مطار برج العرب'];
// كل مطار تابع لمحافظة — بيحدد الحد الأدنى بس، مش المسافة
const AIRPORT_GOV = { 'مطار القاهرة': 'القاهرة', 'مطار سفنكس': 'الجيزة', 'مطار برج العرب': 'الإسكندرية' };
function govOf(name) {
  return AIRPORT_GOV[name] || priceKey(name);
}
let AIRPORT_MIN_PRICE = 800; // ممكن تتغير من /settings
function isAirportRoute(from, to) {
  return AIRPORT_NAMES.includes(from) || AIRPORT_NAMES.includes(to);
}

// إحداثيات المحافظات
const govCoords = {
  'القاهرة':        [30.0444, 31.2357],
  'الإسكندرية':    [31.2001, 29.9187],
  'الجيزة':        [30.0131, 31.2089],
  'الشرقية':       [30.7444, 31.6572],
  'الدقهلية':      [31.0409, 31.3824],
  'البحيرة':       [30.8480, 30.3436],
  'المنوفية':      [30.5973, 30.9876],
  'القليوبية':     [30.3292, 31.2168],
  'الغربية':       [30.8748, 31.0326],
  'كفر الشيخ':     [31.1107, 30.9388],
  'دمياط':         [31.4165, 31.8133],
  'بورسعيد':       [31.2565, 32.2841],
  'الإسماعيلية':   [30.5965, 32.2715],
  'السويس':        [29.9668, 32.5498],
  'سيناء الشمالية':[31.1280, 33.7996],
  'سيناء الجنوبية':[28.2367, 34.1737],
  'البحر الأحمر':  [26.9959, 33.8335],
  'الفيوم':        [29.3084, 30.8428],
  'بني سويف':      [29.0661, 31.0994],
  'المنيا':        [28.0871, 30.7618],
  'أسيوط':         [27.1809, 31.1837],
  'سوهاج':         [26.5569, 31.6948],
  'قنا':            [26.1551, 32.7160],
  'الأقصر':        [25.6872, 32.6396],
  'أسوان':          [24.0889, 32.8998],
  'مطروح':         [31.3543, 27.2373],
  'الوادي الجديد':  [25.4492, 29.0026],
  'مطار القاهرة':   [30.1219, 31.4056],
  'مطار سفنكس':     [29.9186, 30.8974],
  'مطار برج العرب': [30.9175, 29.6966]
};

// INPUT MODAL
// صف "حدد على الخريطة" في أول قايمة الأماكن - العميل بيدوس على الخريطة ويحدد بنفسه
function ensurePinRow(type) {
  const box = document.getElementById('modal-suggestions');
  if (!box) return;
  let row = document.getElementById('map-pick-suggestion');
  // الوجهة: زرار الدبوس جنب الخانة بيعمل نفس الشغلة، فبنشيل الكارت الأخضر
  if (type === 'to') { if (row) row.remove(); return; }
  if (!row) {
    row = document.createElement('div');
    row.id = 'map-pick-suggestion';
    row.className = 'suggestion';
    row.style.background = 'rgba(22,163,74,0.12)';
    row.style.borderRadius = '10px';
    row.style.marginBottom = '0.5rem';
    box.insertBefore(row, box.firstChild);
  }
  row.innerHTML = `<span class="sug-icon" style="background:#16a34a"></span><div><div class="sug-text" style="color:#16a34a;font-weight:700;">حدد ${type === 'from' ? 'نقطة الانطلاق' : 'الوجهة'} على الخريطة</div><div class="sug-sub">اضغط على الخريطة وحدد المكان بنفسك</div></div>`;
  row.onclick = () => {
    document.getElementById('input-modal').classList.remove('visible');
    startMapPick(type);
  };
}

function openInputModal(type) {
  currentInput = type;
  document.getElementById('modal-title').textContent = type === 'from' ? 'اختار مدينة الانطلاق' : 'اختار الوجهة';
  const gpsBtn = document.getElementById('gps-suggestion');
  if (gpsBtn && type === 'to') gpsBtn.remove();
  ensurePinRow(type);
  document.getElementById('modal-input').value = '';
  filterSuggestions('');
  document.getElementById('input-modal').classList.add('visible');
  syncModalViewport();
  setTimeout(() => { document.getElementById('modal-input').focus(); syncModalViewport(); }, 300);
}

// الكيبورد على الموبايل بيغطي الشاشة: بنخلي المودال على قد المساحة اللي فوق الكيبورد
// (visualViewport) عشان النتايج تفضل ظاهرة وتتسكرول
function syncModalViewport() {
  const m = document.getElementById('input-modal');
  if (!m) return;
  const vv = window.visualViewport;
  if (!vv || !m.classList.contains('visible')) {
    m.style.top = ''; m.style.height = ''; m.style.bottom = '';
    m.classList.remove('kb-open');
    return;
  }
  m.style.top = vv.offsetTop + 'px';
  m.style.height = vv.height + 'px';
  m.style.bottom = 'auto';
  m.classList.toggle('kb-open', window.innerHeight - vv.height > 120);
}
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncModalViewport);
  window.visualViewport.addEventListener('scroll', syncModalViewport);
}

function closeInputModal(e) {
  if (e.target === document.getElementById('input-modal')) {
    document.getElementById('input-modal').classList.remove('visible');
  }
}

function selectLocation(loc) {
  const isFrom = currentInput === 'from';

  if (isFrom) {
    document.getElementById('from-text').textContent = loc;
    document.getElementById('from-text').style.color = 'var(--text)';
    fromMapPickCoords = null; // نقطة انطلاق من القايمة
    fromGovHint = null;
    centerMapOnGov(loc);
  } else {
    document.getElementById('to-text').textContent = loc;
    document.getElementById('to-text').style.color = 'var(--text)';
    destMapPickCoords = null; // وجهة من القائمة - ملهاش علاقة بأي اختيار سابق من الخريطة
    destGovHint = null;
    showBothMarkers(loc);
  }

  autoCalcPrice();
  document.getElementById('input-modal').classList.remove('visible');
  document.getElementById('modal-input').value = '';
  selectedLocation = '';
}

// label = اسم محافظة/مطار اختارها من القائمة: بندور بالاسم (نقطة المركز الثابتة كانت بتطلّع مكان عشوائي).
// من غير label (GPS أو نقطة من الخريطة): بنستخدم الإحداثيات الحقيقية.
function openGoogleMaps(lat, lng, label) {
  let query;
  if (label) {
    query = (label.indexOf('مطار') === 0 || cityByName[label]) ? label + '، مصر' : 'محافظة ' + label + '، مصر';
  } else if (isFinite(lat) && isFinite(lng)) {
    query = lat + ',' + lng;
  } else {
    showToast('⚠️ الموقع مش متاح، فعّل الموقع من إعدادات المتصفح');
    return;
  }
  window.open('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query), '_blank');
}

let mapPickMode = null;
let mapClickHandler = null;

function startMapPick(type) {
  if (!map) { showToast('⚠️ الخريطة لسه بتحمّل، استنى لحظة أو اختار من القايمة'); return; }
  mapPickMode = type;
  document.getElementById('map-pick-bar').style.display = 'block';
  document.getElementById('map-pick-bar').innerHTML = `
    🎯 اضغط على الخريطة لتحديد ${type === 'from' ? 'نقطة الانطلاق' : 'الوجهة'}
    <span onclick="cancelMapPick()" style="float:left;cursor:pointer;font-size:1.1rem;">✕</span>
  `;

  document.getElementById('map').scrollIntoView({ behavior: 'smooth' });

  if (mapClickHandler) map.off('click', mapClickHandler);
  mapClickHandler = function(e) {
    handleMapClick(e.lngLat.lat, e.lngLat.lng);
  };
  map.on('click', mapClickHandler);
  map.getCanvas().style.cursor = 'crosshair';
}

// لو النقطة اللي اتضغطت واقعة جوه مدينة أو محافظة موجودة في القايمة، بنرجع اسمها
// عشان السعر يتحسب من جدول المحافظات زي ما لو اختارها من القايمة بالظبط
let placeIndex = null;
const STATE_ALIAS = { 'جنوب سيناء': 'سيناء الجنوبية', 'شمال سيناء': 'سيناء الشمالية' };

function buildPlaceIndex() {
  placeIndex = {};
  Object.keys(govCoords).forEach(k => { placeIndex[normAr(k)] = k; });
  cities.forEach(c => { placeIndex[normAr(c.n)] = c.n; });
  Object.keys(STATE_ALIAS).forEach(k => { placeIndex[normAr(k)] = STATE_ALIAS[k]; });
}

function knownPlace(raw) {
  if (!placeIndex) buildPlaceIndex();
  const n = normAr((raw || '').replace(/^محافظة\s+/, ''));
  return n ? (placeIndex[n] || null) : null;
}

function handleMapClick(lat, lng) {
  fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&accept-language=ar`)
    .then(r => r.json())
    .then(data => {
      const addr = data.address || {};
      const known = knownPlace(addr.city) || knownPlace(addr.town) || knownPlace(addr.village) ||
                    knownPlace(addr.municipality) || knownPlace(addr.county) || knownPlace(addr.state);
      const placeName = known || (addr.suburb || addr.neighbourhood || addr.city_district || addr.city || addr.state || `${lat.toFixed(4)}, ${lng.toFixed(4)}`);

      if (mapPickMode === 'from') {
        document.getElementById('from-text').textContent = placeName;
        document.getElementById('from-text').style.color = 'var(--text)';

        removeMarker(fromMarker);
        fromMarker = addMapMarker(lat, lng, placeName);
        markerPopup(fromMarker, `
          <b>الانطلاق</b><br>${placeName}<br><br>
          <button onclick="openGoogleMaps(${lat},${lng})"
            class="gmap-btn">
            افتح في Google Maps
          </button>
        `);
        userLat = lat; userLng = lng;
        fromMapPickCoords = known ? null : { lat: lat, lng: lng };
        fromGovHint = known ? null : resolveGov(lat, lng);
        autoCalcPrice();

      } else {
        document.getElementById('to-text').textContent = placeName;
        document.getElementById('to-text').style.color = 'var(--text)';
        // مكان معروف في القايمة: سعره من الجدول. مكان تاني: السعر بالمسافة من الإحداثيات
        destMapPickCoords = known ? null : { lat, lng };
        destGovHint = known ? null : resolveGov(lat, lng);

        removeMarker(destMarkerGlobal);
        destMarkerGlobal = addMapMarker(lat, lng, placeName);
        markerPopup(destMarkerGlobal, `
          <b>الوجهة</b><br>${placeName}<br><br>
          <button onclick="openGoogleMaps(${lat},${lng})"
            class="gmap-btn">
            افتح في Google Maps
          </button>
        `);

        if (userLat && userLng) {
          fitTwoPoints(userLat, userLng, lat, lng);
        }
        autoCalcPrice();
      }

      cancelMapPick();
    })
    .catch(() => {
      const placeName = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      if (mapPickMode === 'from') {
        document.getElementById('from-text').textContent = placeName;
        userLat = lat; userLng = lng;
      } else {
        document.getElementById('to-text').textContent = placeName;
        document.getElementById('to-text').style.color = 'var(--text)';
        destMapPickCoords = { lat, lng };
        autoCalcPrice();
      }
      cancelMapPick();
    });
}

function cancelMapPick() {
  if (mapClickHandler) map.off('click', mapClickHandler);
  mapClickHandler = null;
  mapPickMode = null;
  document.getElementById('map-pick-bar').style.display = 'none';
  if (map) map.getCanvas().style.cursor = '';
}

function calcRealDistance(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI/180) * Math.cos(lat2 * Math.PI/180) *
            Math.sin(dLng/2) * Math.sin(dLng/2);
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)));
}

function confirmLocation() {
  const val = selectedLocation;
  if (val) {
    if (currentInput === 'from') {
      document.getElementById('from-text').textContent = val;
      document.getElementById('from-text').style.color = 'var(--text)';
      document.getElementById('from-gps-icon').textContent = '✎';
      centerMapOnGov(val);
    } else {
      document.getElementById('to-text').textContent = val;
      document.getElementById('to-text').style.color = 'var(--text)';
      destMapPickCoords = null; // وجهة من القائمة - ملهاش علاقة بأي اختيار سابق من الخريطة
      destGovHint = null;
      showBothMarkers(val);
    }
    autoCalcPrice();
  }
  document.getElementById('input-modal').classList.remove('visible');
  document.getElementById('modal-input').value = '';
  selectedLocation = '';
}

// بنبني صفوف المدن مرة واحدة جوه المودال (فوق المحافظات)
function renderCitySuggestions() {
  const box = document.getElementById('city-list');
  if (!box || box.getAttribute('data-done')) return;
  // المدن اللي اسمها زي اسم محافظتها مش محتاجة صف تاني - المحافظة نفسها موجودة تحت في القايمة
  const sorted = cities.filter(c => c.n !== c.g).sort((a, b) => a.n.localeCompare(b.n, 'ar'));
  box.innerHTML = sorted.map(c =>
    `<div class="suggestion" onclick="selectLocation('${c.n}')"><span class="sug-icon">🏙️</span><div><div class="sug-text">${c.n}</div><div class="sug-sub">${c.g}</div></div></div>`
  ).join('');
  box.setAttribute('data-done', '1');
}

function filterSuggestions(val) {
  const q = normAr(val);
  document.querySelectorAll('.suggestion').forEach(s => {
    if (s.closest('#place-suggestions')) return; // نتايج البحث الخارجي بتترسم لوحدها
    const t = s.querySelector('.sug-text');
    const hay = normAr(t ? t.textContent : '');
    s.style.display = (!q || hay.indexOf(q) !== -1) ? 'flex' : 'none';
  });
  document.querySelectorAll('.sug-group').forEach(g => {
    if (g.closest('#place-suggestions')) return;
    g.style.display = q ? 'none' : 'block';
  });
  if (!q) clearPlaceSuggestions();
}

// ===== بحث عن أي مكان أو عنوان (Photon فوق بيانات OpenStreetMap) =====
// قايمة المدن المحلية فوق بتفضل الأول عشان سعرها من الجدول بالظبط.
let placeResults = [];
let searchSeq = 0;
let searchTimer = null;

function escHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function clearPlaceSuggestions() {
  const box = document.getElementById('place-suggestions');
  if (box) { box.innerHTML = ''; box.style.display = 'none'; }
  placeResults = [];
  searchSeq++;
}

function onSearchInput(val) {
  filterSuggestions(val);
  if (searchTimer) clearTimeout(searchTimer);
  const q = (val || '').trim();
  if (q.length < 2) { clearPlaceSuggestions(); return; }
  searchTimer = setTimeout(() => searchPlaces(q), 400);
}

function placeTitle(p) {
  if (p.name) return p.name;
  if (p.street) return [p.street, p.housenumber].filter(Boolean).join(' ');
  return p.city || p.district || p.state || p.country || '';
}

function placeSubtitle(p) {
  const parts = [];
  const street = [p.street, p.housenumber].filter(Boolean).join(' ');
  if (street && street !== p.name) parts.push(street);
  if (p.district && p.district !== p.name) parts.push(p.district);
  if (p.city && p.city !== p.name) parts.push(p.city);
  if (p.state && p.state !== p.city) parts.push(p.state);
  return parts.join('، ');
}

async function searchPlaces(q) {
  const box = document.getElementById('place-suggestions');
  if (!box) return;
  const seq = ++searchSeq;
  try {
    const url = PHOTON_URL + '?q=' + encodeURIComponent(q) +
      '&limit=8&lat=' + userLat + '&lon=' + userLng +
      '&location_bias_scale=0.5&bbox=' + EG_BBOX + '&lang=default';
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('search ' + res.status);
    const data = await res.json();
    if (seq !== searchSeq) return;
    renderPlaceSuggestions(data.features || []);
  } catch (err) {
    console.error('Place search error:', err);
    if (seq === searchSeq) clearPlaceSuggestions();
  }
}

function renderPlaceSuggestions(list) {
  const box = document.getElementById('place-suggestions');
  if (!box) return;
  placeResults = list.filter(f => f.geometry && f.geometry.coordinates &&
    (!f.properties.countrycode || f.properties.countrycode === 'EG')).slice(0, 6);
  if (!placeResults.length) { box.innerHTML = ''; box.style.display = 'none'; return; }
  box.innerHTML = '<div class="sug-group">أي مكان أو عنوان</div>' +
    placeResults.map((f, i) => {
      const p = f.properties || {};
      return '<div class="suggestion" onclick="pickPlaceSuggestion(' + i + ')">' +
        '<span class="sug-icon">🔎</span><div>' +
        '<div class="sug-text">' + escHtml(placeTitle(p)) + '</div>' +
        '<div class="sug-sub">' + escHtml(placeSubtitle(p)) + '</div>' +
        '</div></div>';
    }).join('');
  box.style.display = 'block';
}

// أقرب محافظة لمكان مش في القايمة - عشان سعر المشاوير بين المحافظات يفضل زي ما هو منشور
function resolveGov(lat, lng) {
  let near = null, minD = Infinity;
  for (const name in govCoords) {
    if (name.indexOf('مطار') !== -1) continue; // المطارات مش محافظات
    const c = govCoords[name];
    const d = calcRealDistance(lat, lng, c[0], c[1]);
    if (d < minD) { minD = d; near = name; }
  }
  return near;
}

// المحافظة من بيانات المكان نفسها الأول (state/city)، وبعدين أقرب محافظة بالمسافة
function govFromProps(props, lat, lng) {
  const cands = [props && props.state, props && props.county, props && props.city];
  for (let i = 0; i < cands.length; i++) {
    const k = knownPlace(cands[i]);
    if (k && (govCoords[k] || distances[k])) return k;
  }
  return resolveGov(lat, lng);
}

// بنحول اسم المكان لاسم مدينة في الجدول لو أمكن (تطابق كامل، أو أقرب مدينة في حدود 8 كم)
// عشان سعره يفضل زي المنشور. مش بنطابق على العنوان كله عشان عنوان فيه "القاهرة"
// زي "التجمع الخامس، القاهرة الجديدة" ميتحسبش القاهرة.
function resolveKnownPlace(name, lat, lng) {
  const direct = knownPlace(name);
  if (direct) return direct;

  const candidates = cities.map(c => c.n).filter(n => n.indexOf('مطار') === -1);
  let near = null, minD = 8;
  for (let i = 0; i < candidates.length; i++) {
    const c = placeCoords(candidates[i]);
    if (!c) continue;
    const d = calcRealDistance(lat, lng, c[0], c[1]);
    if (d < minD) { minD = d; near = candidates[i]; }
  }
  return near;
}

function pickPlaceSuggestion(idx) {
  const f = placeResults[idx];
  if (!f) return;
  const p = f.properties || {};
  const c = f.geometry.coordinates;
  applyPickedPlace(placeTitle(p), placeSubtitle(p), c[1], c[0], p);
}

function applyPickedPlace(rawName, sub, lat, lng, props) {
  const known = resolveKnownPlace(rawName, lat, lng);
  const label = known || rawName || sub || (lat.toFixed(4) + ', ' + lng.toFixed(4));

  if (currentInput === 'from') {
    document.getElementById('from-text').textContent = label;
    document.getElementById('from-text').style.color = 'var(--text)';
    document.getElementById('from-gps-icon').textContent = '✓';
    fromMapPickCoords = known ? null : { lat: lat, lng: lng };
    fromGovHint = known ? null : govFromProps(props, lat, lng);
    userLat = lat; userLng = lng;
    removeMarker(fromMarker);
    fromMarker = addMapMarker(lat, lng, label);
    setMapView(lat, lng, 15);
  } else {
    document.getElementById('to-text').textContent = label;
    document.getElementById('to-text').style.color = 'var(--text)';
    destMapPickCoords = known ? null : { lat: lat, lng: lng };
    destGovHint = known ? null : govFromProps(props, lat, lng);
    removeMarker(destMarkerGlobal);
    destMarkerGlobal = addMapMarker(lat, lng, label);
    fitTwoPoints(userLat, userLng, lat, lng);
  }

  autoCalcPrice();
  document.getElementById('input-modal').classList.remove('visible');
  document.getElementById('modal-input').value = '';
  clearPlaceSuggestions();
  showToast('✅ ' + label);
}

// ========== BOOKINGS (Firebase + localStorage fallback) ==========
let bookings = JSON.parse(localStorage.getItem('safariat_bookings') || '[]');
let selectedCarType = 'سيدان';
// مفتاح السعر: بيحدد سعر الكيلو. الافتراضي نفس نوع العربية، والـH1 بياخد سعر الـ14 راكب
let selectedRateKey = 'سيدان';

function selectCar(el, type) {
  document.querySelectorAll('.car-type').forEach(c => c.classList.remove('selected'));
  el.classList.add('selected');
  selectedCarType = type;
  selectedRateKey = el.dataset.rateKey || type;
  autoCalcPrice();
}

function openClientModal() {
  const from = document.getElementById('from-text').textContent;
  const to = document.getElementById('to-text').textContent;
  if (to === 'اختار وجهتك') {
    showToast('⚠️ اختار الوجهة الأول');
    return;
  }
  if (from === 'اختار نقطة الانطلاق') {
    showToast('⚠️ اختار نقطة الانطلاق الأول');
    return;
  }
  if (from === 'جاري تحديد موقعك...') {
    showToast('⚠️ استنى تحديد موقعك أو اختاره بنفسك');
    return;
  }
  document.getElementById('sum-from').textContent = from;
  document.getElementById('sum-to').textContent = to;
  document.getElementById('sum-car').textContent = selectedCarType;
  document.getElementById('sum-price').textContent = document.getElementById('price-est').textContent;

  // نجهز تاريخ ووقت افتراضيين (النهارده والوقت الحالي) وميقدرش يختار تاريخ فات
  const dateInput = document.getElementById('client-trip-date');
  const timeInput = document.getElementById('client-trip-time');
  const now = new Date();
  // التاريخ المحلي مش UTC: toISOString بترجع توقيت جرينتش فبتطلع تاريخ امبارح بين 12 و3 الفجر بتوقيت مصر
  const todayStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  dateInput.min = todayStr;
  if (!dateInput.value) dateInput.value = todayStr;
  if (!timeInput.value) timeInput.value = now.toTimeString().slice(0, 5);
  updateDateTimeSummary();

  // نعبّي الاسم والتليفون تلقائياً لو المستخدم حفظهم قبل كده من "تعديل الملف الشخصي"
  const savedProfile = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null');
  if (savedProfile) {
    document.getElementById('client-name').value = savedProfile.name || '';
    document.getElementById('client-phone').value = savedProfile.phone || '';
  }
  pendingBookingId = null; // حجز جديد = رقم جديد
  hideBookingError();
  resetBookingButton(); // زرار الحجز يرجع طبيعي لأي حجز جديد
  document.getElementById('client-modal').style.display = 'flex';
}

function getPayMethod() {
  const el = document.querySelector('input[name="pay-method"]:checked');
  return el ? el.value : 'كاش';
}

function updatePayMethod() {
  const m = getPayMethod();
  document.getElementById('pay-method-name').textContent = m;
  document.getElementById('pay-vodafone-info').style.display =
    m === 'كاش' ? 'none' : 'block';
}

function closeClientModal() {
  document.getElementById('client-modal').style.display = 'none';
}

// بيحدث سطر "الموعد" في ملخص الرحلة كل ما المستخدم يغيّر التاريخ أو الساعة
function updateDateTimeSummary() {
  const dateVal = document.getElementById('client-trip-date').value;
  const timeVal = document.getElementById('client-trip-time').value;
  if (dateVal && timeVal) {
    const d = new Date(dateVal + 'T' + timeVal);
    const dateFormatted = d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
    document.getElementById('sum-datetime').textContent = `${dateFormatted} - ${timeVal}`;
  }
}
document.addEventListener('DOMContentLoaded', () => {
  const dEl = document.getElementById('client-trip-date');
  const tEl = document.getElementById('client-trip-time');
  if (dEl) dEl.addEventListener('change', updateDateTimeSummary);
  if (tEl) tEl.addEventListener('change', updateDateTimeSummary);
});

// بيبعت تفاصيل الحجز لسكربت التنبيه (Google Apps Script) عشان يوصل تنبيه تليجرام فوري للأدمن
// "Fire and forget": مش بنستنى الرد ولا بنوقف حاجة لو فشل، التنبيه ثانوي والحجز الأساسي اتحفظ بالفعل
// mode: no-cors + text/plain = simple request من غير CORS preflight (Apps Script مش بيرد على OPTIONS)
const BOOKING_NOTIFY_WEBHOOK = 'https://script.google.com/macros/s/AKfycbw9bnJX83QpRuQBdSWP0s_tU-oMS-2Bb0gtbywcwxKB_6dkerLCRclSF7qJNotFqUUNdg/exec';
function notifyNewBooking(booking) {
  fetch(BOOKING_NOTIFY_WEBHOOK, {
    method: 'POST',
    mode: 'no-cors',
    keepalive: true,
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      v: 2,
      id: booking.id,
      name: booking.name,
      phone: booking.phone,
      pickupAddress: booking.pickupAddress,
      from: booking.from,
      to: booking.to,
      price: booking.price,
      car: booking.car,
      date: booking.tripDate,
      time: booking.tripTime,
      paymentMethod: booking.paymentMethod,
      location: booking.locationLink
    })
  }).catch((err) => {
    // فشل إرسال التنبيه مش بيأثر على الحجز خالص - بس نسجله في الكونسول للمراجعة
    console.error('تعذر إرسال تنبيه الحجز:', err);
  });
}

// دالة الحجز - بتحاول تحفظ في Firebase الأول، ولو فشلت أو مش متاح تحفظ محلياً
// بيحول الأرقام العربي لإنجليزي ويقبل +20 و0020 والمسافات والشرطات
function normalizeEgPhone(raw) {
  let s = String(raw || '')
    .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0))
    .replace(/[^\d+]/g, '');
  s = s.replace(/^\+?0*20(?=1)/, '0');
  if (/^1[0125]\d{8}$/.test(s)) s = '0' + s;
  return s;
}

// رسالة رفض واضحة جوه نافذة الحجز (بدل التوست اللي بيختفي بعد ثانيتين)
function showBookingError(msg, fieldId) {
  const box = document.getElementById('booking-form-error');
  box.textContent = '⚠️ ' + msg;
  box.style.display = 'block';
  if (navigator.vibrate) navigator.vibrate(120);
  const f = fieldId && document.getElementById(fieldId);
  if (f) f.focus();
  if (f) {
    // الخانة الغلط تبقى باينة مع الرسالة (الرسالة تحت والخانة فوق على الموبايل)
    f.scrollIntoView({ block: 'center', behavior: 'smooth' });
    showToast(msg);
    // الرسالة تحت عشان متغطيش الخانة الغلط
    const t = document.getElementById('toast-msg');
    if (t) { t.style.top = 'auto'; t.style.bottom = '6rem'; }
  } else {
    box.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}
function hideBookingError() {
  const box = document.getElementById('booking-form-error');
  if (box) box.style.display = 'none';
}

let pendingBookingId = null; // نفس الرقم لو المستخدم كرر المحاولة، عشان الحجز ميتكررش
function saveBookingLocal(booking) {
  bookings = bookings.filter(b => b.id !== booking.id);
  bookings.unshift(booking);
  localStorage.setItem('safariat_bookings', JSON.stringify(bookings));
}

// بينتظر تسجيل الدخول المجهول لحد 10 ثواني بدل ما يرفض الضغطة
function waitForAuth(ms) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    (function check() {
      if (auth.currentUser) return resolve(auth.currentUser);
      if (Date.now() - t0 > ms) return resolve(null);
      setTimeout(check, 200);
    })();
  });
}

// ====== أخطاء الحجز: رسالة عربية واحدة + بديل واتساب ======
let isBookingSubmitting = false; // عشان الضغط المتكرر السريع ميعملش أكتر من حجز

// Firebase جاهز للحجز فعلًا؟ (اتحمل + initialize + مرجع الداتابيز والأوث موجودين)
function isBookingBackendReady() {
  return typeof firebase !== 'undefined' && firebaseReady === true && !!db && !!auth;
}

function resetBookingButton() {
  isBookingSubmitting = false;
  const btn = document.getElementById('confirm-booking-btn');
  if (btn) {
    btn.disabled = false;
    btn.textContent = '✅ تأكيد الحجز';
  }
}

// مهلة للكتابة على Firebase: لو الشبكة بتمنع الاتصال الزرار ميفضلش واقف للأبد
function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    Promise.resolve(promise).then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); }
    );
  });
}

// رسالة واتساب فيها بيانات الحجز اللي العميل دخلها (من/إلى/التاريخ/العربية/السعر/الاسم/الرقم)
function bookingWhatsAppLink() {
  const val = (id) => {
    const el = document.getElementById(id);
    return el ? String(el.value || '').trim() : '';
  };
  const txt = (id) => {
    const el = document.getElementById(id);
    return el ? String(el.textContent || '').trim() : '';
  };
  const lines = [
    'مرحبًا، عايز أحجز رحلة:',
    'من: ' + txt('from-text'),
    'إلى: ' + txt('to-text'),
    'التاريخ: ' + (val('client-trip-date') || '-') + ' الساعة ' + (val('client-trip-time') || '-'),
    'نوع العربية: ' + selectedCarType,
    'السعر المعروض: ' + txt('price-est'),
    'العنوان: ' + (val('client-pickup-address') || '-'),
    'الاسم: ' + (val('client-name') || '-'),
    'رقم التليفون: ' + (val('client-phone') || '-')
  ];
  return 'https://wa.me/' + SUPPORT_WHATSAPP_NUMBER + '?text=' + encodeURIComponent(lines.join('\n'));
}

// نفس مودال الأخطاء الموجود، بنغير عنوانه ونصه (وزرار الواتساب يظهر للحجز بس)
function setBookingErrorModal(opts) {
  const o = opts || {};
  const title = document.getElementById('booking-error-title');
  const detail = document.getElementById('booking-error-detail');
  const wa = document.getElementById('booking-whatsapp-btn');
  if (title) title.textContent = o.title || 'حصلت مشكلة';
  if (detail) detail.textContent = o.detail || '';
  if (wa) {
    wa.style.display = o.whatsapp ? 'flex' : 'none';
    if (o.whatsapp) wa.setAttribute('href', bookingWhatsAppLink());
  }
  document.getElementById('booking-error-modal').style.display = 'flex';
}

// أي فشل في الحجز بيوصل هنا: رسالة عربية واضحة + بديل واتساب، والخطأ الحقيقي في الكونسول بس
function showBookingServiceUnavailable() {
  setBookingErrorModal({
    title: 'الخدمة مش متاحة دلوقتي',
    detail: 'جرّب تاني أو احجز على واتساب على 0' + SUPPORT_WHATSAPP_NUMBER.replace(/^20/, '') + '. بياناتك اللي كتبتها لسه موجودة.',
    whatsapp: true
  });
}

function confirmBooking() {
  hideBookingError();
  const name = document.getElementById('client-name').value.trim();
  const phone = document.getElementById('client-phone').value.trim();
  if (!name) {
    showBookingError('اكتب اسمك', 'client-name');
    return;
  }
  if (name.length < 3) {
    showBookingError('الاسم قصير أوي، اكتبه كامل', 'client-name');
    return;
  }
  if (!phone) {
    showBookingError('اكتب رقم التليفون', 'client-phone');
    return;
  }
  const phoneClean = normalizeEgPhone(phone);
  if (!/^01[0125][0-9]{8}$/.test(phoneClean)) {
    showBookingError('رقم التليفون لازم يكون مصري صحيح (11 رقم ويبدأ بـ 01)', 'client-phone');
    return;
  }
  const pickupAddress = document.getElementById('client-pickup-address').value.trim();

  const tripDate = document.getElementById('client-trip-date').value;
  const tripTime = document.getElementById('client-trip-time').value;
  if (!tripDate || !tripTime) {
    showBookingError('اختار تاريخ ووقت المشوار', 'client-trip-date');
    return;
  }
  // مش نسمح بتاريخ/وقت فات (سماحية 30 دقيقة عشان الوقت الافتراضي بيتحط وقت فتح النافذة)
  const selectedDT = new Date(tripDate + 'T' + tripTime);
  if (selectedDT.getTime() < Date.now() - 30 * 60 * 1000) {
    showBookingError('مش ممكن تحجز ميعاد فات، اختار وقت قدام', 'client-trip-time');
    return;
  }

  if (lastComputedPriceValue === null || lastComputedPriceValue === undefined || lastComputedPriceValue < 0) {
    showBookingError('حصل خطأ في حساب السعر، اقفل النافذة واختار الوجهة تاني');
    return;
  }

  // أول ما يدوس: الزرار يتقفل ويقول "جاري الإرسال..." — ولو دوس تاني بسرعة مفيش حجز مكرر
  const btn = document.getElementById('confirm-booking-btn');
  if (isBookingSubmitting) return;
  isBookingSubmitting = true;
  btn.disabled = true;
  btn.textContent = '⏳ جاري الإرسال...';

  // 1) التحقق قبل الإرسال: Firebase اتحمل واتعمل له initialize، ومرجع الداتابيز موجود
  if (!isBookingBackendReady()) {
    console.error('Booking aborted: Firebase not ready', {
      firebaseLoaded: typeof firebase !== 'undefined',
      firebaseReady: firebaseReady,
      hasDb: !!db,
      hasAuth: !!auth
    });
    resetBookingButton();
    showBookingServiceUnavailable();
    return;
  }

  // بنستنى تسجيل الدخول المجهول (10 ثواني كحد أقصى) وبعدها نكتب الحجز
  waitForAuth(10000).then((user) => {
    if (!user) {
      console.error('Booking aborted: no auth user after 10s');
      resetBookingButton();
      showBookingServiceUnavailable();
      return;
    }
    submitBooking(name, phoneClean, pickupAddress, tripDate, tripTime);
  }).catch((err) => {
    console.error('Booking failed before save:', err);
    resetBookingButton();
    showBookingServiceUnavailable();
  });
}

// ====== تأكيد الحجز للعميل + حفظ بياناته على الجهاز ======
// رقم الدعم بالصيغة اللي بتظهر للعميل (11 رقم محلي)
function supportPhoneLocal() {
  return '0' + SUPPORT_WHATSAPP_NUMBER.replace(/^20/, '');
}

// تاريخ ووقت المشوار بصيغة عربية مفهومة: "الجمعة 2 يناير - 7:30 م"
function bookingDateTimeText(booking) {
  try {
    const d = new Date(booking.tripDate + 'T' + booking.tripTime);
    if (isNaN(d.getTime())) return (booking.tripDate || '') + ' - ' + (booking.tripTime || '');
    const day = d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
    return day + ' - ' + (booking.tripTime || '');
  } catch (e) {
    return (booking.tripDate || '') + ' - ' + (booking.tripTime || '');
  }
}

// شاشة التأكيد: بتوري رقم الحجز والرحلة والموعد والرقم، وبتقول للعميل اللي جاي
function showBookingConfirmation(booking) {
  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = (val === undefined || val === null || val === '') ? '—' : String(val);
  };
  set('success-id', booking.id);
  set('success-route', (booking.from || '') + ' ← ' + (booking.to || ''));
  set('success-datetime', bookingDateTimeText(booking));
  set('success-car', booking.car);
  set('success-price', booking.price);
  set('success-phone', booking.phone);
  set('success-payment', booking.paymentMethod);

  let msg = 'هنكلمك على ' + booking.phone + ' لتأكيد المشوار مع السواق.';
  if (booking.paymentMethod && booking.paymentMethod !== 'كاش') {
    msg += ' حوّل ' + booking.paymentMethod + ' وابعت صورة التحويل على واتساب ' + supportPhoneLocal() + '.';
  }
  msg += ' لو عايز تعدل أو تلغي، كلمنا على واتساب ' + supportPhoneLocal() + '.';
  set('success-msg', msg);

  const modal = document.getElementById('booking-success-modal');
  if (modal) {
    modal.classList.add('visible');
    // على الموبايل الصغير الشاشة تبدأ من فوق عشان التفاصيل تبان
    const card = modal.querySelector('.success-card');
    if (card) card.scrollTop = 0;
  }
}

// بعد أول حجز: الاسم والرقم بيتحفظوا على الجهاز، فلو رجع تاني من نفس الموبايل بيلاقيهم متعبّيين
// وبيتبعتوا كمان لسجل العملاء على السيرفر (/customers) مع نفس صورة البروفايل لو موجودة
function rememberBookingClient(name, phone) {
  try {
    const old = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null') || {};
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ name: name, phone: phone, photo: old.photo || '' }));
    if (typeof loadProfile === 'function') loadProfile();
  } catch (e) {
    console.error('remember booking client error:', e);
  }
  try { pushCustomerProfile({ name: name, phone: phone }); } catch (e) {
    console.error('customer profile push error:', e);
  }
}

function submitBooking(name, phoneClean, pickupAddress, tripDate, tripTime) {
  if (!pendingBookingId) pendingBookingId = Date.now(); // نفس الرقم لو كرر المحاولة، عشان الحجز ميتكررش
  const booking = {
    id: pendingBookingId,
    name,
    phone: phoneClean,
    pickupAddress,
    from: document.getElementById('from-text').textContent,
    // محافظة الانطلاق: بتتحدد وقت اختيار المكان (دبوس/بحث) أو من جدول المدن.
    // التوزيع بيستخدمها عشان يبعت المشوار لسواقين نفس المحافظة.
    fromGov: (typeof fromGovHint !== 'undefined' && fromGovHint) ? fromGovHint : priceKey(document.getElementById('from-text').textContent),
    to: document.getElementById('to-text').textContent,
    car: selectedCarType,
    price: document.getElementById('price-est').textContent,
    priceValue: lastComputedPriceValue,
    tripDate,
    tripTime,
    locationLink: `https://www.google.com/maps?q=${userLat},${userLng}`,
    km: document.getElementById('km-display').textContent,
    time: new Date().toLocaleString('ar-EG'),
    status: 'جديد',
    paymentMethod: getPayMethod(),
    clientUid: (auth && auth.currentUser) ? auth.currentUser.uid : null
  };

  const btn = document.getElementById('confirm-booking-btn');
  btn.disabled = true;
  btn.textContent = '⏳ جاري الإرسال...';

  // 2) الكتابة كلها جوه try/catch: أي فشل → رسالة عربية + زرار واتساب، والخطأ الحقيقي في الكونسول بس
  (async () => {
    try {
      if (!isBookingBackendReady()) throw new Error('firebase-not-ready');
      await withTimeout(db.ref('bookings/' + booking.id).set(booking), 15000);

      // نجح: نحدّث النسخة المحلية، نقفل الفورم ونمسحه، ونعرض شاشة التأكيد
      saveBookingLocal(booking);
      pendingBookingId = null;
      isBookingSubmitting = false;
      btn.textContent = '✅ تأكيد الحجز'; // بيفضل معطّل لحد ما يفتح حجز جديد
      closeClientModal();
      document.getElementById('client-name').value = '';
      document.getElementById('client-phone').value = '';
      document.getElementById('client-pickup-address').value = '';
      rememberBookingClient(name, phoneClean); // الاسم والرقم يتحفظوا على الجهاز + سجل العملاء على السيرفر
      showBookingConfirmation(booking);        // شاشة تأكيد فيها رقم الحجز والرحلة والموعد والرقم
      // تنبيه واتساب للمالك عبر Pipedream - مش حرج لو فشل، الحجز نفسه اتحفظ بالفعل
      notifyNewBooking(booking);
    } catch (err) {
      // الخطأ الحقيقي للتشخيص بس، مش بيتعرض للمستخدم
      console.error('Booking save failed:', err);
      // مفيش حفظ محلي عند الفشل: العميل يشوف الخطأ وبديل الواتساب بس،
      // وميحصلش حجز وهمي في "رحلاتي" المكتب مش وصله
      pendingBookingId = null;
      resetBookingButton();            // الزرار يرجع طبيعي عشان يقدر يجرب تاني
      showBookingServiceUnavailable(); // رسالة عربية + زرار واتساب، والفورم زي ما هو
    }
  })();
}

// ========== لوحة الأدمن (Firebase Authentication حقيقي - إيميل + كلمة سر) ==========
// كلمة السر بقت متحققة عن طريق سيرفرات Firebase نفسها، مش مقارنة نص في المتصفح.
// الحماية الحقيقية جاية من Security Rules على الـ Database (auth != null للقراءة/التعديل).
let adminBookingsRef = null;
let adminDriversRef = null;
let drivers = [];

function isAdminAuthed() {
  return firebaseReady && auth.currentUser !== null && !auth.currentUser.isAnonymous && window.__currentRole === 'admin';
}

function switchAdminTab(tab) {
  const bookingsBtn = document.getElementById('admin-tab-bookings-btn');
  const driversBtn = document.getElementById('admin-tab-drivers-btn');
  const bookingsPane = document.getElementById('admin-tab-bookings');
  const driversPane = document.getElementById('admin-tab-drivers');
  if (tab === 'drivers') {
    driversPane.style.display = 'block';
    bookingsPane.style.display = 'none';
    driversBtn.style.border = '1px solid var(--accent)';
    driversBtn.style.background = 'rgba(47,120,196,0.15)';
    driversBtn.style.color = 'var(--accent)';
    bookingsBtn.style.border = '1px solid var(--border)';
    bookingsBtn.style.background = 'var(--card)';
    bookingsBtn.style.color = 'var(--text)';
  } else {
    bookingsPane.style.display = 'block';
    driversPane.style.display = 'none';
    bookingsBtn.style.border = '1px solid var(--accent)';
    bookingsBtn.style.background = 'rgba(47,120,196,0.15)';
    bookingsBtn.style.color = 'var(--accent)';
    driversBtn.style.border = '1px solid var(--border)';
    driversBtn.style.background = 'var(--card)';
    driversBtn.style.color = 'var(--text)';
  }
}

function openAdminPanel() {
  if (!firebaseReady) {
    console.error('Admin panel: Firebase not loaded');
    setBookingErrorModal({
      title: 'الخدمة مش متاحة دلوقتي',
      detail: 'مكتبة Firebase مقدرتش تتحمل في المتصفح. جرب تفتح الصفحة من متصفح تاني، أو اقفل أي مانع إعلانات، أو تأكد إن النت شغال، وجرب تاني.',
      whatsapp: false
    });
    return;
  }
  if (!window.__authReady) {
    // لسه بنتحقق من الـ role - نستنى شوية بدل ما نحكم بالغلط
    setTimeout(openAdminPanel, 300);
    return;
  }
  if (isAdminAuthed()) {
    enterAdminPanel();
    return;
  }
  document.getElementById('admin-login-email').value = '';
  document.getElementById('admin-login-pass').value = '';
  document.getElementById('admin-login-error').textContent = '';
  document.getElementById('admin-login-modal').style.display = 'flex';
  setTimeout(() => document.getElementById('admin-login-email').focus(), 200);
}

function closeAdminLoginModal() {
  document.getElementById('admin-login-modal').style.display = 'none';
}

function submitAdminLogin() {
  const email = document.getElementById('admin-login-email').value.trim();
  const pass = document.getElementById('admin-login-pass').value;
  const errEl = document.getElementById('admin-login-error');
  const btn = document.getElementById('admin-login-btn');

  if (!email || !pass) {
    errEl.textContent = '⚠️ اكتب الإيميل وكلمة السر';
    return;
  }

  errEl.textContent = '';
  btn.disabled = true;
  btn.textContent = '⏳ جاري الدخول...';

  // جلسة الأدمن تفضل للتاب الحالي بس - أول ما التاب يتقفل، لازم يدخل تاني
  auth.setPersistence(firebase.auth.Auth.Persistence.SESSION)
    .catch((e) => console.error('setPersistence error:', e))
    .then(() => auth.signInWithEmailAndPassword(email, pass))
    .then((cred) => refreshCurrentRole(cred.user))
    .then((role) => {
      btn.disabled = false;
      btn.textContent = 'دخول';
      if (role !== 'admin') {
        // مسجل دخول صح بس مش أدمن - نرفض الدخول للوحة ونسجله خروج
        auth.signOut();
        errEl.textContent = '❌ الحساب ده مش عنده صلاحية أدمن';
        return;
      }
      closeAdminLoginModal();
      enterAdminPanel();
    })
    .catch((err) => {
      btn.disabled = false;
      btn.textContent = 'دخول';
      if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found') {
        errEl.textContent = '❌ الإيميل أو كلمة السر غلط';
      } else if (err.code === 'auth/too-many-requests') {
        errEl.textContent = '⚠️ محاولات كتير غلط - جرب تاني بعد شوية';
      } else {
        errEl.textContent = '❌ حصل خطأ: ' + err.message;
      }
    });
}

function adminLogout() {
  auth.signOut().then(() => {
    closeAdminPanel();
    showToast('تم تسجيل الخروج');
  });
}

// قفل تلقائي للوحة الأدمن بعد 30 دقيقة من غير أي نشاط
const ADMIN_IDLE_MS = 30 * 60 * 1000;
let __adminIdleTimer = null;
function resetAdminIdle() {
  if (__adminIdleTimer) clearTimeout(__adminIdleTimer);
  __adminIdleTimer = setTimeout(() => {
    if (!isAdminAuthed()) return;
    showToast('🔒 تم تسجيل الخروج تلقائيًا لعدم النشاط');
    adminLogout();
  }, ADMIN_IDLE_MS);
}
function stopAdminIdle() {
  if (__adminIdleTimer) clearTimeout(__adminIdleTimer);
  __adminIdleTimer = null;
}
['pointerdown', 'keydown', 'touchstart'].forEach((ev) =>
  document.addEventListener(ev, () => { if (__adminIdleTimer) resetAdminIdle(); }, true)
);

function enterAdminPanel() {
  resetAdminIdle();
  document.getElementById('admin-panel').style.display = 'flex';
  const banner = document.getElementById('firebase-status-banner');
  banner.style.display = 'none';
  // نعمل listener حي (realtime) على /bookings عشان أي حجز جديد يظهر فوراً
  if (adminBookingsRef) adminBookingsRef.off();
  // بنجيب آخر 100 حجز بس (مش كل الحجوزات من الأول) عشان الأداء واستهلاك البيانات
  // ده شغال كويس لأن مفتاح كل حجز هو Date.now()، يعني ترتيب المفاتيح = ترتيب الوقت فعليًا
  adminBookingsRef = db.ref('bookings').orderByKey().limitToLast(100);
  adminBookingsRef.on('value', (snapshot) => {
    const data = snapshot.val() || {};
    bookings = Object.values(data).sort((a, b) => b.id - a.id);
    localStorage.setItem('safariat_bookings', JSON.stringify(bookings));
    renderBookings();
  }, (err) => {
    console.error('Firebase read error:', err);
    banner.style.display = 'block';
    banner.textContent = '⚠️ متقدرش تقرا الحجوزات - راجع صلاحيات (Security Rules) أو إنك لسه مسجل دخول';
    renderBookings();
  });

  // نفس الفكرة بالظبط لطلبات تسجيل السائقين
  if (adminDriversRef) adminDriversRef.off();
  adminDriversRef = db.ref('drivers');
  adminDriversRef.on('value', (snapshot) => {
    const data = snapshot.val() || {};
    drivers = Object.values(data).sort((a, b) => b.id - a.id);
    renderDrivers();
  }, (err) => {
    console.error('Firebase drivers read error:', err);
    renderDrivers();
  });
}

function changeAdminPassword() {
  document.getElementById('cp-current').value = '';
  document.getElementById('cp-new').value = '';
  document.getElementById('cp-confirm').value = '';
  document.getElementById('cp-error').textContent = '';
  document.getElementById('change-pass-modal').style.display = 'flex';
}

function closeChangePassModal() {
  document.getElementById('change-pass-modal').style.display = 'none';
}

function confirmChangePass() {
  const current = document.getElementById('cp-current').value;
  const newPass = document.getElementById('cp-new').value;
  const confirm = document.getElementById('cp-confirm').value;
  const errEl = document.getElementById('cp-error');

  if (!auth.currentUser) {
    errEl.textContent = '❌ لازم تكون مسجل دخول';
    return;
  }
  if (!newPass || newPass.length < 12) {
    errEl.textContent = '⚠️ كلمة السر لازم تكون 12 حرف على الأقل';
    return;
  }
  if (newPass !== confirm) {
    errEl.textContent = '❌ كلمتا السر مش متطابقتين!';
    return;
  }

  // Firebase بيطلب "إعادة تحقق" (reauthenticate) بكلمة السر الحالية قبل ما يسمح بتغييرها،
  // ده إجراء أمان حقيقي بيمنع أي حد قاعد على جهاز مفتوح إنه يغير الباسورد من غير ما يعرفها
  const cred = firebase.auth.EmailAuthProvider.credential(auth.currentUser.email, current);
  auth.currentUser.reauthenticateWithCredential(cred)
    .then(() => auth.currentUser.updatePassword(newPass))
    .then(() => {
      closeChangePassModal();
      showToast('✅ تم تغيير كلمة السر بنجاح!');
    })
    .catch((err) => {
      if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        errEl.textContent = '❌ كلمة السر الحالية غلط!';
      } else {
        errEl.textContent = '❌ حصل خطأ: ' + err.message;
      }
    });
}

function closeAdminPanel() {
  stopAdminIdle();
  document.getElementById('admin-panel').style.display = 'none';
  if (adminBookingsRef) { adminBookingsRef.off(); adminBookingsRef = null; }
  if (adminDriversRef) { adminDriversRef.off(); adminDriversRef = null; }
}

function escapeHtml(str) {
  if (str === undefined || str === null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderBookings() {
  const list = document.getElementById('bookings-list');
  const noBookings = document.getElementById('no-bookings');
  document.getElementById('bookings-count').textContent = bookings.length + ' حجز';

  if (bookings.length === 0) {
    list.innerHTML = '';
    noBookings.style.display = 'block';
    return;
  }

  noBookings.style.display = 'none';
  list.innerHTML = bookings.map(b => `
    <div style="background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:1rem;margin-bottom:0.8rem;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.6rem;">
        <div style="font-size:1rem;font-weight:700;">👤 ${escapeHtml(b.name)}</div>
        <div style="background:${b.status==='جديد'?'rgba(168,230,61,0.2)':'rgba(47,120,196,0.25)'};color:${b.status==='جديد'?'var(--accent)':'var(--accent2)'};border-radius:50px;padding:0.2rem 0.7rem;font-size:0.75rem;font-weight:700;">${escapeHtml(b.status)}</div>
      </div>
      <div style="font-size:0.82rem;color:var(--muted);margin-bottom:0.3rem;">📞 ${escapeHtml(b.phone)}</div>
      ${b.pickupAddress ? `<div style="font-size:0.82rem;color:var(--muted);margin-bottom:0.3rem;">🏠 عنوان الاستلام: ${escapeHtml(b.pickupAddress)}</div>` : ''}
      <div style="font-size:0.82rem;margin-bottom:0.2rem;">📍 <b>${escapeHtml(b.from)}</b> ← 🎯 <b>${escapeHtml(b.to)}</b></div>
      <div style="font-size:0.82rem;color:var(--muted);margin-bottom:0.2rem;">🚗 ${escapeHtml(b.car)} • ${escapeHtml(b.km)}</div>
      ${b.tripDate && b.tripTime ? `<div style="font-size:0.82rem;color:var(--muted);margin-bottom:0.2rem;">📅 موعد المشوار: ${escapeHtml(b.tripDate)} - ${escapeHtml(b.tripTime)}</div>` : ''}
      ${b.locationLink ? `<div style="font-size:0.82rem;margin-bottom:0.2rem;"><a href="${escapeHtml(b.locationLink)}" target="_blank" style="color:var(--accent);">🗺️ لوكيشن الانطلاق</a></div>` : ''}
      <div style="font-size:0.78rem;color:var(--muted);margin-bottom:0.5rem;">🕐 وقت تسجيل الحجز: ${escapeHtml(b.time)}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div style="font-size:1.1rem;font-weight:900;color:var(--accent);">${escapeHtml(b.price)}</div>
        <div style="display:flex;gap:0.5rem;">
          <button onclick="updateStatus(${b.id},'قيد التنفيذ')" style="padding:0.4rem 0.7rem;background:rgba(168,230,61,0.15);border:1px solid var(--accent);border-radius:8px;color:var(--accent);font-family:'Cairo',sans-serif;font-size:0.75rem;cursor:pointer;">✅ قبول</button>
          <button onclick="updateStatus(${b.id},'ملغي')" style="padding:0.4rem 0.7rem;background:rgba(47,120,196,0.12);border:1px solid var(--accent2);border-radius:8px;color:var(--accent2);font-family:'Cairo',sans-serif;font-size:0.75rem;cursor:pointer;">❌ إلغاء</button>
          <button onclick="deleteBooking(${b.id})" style="padding:0.4rem 0.7rem;background:rgba(255,0,0,0.1);border:1px solid red;border-radius:8px;color:red;font-family:'Cairo',sans-serif;font-size:0.75rem;cursor:pointer;">🗑️</button>
        </div>
      </div>
    </div>
  `).join('');
}

function updateStatus(id, status) {
  if (firebaseReady && db) {
    db.ref('bookings/' + id + '/status').set(status).catch(err => console.error('update error:', err));
    // مفيش داعي نعمل حاجة تانية - الـ listener هيحدث القائمة تلقائياً
  } else {
    bookings = bookings.map(b => b.id === id ? {...b, status} : b);
    localStorage.setItem('safariat_bookings', JSON.stringify(bookings));
    renderBookings();
  }
}

function deleteBooking(id) {
  if (firebaseReady && db) {
    db.ref('bookings/' + id).remove().catch(err => console.error('delete error:', err));
  } else {
    bookings = bookings.filter(b => b.id !== id);
    localStorage.setItem('safariat_bookings', JSON.stringify(bookings));
    renderBookings();
  }
}

// ========== طلبات تسجيل السائقين (مراجعة وتوثيق الرخصة) ==========
function renderDrivers() {
  const list = document.getElementById('drivers-list');
  const noDrivers = document.getElementById('no-drivers');
  const badge = document.getElementById('pending-drivers-badge');
  const pendingCount = drivers.filter(d => d.status === 'قيد المراجعة').length;

  if (pendingCount > 0) {
    badge.style.display = 'inline-block';
    badge.textContent = pendingCount;
  } else {
    badge.style.display = 'none';
  }

  if (drivers.length === 0) {
    list.innerHTML = '';
    noDrivers.style.display = 'block';
    return;
  }

  noDrivers.style.display = 'none';
  list.innerHTML = drivers.map(d => {
    const statusColor = d.status === 'نشط' ? 'var(--accent)' : (d.status === 'مرفوض' ? '#ff6666' : 'var(--accent2)');
    const statusBg = d.status === 'نشط' ? 'rgba(47,120,196,0.2)' : (d.status === 'مرفوض' ? 'rgba(255,60,60,0.15)' : 'rgba(106,166,227,0.2)');
    return `
    <div style="background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:1rem;margin-bottom:0.8rem;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.6rem;">
        <div style="font-size:1rem;font-weight:700;">👤 ${escapeHtml(d.name)} ${d.verified ? '✅' : ''}</div>
        <div style="background:${statusBg};color:${statusColor};border-radius:50px;padding:0.2rem 0.7rem;font-size:0.75rem;font-weight:700;">${escapeHtml(d.status)}</div>
      </div>
      <div style="font-size:0.82rem;color:var(--muted);margin-bottom:0.3rem;">📞 ${escapeHtml(d.phone)} • 📍 ${escapeHtml(d.city)}</div>
      <div style="font-size:0.82rem;margin-bottom:0.3rem;">🚗 ${escapeHtml(d.car)} • 🔢 ${escapeHtml(d.plate)}</div>
      <div style="font-size:0.82rem;color:var(--muted);margin-bottom:0.6rem;">🪪 رقم الرخصة: ${escapeHtml(d.licenseNumber)}</div>
      <div id="license-img-${d.id}" style="margin-bottom:0.8rem;background:var(--card);border-radius:10px;padding:0.6rem;text-align:center;font-size:0.78rem;color:var(--muted);cursor:pointer;" onclick="loadLicensePhoto(${d.id}, '${escapeHtml(d.licensePhotoPath || '')}')">📷 دوس لعرض صورة الرخصة</div>
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div style="font-size:0.72rem;color:var(--muted);">${escapeHtml(d.time)}</div>
        <div style="display:flex;gap:0.5rem;">
          ${!d.verified ? `<button onclick="verifyDriver(${d.id})" style="padding:0.4rem 0.7rem;background:rgba(47,120,196,0.15);border:1px solid var(--accent);border-radius:8px;color:var(--accent);font-family:'Cairo',sans-serif;font-size:0.75rem;cursor:pointer;">✅ توثيق</button>` : ''}
          ${d.status !== 'مرفوض' ? `<button onclick="rejectDriver(${d.id})" style="padding:0.4rem 0.7rem;background:rgba(47,120,196,0.12);border:1px solid var(--accent2);border-radius:8px;color:var(--accent2);font-family:'Cairo',sans-serif;font-size:0.75rem;cursor:pointer;">❌ رفض</button>` : ''}
          <button onclick="deleteDriver(${d.id})" style="padding:0.4rem 0.7rem;background:rgba(255,0,0,0.1);border:1px solid red;border-radius:8px;color:red;font-family:'Cairo',sans-serif;font-size:0.75rem;cursor:pointer;">🗑️</button>
        </div>
      </div>
    </div>
  `;
  }).join('');
}

function loadLicensePhoto(id, path) {
  const container = document.getElementById('license-img-' + id);
  if (!path || !firebase.storage) {
    container.textContent = '⚠️ مفيش صورة مرفوعة';
    return;
  }
  container.textContent = '⏳ جاري تحميل الصورة...';
  firebase.storage().ref(path).getDownloadURL()
    .then(url => {
      container.innerHTML = `<img src="${url}" style="max-width:100%;max-height:220px;border-radius:8px;">`;
    })
    .catch(err => {
      console.error('License photo load error:', err);
      container.textContent = '❌ مقدرش يحمل الصورة (راجع Storage Security Rules)';
    });
}

function verifyDriver(id) {
  if (firebaseReady && db) {
    db.ref('drivers/' + id).update({ verified: true, status: 'نشط' })
      .catch(err => console.error('verify error:', err));
  }
}

function rejectDriver(id) {
  if (firebaseReady && db) {
    db.ref('drivers/' + id).update({ verified: false, status: 'مرفوض' })
      .catch(err => console.error('reject error:', err));
  }
}

function deleteDriver(id) {
  if (firebaseReady && db) {
    db.ref('drivers/' + id).remove().catch(err => console.error('delete driver error:', err));
  }
}

// ========== الملف الشخصي المحلي (اسم ورقم المستخدم، محفوظين على الجهاز) ==========
const PROFILE_KEY = 'safariat_profile';
// رقم واتساب الدعم الفني - غيّره لرقمك الحقيقي (بصيغة دولية بدون + أو أصفار، مثال: 201001234567)
const SUPPORT_WHATSAPP_NUMBER = '201098403012';

// صورة افتراضية (أيقونة شخص) - والعميل يقدر يبدلها بصورته، بتتحفظ على جهازه فقط
const DEFAULT_AVATAR = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#cfd8e3"/><circle cx="32" cy="24" r="11" fill="#fff"/><path d="M10 64c0-14 10-23 22-23s22 9 22 23z" fill="#fff"/></svg>');
let pendingPhoto; // undefined = من غير تغيير، '' = حذف، غير كده = صورة جديدة

function applyAvatar(photo) {
  ['profile-avatar-initial', 'topbar-avatar-initial', 'edit-profile-avatar', 'side-menu-avatar'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = '';
    el.style.backgroundImage = 'url("' + (photo || DEFAULT_AVATAR) + '")';
    el.style.backgroundSize = 'cover';
    el.style.backgroundPosition = 'center';
  });
}

function loadProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null') || {};
    document.getElementById('profile-name-display').textContent = saved.name || 'ضيف';
    const sn = document.getElementById('side-menu-name'); if (sn) sn.textContent = saved.name || 'ضيف';
    document.getElementById('profile-phone-display').textContent = saved.phone || 'لم يتم إضافة رقم';
    applyAvatar(saved.photo);
  } catch (e) {
    console.error('profile load error:', e);
    applyAvatar(null);
  }
}

function openEditProfileModal() {
  const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null') || {};
  pendingPhoto = undefined;
  document.getElementById('edit-profile-name').value = saved.name || '';
  document.getElementById('edit-profile-phone').value = saved.phone || '';
  applyAvatar(saved.photo);
  document.getElementById('edit-profile-modal').classList.add('visible');
}

function closeEditProfileModal() {
  document.getElementById('edit-profile-modal').classList.remove('visible');
}

// تصغير الصورة على الجهاز (256px) قبل الحفظ عشان متبقاش تقيلة
function onProfilePhotoPicked(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  if (file.size > 25 * 1024 * 1024) {
    input.value = '';
    showToast('⚠️ الصورة كبيرة أوي، اختار صورة أصغر');
    return;
  }
  // بنقرأ الصورة من رابط مؤقت (أسرع وأضمن من FileReader) وبنفضي الخانة بعد ما نخلص
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    try {
      const size = 256;
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      pendingPhoto = canvas.toDataURL('image/jpeg', 0.8);
      document.getElementById('edit-profile-avatar').style.backgroundImage = 'url("' + pendingPhoto + '")';
    } catch (err) {
      console.error('profile photo error:', err);
      showToast('⚠️ مقدرناش نجهز الصورة، جرب صورة تانية');
    }
    URL.revokeObjectURL(url);
    input.value = '';
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    input.value = '';
    showToast('⚠️ الصورة دي مش مدعومة، جرب صورة تانية');
  };
  img.src = url;
}

function removeProfilePhoto() {
  pendingPhoto = '';
  document.getElementById('edit-profile-avatar').style.backgroundImage = 'url("' + DEFAULT_AVATAR + '")';
}

// ========== حساب العميل على السيرفر (اسم + رقم + صورة) ==========
// بيتبعت لـ Firebase تحت /customers و /customerPhotos، فالحساب بيفضل محفوظ على السيرفر
// ويبان في المكتب. لو أي خطوة فشلت، التسجيل على الموقع بيكمل عادي من غير أي رسالة للمستخدم.
function pushCustomerProfile(profile) {
  try {
    if (!firebaseReady || !db || !profile || !profile.phone) return;
    const user = auth && auth.currentUser;
    if (!user) return;
    const phone = String(profile.phone).replace(/\D/g, '');
    if (phone.length !== 11) return;
    const now = Date.now();
    const ref = db.ref('customers/' + phone);
    ref.once('value').then((snap) => {
      const prev = snap.val() || {};
      return ref.set({
        id: phone,
        name: String(profile.name || prev.name || '').slice(0, 60),
        phone: phone,
        clientUid: user.uid,
        createdAt: prev.createdAt || now,
        updatedAt: now,
        verified: prev.verified === true,
        source: 'site'
      }).then(() => {
        if (!profile.photo) return null;
        return db.ref('customerPhotos/' + phone).set({ data: profile.photo, updatedAt: now });
      });
    }).catch((err) => console.error('customer profile save error:', err));
  } catch (err) {
    console.error('customer profile save error:', err);
  }
}

function saveProfile() {
  const name = document.getElementById('edit-profile-name').value.trim();
  const phone = normalizeEgPhone(document.getElementById('edit-profile-phone').value.trim());
  const old = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null') || {};
  const photo = pendingPhoto === undefined ? (old.photo || '') : pendingPhoto;
  if (!name && !phone && !photo) {
    showToast('⚠️ اكتب اسمك الأول');
    return;
  }
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ name, phone, photo }));
  } catch (e) {
    showToast('⚠️ مقدرناش نحفظ الصورة، جرب صورة تانية');
    return;
  }
  pushCustomerProfile({ name, phone, photo });
  loadProfile();
  closeEditProfileModal();
  showToast('✅ تم حفظ بياناتك، وهتتملى تلقائياً وقت الحجز');
}

function openSupportChat() {
  const msg = encodeURIComponent('مرحباً، محتاج مساعدة بخصوص تطبيق سفريات اكس 🚗');
  window.open(`https://wa.me/${SUPPORT_WHATSAPP_NUMBER}?text=${msg}`, '_blank');
}

// ========== الإشعارات / الخصوصية / التقييم ==========
const NOTIF_KEY = 'safariat_notif';
function closeSimpleModal(id) {
  document.getElementById(id).classList.remove('visible');
}
function openNotifModal() {
  const s = JSON.parse(localStorage.getItem(NOTIF_KEY) || 'null') || { bookings: true, offers: false };
  document.getElementById('notif-bookings').checked = !!s.bookings;
  document.getElementById('notif-offers').checked = !!s.offers;
  document.getElementById('notif-modal').classList.add('visible');
}
function saveNotifSettings() {
  const s = {
    bookings: document.getElementById('notif-bookings').checked,
    offers: document.getElementById('notif-offers').checked
  };
  localStorage.setItem(NOTIF_KEY, JSON.stringify(s));
  if ((s.bookings || s.offers) && 'Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
  closeSimpleModal('notif-modal');
  showToast('✅ تم حفظ إعدادات الإشعارات');
}
function openPrivacyModal() {
  document.getElementById('privacy-modal').classList.add('visible');
}


function logoutUser() {
  localStorage.removeItem(PROFILE_KEY);
  loadProfile();
  showScreen('home');
  showToast('👋 تم تسجيل الخروج ومسح بياناتك المحفوظة على الجهاز ده');
}

function closeSuccessModal() {
  document.getElementById('booking-success-modal').classList.remove('visible');
  showScreen('home');
}

function toggleMenu() {
  const menu = document.getElementById('side-menu');
  const overlay = document.getElementById('menu-overlay');
  const isOpen = menu.style.transform === 'translateX(0%)';
  menu.style.transform = isOpen ? 'translateX(100%)' : 'translateX(0%)';
  overlay.style.display = isOpen ? 'none' : 'block';
}

function showNotif() {
  showToast('🔔 مفيش إشعارات جديدة');
}

// إعدادات/أسعار ثابتة: بتتقرأ من الكاش/Firebase (TTL ساعة) وتتطبق على القيم المدمجة
loadStaticSettings();

// INIT
window.onload = () => {
  renderCitySuggestions();
  loadProfile();
  setTimeout(() => {
    initMap();
    showScreen('home');
  }, 3100);
};

// تسجيل Service Worker عشان التطبيق يبقى PWA قابل للتثبيت
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then(reg => {
      console.log('Service Worker registered:', reg.scope);
    }).catch(err => {
      console.log('Service Worker registration failed:', err);
    });
  });
}




// ===== خانات النص بـcontenteditable (مع نفس واجهة .value و.focus بتاعة الـinput) =====
function initEditableFields() {
  document.querySelectorAll('.sx-edit').forEach(el => {
    if (el.__sxEdit) return;
    el.__sxEdit = true;
    Object.defineProperty(el, 'value', {
      get() { return el.textContent; },
      set(v) { el.textContent = v == null ? '' : String(v); }
    });
    // لما يتمسح كل الكلام بيفضل <br> وبيخبي الـplaceholder
    el.addEventListener('input', () => { if (el.textContent === '') el.innerHTML = ''; });
    // سطر واحد: Enter مبيعملش سطر جديد
    el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (el.id === 'modal-input') el.blur(); } });
    el.addEventListener('beforeinput', e => { if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') e.preventDefault(); });
    // لصق نص عادي بس (من غير تنسيق أو صور)
    el.addEventListener('paste', e => {
      e.preventDefault();
      const t = ((e.clipboardData || window.clipboardData).getData('text') || '').replace(/[\r\n]+/g, ' ');
      if (document.execCommand) document.execCommand('insertText', false, t);
      else el.textContent += t;
    });
    el.addEventListener('drop', e => e.preventDefault());
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initEditableFields);
else initEditableFields();


// ===== مقاس الخريطة على حسب طول الشاشة: لوحة الحجز تتعرض كاملة (العربيات التلاتة وزرار الحجز) =====
let fitHomeTimer = null;
function fitHomeLayout() {
  const home = document.getElementById('screen-home');
  const card = document.querySelector('#screen-home .booking-card');
  if (!home || !card || !home.classList.contains('active')) return;
  const modals = ['input-modal', 'client-modal'];
  if (modals.some(id => { const m = document.getElementById(id); return m && m.classList.contains('visible'); })) return;
  const vh = window.innerHeight;
  const priceCard = document.getElementById('price-card');
  const reserve = (priceCard && priceCard.style.display === 'none') ? 100 : 0; // مكان كارت السعر قبل ما يظهر
  const need = card.offsetHeight + reserve - 24; // 24 = تداخل اللوحة على الخريطة
  if (card.offsetHeight < 50) return;
  const h = Math.round(Math.max(170, Math.min(vh * 0.45, vh - need)));
  const cur = parseInt(document.documentElement.style.getPropertyValue('--map-h')) || 0;
  if (Math.abs(cur - h) < 2) return;
  document.documentElement.style.setProperty('--map-h', h + 'px');
  if (map && map.resize) { try { map.resize(); } catch (e) {} }
}
function scheduleFitHome() {
  if (fitHomeTimer) clearTimeout(fitHomeTimer);
  fitHomeTimer = setTimeout(fitHomeLayout, 60);
}
window.addEventListener('resize', scheduleFitHome);
window.addEventListener('orientationchange', scheduleFitHome);
window.addEventListener('load', () => { scheduleFitHome(); setTimeout(fitHomeLayout, 800); setTimeout(fitHomeLayout, 2500); });
if (window.ResizeObserver) {
  const _c = () => document.querySelector('#screen-home .booking-card');
  const _start = () => { const c = _c(); if (c) new ResizeObserver(scheduleFitHome).observe(c); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _start); else _start();
}

const SX_DQS = new URLSearchParams(location.search);
const SX_OFFER_KEY = (SX_DQS.get('offer') || '').trim();
const SX_AVAIL_ID = (SX_DQS.get('driver') || '').trim();
const SX_AVAIL_TOKEN = (SX_DQS.get('t') || '').trim();
const SX_TRIPS_MODE = SX_DQS.has('trips');
const SX_DRIVER_MODE = !!(SX_OFFER_KEY || (SX_AVAIL_ID && SX_AVAIL_TOKEN) || SX_TRIPS_MODE);

function sxTodayCairo() {
  try { return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }); }
  catch (e) {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
}

function sxEsc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function sxRemainText(ms) {
  if (ms <= 0) return 'خلص الوقت';
  const s = Math.floor(ms / 1000);
  return 'باقي ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function sxWhenAuth(cb, tries) {
  const n = tries || 0;
  if (firebaseReady && auth && auth.currentUser) return cb(auth.currentUser);
  if (n > 120) return cb(null);
  setTimeout(() => sxWhenAuth(cb, n + 1), 150);
}

function sxDriverBoot() {
  if (!SX_DRIVER_MODE) return;
  document.documentElement.setAttribute('dir', 'rtl');
  const appEl = document.getElementById('app');
  const splashEl = document.getElementById('splash');
  if (appEl) appEl.style.display = 'none';
  if (splashEl) splashEl.style.display = 'none';
  const host = document.getElementById('sx-driver');
  if (!host) return;
  host.style.display = 'block';
  if (SX_OFFER_KEY) sxRenderOffer(host, SX_OFFER_KEY);
  else if (SX_TRIPS_MODE) sxRenderTrips(host);
  else sxRenderAvail(host, SX_AVAIL_ID, SX_AVAIL_TOKEN);
}

function sxPanel(host, inner) {
  host.innerHTML = '<div class="sx-drv-card">' + inner + '</div>';
}

function sxMsg(host, title, sub) {
  sxPanel(host,
    '<div class="sx-drv-brand">سفريات اكس</div>' +
    '<h1 class="sx-drv-title">' + sxEsc(title) + '</h1>' +
    (sub ? '<p class="sx-drv-sub">' + sxEsc(sub) + '</p>' : ''));
}

function sxRenderOffer(host, key) {
  sxWhenAuth((user) => {
    if (!user) return sxMsg(host, 'مش عارفين نوصلك للسيرفر', 'اتأكد من النت وجرّب تفتح اللينك تاني.');
    let offer = null;
    let tick = null;

    const draw = () => {
      if (!offer) return;
      const b = offer.booking || {};
      const remain = (offer.expiresAt || 0) - Date.now();
      const responded = offer.response || '';
      const takenByOther = !!offer.takenByOther;
      let actions = '';
      let note = '';

      if (responded === 'accepted') {
        actions = '<div class="sx-drv-state is-ok">✅ انت واخد المشوار ده</div>';
        note = 'المكتب شايف إنك قبلت. بيانات العميل تحت.';
      } else if (responded === 'rejected') {
        actions = '<div class="sx-drv-state">انت رفضت المشوار ده</div>';
        note = 'تمام، المكتب عرف.';
      } else if (remain <= 0) {
        actions = '<div class="sx-drv-state">خلص الوقت — المشوار رجع للمكتب</div>';
        note = 'لو لسه فاضي، اتصل بالمكتب.';
      } else if (takenByOther) {
        actions = '<div class="sx-drv-state">سبقك سواق تاني</div>';
        note = 'المشوار اتاخد.';
      } else {
        actions = '<div class="sx-drv-actions">' +
          '<button class="sx-drv-btn is-yes" id="sx-accept">أيوه، أنا فاضي</button>' +
          '<button class="sx-drv-btn is-no" id="sx-reject">مش هقدر</button>' +
          '</div>';
        note = 'أول سواق يوافق بياخد المشوار.';
      }

      const showContact = responded === 'accepted';
      sxPanel(host,
        '<div class="sx-drv-brand">سفريات اكس</div>' +
        '<h1 class="sx-drv-title">مشوار متاح ليك</h1>' +
        '<div class="sx-drv-time" id="sx-drv-time">' + sxEsc(sxRemainText(remain)) + '</div>' +
        '<div class="sx-drv-rows">' +
          '<div class="sx-drv-row"><span>من</span><b>' + sxEsc(b.from || '—') + '</b></div>' +
          '<div class="sx-drv-row"><span>إلى</span><b>' + sxEsc(b.to || '—') + '</b></div>' +
          ((b.tripDate || b.tripTime) ? '<div class="sx-drv-row"><span>الموعد</span><b>' + sxEsc((b.tripDate || '') + ' ' + (b.tripTime || '')) + '</b></div>' : '') +
          '<div class="sx-drv-row"><span>العربية</span><b>' + sxEsc(b.car || '—') + '</b></div>' +
          (b.km ? '<div class="sx-drv-row"><span>المسافة</span><b>' + sxEsc(b.km) + '</b></div>' : '') +
          '<div class="sx-drv-row"><span>السعر</span><b class="sx-drv-price">' + sxEsc(b.price || '—') + '</b></div>' +
          (b.pickupAddress ? '<div class="sx-drv-row"><span>عنوان الاستلام</span><b>' + sxEsc(b.pickupAddress) + '</b></div>' : '') +
        '</div>' +
        (showContact
          ? '<div class="sx-drv-contact">' +
              '<div class="sx-drv-row"><span>العميل</span><b>' + sxEsc(b.name || '—') + '</b></div>' +
              '<a class="sx-drv-btn is-yes" href="tel:' + sxEsc(b.phone || '') + '">اتصل بالعميل ' + sxEsc(b.phone || '') + '</a>' +
              (b.locationLink ? '<a class="sx-drv-btn is-ghost" href="' + sxEsc(b.locationLink) + '" target="_blank" rel="noopener">افتح لوكيشن الانطلاق</a>' : '') +
            '</div>'
          : '') +
        actions +
        (note ? '<p class="sx-drv-note">' + sxEsc(note) + '</p>' : ''));

      const acc = document.getElementById('sx-accept');
      const rej = document.getElementById('sx-reject');
      if (acc) acc.onclick = () => sxAcceptOffer(host, key, offer);
      if (rej) rej.onclick = () => sxRejectOffer(host, key, offer);
    };

    const ref = db.ref('offers/' + key);
    ref.on('value', (snap) => {
      const v = snap.val();
      if (!v) {
        if (tick) clearInterval(tick);
        ref.off();
        return sxMsg(host, 'العرض مش موجود', 'اللينك ممكن يكون قديم أو اتشال. اتصل بالمكتب.');
      }
      offer = v;
      if (v.bookingId && !v.takenByOther) {
        db.ref('dispatch/' + v.bookingId + '/acceptedBy').once('value').then((s) => {
          const who = s.val();
          if (who && who !== v.driverId) { offer.takenByOther = true; draw(); }
        }).catch(() => {});
      }
      draw();
    }, (err) => {
      console.error('offer read error:', err);
      sxMsg(host, 'مش عارفين نحمّل العرض', 'اتأكد من النت وجرّب تاني.');
    });

    tick = setInterval(() => {
      const el = document.getElementById('sx-drv-time');
      if (el && offer) el.textContent = sxRemainText((offer.expiresAt || 0) - Date.now());
    }, 1000);
  });
}

function sxAcceptOffer(host, key, offer) {
  const acc = document.getElementById('sx-accept');
  const rej = document.getElementById('sx-reject');
  if (acc) { acc.disabled = true; acc.textContent = '⏳ بنأكد...'; }
  if (rej) rej.disabled = true;

  const fail = (msg) => {
    if (acc) { acc.disabled = false; acc.textContent = 'أيوه، أنا فاضي'; }
    if (rej) rej.disabled = false;
    const note = host.querySelector('.sx-drv-note');
    if (note) note.textContent = msg;
    else sxMsg(host, 'مش عارفين نأكد', msg);
  };

  db.ref('dispatch/' + offer.bookingId + '/acceptedBy').set(offer.driverId)
    .then(() => db.ref('offers/' + key + '/response').set('accepted').catch(() => {}))
    .then(() => { /* العرض هيتحدث لوحده */ })
    .catch((err) => {
      console.error('accept failed:', err);
      const msg = String((err && (err.code || err.message)) || '');
      if (/permission_denied|PERMISSION_DENIED/.test(msg)) {
        if (Date.now() > (offer.expiresAt || 0)) {
          return fail('خلص الوقت — المشوار رجع للمكتب.');
        }
        return sxMsg(host, 'سبقك سواق تاني', 'المشوار ده اتاخد. المكتب بيبعت مشاوير تانية.');
      }
      fail('مش عارفين نسجل موافقتك دلوقتي. جرّب تاني أو اتصل بالمكتب.');
    });
}

function sxRejectOffer(host, key, offer) {
  const acc = document.getElementById('sx-accept');
  const rej = document.getElementById('sx-reject');
  if (acc) acc.disabled = true;
  if (rej) { rej.disabled = true; rej.textContent = '⏳'; }
  db.ref('offers/' + key + '/response').set('rejected')
    .then(() => sxMsg(host, 'تمام، بلغنا المكتب', 'لو عايز تشتغل، خليك متاح النهاردة والمكتب هيبعتلك تاني.'))
    .catch((err) => {
      console.error('reject failed:', err);
      if (acc) acc.disabled = false;
      if (rej) { rej.disabled = false; rej.textContent = 'مش هقدر'; }
      const note = host.querySelector('.sx-drv-note');
      if (note) note.textContent = 'مش عارفين نسجل الرفض دلوقتي. جرّب تاني.';
    });
}

function sxRenderAvail(host, driverId, token) {
  sxWhenAuth((user) => {
    if (!user) return sxMsg(host, 'مش عارفين نوصلك للسيرفر', 'اتأكد من النت وجرّب تفتح اللينك تاني.');
    const ref = db.ref('avail/' + token);
    ref.on('value', (snap) => {
      const v = snap.val();
      if (!v) {
        ref.off();
        return sxMsg(host, 'اللينك مش معروف', 'اطلب من المكتب لينك جديد.');
      }
      const today = sxTodayCairo();
      const isOn = String(v.date || '') === today;
      sxPanel(host,
        '<div class="sx-drv-brand">سفريات اكس</div>' +
        '<h1 class="sx-drv-title">' + sxEsc(v.name || 'سواق') + '</h1>' +
        '<p class="sx-drv-sub">النهاردة ' + sxEsc(today) + '</p>' +
        '<div class="sx-drv-state' + (isOn ? ' is-ok' : '') + '">' + (isOn ? '✅ انت متاح النهاردة' : 'مش متاح النهاردة') + '</div>' +
        (isOn
          ? '<button class="sx-drv-btn is-no" id="sx-avail-off">شيل الإتاحة</button>'
          : '<button class="sx-drv-btn is-yes" id="sx-avail-on">أيوه، متاح النهاردة</button>') +
        '<p class="sx-drv-note">المكتب بيبعت المشاوير للسواقين المتاحين الأول.</p>');

      const on = document.getElementById('sx-avail-on');
      const off = document.getElementById('sx-avail-off');
      if (on) on.onclick = () => {
        on.disabled = true; on.textContent = '⏳';
        db.ref('avail/' + token + '/date').set(today).catch((err) => {
          console.error('avail write failed:', err);
          on.disabled = false; on.textContent = 'أيوه، متاح النهاردة';
        });
      };
      if (off) off.onclick = () => {
        off.disabled = true; off.textContent = '⏳';
        db.ref('avail/' + token + '/date').remove().catch((err) => {
          console.error('avail remove failed:', err);
          off.disabled = false; off.textContent = 'شيل الإتاحة';
        });
      };
    }, (err) => {
      console.error('avail read error:', err);
      sxMsg(host, 'مش عارفين نحمّل اللينك', 'اتأكد من النت وجرّب تاني.');
    });
  });
}

if (SX_DRIVER_MODE) {
  const __sxOrigOnload = window.onload;
  window.onload = function (ev) {
    if (SX_DRIVER_MODE) return;
    if (typeof __sxOrigOnload === 'function') return __sxOrigOnload(ev);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sxDriverBoot);
  else sxDriverBoot();
}

function sxNormPhone(raw) {
  var s = String(raw || '').replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
    .replace(/[^\d+]/g, '');
  s = s.replace(/^\+?0*20(?=1)/, '0');
  if (/^1[0125]\d{8}$/.test(s)) s = '0' + s;
  return s;
}

function sxRenderTrips(host) {
  sxWhenAuth(function (user) {
    if (!user) return sxMsg(host, 'مش عارفين نوصلك للسيرفر', 'اتأكد من النت وجرّب تفتح اللينك تاني.');
    var me = null;
    try { me = JSON.parse(localStorage.getItem('sx_driver_me') || 'null'); } catch (e) { me = null; }

    var askPhone = function (errText) {
      sxPanel(host,
        '<div class="sx-drv-brand">سفريات اكس</div>' +
        '<h1 class="sx-drv-title">المشاوير المفتوحة</h1>' +
        '<p class="sx-drv-sub">اكتب رقمك عشان نعرف محافظتك ونوريك المشاوير.</p>' +
        '<input class="sx-drv-in" id="sx-trips-phone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" autocomplete="tel">' +
        (errText ? '<p class="sx-drv-note is-bad">' + sxEsc(errText) + '</p>' : '') +
        '<button class="sx-drv-btn is-yes" id="sx-trips-go">اعرض المشاوير</button>');
      var go = document.getElementById('sx-trips-go');
      var inp = document.getElementById('sx-trips-phone');
      if (me && inp && me.phone) inp.value = me.phone;
      var submit = function () {
        var phone = sxNormPhone(inp && inp.value);
        if (phone.length !== 11) return askPhone('الرقم لازم يكون 11 رقم.');
        go.disabled = true; go.textContent = '⏳';
        db.ref('driverIndex/' + phone).once('value').then(function (snap) {
          var v = snap.val();
          if (!v || !v.driverId) return askPhone('الرقم ده مش مسجل عندنا. كلم المكتب.');
          me = { driverId: v.driverId, name: v.name || '', gov: v.gov || '', phone: phone };
          try { localStorage.setItem('sx_driver_me', JSON.stringify(me)); } catch (e) {}
          draw();
        }).catch(function () { askPhone('مش عارفين نتحقق من الرقم دلوقتي. جرّب تاني.'); });
      };
      if (go) go.onclick = submit;
      if (inp) inp.onkeydown = function (ev) { if (ev.key === 'Enter') submit(); };
    };

    var draw = function () {
      db.ref('openTrips').on('value', function (snap) {
        var all = snap.val() || {};
        var now = Date.now();
        var rows = Object.keys(all).map(function (k) { return all[k]; })
          .filter(function (t) { return t && !t.claimedBy && Number(t.expiresAt || 0) > now; })
          .sort(function (a, b) { return Number(b.createdAt || 0) - Number(a.createdAt || 0); });
        var mine = rows.filter(function (t) { return String(t.fromGov || '') === String(me.gov || ''); });
        var cairo = rows.filter(function (t) { return String(t.fromGov || '') === 'القاهرة' && String(me.gov || '') !== 'القاهرة'; });
        var other = rows.filter(function (t) { return String(t.fromGov || '') !== 'القاهرة' && String(t.fromGov || '') !== String(me.gov || ''); });

        var card = function (t) {
          var okGov = String(t.fromGov || '') === String(me.gov || '');
          var remain = Math.max(0, Number(t.expiresAt || 0) - Date.now());
          return '<div class="sx-drv-trip">' +
            '<div class="sx-drv-row"><span>من</span><b>' + sxEsc(t.from || '—') + '</b></div>' +
            '<div class="sx-drv-row"><span>إلى</span><b>' + sxEsc(t.to || '—') + '</b></div>' +
            ((t.tripDate || t.tripTime) ? '<div class="sx-drv-row"><span>الموعد</span><b>' + sxEsc([t.tripDate, t.tripTime].filter(Boolean).join(' ')) + '</b></div>' : '') +
            (t.car ? '<div class="sx-drv-row"><span>العربية</span><b>' + sxEsc(t.car) + '</b></div>' : '') +
            (t.pickupAddress ? '<div class="sx-drv-row"><span>الاستلام</span><b>' + sxEsc(t.pickupAddress) + '</b></div>' : '') +
            '<div class="sx-drv-row"><span>السعر</span><b class="sx-drv-price">' + sxEsc(t.price || '—') + '</b></div>' +
            '<div class="sx-drv-row"><span>باقي</span><b>' + sxEsc(sxRemainText(remain)) + '</b></div>' +
            (okGov
              ? '<button class="sx-drv-btn is-yes" data-claim="' + sxEsc(t.bookingId) + '">خده</button>'
              : '<div class="sx-drv-state">مش من محافظتك (' + sxEsc(t.fromGov || '—') + ')</div>') +
          '</div>';
        };
        var section = function (title, list) {
          if (!list.length) return '';
          return '<h2 class="sx-drv-sec">' + sxEsc(title) + ' <span>' + list.length + '</span></h2>' + list.map(card).join('');
        };

        sxPanel(host,
          '<div class="sx-drv-brand">سفريات اكس</div>' +
          '<h1 class="sx-drv-title">المشاوير المفتوحة</h1>' +
          '<p class="sx-drv-sub">' + sxEsc(me.name || '') + ' — محافظتك: ' + sxEsc(me.gov || 'مش محددة') + '</p>' +
          (rows.length
            ? (section('مشاوير من محافظتك', mine) + section('مشاوير من القاهرة', cairo) + section('مشاوير من محافظات تانية', other) ||
               '<div class="sx-drv-state">مفيش مشاوير متاحة لمحافظتك دلوقتي</div>')
            : '<div class="sx-drv-state">مفيش مشاوير مفتوحة دلوقتي.</div>') +
          '<p class="sx-drv-note">أول واحد يضغط «خده» بياخد المشوار. المكتب هيبعتلك بيانات العميل.</p>' +
          '<button class="sx-drv-btn is-ghost" id="sx-trips-switch">مش رقمي؟ غيّر الرقم</button>');

        var sw = document.getElementById('sx-trips-switch');
        if (sw) sw.onclick = function () { try { localStorage.removeItem('sx_driver_me'); } catch (e) {} me = null; askPhone(''); };
        Array.prototype.forEach.call(host.querySelectorAll('[data-claim]'), function (btn) {
          btn.onclick = function () { sxClaimTrip(host, btn.getAttribute('data-claim'), btn); };
        });
      }, function () { sxMsg(host, 'مش عارفين نحمّل المشاوير', 'اتأكد من النت وجرّب تاني.'); });
    };

    if (!me || !me.driverId) askPhone('');
    else draw();
  });
}

function sxClaimTrip(host, bookingId, btn) {
  var me = null;
  try { me = JSON.parse(localStorage.getItem('sx_driver_me') || 'null'); } catch (e) {}
  if (!me || !me.driverId) return;
  btn.disabled = true; btn.textContent = '⏳ بنأكد...';
  db.ref('dispatch/' + bookingId + '/acceptedBy').set(me.driverId)
    .then(function () { return db.ref('openTrips/' + bookingId + '/claimedBy').set(me.driverId).catch(function () {}); })
    .then(function () {
      sxPanel(host,
        '<div class="sx-drv-brand">سفريات اكس</div>' +
        '<h1 class="sx-drv-title">المشوار ليك ✅</h1>' +
        '<p class="sx-drv-sub">اتسجل باسمك عند المكتب. هما هيبعتولك بيانات العميل على واتساب.</p>' +
        '<a class="sx-drv-btn is-ghost" href="?trips">رجوع للمشاوير</a>');
    })
    .catch(function (err) {
      console.error('claim failed:', err);
      var msg = String((err && (err.code || err.message)) || '');
      if (/permission_denied|PERMISSION_DENIED/.test(msg)) {
        sxMsg(host, 'سبقك سواق تاني', 'المشوار ده اتاخد. افتح الصفحة تاني تشوف المشاوير المتاحة.');
      } else {
        btn.disabled = false; btn.textContent = 'خده';
        sxMsg(host, 'مش عارفين نسجل', 'جرّب تاني أو اتصل بالمكتب.');
      }
    });
}
