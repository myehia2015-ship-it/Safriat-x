/* =====================================================================
   V — موظف السواقين
   - بياخد كل حجز جديد محتاج سواق، ويرشح سواقين محافظة الانطلاق (المتاح النهاردة الأول)
   - بيعمل عرض لكل واحد فيهم (10 دقايق)، وبيحط المشوار في صفحة المشاوير المفتوحة
   - أول ما سواق يوافق بيكتبه على الحجز، ولو محدش رد بيرجّع المشوار للمكتب
   ===================================================================== */
(function () {
  'use strict';
  var A = window.SXAgents;
  if (!A) return;

  var OFFER_MS = 10 * 60 * 1000;
  var noDriverLogged = {};
  var finalized = {};
  var returned = {};

  function contactPhone(d) { return d.phone || d.officePhone || ''; }

  function isAvailable(avail, d) {
    if (!d.availToken) return false;
    var a = avail[d.availToken];
    return !!(a && String(a.date || '') === A.today());
  }

  function pick(drivers, avail, gov) {
    var all = Object.keys(drivers).map(function (k) {
      var d = drivers[k] || {};
      return {
        id: k, name: String(d.name || ''), phone: String(d.phone || ''),
        officePhone: String(d.officePhone || ''), gov: String(d.gov || ''),
        availToken: String(d.availToken || ''), active: d.active !== false,
        tripsDone: Number(d.tripsDone || 0) || 0
      };
    }).filter(function (d) { return d.name && d.active; });

    var inGov = all.filter(function (d) { return A.normAr(d.gov) === A.normAr(gov); });
    var avail1 = inGov.filter(function (d) { return isAvailable(avail, d); });
    var pool = (avail1.length ? avail1 : inGov).slice();
    pool.sort(function (a, b) {
      if (a.tripsDone !== b.tripsDone) return a.tripsDone - b.tripsDone;
      return a.name.localeCompare(b.name, 'ar');
    });
    return { pool: pool, available: avail1.length, inGov: inGov.length };
  }

  function bookingGov(b) {
    if (b.fromGov) return A.normAr(b.fromGov);
    return A.govOf(b.from);
  }

  A.register({
    id: 'V',
    name: 'موظف السواقين',
    job: 'يرشح سواقين محافظة الانطلاق، يبعتلهم، ويقفل المشوار لما حد ياخده',
    every: 15,
    run: function (ctx) {
      var db = ctx.db;
      var now = ctx.now;
      var data = {};
      return db.ref('drivers').once('value').then(function (s) {
        data.drivers = s.val() || {};
        return db.ref('avail').once('value');
      }).then(function (s) {
        data.avail = s.val() || {};
        return db.ref('dispatch').once('value');
      }).then(function (s) {
        data.dispatch = s.val() || {};
        return db.ref('bookings').orderByKey().limitToLast(40).once('value');
      }).then(function (s) {
        var bookings = s.val() || {};
        var chain = Promise.resolve();
        var acted = 0;

        Object.keys(bookings).forEach(function (bid) {
          var b = bookings[bid];
          if (!b || String(b.status || '') !== 'جديد') return;
          var d = data.dispatch[bid];

          if (d && d.acceptedBy && !finalized[bid]) {
            finalized[bid] = true;
            var o = (d.offers && d.offers[d.acceptedBy]) || {};
            acted++;
            chain = chain.then(function () {
              var upd = {};
              upd['bookings/' + bid + '/driverName'] = o.name || d.acceptedBy;
              upd['bookings/' + bid + '/driverPhone'] = o.phone || '';
              upd['bookings/' + bid + '/driverAcceptedAt'] = Number(d.acceptedAt || now);
              upd['bookings/' + bid + '/status'] = 'قيد التنفيذ';
              upd['openTrips/' + bid] = null;
              return db.ref().update(upd).then(function () {
                ctx.log('الحجز ' + (b.name || bid) + ' اتاخد من ' + (o.name || d.acceptedBy));
              });
            });
            return;
          }

          if (d && !d.acceptedBy && String(d.state || '') === 'open' && now > Number(d.expiresAt || 0) && !returned[bid]) {
            returned[bid] = true;
            acted++;
            chain = chain.then(function () {
              var upd = {};
              upd['dispatch/' + bid + '/state'] = 'returned';
              upd['dispatch/' + bid + '/returnedAt'] = now;
              upd['openTrips/' + bid] = null;
              return db.ref().update(upd).then(function () {
                ctx.log('محدش رد على حجز ' + (b.name || bid) + ' في 10 دقايق — رجع للمكتب');
              });
            });
            return;
          }

          if (d) return;                                   // عنده عرض شغال
          if (b.driverName) return;                        // متسجل عليه سواق
          if (Number(bid) < now - 24 * 3600 * 1000) {      // حجز قديم: قرار المكتب
            if (!noDriverLogged['old' + bid]) {
              noDriverLogged['old' + bid] = true;
              chain = chain.then(function () { ctx.log('حجز قديم مستني سواق: ' + (b.name || bid) + ' — محتاج قرار المكتب'); });
            }
            return;
          }

          var gov = bookingGov(b);
          if (!gov) {
            if (!noDriverLogged['gov' + bid]) {
              noDriverLogged['gov' + bid] = true;
              chain = chain.then(function () { ctx.log('حجز ' + (b.name || bid) + ' من غير محافظة انطلاق معروفة — محتاج المكتب'); });
            }
            return;
          }

          var p = pick(data.drivers, data.avail, gov);
          if (!p.pool.length) {
            if (!noDriverLogged['none' + bid]) {
              noDriverLogged['none' + bid] = true;
              chain = chain.then(function () { ctx.log('مفيش سواق في سجل ' + gov + ' لحجز ' + (b.name || bid)); });
            }
            return;
          }

          var chosen = p.pool.slice(0, 3);
          var snapshot = {
            name: b.name || '', phone: b.phone || '', from: b.from || '', to: b.to || '',
            fromGov: b.fromGov || gov, car: b.car || '', price: b.price || '',
            tripDate: b.tripDate || '', tripTime: b.tripTime || '',
            pickupAddress: b.pickupAddress || '', km: b.km || '', locationLink: b.locationLink || ''
          };
          var expiresAt = now + OFFER_MS;
          var offers = {}, updates = {};
          chosen.forEach(function (dr) {
            var key = A.randKey();
            offers[dr.id] = { key: key, name: dr.name, phone: contactPhone(dr) };
            updates['offers/' + key] = {
              bookingId: Number(bid), driverId: dr.id, driverName: dr.name,
              createdAt: now, expiresAt: expiresAt, booking: snapshot
            };
          });
          updates['dispatch/' + bid] = {
            bookingId: Number(bid), createdAt: now, expiresAt: expiresAt, state: 'open', wave: 1,
            offers: offers, bookingGov: snapshot.fromGov, sentBy: 'agent:V'
          };
          updates['openTrips/' + bid] = {
            bookingId: Number(bid), from: snapshot.from, to: snapshot.to, fromGov: snapshot.fromGov,
            car: snapshot.car, price: snapshot.price, tripDate: snapshot.tripDate, tripTime: snapshot.tripTime,
            pickupAddress: snapshot.pickupAddress, createdAt: now, expiresAt: expiresAt,
            driverIds: chosen.map(function (x) { return x.id; })
          };
          acted++;
          chain = chain.then(function () {
            return db.ref().update(updates).then(function () {
              ctx.log('عرض ' + (b.name || bid) + ' (' + gov + ') على ' + chosen.length + ' سواق' +
                (p.available ? ' — فيهم ' + p.available + ' متاح النهاردة' : ' — محدش معلّم إتاحة'));
            });
          });
        });

        return chain.then(function () {
          if (!acted) ctx.log('مفيش حجز محتاج عرض دلوقتي');
        });
      });
    }
  });
})();
