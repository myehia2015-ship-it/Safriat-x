/* =====================================================================
   لوحة التوزيع والسواقين — مضافة على المقر (office.html)
   - السجل: السواق (اسم + رقم + محافظة قاعدة) أو مكتب بيوفر عربيات (اسم + رقم)
   - التوزيع: الحجز الجديد يتبعت عرض لـ3 سواقين من محافظة انطلاق المشوار،
     المتاح النهاردة الأول. أول واحد يوافق ياخده، ولو محدش رد في 10 دقايق يرجع للمكتب.
   - بتشتغل على نفس جلسة الدخول بتاعة المقر (role = admin أو staff)
   ===================================================================== */
(function () {
  'use strict';

  var OFFER_MINUTES = 10;
  var OFFER_MS = OFFER_MINUTES * 60 * 1000;
  var TODAY = null;
  var CONFIG = {
    apiKey: 'AIzaSyAaMwKKhC5MSVsFlPuv7FKEBAJnGq7_DH8',
    authDomain: 'safariat-x.firebaseapp.com',
    databaseURL: 'https://safariat-x-default-rtdb.firebaseio.com',
    projectId: 'safariat-x',
    storageBucket: 'safariat-x.firebasestorage.app',
    messagingSenderId: '683181081137',
    appId: '1:683181081137:web:b4f51e26645b6485d98b10'
  };
  var BASE = window.SX_DISP_BASE || (/^https?:\/\/(safariat-x\.web\.app|safariat-x\.firebaseapp\.com)$/.test(location.origin)
    ? location.origin : 'https://safariat-x.web.app');

  var GOVS = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'البحيرة', 'المنوفية',
    'الغربية', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'سيناء الشمالية', 'سيناء الجنوبية',
    'البحر الأحمر', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'مطروح',
    'الوادي الجديد'];

  var CITY_GOV = { "القاهرة": "القاهرة", "الجيزة": "الجيزة", "6 أكتوبر": "الجيزة", "الشيخ زايد": "الجيزة", "البدرشين": "الجيزة", "الإسكندرية": "الإسكندرية", "سيدي كرير": "الإسكندرية", "برج العرب": "الإسكندرية", "العامرية": "الإسكندرية", "بنها": "القليوبية", "شبرا الخيمة": "القليوبية", "قليوب": "القليوبية", "القناطر الخيرية": "القليوبية", "الزقازيق": "الشرقية", "العاشر من رمضان": "الشرقية", "بلبيس": "الشرقية", "فاقوس": "الشرقية", "منيا القمح": "الشرقية", "المنصورة": "الدقهلية", "ميت غمر": "الدقهلية", "طلخا": "الدقهلية", "بلقاس": "الدقهلية", "طنطا": "الغربية", "المحلة الكبرى": "الغربية", "كفر الزيات": "الغربية", "زفتى": "الغربية", "سمنود": "الغربية", "شبين الكوم": "المنوفية", "منوف": "المنوفية", "قويسنا": "المنوفية", "أشمون": "المنوفية", "السادات": "المنوفية", "تلا": "المنوفية", "دمنهور": "البحيرة", "كفر الدوار": "البحيرة", "رشيد": "البحيرة", "إيتاي البارود": "البحيرة", "كوم حمادة": "البحيرة", "كفر الشيخ": "كفر الشيخ", "دسوق": "كفر الشيخ", "فوه": "كفر الشيخ", "بيلا": "كفر الشيخ", "دمياط": "دمياط", "رأس البر": "دمياط", "فارسكور": "دمياط", "بورسعيد": "بورسعيد", "الإسماعيلية": "الإسماعيلية", "فايد": "الإسماعيلية", "القنطرة غرب": "الإسماعيلية", "السويس": "السويس", "العين السخنة": "السويس", "العريش": "سيناء الشمالية", "بئر العبد": "سيناء الشمالية", "نخل": "سيناء الشمالية", "رفح": "سيناء الشمالية", "شرم الشيخ": "سيناء الجنوبية", "دهب": "سيناء الجنوبية", "نويبع": "سيناء الجنوبية", "الطور": "سيناء الجنوبية", "سانت كاترين": "سيناء الجنوبية", "رأس سدر": "سيناء الجنوبية", "أبو رديس": "سيناء الجنوبية", "الغردقة": "البحر الأحمر", "سفاجا": "البحر الأحمر", "القصير": "البحر الأحمر", "مرسى علم": "البحر الأحمر", "رأس غارب": "البحر الأحمر", "الفيوم": "الفيوم", "سنورس": "الفيوم", "طامية": "الفيوم", "بني سويف": "بني سويف", "الواسطى": "بني سويف", "المنيا": "المنيا", "ملوي": "المنيا", "بني مزار": "المنيا", "سمالوط": "المنيا", "مغاغة": "المنيا", "أسيوط": "أسيوط", "منفلوط": "أسيوط", "ديروط": "أسيوط", "أبنوب": "أسيوط", "سوهاج": "سوهاج", "جرجا": "سوهاج", "طهطا": "سوهاج", "أخميم": "سوهاج", "قنا": "قنا", "نجع حمادي": "قنا", "قوص": "قنا", "الأقصر": "الأقصر", "إسنا": "الأقصر", "أرمنت": "الأقصر", "أسوان": "أسوان", "كوم أمبو": "أسوان", "إدفو": "أسوان", "أبو سمبل": "أسوان", "مرسى مطروح": "مطروح", "العلمين": "مطروح", "الضبعة": "مطروح", "الساحل الشمالي": "مطروح", "مارينا العلمين": "مطروح", "سيدي عبد الرحمن": "مطروح", "رأس الحكمة": "مطروح", "الحمام": "مطروح", "سيدي براني": "مطروح", "سيوة": "مطروح", "السلوم": "مطروح", "الخارجة": "الوادي الجديد", "الداخلة": "الوادي الجديد", "الفرافرة": "الوادي الجديد" };

  var state = {
    role: '', uid: '', email: '', authed: false,
    bookings: {}, dispatch: {}, drivers: {}, avail: {}, offers: {},
    tab: 'dispatch', view: 'list', bookingId: null, picked: {}, forceAll: false,
    editId: null, draft: {}, doneBookingIds: {}, returnedIds: {}, err: ''
  };
  var db = null, auth = null, started = false, ticker = null;

  // ---------- أدوات ----------
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function normAr(s) {
    return String(s || '').replace(/[\u064B-\u0652\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ').trim();
  }
  var CITY_GOV_NORM = {};
  Object.keys(CITY_GOV).forEach(function (k) { CITY_GOV_NORM[normAr(k)] = normAr(CITY_GOV[k]); });
  var GOV_NORM = {};
  GOVS.forEach(function (g) { GOV_NORM[normAr(g)] = normAr(g); });

  function todayCairo() {
    try { return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }); }
    catch (e) {
      var d = new Date();
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
  }
  function randKey() {
    var abc = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = '';
    var buf = new Uint8Array(22);
    (window.crypto || window.msCrypto).getRandomValues(buf);
    for (var i = 0; i < buf.length; i++) out += abc[buf[i] % abc.length];
    return out;
  }
  function waNumber(phone) {
    var d = String(phone || '').replace(/[^\d]/g, '');
    if (!d) return '';
    if (d.indexOf('00') === 0) d = d.slice(2);
    if (d.indexOf('20') === 0) return d;
    if (d.charAt(0) === '0') return '2' + d;
    if (d.length === 10 && d.charAt(0) === '1') return '20' + d;
    return d;
  }
  function waLink(phone, text) {
    var n = waNumber(phone);
    if (!n) return '';
    return 'https://wa.me/' + n + '?text=' + encodeURIComponent(text);
  }
  function remainText(ms) {
    if (ms <= 0) return 'خلص الوقت';
    var s = Math.floor(ms / 1000);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function offerLink(key) { return BASE + '/?offer=' + encodeURIComponent(key); }
  function availLink(d) {
    return BASE + '/?driver=' + encodeURIComponent(d.id) + '&t=' + encodeURIComponent(d.availToken || '');
  }
  function offerText(b, key) {
    var lines = [
      '🚗 سفريات اكس — مشوار متاح',
      'من: ' + (b.from || '—'),
      'إلى: ' + (b.to || '—'),
      (b.tripDate || b.tripTime) ? 'الموعد: ' + [b.tripDate, b.tripTime].filter(Boolean).join(' ') : '',
      b.car ? 'العربية: ' + b.car : '',
      b.price ? 'السعر: ' + b.price : '',
      '',
      'افتح اللينك واضغط «أيوه، أنا فاضي» خلال ' + OFFER_MINUTES + ' دقايق:',
      offerLink(key),
      'أول سواق يوافق بياخد المشوار.'
    ];
    return lines.filter(function (l, i) { return l !== '' || i === 6; }).join('\n');
  }
  function availText(d) {
    return ['🚗 سفريات اكس', 'صباح الخير يا ' + d.name + '.',
      'لو انت فاضي النهاردة، اضغط اللينك ده عشان يوصلك المشاوير:',
      availLink(d)].join('\n');
  }

  // ---------- قراءة البيانات ----------
  function bookingsList() {
    return Object.keys(state.bookings).map(function (k) { return state.bookings[k]; })
      .filter(function (b) { return b && b.id; })
      .sort(function (a, b) { return Number(b.id) - Number(a.id); });
  }
  function needsDriver(b) {
    if (!b || b.driverName) return false;
    return String(b.status || '') === 'جديد';
  }
  function driversList() {
    return Object.keys(state.drivers).map(function (k) {
      var d = state.drivers[k] || {};
      return {
        id: k,
        name: String(d.name || d.driverName || d.driver || '').trim(),
        phone: String(d.phone || d.driverPhone || '').trim(),
        gov: String(d.gov || d.governorate || '').trim(),
        carType: String(d.carType || '').trim(),
        plate: String(d.plate || d.carPlate || '').trim(),
        officeName: String(d.officeName || '').trim(),
        officePhone: String(d.officePhone || '').trim(),
        availToken: String(d.availToken || ''),
        tripsDone: Number(d.tripsDone || d.trips || 0) || 0,
        active: d.active !== false,
        demo: !!d.demo
      };
    }).filter(function (d) { return d.name; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
  }
  function contactPhone(d) { return d.phone || d.officePhone || ''; }
  var CAR_TYPES = ['سيدان', '٧', '١٤'];
  function carLabel(t) {
    t = String(t || '');
    if (!t) return '';
    if (t === 'سيدان') return 'سيدان';
    return t + ' راكب';
  }
  function normPlate(raw) {
    return String(raw || '').replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\s\-_.]/g, '').trim();
  }
  function normPhone(raw) {
    return String(raw || '')
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
      .trim();
  }
  function phoneKey(raw) {
    return normPhone(raw).replace(/[^\d]/g, '');
  }
  function plateLabel(p) {
    p = String(p || '');
    if (!p) return '';
    return p.replace(/^([^\d]+)(\d+)$/, '$1 $2');
  }
  function isAvailableToday(d) {
    if (!d.availToken) return false;
    var a = state.avail[d.availToken];
    return !!(a && String(a.date || '') === TODAY);
  }
  function offersSentToday(driverId) {
    var n = 0, since = Date.now() - 24 * 3600 * 1000;
    Object.keys(state.dispatch).forEach(function (bid) {
      var d = state.dispatch[bid];
      if (!d || !d.createdAt || d.createdAt < since) return;
      if (d.offers && d.offers[driverId]) n++;
    });
    return n;
  }
  function bookingGov(b) {
    if (!b) return '';
    if (b.fromGov) return GOV_NORM[normAr(b.fromGov)] || normAr(b.fromGov);
    var from = normAr(b.from || '');
    if (!from) return '';
    if (CITY_GOV_NORM[from]) return CITY_GOV_NORM[from];
    if (GOV_NORM[from]) return GOV_NORM[from];
    return '';
  }
  function govLabel(b) {
    if (!b) return '';
    if (b.fromGov) return String(b.fromGov);
    var from = normAr(b.from || '');
    if (CITY_GOV_NORM[from]) return CITY_GOV[from] || b.fromGov || '';
    if (GOV_NORM[from]) return b.from;
    return '';
  }
  function candidates(b) {
    var gov = bookingGov(b);
    var all = driversList().filter(function (d) { return d.active; });
    var inGov = (gov && !state.forceAll) ? all.filter(function (d) { return normAr(d.gov) === gov; }) : all;
    var avail = inGov.filter(isAvailableToday);
    var pool = (avail.length ? avail : inGov).slice();
    pool.sort(function (a, b2) {
      var oa = offersSentToday(a.id), ob = offersSentToday(b2.id);
      if (oa !== ob) return oa - ob;
      if (a.tripsDone !== b2.tripsDone) return a.tripsDone - b2.tripsDone;
      return a.name.localeCompare(b2.name, 'ar');
    });
    return {
      pool: pool, gov: gov, govName: govLabel(b), forceAll: state.forceAll,
      emptyGov: !!gov && !state.forceAll && inGov.length === 0,
      fallbackAvail: avail.length === 0 && inGov.length > 0
    };
  }
  function offerResponse(dispatch, driverId) {
    var o = dispatch && dispatch.offers && dispatch.offers[driverId];
    if (!o || !o.key) return '';
    return String(state.offers[o.key] && state.offers[o.key].response || '');
  }
  function dispatchState(d) {
    if (!d) return 'none';
    if (d.acceptedBy) return 'taken';
    if (String(d.state || '') === 'cancelled') return 'cancelled';
    if (Date.now() > Number(d.expiresAt || 0)) return 'back';
    return 'open';
  }

  // ---------- الشكل ----------
  function inject() {
    if (document.getElementById('sx-disp-fab')) return;
    var fab = document.createElement('button');
    fab.id = 'sx-disp-fab';
    fab.type = 'button';
    fab.innerHTML = '<span>🚕</span><span>التوزيع والسواقين</span><b class="is-zero" id="sx-disp-count">0</b>';
    fab.addEventListener('click', function () { openSheet(); });
    document.body.appendChild(fab);

    var sheet = document.createElement('div');
    sheet.id = 'sx-disp-sheet';
    sheet.innerHTML = '<div class="sx-disp-card" id="sx-disp-card"></div>';
    document.body.appendChild(sheet);
    sheet.addEventListener('click', function (ev) {
      if (ev.target === sheet) { closeSheet(); return; }
      onClick(ev);
    });
    var syncDraft = function (ev) {
      var el = ev.target;
      if (!el || !el.id || el.id.indexOf('sx-disp-new-') !== 0) return;
      state.draft[el.id.slice('sx-disp-new-'.length)] = el.value;
    };
    sheet.addEventListener('input', syncDraft);
    sheet.addEventListener('change', syncDraft);
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeSheet(); });
  }

  function openSheet() {
    var s = document.getElementById('sx-disp-sheet');
    if (s) s.classList.add('is-on');
    state.view = 'list';
    render();
  }
  function closeSheet() {
    var s = document.getElementById('sx-disp-sheet');
    if (s) s.classList.remove('is-on');
    state.view = 'list'; state.bookingId = null; state.picked = {}; state.forceAll = false;
  }

  function render() {
    var fab = document.getElementById('sx-disp-fab');
    var pending = bookingsList().filter(needsDriver).filter(function (b) {
      var st = dispatchState(state.dispatch[b.id]);
      return st === 'none' || st === 'back';
    }).length;
    if (fab) {
      fab.classList.add('is-on');
      var c = document.getElementById('sx-disp-count');
      if (c) { c.textContent = String(pending); c.className = pending ? '' : 'is-zero'; }
    }
    var card = document.getElementById('sx-disp-card');
    if (!card) return;
    var sheet = document.getElementById('sx-disp-sheet');
    if (!sheet || !sheet.classList.contains('is-on')) return;
    card.innerHTML = !started ? viewLogin() : (state.view === 'suggest' ? viewSuggest() : viewMain());
    updateTicks();
  }

  function viewLogin() {
    return '<div class="sx-disp-head"><h2>التوزيع والسواقين</h2>' +
        '<button class="sx-disp-x" data-act="close" aria-label="قفل">✕</button></div>' +
      (state.err ? '<p class="sx-disp-note">' + esc(state.err) + '</p>' : '') +
      '<p class="sx-disp-hint" style="margin-bottom:10px">ادخل بحساب المقر (admin أو staff) عشان تشوف المشاوير والسواقين.</p>' +
      '<div class="sx-disp-form">' +
        '<input class="sx-disp-in" id="sx-disp-email" type="email" placeholder="الإيميل" autocomplete="username" value="' + esc(state.email || '') + '">' +
        '<input class="sx-disp-in" id="sx-disp-pass" type="password" placeholder="الباسورد" autocomplete="current-password">' +
        '<button class="sx-disp-btn is-main" data-act="login">دخول</button>' +
      '</div>';
  }

  function viewMain() {
    var head = '<div class="sx-disp-head"><h2>التوزيع والسواقين</h2>' +
      '<button class="sx-disp-x" data-act="logout" title="تسجيل الخروج" style="width:auto;padding:0 10px;font-size:11px">خروج</button>' +
      '<button class="sx-disp-x" data-act="close" aria-label="قفل">✕</button></div>' +
      (state.err ? '<p class="sx-disp-note">' + esc(state.err) + '</p>' : '') +
      '<div class="sx-disp-tabs">' +
        '<button class="sx-disp-tab' + (state.tab === 'dispatch' ? ' is-on' : '') + '" data-act="tab" data-id="dispatch">المشاوير (' +
          bookingsList().filter(needsDriver).length + ')</button>' +
        '<button class="sx-disp-tab' + (state.tab === 'drivers' ? ' is-on' : '') + '" data-act="tab" data-id="drivers">السواقين (' +
          driversList().length + ')</button>' +
      '</div>';
    return head + (state.tab === 'drivers' ? viewDrivers() : viewDispatch());
  }

  function viewDispatch() {
    var list = bookingsList().filter(needsDriver).slice(0, 20);
    if (!list.length) {
      return '<div class="sx-disp-empty">مفيش مشاوير مستنية سواق دلوقتي.<br>أي حجز جديد بيظهر هنا لوحده.</div>';
    }
    return list.map(function (b) {
      var d = state.dispatch[b.id];
      var st = dispatchState(d);
      var pill = st === 'open' ? '<span class="sx-disp-pill is-open">مستني رد</span>'
        : st === 'taken' ? '<span class="sx-disp-pill is-taken">اتاخد</span>'
        : st === 'back' ? '<span class="sx-disp-pill is-back">رجع للمكتب</span>'
        : st === 'cancelled' ? '<span class="sx-disp-pill">اتلغى</span>'
        : '<span class="sx-disp-pill">محتاج سواق</span>';

      var offersHtml = '';
      if (d && d.offers) {
        var rows = Object.keys(d.offers).map(function (did) {
          var o = d.offers[did] || {};
          var r = offerResponse(d, did);
          var tick = r === 'accepted' ? '✅' : r === 'rejected' ? '❌' : '⏳';
          var wa = waLink(o.phone, offerText(b, o.key));
          return '<div class="sx-disp-offer">' +
            '<div class="sx-disp-offer-l"><span class="sx-disp-tick">' + tick + '</span><b>' + esc(o.name || '') + '</b>' +
              (r === '' ? '<span class="sx-disp-meta">مستني</span>' : r === 'accepted' ? '<span class="sx-disp-meta">وافق</span>' : '<span class="sx-disp-meta">رفض</span>') +
            '</div>' +
            (r === '' && wa ? '<a class="sx-disp-btn is-wa" href="' + esc(wa) + '" target="_blank" rel="noopener">واتساب</a>' : '') +
          '</div>';
        }).join('');
        offersHtml = '<div class="sx-disp-offers">' + rows + '</div>';
      }

      var acts = '';
      if (st === 'none' || st === 'back' || st === 'cancelled') {
        acts = '<button class="sx-disp-btn is-main" data-act="suggest" data-id="' + esc(b.id) + '">اقترح سواقين</button>';
        if (st === 'back') acts += '<span class="sx-disp-meta">محدش رد في ' + OFFER_MINUTES + ' دقايق</span>';
      } else if (st === 'open') {
        acts = '<span class="sx-disp-pill is-open" data-tick="' + esc(b.id) + '">باقي ' + remainText(Number(d.expiresAt) - Date.now()) + '</span>' +
          '<button class="sx-disp-btn is-quiet" data-act="cancel" data-id="' + esc(b.id) + '">إلغاء العرض</button>';
      } else if (st === 'taken') {
        var who = (d.offers && d.offers[d.acceptedBy] && d.offers[d.acceptedBy].name) || d.acceptedBy;
        acts = '<span class="sx-disp-pill is-taken">السواق: ' + esc(who) + '</span>';
      }

      var gov = govLabel(b);
      return '<div class="sx-disp-b">' +
        '<div class="sx-disp-b-top"><span class="sx-disp-name">👤 ' + esc(b.name || '') + '</span>' + pill + '</div>' +
        '<div class="sx-disp-meta">📞 ' + esc(b.phone || '') + (b.tripDate || b.tripTime ? ' • 📅 ' + esc([b.tripDate, b.tripTime].filter(Boolean).join(' ')) : '') + '</div>' +
        '<div class="sx-disp-route">📍 ' + esc(b.from || '—') + ' ← 🎯 ' + esc(b.to || '—') + '</div>' +
        '<div class="sx-disp-meta">🚗 ' + esc(b.car || '') + ' • <span class="sx-disp-price">' + esc(b.price || '') + '</span>' +
          (gov ? ' • انطلاق من ' + esc(gov) : ' • محافظة الانطلاق مش معروفة') + '</div>' +
        offersHtml +
        (acts ? '<div class="sx-disp-acts">' + acts + '</div>' : '') +
      '</div>';
    }).join('');
  }

  function viewSuggest() {
    var b = state.bookings[state.bookingId];
    if (!b) return viewMain();
    var c = candidates(b);
    var pool = c.pool.slice(0, 8);
    var rows = pool.map(function (d) {
      var on = state.picked[d.id] ? ' checked' : '';
      var sub = [d.gov || 'محافظة مش محددة', carLabel(d.carType) || 'نوع العربية مش مسجل',
        d.plate ? 'لوحة ' + plateLabel(d.plate) : '', contactPhone(d) || 'بدون رقم',
        d.officeName ? 'مكتب: ' + d.officeName : '', d.tripsDone ? d.tripsDone + ' مشوار' : '',
        isAvailableToday(d) ? 'متاح النهاردة' : 'مش معلّم إتاحة'].filter(Boolean).join(' • ');
      return '<label class="sx-disp-pick"><input type="checkbox" data-act="pick" data-id="' + esc(d.id) + '"' + on + '>' +
        '<span class="sx-disp-pick-main"><span class="sx-disp-pick-name">' + esc(d.name) + '</span><br>' +
        '<span class="sx-disp-pick-sub">' + esc(sub) + '</span></span></label>';
    }).join('');

    var warn = '';
    if (!pool.length) {
      if (c.emptyGov) {
        warn = '<p class="sx-disp-note">مفيش سواق في سجل ' + esc(c.govName || c.gov) + '. ضيف سواق من المحافظة دي، أو اعرض المشوار على كل السواقين.' +
          '</p><div class="sx-disp-acts"><button class="sx-disp-btn is-main" data-act="force-all">اعرض على كل السواقين</button></div>';
      } else {
        warn = '<p class="sx-disp-note">مفيش سواقين في السجل. ضيفهم من تاب «السواقين» الأول.</p>';
      }
    } else if (c.usingFallbackText) {
      warn = '';
    } else if (c.fallbackAvail) {
      warn = '<p class="sx-disp-note">محدش من سواقين ' + esc(c.govName || 'المحافظة') + ' معلّم نفسه متاح النهاردة — بنعرض على السجل كله.</p>';
    }
    var chosen = Object.keys(state.picked).filter(function (k) { return state.picked[k]; }).length;

    return '<div class="sx-disp-head"><h2>اقترح سواقين</h2>' +
        '<button class="sx-disp-x" data-act="back" aria-label="رجوع">↩</button></div>' +
      '<div class="sx-disp-b">' +
        '<div class="sx-disp-b-top"><span class="sx-disp-name">👤 ' + esc(b.name || '') + '</span>' +
          '<span class="sx-disp-pill">' + OFFER_MINUTES + ' دقايق</span></div>' +
        '<div class="sx-disp-route">📍 ' + esc(b.from || '—') + ' ← 🎯 ' + esc(b.to || '—') + '</div>' +
        '<div class="sx-disp-meta">📅 ' + esc([b.tripDate, b.tripTime].filter(Boolean).join(' ') || 'من غير موعد') +
          ' • 🚗 ' + esc(b.car || '') + ' • <span class="sx-disp-price">' + esc(b.price || '') + '</span></div>' +
        '<div class="sx-disp-meta">' + (c.gov ? 'محافظة الانطلاق: ' + esc(c.govName || c.gov) : 'محافظة الانطلاق مش معروفة — هنجرب السجل كله') +
          (c.forceAll ? ' • بتعرض على كل السواقين' : '') + '</div>' +
      '</div>' + warn +
      '<div>' + (rows || '') + '</div>' +
      (pool.length ? '<p class="sx-disp-hint">أول 3 في القايمة متعلم عليهم. الترتيب: سواقين محافظة الانطلاق، المتاح النهاردة الأول، وبعدين اللي أخد عروض أقل.</p>' : '') +
      '<div class="sx-disp-acts">' +
        '<button class="sx-disp-btn is-main" data-act="send" data-id="' + esc(b.id) + '"' + (chosen ? '' : ' disabled') + '>ابعت العرض لـ' + chosen + ' سواق</button>' +
        '<button class="sx-disp-btn is-quiet" data-act="back">رجوع</button>' +
      '</div>';
  }

  function viewDrivers() {
    var list = driversList();
    var ed = state.editId ? (state.drivers[state.editId] || {}) : null;
    var rows = list.map(function (d) {
      var on = isAvailableToday(d);
      var wa = waLink(contactPhone(d), availText(d));
      var car = [carLabel(d.carType), d.plate ? 'لوحة ' + plateLabel(d.plate) : ''].filter(Boolean).join(' • ');
      return '<div class="sx-disp-row">' +
        '<div class="sx-disp-row-main">' +
          '<div class="sx-disp-row-name">' + esc(d.name) + (d.demo ? ' <span class="sx-disp-pill">تجربة</span>' : '') + '</div>' +
          '<div class="sx-disp-row-sub">' + esc(d.gov || 'محافظة مش محددة') + ' • ' + esc(car || 'العربية مش مسجلة') + '</div>' +
          '<div class="sx-disp-row-sub">' + esc(contactPhone(d) || 'بدون رقم') +
            (d.officeName ? ' • مكتب: ' + esc(d.officeName) : '') + ' • ' + d.tripsDone + ' مشوار</div>' +
        '</div>' +
        '<button class="sx-disp-avail' + (on ? ' is-on' : '') + '" data-act="avail" data-id="' + esc(d.id) + '">' +
          (on ? '✅ متاح النهاردة' : 'مش متاح') + '</button>' +
        (wa ? '<a class="sx-disp-btn is-wa" href="' + esc(wa) + '" target="_blank" rel="noopener" title="لينك الإتاحة">واتساب</a>' : '') +
        '<button class="sx-disp-btn is-quiet" data-act="edit" data-id="' + esc(d.id) + '" title="تعديل">✏️</button>' +
        '<button class="sx-disp-btn is-quiet" data-act="del" data-id="' + esc(d.id) + '" title="حذف">🗑️</button>' +
      '</div>';
    }).join('');

    var curGov = String(state.draft.gov || '');
    var curCar = String(state.draft.car || '');
    var govOpts = GOVS.map(function (g) {
      var sel = curGov === g ? ' selected' : '';
      return '<option value="' + esc(g) + '"' + sel + '>' + esc(g) + '</option>';
    }).join('');
    var carOpts = CAR_TYPES.map(function (c) {
      var sel = curCar === c ? ' selected' : '';
      return '<option value="' + esc(c) + '"' + sel + '>' + esc(carLabel(c)) + '</option>';
    }).join('');
    var v = function (k) { return esc(state.draft[k] || ''); };
    return (ed ? '<p class="sx-disp-note">بتعدل بيانات ' + esc(ed.name || 'السواق') + '. اعدّل واحفظ، أو إلغاء.</p>' : '') +
      '<div class="sx-disp-form">' +
        '<input class="sx-disp-in" id="sx-disp-new-name" placeholder="اسم السواق أو المكتب" autocomplete="off" value="' + v('name') + '">' +
        '<input class="sx-disp-in" id="sx-disp-new-phone" placeholder="رقمه 01xxxxxxxxx" inputmode="tel" autocomplete="off" value="' + v('phone') + '">' +
        '<select class="sx-disp-in" id="sx-disp-new-gov"><option value="">محافظة القاعدة</option>' + govOpts + '</select>' +
      '</div>' +
      '<div class="sx-disp-form">' +
        '<select class="sx-disp-in" id="sx-disp-new-car"><option value="">نوع العربية</option>' + carOpts + '</select>' +
        '<input class="sx-disp-in" id="sx-disp-new-plate" placeholder="رقم اللوحة" autocomplete="off" value="' + v('plate') + '">' +
        '<input class="sx-disp-in" id="sx-disp-new-office" placeholder="اسم المكتب (اختياري)" autocomplete="off" value="' + v('office') + '">' +
        '<input class="sx-disp-in" id="sx-disp-new-officephone" placeholder="رقم المكتب (اختياري)" inputmode="tel" autocomplete="off" value="' + v('officephone') + '">' +
      '</div>' +
      '<div class="sx-disp-form">' +
        '<button class="sx-disp-btn is-main" data-act="add">' + (ed ? 'احفظ التعديل' : 'ضيف السواق') + '</button>' +
        (ed ? '<button class="sx-disp-btn is-quiet" data-act="edit-cancel">إلغاء</button>' : '') +
      '</div>' +
      (rows || '<div class="sx-disp-empty">السجل فاضي. ضيف أول سواق من الفورم فوق.</div>') +
      '<p class="sx-disp-hint">نوع العربية (سيدان / ٧ / ١٤) ورقم اللوحة أساسيين لأن السعر حسب العربية. زر «متاح» بيعلمه متاح النهاردة، وزر واتساب بيبعتله لينك يعلّم نفسه منه.</p>';
  }

  function updateTicks() {
    var card = document.getElementById('sx-disp-card');
    if (!card) return;
    var nodes = card.querySelectorAll('[data-tick]');
    for (var i = 0; i < nodes.length; i++) {
      var bid = nodes[i].getAttribute('data-tick');
      var d = state.dispatch[bid];
      if (!d) continue;
      nodes[i].textContent = 'باقي ' + remainText(Number(d.expiresAt) - Date.now());
    }
  }

  // ---------- الأحداث ----------
  function onClick(ev) {
    var t = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!t) return;
    var act = t.getAttribute('data-act');
    var id = t.getAttribute('data-id');

    if (act === 'close') return closeSheet();
    if (act === 'logout') {
      if (!window.confirm('تسجيل الخروج من المقر على الجهاز ده؟')) return;
      auth.signOut().catch(function () {});
      return;
    }
    if (act === 'login') return doLogin();
    if (act === 'tab') { state.tab = id; state.view = 'list'; state.err = ''; return render(); }
    if (act === 'back') { state.view = 'list'; state.bookingId = null; state.picked = {}; state.forceAll = false; return render(); }
    if (act === 'force-all') {
      state.forceAll = true;
      var c0 = candidates(state.bookings[state.bookingId]);
      state.picked = {};
      c0.pool.slice(0, 3).forEach(function (d) { state.picked[d.id] = true; });
      return render();
    }
    if (act === 'pick') {
      if (t.checked) state.picked[id] = true; else delete state.picked[id];
      var card = document.getElementById('sx-disp-card');
      if (card) {
        var btn = card.querySelector('[data-act="send"]');
        var chosen = Object.keys(state.picked).length;
        if (btn) { btn.textContent = 'ابعت العرض لـ' + chosen + ' سواق'; btn.disabled = !chosen; }
      }
      return;
    }
    if (act === 'suggest') {
      state.bookingId = id; state.view = 'suggest'; state.picked = {}; state.forceAll = false;
      var c = candidates(state.bookings[id]);
      c.pool.slice(0, 3).forEach(function (d) { state.picked[d.id] = true; });
      state.err = '';
      return render();
    }
    if (act === 'send') return sendOffers(id);
    if (act === 'cancel') return cancelDispatch(id);
    if (act === 'add') return saveDriverFromForm();
    if (act === 'edit') {
      var rec = state.drivers[id] || {};
      state.editId = id;
      state.draft = {
        name: String(rec.name || ''), phone: String(rec.phone || ''), gov: String(rec.gov || ''),
        car: String(rec.carType || ''), plate: String(rec.plate || ''),
        office: String(rec.officeName || ''), officephone: String(rec.officePhone || '')
      };
      state.err = '';
      return render();
    }
    if (act === 'edit-cancel') { state.editId = null; state.draft = {}; state.err = ''; return render(); }
    if (act === 'del') return deleteDriver(id);
    if (act === 'avail') return toggleAvail(id);
  }

  function doLogin() {
    var em = document.getElementById('sx-disp-email');
    var pw = document.getElementById('sx-disp-pass');
    var email = (em && em.value || '').trim();
    var pass = (pw && pw.value) || '';
    if (!email || !pass) { state.err = 'اكتب الإيميل والباسورد.'; return render(); }
    state.err = ''; state.email = email;
    var btn = document.querySelector('#sx-disp-card [data-act="login"]');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ جاري الدخول...'; }
    auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL)
      .catch(function () {})
      .then(function () { return auth.signInWithEmailAndPassword(email, pass); })
      .then(function () {
        try { localStorage.setItem('sx_disp_email', email); } catch (e) {}
      })
      .catch(function (err) {
        console.error('[dispatch] login', err);
        state.err = /invalid-credential|wrong-password|user-not-found|invalid-email/i.test(String(err && err.code || err))
          ? 'الإيميل أو الباسورد غلط.' : 'مش قادرين ندخل دلوقتي: ' + String((err && err.code) || err).slice(0, 60);
        render();
      });
  }

  function fail(err) {
    console.error('[dispatch]', err);
    var msg = String((err && (err.code || err.message)) || err || '');
    if (/permission_denied|PERMISSION_DENIED/.test(msg)) {
      state.err = state.role === 'staff'
        ? 'الداتابيز رفضت الحفظ: حساب staff مسموح له يضيف ويعدّل السواقين بعد ما قواعد الداتابيز تتنشر. لو لسه بتظهر الرسالة دي، القواعد ما اتنشرتش.'
        : 'مقدرناش نكتب في الداتابيز: الحساب مش admin، أو قواعد الداتابيز لسه ما اتنشرتش.';
    } else {
      state.err = 'حصل خطأ: ' + msg.slice(0, 120);
    }
    render();
  }

  function sendOffers(bookingId) {
    var b = state.bookings[bookingId];
    if (!b) return;
    var ids = Object.keys(state.picked).filter(function (k) { return state.picked[k]; });
    if (!ids.length) return;
    var now = Date.now();
    var expiresAt = now + OFFER_MS;
    var snapshot = {
      name: b.name || '', phone: b.phone || '', from: b.from || '', to: b.to || '',
      fromGov: govLabel(b) || '', car: b.car || '', price: b.price || '',
      tripDate: b.tripDate || '', tripTime: b.tripTime || '',
      pickupAddress: b.pickupAddress || '', km: b.km || '', locationLink: b.locationLink || ''
    };
    var offers = {}, updates = {};
    ids.forEach(function (did) {
      var d = state.drivers[did] || {};
      var key = randKey();
      offers[did] = { key: key, name: d.name || '', phone: d.phone || d.officePhone || '' };
      updates['offers/' + key] = {
        bookingId: Number(bookingId), driverId: did, driverName: d.name || '',
        createdAt: now, expiresAt: expiresAt, booking: snapshot
      };
    });
    updates['dispatch/' + bookingId] = {
      bookingId: Number(bookingId), createdAt: now, expiresAt: expiresAt,
      state: 'open', wave: 1, offers: offers, sentBy: state.uid,
      bookingGov: snapshot.fromGov
    };
    // نفس المشوار بيتعرض على صفحة المشاوير المفتوحة (?trips) للسواقين في نفس المحافظة
    updates['openTrips/' + bookingId] = {
      bookingId: Number(bookingId), from: snapshot.from, to: snapshot.to, fromGov: snapshot.fromGov,
      car: snapshot.car, price: snapshot.price, tripDate: snapshot.tripDate, tripTime: snapshot.tripTime,
      pickupAddress: snapshot.pickupAddress, createdAt: now, expiresAt: expiresAt, driverIds: ids
    };
    db.ref().update(updates).then(function () {
      state.view = 'list'; state.picked = {}; state.forceAll = false; state.err = '';
      render();
    }).catch(fail);
  }

  function cancelDispatch(bookingId) {
    var updates = {};
    updates['dispatch/' + bookingId] = { state: 'cancelled', cancelledAt: Date.now() };
    updates['openTrips/' + bookingId] = null;
    db.ref().update(updates).then(function () { render(); }).catch(fail);
  }

  function saveDriverFromForm() {
    var nameEl = document.getElementById('sx-disp-new-name');
    var phoneEl = document.getElementById('sx-disp-new-phone');
    var govEl = document.getElementById('sx-disp-new-gov');
    var carEl = document.getElementById('sx-disp-new-car');
    var plateEl = document.getElementById('sx-disp-new-plate');
    var offEl = document.getElementById('sx-disp-new-office');
    var offPhoneEl = document.getElementById('sx-disp-new-officephone');
    var name = (nameEl && nameEl.value || '').trim();
    var phone = normPhone(phoneEl && phoneEl.value || '');
    var gov = (govEl && govEl.value || '').trim();
    var carType = (carEl && carEl.value || '').trim();
    var plate = normPlate(plateEl && plateEl.value || '');
    var officeName = (offEl && offEl.value || '').trim();
    var officePhone = (offPhoneEl && offPhoneEl.value || '').trim();
    state.draft = {
      name: name, phone: phone, gov: gov, car: carType,
      plate: plateEl ? plateEl.value : '', office: officeName, officephone: officePhone
    };
    if (!name) { state.err = 'اكتب اسم السواق.'; return render(); }
    if (!phone && !officePhone) { state.err = 'اكتب رقم السواق أو رقم المكتب.'; return render(); }
    if (!gov) { state.err = 'اختار محافظة قاعدة السواق.'; return render(); }
    if (CAR_TYPES.indexOf(carType) < 0) { state.err = 'اختار نوع العربية: سيدان أو ٧ أو ١٤.'; return render(); }
    if (plate.length < 4) { state.err = 'رقم اللوحة ناقص — اكتب أرقام وحروف اللوحة.'; return render(); }
    var editingId = state.editId;
    var p = editingId
      ? updateDriver(editingId, { name: name, phone: phone, gov: gov, carType: carType, plate: plate, officeName: officeName, officePhone: officePhone })
      : addDriver(name, phone, gov, carType, plate, officeName, officePhone);
    p.then(function () {
      [nameEl, phoneEl, offEl, offPhoneEl, plateEl].forEach(function (el) { if (el) el.value = ''; });
      if (govEl) govEl.value = '';
      if (carEl) carEl.value = '';
      state.editId = null;
      state.draft = {};
      state.err = '';
      render();
    }).catch(fail);
  }

  function addDriver(name, phone, gov, carType, plate, officeName, officePhone) {
    var id = String(Date.now()) + String(Math.floor(Math.random() * 900) + 100);
    var token = randKey();
    var updates = {};
    updates['drivers/' + id] = {
      id: Number(id), name: name, phone: phone || '', gov: gov || '',
      carType: carType || '', plate: plate || '',
      officeName: officeName || '', officePhone: officePhone || '',
      active: true, tripsDone: 0, availToken: token, createdAt: Date.now()
    };
    updates['avail/' + token] = { driverId: id, name: name };
    var key = phoneKey(phone);
    if (key) {
      updates['driverIndex/' + key] = { driverId: id, name: name, gov: gov || '' };
    }
    return db.ref().update(updates);
  }

  function updateDriver(id, v) {
    var old = state.drivers[id] || {};
    var updates = {};
    updates['drivers/' + id + '/name'] = v.name;
    updates['drivers/' + id + '/phone'] = v.phone || '';
    updates['drivers/' + id + '/gov'] = v.gov;
    updates['drivers/' + id + '/carType'] = v.carType;
    updates['drivers/' + id + '/plate'] = v.plate;
    updates['drivers/' + id + '/officeName'] = v.officeName || '';
    updates['drivers/' + id + '/officePhone'] = v.officePhone || '';
    if (old.availToken) updates['avail/' + old.availToken + '/name'] = v.name;
    var oldKey = phoneKey(old.phone);
    var newKey = phoneKey(v.phone);
    if (oldKey && oldKey !== newKey) updates['driverIndex/' + oldKey] = null;
    if (newKey) updates['driverIndex/' + newKey] = { driverId: id, name: v.name, gov: v.gov || '' };
    return db.ref().update(updates);
  }

  function deleteDriver(id) {
    var d = state.drivers[id] || {};
    if (!window.confirm('تحذف ' + (d.name || 'السواق') + ' من السجل؟')) return;
    if (state.editId === id) state.editId = null;
    var updates = {};
    updates['drivers/' + id] = null;
    if (d.availToken) updates['avail/' + d.availToken] = null;
    var dKey = phoneKey(d.phone);
    if (dKey) updates['driverIndex/' + dKey] = null;
    db.ref().update(updates).then(function () { render(); }).catch(fail);
  }

  function toggleAvail(id) {
    var d = state.drivers[id] || {};
    if (!d.availToken) { state.err = 'السواق ده مالوش لينك إتاحة. امسحه وضيفه تاني.'; return render(); }
    var ref = db.ref('avail/' + d.availToken + '/date');
    var p = isAvailableToday({ availToken: d.availToken }) ? ref.remove() : ref.set(TODAY);
    p.then(function () { state.err = ''; render(); }).catch(fail);
  }

  // ---------- إنهاء الحجز لما سواق يوافق ----------
  function finalizeAccepted() {
    Object.keys(state.dispatch).forEach(function (bid) {
      var d = state.dispatch[bid];
      if (!d || !d.acceptedBy || state.doneBookingIds[bid]) return;
      var b = state.bookings[bid];
      if (!b) return;
      if (b.driverName) { state.doneBookingIds[bid] = true; return; }
      state.doneBookingIds[bid] = true;
      var o = (d.offers && d.offers[d.acceptedBy]) || {};
      var upd = {};
      upd['bookings/' + bid + '/driverName'] = o.name || d.acceptedBy;
      upd['bookings/' + bid + '/driverPhone'] = o.phone || '';
      upd['bookings/' + bid + '/driverAcceptedAt'] = Number(d.acceptedAt || Date.now());
      upd['bookings/' + bid + '/status'] = 'قيد التنفيذ';
      upd['openTrips/' + bid] = null;
      db.ref().update(upd).catch(function (err) {
        console.error('[dispatch] booking update failed', err);
        state.err = 'السواق وافق، بس مش قادرين نكتبه على الحجز (صلاحية admin مطلوبة).';
        render();
      });
    });
  }

  function markReturned() {
    Object.keys(state.dispatch).forEach(function (bid) {
      var d = state.dispatch[bid];
      if (!d || d.acceptedBy || state.returnedIds[bid]) return;
      if (String(d.state || '') !== 'open') return;
      if (Date.now() <= Number(d.expiresAt || 0)) return;
      state.returnedIds[bid] = true;
      var upd = {};
      upd['dispatch/' + bid + '/state'] = 'returned';
      upd['dispatch/' + bid + '/returnedAt'] = Date.now();
      upd['openTrips/' + bid] = null;
      db.ref().update(upd).catch(function (err) {
        console.error('[dispatch] return mark failed', err);
      });
    });
  }

  // ---------- التشغيل ----------
  function start() {
    if (started) return;
    started = true;
    TODAY = todayCairo();
    state.err = '';
    try { state.email = state.email || localStorage.getItem('sx_disp_email') || ''; } catch (e) {}
    render();

    db.ref('bookings').orderByKey().limitToLast(80).on('value', function (s) {
      state.bookings = s.val() || {};
      finalizeAccepted();
      render();
    }, function (e) { fail(e); });

    db.ref('dispatch').on('value', function (s) {
      state.dispatch = s.val() || {};
      markReturned();
      finalizeAccepted();
      render();
    }, function (e) { fail(e); });

    db.ref('drivers').on('value', function (s) {
      state.drivers = s.val() || {};
      render();
    }, function (e) { fail(e); });

    db.ref('avail').on('value', function (s) {
      state.avail = s.val() || {};
      render();
    }, function (e) { fail(e); });

    db.ref('offers').orderByChild('createdAt').startAt(Date.now() - 7 * 24 * 3600 * 1000)
      .on('value', function (s) {
        state.offers = s.val() || {};
        render();
      }, function (e) { console.error('[dispatch] offers read', e); });

    ticker = setInterval(function () {
      TODAY = todayCairo();
      markReturned();
      updateTicks();
    }, 1000);
  }

  function waitAuth() {
    // جلسة المقر بتاعت اللوحة دي (نفس الحساب، مش نفس التطبيق)
  }

  function boot(tries) {
    var n = tries || 0;
    if (n > 120) return;
    var fb = window.firebase;
    if (!fb || !fb.auth || !fb.database) return setTimeout(function () { boot(n + 1); }, 300);
    // نفس تطبيق صفحة المقر: جلسة دخول واحدة للصفحة ولوحة التوزيع، محفوظة على الجهاز
    var app = null;
    try { app = fb.app('office'); } catch (e) {
      try { app = fb.initializeApp(CONFIG, 'office'); } catch (e2) { return setTimeout(function () { boot(n + 1); }, 300); }
    }
    try {
      auth = fb.auth(app); db = fb.database(app);
      try { auth.setPersistence(fb.auth.Auth.Persistence.LOCAL); } catch (e3) {}
    } catch (e) { return setTimeout(function () { boot(n + 1); }, 300); }

    inject();
    render();

    auth.onAuthStateChanged(function (u) {
      state.authed = !!u && !u.isAnonymous;
      if (!state.authed) {
        state.role = ''; state.uid = '';
        if (started) { try { window.location.reload(); } catch (e) {} }
        render();
        return;
      }
      state.uid = u.uid;
      state.email = u.email || state.email;
      db.ref('roles/' + u.uid).once('value').then(function (s) {
        var role = String(s.val() || '');
        state.role = role;
        if (role === 'admin' || role === 'staff') { start(); }
        else { state.err = 'الحساب ده مش admin ولا staff.'; render(); }
      }).catch(function () { state.err = 'مش قادرين نقرا صلاحية الحساب.'; render(); });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { boot(0); });
  else boot(0);
})();
