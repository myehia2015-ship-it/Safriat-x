/* =====================================================================
   لوحة المهام — نسخة المكتب المبسّطة
   - بتشتغل على نفس جلسة صفحة المقر (تطبيق firebase اسمه office)
   - بتعرض الحجوزات الحقيقية بس، في 3 مجموعات: حجوزات جديدة / شغال عليها / خلصت
   - كل كارت: من فين لفين، إمتى، كام فرد، أنهي عربية، السعر، مين السواق
   - الباقي (رقم العميل، العنوان، المسافة، الدفع، مبلغ المكتب) ورا ضغطة على الكارت
   - مفيش أي كلام عن الموظفين أو اللوج أو المهام الداخلية
   ===================================================================== */
(function () {
  'use strict';

  var CONFIG = {
    apiKey: 'AIzaSyAaMwKKhC5MSVsFlPuv7FKEBAJnGq7_DH8',
    authDomain: 'safariat-x.firebaseapp.com',
    databaseURL: 'https://safariat-x-default-rtdb.firebaseio.com',
    projectId: 'safariat-x',
    storageBucket: 'safariat-x.firebasestorage.app',
    messagingSenderId: '683181081137',
    appId: '1:683181081137:web:b4f51e26645b6485d98b10'
  };

  var TABS = [
    { id: 'new', label: 'حجوزات جديدة' },
    { id: 'wip', label: 'شغال عليها' },
    { id: 'done', label: 'خلصت' }
  ];

  var state = {
    app: null, auth: null, db: null,
    signedIn: false, email: '', role: '', err: '',
    bookings: {}, tab: 'new', openId: '', ready: false, loading: true
  };

  // ---------- أدوات ----------
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function arDigits(s) {
    return String(s == null ? '' : s).replace(/[0-9]/g, function (d) {
      return '٠١٢٣٤٥٦٧٨٩'[Number(d)];
    });
  }
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  function fmtDate(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ''));
    if (!m) return String(d || '');
    var dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (isNaN(dt.getTime())) return String(d);
    return DAYS[dt.getDay()] + ' ' + arDigits(Number(m[3])) + ' ' + MONTHS[Number(m[2]) - 1];
  }
  function fmtTime(t) {
    var m = /^(\d{1,2}):(\d{2})/.exec(String(t || ''));
    if (!m) return String(t || '');
    var h = Number(m[1]), mm = m[2];
    var suf = h < 12 ? 'ص' : 'م';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return arDigits(h12) + ':' + arDigits(mm) + ' ' + suf;
  }
  function whenText(b) {
    var d = fmtDate(b.tripDate), t = fmtTime(b.tripTime);
    if (d && t) return d + ' · ' + t;
    return d || t || 'من غير ميعاد';
  }
  function seatsOf(car) {
    var m = /(\d{1,2})/.exec(String(car || ''));
    if (!m) return '';
    var n = Number(m[1]);
    if (n < 1 || n > 60) return '';
    return arDigits(n);
  }
  function carText(b) {
    var car = String(b.car || '').trim();
    if (!car) return 'مش محددة';
    return arDigits(car);
  }
  function driverText(b) {
    var d = String(b.driverName || '').trim();
    if (d) return d;
    var who = String(b.assignee || '').trim();
    if (who && who !== 'ai-intake') return who;
    return '';
  }

  function bucketOf(status) {
    var s = String(status || '').trim();
    if (s === 'جديد') return 'new';
    if (s === 'مكتملة' || s === 'تمت' || s === 'خلصت') return 'done';
    if (s === 'ملغي' || s === 'ملغية' || s === 'cancelled') return 'skip';
    return 'wip';
  }
  function statusChip(status) {
    var s = String(status || '').trim();
    if (!s) return '';
    var tone = s === 'جديد' ? 'is-new' : (s === 'مكتملة' ? 'is-done' : 'is-wip');
    return '<span class="sxb-chip ' + tone + '">' + esc(s) + '</span>';
  }

  function list() {
    var out = [];
    Object.keys(state.bookings || {}).forEach(function (k) {
      var b = state.bookings[k] || {};
      b.__key = k;
      b.__bucket = bucketOf(b.status);
      if (b.__bucket === 'skip') return;
      out.push(b);
    });
    out.sort(function (a, b) {
      var ka = String(a.tripDate || '') + ' ' + String(a.tripTime || '');
      var kb = String(b.tripDate || '') + ' ' + String(b.tripTime || '');
      if (ka && kb && ka !== kb) return ka < kb ? -1 : 1;
      if (ka && !kb) return -1;
      if (!ka && kb) return 1;
      return Number(b.id || 0) - Number(a.id || 0);
    });
    return out;
  }

  // ---------- الشكل ----------
  var CSS = [
    '#sxb-root{position:fixed;inset:0;z-index:9996;background:#faf7f5;color:#251f21;display:none;overflow:auto;',
    'font-family:inherit;-webkit-tap-highlight-color:transparent}',
    '#sxb-root.is-on{display:block}',
    '#sxb-root *{box-sizing:border-box}',
    '.sxb-head{position:sticky;top:0;z-index:2;background:#faf7f5;border-bottom:1px solid #e8e2de;padding:12px 14px 0}',
    '.sxb-title{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}',
    '.sxb-title h1{font-size:17px;margin:0;font-weight:800}',
    '.sxb-title .sxb-sub{font-size:11.5px;color:#585254;font-weight:400;margin-top:2px}',
    '.sxb-x{border:1px solid #e2dcd8;background:#fff;border-radius:10px;min-height:32px;padding:0 10px;font:inherit;font-size:12px;color:#585254}',
    '.sxb-tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:10px;scrollbar-width:none}',
    '.sxb-tabs::-webkit-scrollbar{display:none}',
    '.sxb-tab{flex:0 0 auto;border:1px solid #e2dcd8;background:#fff;color:#585254;border-radius:999px;',
    'padding:8px 14px;font:inherit;font-size:13px;font-weight:700;white-space:nowrap}',
    '.sxb-tab b{font-weight:800;margin-inline-start:6px;color:#73a89a}',
    '.sxb-tab.is-on{background:#251f21;border-color:#251f21;color:#fff}',
    '.sxb-tab.is-on b{color:#b9e0d4}',
    '.sxb-body{padding:12px 14px 90px;max-width:620px;margin:0 auto}',
    '.sxb-card{background:#fff;border:1px solid #e8e2de;border-radius:16px;padding:13px 14px;margin-bottom:10px;',
    'box-shadow:0 1px 2px rgba(37,31,33,.04)}',
    '.sxb-route{font-size:15px;font-weight:800;line-height:1.5}',
    '.sxb-route .sxb-arrow{color:#73a89a;font-weight:700;font-size:13px}',
    '.sxb-when{font-size:13px;color:#251f21;margin-top:4px;font-weight:600}',
    '.sxb-meta{font-size:12.5px;color:#585254;margin-top:4px;line-height:1.7}',
    '.sxb-meta b{color:#251f21;font-weight:700}',
    '.sxb-price{font-size:16px;font-weight:800;color:#251f21;margin-top:7px}',
    '.sxb-driver{font-size:12.5px;margin-top:5px;color:#251f21}',
    '.sxb-driver .sxb-nodriver{color:#a4432f;font-weight:700}',
    '.sxb-chip{display:inline-block;font-size:11px;padding:2px 8px;border-radius:999px;margin-inline-start:6px;vertical-align:middle}',
    '.sxb-chip.is-new{background:#fdeee9;color:#a4432f}',
    '.sxb-chip.is-wip{background:#eef6f3;color:#2f6b5c}',
    '.sxb-chip.is-done{background:#eef1f6;color:#3c4a63}',
    '.sxb-more{margin-top:10px;border-top:1px dashed #e8e2de;padding-top:10px;font-size:12.5px;color:#585254;line-height:1.9}',
    '.sxb-more .sxb-row{display:flex;justify-content:space-between;gap:10px}',
    '.sxb-more .sxb-row span:last-child{color:#251f21;font-weight:600;text-align:end}',
    '.sxb-acts{display:flex;gap:8px;margin-top:10px}',
    '.sxb-btn{flex:1;text-align:center;text-decoration:none;border-radius:11px;padding:9px 10px;font-size:12.5px;',
    'font-weight:700;border:1px solid #e2dcd8;background:#faf7f5;color:#251f21}',
    '.sxb-btn.is-call{background:#eef6f3;border-color:#73a89a;color:#2f6b5c}',
    '.sxb-btn.is-wa{background:#e9f7ee;border-color:#25d366;color:#0f7a3d}',
    '.sxb-draft{margin-top:10px;border:1px dashed #cfe0d9;background:#f4f9f7;border-radius:12px;padding:10px}',
    '.sxb-draft-h{font-size:11.5px;font-weight:800;color:#2f6b5c;margin-bottom:6px}',
    '.sxb-draft-t{white-space:pre-line;font-size:12.5px;color:#251f21;line-height:1.75}',
    '.sxb-draft .sxb-btn{margin-top:8px;background:#eef6f3;border-color:#73a89a;color:#2f6b5c;width:100%}',
    '.sxb-open{display:block;width:100%;text-align:inherit;background:none;border:0;padding:0;font:inherit;color:inherit;cursor:pointer}',
    '.sxb-empty{background:#fff;border:1px dashed #e2dcd8;border-radius:16px;padding:26px 16px;text-align:center;color:#585254;font-size:13px}',
    '.sxb-login{background:#fff;border:1px solid #e8e2de;border-radius:16px;padding:16px}',
    '.sxb-login p{font-size:12.5px;color:#585254;margin:0 0 12px;line-height:1.7}',
    '.sxb-login input{width:100%;border:1px solid #e2dcd8;border-radius:11px;padding:11px 12px;font:inherit;font-size:13px;margin-bottom:8px}',
    '.sxb-login button{width:100%;border:0;border-radius:11px;padding:12px;font:inherit;font-size:13.5px;font-weight:800;',
    'background:#251f21;color:#fff}',
    '.sxb-note{font-size:12px;color:#a4432f;margin:8px 0 0}'
  ].join('');

  function inject() {
    if (document.getElementById('sxb-root')) return;
    var st = document.createElement('style');
    st.id = 'sxb-style';
    st.textContent = CSS;
    document.head.appendChild(st);
    var root = document.createElement('div');
    root.id = 'sxb-root';
    root.dir = 'rtl';
    root.innerHTML = '<div class="sxb-head"><div class="sxb-title">' +
      '<div><h1>لوحة المهام</h1><div class="sxb-sub" id="sxb-sub"></div></div>' +
      '<button class="sxb-x" id="sxb-close" type="button">رجوع</button></div>' +
      '<div class="sxb-tabs" id="sxb-tabs"></div></div>' +
      '<div class="sxb-body" id="sxb-body"></div>';
    document.body.appendChild(root);
    root.addEventListener('click', onClick);
    var back = document.getElementById('sxb-close');
    if (back) back.addEventListener('click', function () {
      if (/^#\/tasks\b/.test(String(location.hash || ''))) location.hash = '#/';
      else sync();
    });
    root.addEventListener('submit', function (e) { e.preventDefault(); doLogin(); });
  }

  function counts() {
    var c = { new: 0, wip: 0, done: 0 };
    list().forEach(function (b) { if (c[b.__bucket] != null) c[b.__bucket]++; });
    return c;
  }

  function render() {
    var root = document.getElementById('sxb-root');
    if (!root) return;
    var c = counts();
    var sub = document.getElementById('sxb-sub');
    if (sub) {
      sub.textContent = state.signedIn
        ? (arDigits(c.new) + ' جديد · ' + arDigits(c.wip) + ' شغال عليه · ' + arDigits(c.done) + ' خلصت')
        : 'حجوزات المكتب';
    }
    var tabs = document.getElementById('sxb-tabs');
    if (tabs) {
      tabs.innerHTML = TABS.map(function (t) {
        var n = c[t.id] || 0;
        return '<button type="button" class="sxb-tab' + (state.tab === t.id ? ' is-on' : '') +
          '" data-act="tab" data-id="' + t.id + '">' + esc(t.label) + '<b>' + arDigits(n) + '</b></button>';
      }).join('');
    }
    var body = document.getElementById('sxb-body');
    if (!body) return;

    if (!state.signedIn) {
      body.innerHTML = '<div class="sxb-login">' +
        '<p>ادخل بحساب المكتب عشان تشوف حجوزات الموقع.</p>' +
        '<form id="sxb-form">' +
        '<input id="sxb-email" type="email" placeholder="إيميل المكتب" autocomplete="username" value="' + esc(state.email || '') + '">' +
        '<input id="sxb-pass" type="password" placeholder="الباسورد" autocomplete="current-password">' +
        '<button type="submit">دخول</button>' +
        '</form>' +
        (state.err ? '<p class="sxb-note">' + esc(state.err) + '</p>' : '') +
        '</div>';
      return;
    }

    if (state.loading) {
      body.innerHTML = '<div class="sxb-empty">بنجيب الحجوزات...</div>';
      return;
    }

    var rows = list().filter(function (b) { return b.__bucket === state.tab; });
    if (!rows.length) {
      body.innerHTML = '<div class="sxb-empty">' +
        (state.tab === 'new' ? 'مفيش حجوزات جديدة دلوقتي.' :
          state.tab === 'wip' ? 'مفيش حاجة شغال عليها دلوقتي.' : 'مفيش حجوزات خلصت لسه.') +
        '</div>';
      return;
    }
    body.innerHTML = rows.map(cardHtml).join('');
  }

  function cardHtml(b) {
    var open = state.openId && state.openId === b.__key;
    var seats = seatsOf(b.car);
    var drv = driverText(b);
    var from = String(b.from || '').trim();
    var to = String(b.to || '').trim();
    var route = (from && to) ? 'من ' + esc(from) + ' <span class="sxb-arrow">إلى</span> ' + esc(to)
      : esc(from || to || 'من غير مسار');

    var meta = [];
    if (seats) meta.push('الأفراد: <b>' + seats + '</b>');
    meta.push('العربية: <b>' + esc(carText(b)) + '</b>');

    var head = '<div class="sxb-route">' + route + statusChip(b.status) + '</div>' +
      '<div class="sxb-when">🕒 ' + esc(whenText(b)) + '</div>' +
      '<div class="sxb-meta">' + meta.join(' · ') + '</div>' +
      '<div class="sxb-price">' + esc(arDigits(b.price || (b.priceValue ? b.priceValue + ' ج.م' : 'السعر مش محدد'))) + '</div>' +
      '<div class="sxb-driver">' + (drv ? 'السواق: <b>' + esc(drv) + '</b>'
        : '<span class="sxb-nodriver">لسه من غير سواق</span>') + '</div>';

    var more = '';
    if (open) {
      var rowsHtml = [];
      function row(k, v) {
        if (!v) return;
        rowsHtml.push('<div class="sxb-row"><span>' + esc(k) + '</span><span>' + esc(v) + '</span></div>');
      }
      row('العميل', b.name || '');
      row('المسافة', arDigits(b.km || ''));
      row('طريقة الدفع', b.paymentMethod || '');
      row('عنوان الالتقاط', b.pickupAddress || '');
      row('مبلغ المكتب', b.execAmount ? arDigits(String(b.execAmount)) + ' ج.م' : '');
      row('العمولة', b.commission ? arDigits(String(b.commission)) + ' ج.م' : '');
      row('حالة الشغل', b.status || '');
      var tel = String(b.phone || '').replace(/[^\d+]/g, '');
      var acts = [];
      if (tel) {
        acts.push('<a class="sxb-btn is-call" href="tel:' + esc(tel) + '">اتصل بالعميل</a>');
        acts.push('<a class="sxb-btn is-wa" target="_blank" rel="noopener" href="https://wa.me/' +
          esc(tel.replace(/^\+/, '').replace(/^0/, '20')) + '">واتساب</a>');
      }
      if (b.locationLink) {
        acts.push('<a class="sxb-btn" target="_blank" rel="noopener" href="' + esc(b.locationLink) + '">الموقع</a>');
      }
      more = '<div class="sxb-more">' + rowsHtml.join('') +
        (tel ? '<div class="sxb-row"><span>رقم العميل</span><span dir="ltr">' + esc(tel) + '</span></div>' : '') +
        (acts.length ? '<div class="sxb-acts">' + acts.join('') + '</div>' : '') +
        (b.replyDraft && b.replyDraft.text
          ? '<div class="sxb-draft"><div class="sxb-draft-h">رد جاهز من U</div>' +
            '<div class="sxb-draft-t">' + esc(b.replyDraft.text) + '</div>' +
            '<button type="button" class="sxb-btn" data-act="copy" data-id="' + esc(b.__key) + '">انسخ الرد</button></div>'
          : '') + '</div>';
    }

    return '<article class="sxb-card" data-id="' + esc(b.__key) + '">' +
      '<button type="button" class="sxb-open" data-act="open" data-id="' + esc(b.__key) + '">' + head + '</button>' +
      more + '</article>';
  }

  function onClick(ev) {
    var t = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!t) return;
    var act = t.getAttribute('data-act');
    var id = t.getAttribute('data-id');
    if (act === 'tab') { state.tab = id; state.openId = ''; return render(); }
    if (act === 'open') {
      state.openId = state.openId === id ? '' : id;
      return render();
    }
    if (act === 'copy') {
      var bk = (state.bookings || {})[id] || {};
      var txt = (bk.replyDraft && bk.replyDraft.text) || '';
      if (!txt) return;
      copyText(txt);
      t.textContent = 'اتنسخ ✅';
      setTimeout(function () { t.textContent = 'انسخ الرد'; }, 2000);
      return;
    }
  }

  function copyText(txt) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt); return; }
    } catch (e) {}
    var ta = document.createElement('textarea');
    ta.value = txt;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e2) {}
    document.body.removeChild(ta);
  }

  function doLogin() {
    var em = document.getElementById('sxb-email');
    var pw = document.getElementById('sxb-pass');
    var email = (em && em.value || '').trim();
    var pass = (pw && pw.value) || '';
    if (!email || !pass) { state.err = 'اكتب الإيميل والباسورد.'; return render(); }
    state.err = ''; state.email = email;
    state.auth.signInWithEmailAndPassword(email, pass).catch(function (e) {
      state.err = /invalid-credential|wrong-password|user-not-found|invalid-email/i.test(String((e && e.code) || e))
        ? 'الإيميل أو الباسورد غلط.' : 'مش قادرين ندخل دلوقتي.';
      render();
    });
  }

  // ---------- التشغيل ----------
  function routeOpen() {
    return /^#\/tasks\b/.test(String(location.hash || ''));
  }
  function sync() {
    var root = document.getElementById('sxb-root');
    if (!root) return;
    if (routeOpen()) {
      root.classList.add('is-on');
      render();
    } else {
      root.classList.remove('is-on');
      state.openId = '';
    }
  }

  function bindData() {
    if (!state.db) return;
    state.db.ref('bookings').orderByKey().limitToLast(300).on('value', function (s) {
      state.bookings = s.val() || {};
      state.loading = false;
      render();
    }, function () {
      state.loading = false;
      state.bookings = {};
      state.err = 'مش قادرين نقرا الحجوزات بالحساب ده.';
      render();
    });
  }

  function boot(tries) {
    var n = tries || 0;
    if (n > 40) return;
    var fb = window.firebase;
    if (!fb || !fb.auth || !fb.database) return setTimeout(function () { boot(n + 1); }, 250);
    var app = null;
    for (var i = 0; i < (fb.apps || []).length; i++) {
      if (fb.apps[i] && fb.apps[i].name === 'office') { app = fb.apps[i]; break; }
    }
    if (!app) {
      try { app = fb.app(CONFIG, 'office'); } catch (e) {
        try { app = fb.initializeApp(CONFIG, 'office'); } catch (e2) { return setTimeout(function () { boot(n + 1); }, 250); }
      }
    }
    state.app = app;
    state.auth = fb.auth(app);
    state.db = fb.database(app);
    inject();
    state.auth.onAuthStateChanged(function (u) {
      if (!u || u.isAnonymous) {
        state.signedIn = false; state.role = ''; state.bookings = {}; state.loading = true;
        return render();
      }
      state.signedIn = true;
      state.email = u.email || state.email;
      bindData();
      state.db.ref('roles/' + u.uid).once('value').then(function (s) {
        state.role = String(s.val() || '');
        render();
      }).catch(function () {});
      render();
    });
    window.addEventListener('hashchange', sync);
    sync();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { boot(0); });
  else boot(0);
})();
