/* =====================================================================
   T — موظف الحجوزات
   بيستقبل الحجز من أي مصدر ويسجله في المكتب:
   - /inbox : أي طلب جاي من الواتساب أو من موظف (يكتبه المكتب) بيتحول لحجز رسمي
   - /bookings : بيتأكد إن كل حجز جديد كامل (رقم 11، محافظة انطلاق، سعر) ويكمّل الناقص
   ===================================================================== */
(function () {
  'use strict';
  var A = window.SXAgents;
  if (!A) return;

  var seen = {};        // inbox keys اتعالجت في الجلسة دي
  var checked = {};     // bookings اتفحصت

  function cleanPhone(p) { return A.normPhone(p); }

  function buildBooking(item, now) {
    var from = String(item.from || '').trim();
    var to = String(item.to || '').trim();
    var price = String(item.price || '').trim();
    var id = Number(item.at || item.id || now);
    return {
      id: id,
      name: String(item.name || 'عميل واتساب').slice(0, 60),
      phone: cleanPhone(item.phone),
      pickupAddress: String(item.pickupAddress || ''),
      from: from,
      fromGov: A.govOf(item.fromGov || from),
      to: to,
      car: String(item.car || 'سيدان').slice(0, 20),
      price: price,
      priceValue: Number(item.priceValue || 0),
      km: String(item.km || ''),
      tripDate: String(item.tripDate || ''),
      tripTime: String(item.tripTime || ''),
      locationLink: String(item.locationLink || ''),
      status: 'جديد',
      paymentMethod: String(item.paymentMethod || 'كاش'),
      source: String(item.source || 'whatsapp'),
      clientUid: item.clientUid || 'office',
      time: new Date().toLocaleString('ar-EG'),
      createdAt: now
    };
  }

  function problem(b) {
    if (!b.name) return 'من غير اسم';
    if (!/^01[0125]\d{8}$/.test(b.phone || '')) return 'رقم التليفون ناقص أو غلط';
    if (!b.from || !b.to) return 'المسار ناقص';
    if (!b.fromGov) return 'محافظة الانطلاق مش معروفة';
    if (!/ ج\.م$/.test(b.price || '')) return 'السعر ناقص';
    if (!(Number(b.priceValue) > 0)) return 'قيمة السعر ناقصة';
    return '';
  }

  A.register({
    id: 'T',
    name: 'موظف الحجوزات',
    job: 'يستقبل الحجز من أي مصدر ويسجله في المكتب',
    every: 20,
    run: function (ctx) {
      var db = ctx.db;
      return db.ref('inbox').orderByChild('status').equalTo('new').limitToFirst(10).once('value').then(function (snap) {
        var items = snap.val() || {};
        var keys = Object.keys(items);
        var chain = Promise.resolve();
        keys.forEach(function (k) {
          if (seen[k]) return;
          seen[k] = true;
          var item = items[k] || {};
          var b = buildBooking(item, ctx.now);
          var bad = problem(b);
          if (bad) {
            chain = chain.then(function () {
              return db.ref('inbox/' + k).update({ status: 'needs_office', problem: bad })
                .then(function () { ctx.log('طلب من ' + (item.source || 'واتساب') + ' ناقص: ' + bad); });
            });
            return;
          }
          chain = chain.then(function () {
            var updates = {};
            updates['bookings/' + b.id] = b;
            updates['inbox/' + k + '/status'] = 'done';
            updates['inbox/' + k + '/bookingId'] = b.id;
            return db.ref().update(updates).then(function () {
              ctx.log('سجلت حجز ' + b.name + ' — ' + b.from + ' ← ' + b.to + ' (' + b.price + ')');
            });
          });
        });
        if (!keys.length) return null;
        return chain;
      }).then(function () {
        return db.ref('bookings').orderByKey().limitToLast(15).once('value');
      }).then(function (snap) {
        if (!snap) return;
        var list = snap.val() || {};
        var fixed = 0;
        var chain2 = Promise.resolve();
        Object.keys(list).forEach(function (id) {
          var b = list[id];
          if (!b || checked[id]) return;
          checked[id] = true;
          if (String(b.status || '') !== 'جديد' || b.fromGov) return;
          var g = A.govOf(b.from);
          if (!g) return;
          fixed++;
          chain2 = chain2.then(function () {
            return db.ref('bookings/' + id + '/fromGov').set(g);
          });
        });
        return chain2.then(function () {
          if (fixed) ctx.log('كمّلت محافظة الانطلاق لـ' + fixed + ' حجز');
        });
      });
    }
  });
})();
