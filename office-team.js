/* =====================================================================
   فريق المكتب — الإطار اللي بيشغّل الموظفين T / V / U / C جوه المقر
   - كل موظف في ملف لوحده (office-agent-t.js ...) وبيسجل نفسه هنا
   - كل موظف ليه لوج في /agents/{id}/log و حالة في /agents/{id}/status
   - الإطار بيدوّر كل موظف على فترته، وبيوريهم في لوحة «الفريق» جوه المقر
   - بتستخدم نفس جلسة صفحة المقر (app اسمها office) عشان مفيش دخول تاني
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
  var FILES = ['office-agent-t.js', 'office-agent-v.js', 'office-agent-u.js', 'office-agent-c.js'];

  var GOVS = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'البحيرة', 'المنوفية',
    'الغربية', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'سيناء الشمالية', 'سيناء الجنوبية',
    'البحر الأحمر', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'مطروح',
    'الوادي الجديد'];
  var CITY_GOV = { "القاهرة": "القاهرة", "الجيزة": "الجيزة", "6 أكتوبر": "الجيزة", "الشيخ زايد": "الجيزة", "البدرشين": "الجيزة", "الإسكندرية": "الإسكندرية", "سيدي كرير": "الإسكندرية", "برج العرب": "الإسكندرية", "العامرية": "الإسكندرية", "بنها": "القليوبية", "شبرا الخيمة": "القليوبية", "قليوب": "القليوبية", "القناطر الخيرية": "القليوبية", "الزقازيق": "الشرقية", "العاشر من رمضان": "الشرقية", "بلبيس": "الشرقية", "فاقوس": "الشرقية", "منيا القمح": "الشرقية", "المنصورة": "الدقهلية", "ميت غمر": "الدقهلية", "طلخا": "الدقهلية", "بلقاس": "الدقهلية", "طنطا": "الغربية", "المحلة الكبرى": "الغربية", "كفر الزيات": "الغربية", "زفتى": "الغربية", "سمنود": "الغربية", "شبين الكوم": "المنوفية", "منوف": "المنوفية", "قويسنا": "المنوفية", "أشمون": "المنوفية", "السادات": "المنوفية", "تلا": "المنوفية", "دمنهور": "البحيرة", "كفر الدوار": "البحيرة", "رشيد": "البحيرة", "إيتاي البارود": "البحيرة", "كوم حمادة": "البحيرة", "كفر الشيخ": "كفر الشيخ", "دسوق": "كفر الشيخ", "فوه": "كفر الشيخ", "بيلا": "كفر الشيخ", "دمياط": "دمياط", "رأس البر": "دمياط", "فارسكور": "دمياط", "بورسعيد": "بورسعيد", "الإسماعيلية": "الإسماعيلية", "فايد": "الإسماعيلية", "القنطرة غرب": "الإسماعيلية", "السويس": "السويس", "العين السخنة": "السويس", "العريش": "سيناء الشمالية", "بئر العبد": "سيناء الشمالية", "نخل": "سيناء الشمالية", "رفح": "سيناء الشمالية", "شرم الشيخ": "سيناء الجنوبية", "دهب": "سيناء الجنوبية", "نويبع": "سيناء الجنوبية", "الطور": "سيناء الجنوبية", "سانت كاترين": "سيناء الجنوبية", "رأس سدر": "سيناء الجنوبية", "أبو رديس": "سيناء الجنوبية", "الغردقة": "البحر الأحمر", "سفاجا": "البحر الأحمر", "القصير": "البحر الأحمر", "مرسى علم": "البحر الأحمر", "رأس غارب": "البحر الأحمر", "الفيوم": "الفيوم", "سنورس": "الفيوم", "طامية": "الفيوم", "بني سويف": "بني سويف", "الواسطى": "بني سويف", "المنيا": "المنيا", "ملوي": "المنيا", "بني مزار": "المنيا", "سمالوط": "المنيا", "مغاغة": "المنيا", "أسيوط": "أسيوط", "منفلوط": "أسيوط", "ديروط": "أسيوط", "أبنوب": "أسيوط", "سوهاج": "سوهاج", "جرجا": "سوهاج", "طهطا": "سوهاج", "أخميم": "سوهاج", "قنا": "قنا", "نجع حمادي": "قنا", "قوص": "قنا", "الأقصر": "الأقصر", "إسنا": "الأقصر", "أرمنت": "الأقصر", "أسوان": "أسوان", "كوم أمبو": "أسوان", "إدفو": "أسوان", "أبو سمبل": "أسوان", "مرسى مطروح": "مطروح", "العلمين": "مطروح", "الضبعة": "مطروح", "الساحل الشمالي": "مطروح", "مارينا العلمين": "مطروح", "سيدي عبد الرحمن": "مطروح", "رأس الحكمة": "مطروح", "الحمام": "مطروح", "سيدي براني": "مطروح", "سيوة": "مطروح", "السلوم": "مطروح", "الخارجة": "الوادي الجديد", "الداخلة": "الوادي الجديد", "الفرافرة": "الوادي الجديد" };

  function normAr(s) {
    return String(s || '').replace(/[\u064B-\u0652\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ').trim();
  }
  var CITY_GOV_NORM = {};
  var GOV_NORM = {};
  function buildGovIndex() {
    Object.keys(CITY_GOV).forEach(function (k) { CITY_GOV_NORM[normAr(k)] = normAr(CITY_GOV[k]); });
    GOVS.forEach(function (g) { GOV_NORM[normAr(g)] = normAr(g); });
  }
  function govOf(name) {
    var n = normAr(name);
    if (!n) return '';
    if (GOV_NORM[n]) return n;
    if (CITY_GOV_NORM[n]) return CITY_GOV_NORM[n];
    return '';
  }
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
  function normPhone(raw) {
    var s = String(raw || '').replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[^\d+]/g, '');
    s = s.replace(/^\+?0*20(?=1)/, '0');
    if (/^1[0125]\d{8}$/.test(s)) s = '0' + s;
    return s;
  }

  var reg = {};            // id -> def
  var state = { started: false, db: null, auth: null, uid: '', role: '', email: '', err: '' };
  var lastRun = {};        // id -> ts
  var open = false;

  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var api = {
    register: function (def) {
      if (!def || !def.id) return;
      reg[def.id] = def;
      if (state.started) { watchLog(def.id); render(); }
    },
    db: function () { return state.db; },
    ready: function () { return state.started; },
    now: function () { return Date.now(); },
    govOf: function (name) { return govOf(name); },
    govs: GOVS,
    today: function () { return todayCairo(); },
    randKey: randKey,
    normPhone: normPhone,
    normAr: normAr,
    esc: esc
  };
  window.SXAgents = api;

  function log(agentId, text) {
    if (!state.db || !text) return;
    var at = Date.now();
    state.db.ref('agents/' + agentId + '/log/' + at).set({ t: at, m: String(text).slice(0, 300) }).catch(function () {});
    state.db.ref('agents/' + agentId + '/status').set({ lastRunAt: at, lastMessage: String(text).slice(0, 300) }).catch(function () {});
  }

  function runAgent(id) {
    var def = reg[id];
    if (!def || !state.started) return;
    lastRun[id] = Date.now();
    var ctx = {
      db: state.db, uid: state.uid, role: state.role, now: Date.now(),
      log: function (m) { log(id, m); }
    };
    try {
      var p = def.run(ctx);
      if (p && p.catch) p.catch(function (e) { console.error('[agents:' + id + ']', e); log(id, 'خطأ: ' + String((e && e.message) || e).slice(0, 120)); });
    } catch (e) {
      console.error('[agents:' + id + ']', e);
      log(id, 'خطأ: ' + String((e && e.message) || e).slice(0, 120));
    }
  }

  function tick() {
    if (!state.started) return;
    Object.keys(reg).forEach(function (id) {
      var every = Math.max(10, Number(reg[id].every || 30)) * 1000;
      if (!lastRun[id] || Date.now() - lastRun[id] >= every) runAgent(id);
    });
    if (open) render();
  }

  // ---------- الشكل ----------
  function inject() {
    if (document.getElementById('sx-team-fab')) return;
    var fab = document.createElement('button');
    fab.id = 'sx-team-fab';
    fab.type = 'button';
    fab.innerHTML = '<span>👥</span><span>الفريق</span><b id="sx-team-count">0</b>';
    fab.addEventListener('click', function () { open = true; render(); });
    document.body.appendChild(fab);

    var sheet = document.createElement('div');
    sheet.id = 'sx-team-sheet';
    sheet.innerHTML = '<div class="sx-team-card" id="sx-team-card"></div>';
    sheet.addEventListener('click', function (ev) {
      if (ev.target === sheet) { open = false; render(); return; }
      var t = ev.target.closest ? ev.target.closest('[data-act]') : null;
      if (!t) return;
      var act = t.getAttribute('data-act');
      if (act === 'close') { open = false; render(); }
      if (act === 'run') runAgent(t.getAttribute('data-id'));
    });
    document.body.appendChild(sheet);
  }

  function render() {
    var sheet = document.getElementById('sx-team-sheet');
    var card = document.getElementById('sx-team-card');
    var fab = document.getElementById('sx-team-fab');
    if (!sheet || !card || !fab) return;
    fab.style.display = 'inline-flex';
    var ids = Object.keys(reg).sort();
    var count = document.getElementById('sx-team-count');
    if (count) count.textContent = String(ids.length);
    sheet.className = open ? 'is-on' : '';
    if (!open) return;

    var head = '<div class="sx-team-head"><h2>فريق المكتب</h2>' +
      '<button class="sx-team-x" data-act="close" aria-label="قفل">✕</button></div>';

    if (!state.started) {
      card.innerHTML = head + '<p class="sx-team-note">' + esc(state.err || 'الفريق بيشتغل بعد الدخول بحساب المقر (admin أو staff).') + '</p>';
      return;
    }

    if (!ids.length) {
      card.innerHTML = head + '<p class="sx-team-note">مفيش موظفين متسجلين لسه.</p>';
      return;
    }

    card.innerHTML = head + ids.map(function (id) {
      var d = reg[id];
      return '<div class="sx-team-row">' +
        '<div class="sx-team-badge">' + esc(d.id) + '</div>' +
        '<div class="sx-team-main">' +
          '<div class="sx-team-name">' + esc(d.name || d.id) + '</div>' +
          '<div class="sx-team-job">' + esc(d.job || '') + '</div>' +
          '<div class="sx-team-last" id="sx-team-last-' + esc(id) + '">' + esc(d.lastMessage || 'لسه ما اشتغلش') + '</div>' +
        '</div>' +
        '<button class="sx-team-btn" data-act="run" data-id="' + esc(id) + '">شغّله</button>' +
      '</div>';
    }).join('') + '<p class="sx-team-hint">كل موظف بيسجل اللي عمله في لوج المكتب. «شغّله» بينفذ دوره دلوقتي.</p>';
  }

  function watchLog(id) {
    if (!state.db || !reg[id] || reg[id].__watching) return;
    reg[id].__watching = true;
    state.db.ref('agents/' + id + '/status').on('value', function (s) {
      var v = s.val() || {};
      reg[id].lastMessage = v.lastMessage || '';
      var el = document.getElementById('sx-team-last-' + id);
      if (el) el.textContent = reg[id].lastMessage || 'لسه ما اشتغلش';
    }, function () {});
  }

  function watchLogs() {
    Object.keys(reg).forEach(function (id) { watchLog(id); });
  }

  // ---------- التشغيل ----------
  function start() {
    if (state.started) return;
    state.started = true;
    inject();
    render();
    watchLogs();
    FILES.forEach(function (f) {
      var s = document.createElement('script');
      s.src = f;
      s.async = true;
      s.onerror = function () { /* الملف مش موجود — الموظف مش متسجل */ };
      document.body.appendChild(s);
    });
    setTimeout(function () { Object.keys(reg).forEach(function (id) { runAgent(id); }); }, 3000);
    setInterval(tick, 10000);
  }

  function boot(tries) {
    var n = tries || 0;
    if (n > 120) return;
    var fb = window.firebase;
    if (!fb || !fb.auth || !fb.database) return setTimeout(function () { boot(n + 1); }, 300);
    // نفس جلسة صفحة المقر: التطبيق اللي الصفحة نفسها بتستخدمه اسمه office.
    // لو مش موجود (نسخة قديمة من الصفحة) بنرجع لـ sx-dispatch.
    var app = null;
    var apps = fb.apps || [];
    for (var i = 0; i < apps.length; i++) {
      if (apps[i] && apps[i].name === 'office') { app = apps[i]; break; }
    }
    if (!app) {
      try { app = fb.app('office'); } catch (e) {
        try { app = fb.app('sx-dispatch'); } catch (e2) {
          try { app = fb.initializeApp(CONFIG_OK, 'office'); } catch (e3) { return setTimeout(function () { boot(n + 1); }, 300); }
        }
      }
    }
    try { state.auth = fb.auth(app); state.db = fb.database(app); }
    catch (e) { return setTimeout(function () { boot(n + 1); }, 300); }
    inject();
    render();
    state.auth.onAuthStateChanged(function (u) {
      if (!u || u.isAnonymous) { state.uid = ''; state.role = ''; state.started = false; render(); return; }
      state.uid = u.uid;
      state.email = u.email || '';
      state.db.ref('roles/' + u.uid).once('value').then(function (s) {
        var role = String(s.val() || '');
        state.role = role;
        if (role === 'admin' || role === 'staff') start();
        else { state.err = 'الحساب ده مش admin ولا staff.'; render(); }
      }).catch(function () { state.err = 'مش قادرين نقرا صلاحية الحساب.'; render(); });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { buildGovIndex(); boot(0); });
  else { buildGovIndex(); boot(0); }
})();
