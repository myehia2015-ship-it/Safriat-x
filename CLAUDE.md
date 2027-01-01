Safariat X — Project Guidelines
Project Structure
index.html (markup) + app.js (all app logic) + styles.css (all styles) + sw.js (service worker), plus manifest.json, privacy.html and the two icons
Do NOT split these into more files or add new files
Design Rules
Language: Arabic, RTL layout always
Primary color: #d97757 (terracotta)
Dark theme background (#0f0f0f)
All UI text must be in Arabic
Firebase
Realtime Database: safariat-x-default-rtdb
Firebase Authentication is used (email/password for admin, anonymous auth for clients)
Do NOT change the Firebase config or database structure
Bookings stored under /bookings/ node, each booking includes clientUid
Drivers stored under /drivers/ node, each driver includes driverUid
Roles stored under /roles/{uid} — read-only from client code, only settable manually via Firebase Console
Security Rules enforce: admin role can read/write everything; clients can only create their own bookings and read their own; drivers similarly scoped
Admin Panel
NOT accessible via URL parameter (old ?admin=safariat2026 method was removed for security)
Access is via a hidden gesture: tap the "سفريات اكس 🚗" topbar logo 5 times within 2 seconds
Requires real Firebase Auth login (email/password) AND a matching admin role in /roles/{uid}
Do NOT reintroduce URL-based admin access — it is insecure (leaks via browser history/referrers)
Booking Notifications (Dec 2026)
New bookings trigger a fire-and-forget webhook call to a Google Apps Script web app (BOOKING_NOTIFY_WEBHOOK in app.js)
The Apps Script sends the alert to the owner's Telegram and keeps the bot token server-side; it also polls /bookings every minute as a backstop, so a booking still alerts if the browser call fails
No secrets/API keys are stored in index.html or app.js — only the public Apps Script web app URL is client-side
Pipedream is no longer used: its endpoint has been disabled since 4 Dec 2026
- Booking errors (Dec 2026): the booking is only sent when Firebase is really initialized (firebaseReady + db + auth); any failure is caught and shows one Arabic message in the existing error modal ("الخدمة مش متاحة دلوقتي") plus an "احجز على واتساب" button that opens wa.me with the booking details prefilled (SUPPORT_WHATSAPP_NUMBER). The real error goes to console.error only, the form keeps its values, and the button re-enables for a retry — and no local booking record is kept on failure, so nothing shows up in رحلاتي that never reached the office
Never hardcode Firebase Admin SDK keys or Green API tokens into index.html
Driver Registration (Nov 2026)
- Driver self-registration was removed from the app at the owner's request: no signup form, no signup button, no signup code
- Drivers are added by the admin only (Firebase Console, or the admin panel list which still approves/rejects/deletes existing records)
- Security rules: the driver role has no access to /bookings (list, single record, or status updates)
- /drivers write (Dec 2026): admin can create/update/delete; staff can create and update but not delete (the office team registers drivers). driverIndex is written by admin or staff
- The office page and the لوحة التوزيع والسواقين panel share one Firebase app named 'office' and one LOCAL-persisted sign-in, so one login covers both and survives a reload, closing the tab and reopening the browser
- There is no driver-facing screen in the app

Security Hardening (Nov 2026)
- Bookings create rule: status must be "جديد" on create, priceValue must be a number 0..50000, id must be a number within the last 7 days, price text must end with " ج.م", name <= 60 chars, car <= 20 chars
- Admin login uses SESSION persistence (closing the tab ends the admin session) and auto-logs-out after 30 minutes idle
- New admin passwords must be 12+ characters
- The WhatsApp webhook payload now includes v:2 and the booking id so the receiver can verify the booking exists and de-duplicate
- firebase-rules.json is NOT deployed by the hosting workflow - apply it in Firebase Console > Realtime Database > Rules (or `firebase deploy --only database`)
- sw.js CACHE_VERSION must be bumped on every deploy, otherwise clients keep the cached app.js

Maps (Dec 2026)
- الخريطة MapLibre GL بستايل OpenFreeMap (بيانات OpenStreetMap): مجانية للاستخدام التجاري، من غير مفتاح ولا حساب ولا كارت
- البحث في مودال الوجهة/الانطلاق بيدور في قايمة المدن المحلية الأول (سعرها من الجدول بالظبط)، وبعدين في Photon لأي مكان أو عنوان
- Photon خدمة عامة مجانية: بتتحمل استخدام معقول بس ومفيش ضمان توفر. لو الترافيك كبر، الحل تشغيل نسخة خاصة (الكود مفتوح)
- أي مكان مش من القايمة: بين محافظتين → مسافة الجدول المنشورة؛ جوه نفس المحافظة → المسافة الحقيقية × ROAD_FACTOR
- زرار دبوس جنب خانة الوجهة بيفتح وضع "حدد على الخريطة" على طول
- لو الخريطة مش اتحملت (متصفح من غير WebGL أو شبكة)، الصفحة بتكمل شغل: اختيار المدينة والسعر والحجز كلهم شغالين
- reverse geocoding للدبوس على الخريطة لسه على Nominatim (مجاني)

Caching (Dec 2026)
- app.js: getCached(key, fetchFn, ttlMs) — localStorage cache, keys prefixed sx_cache_, each entry stores { t, v }; 1h TTL for settings/prices (SX_CACHE_TTL_MS). A fresh copy returns with no network, a stale copy returns immediately and refreshes in the background, corrupt JSON is dropped and re-fetched, and a failed fetch falls back to the built-in values
- Never cached: bookings, user data, driver requests, anything from the admin panel, and any final booking price (it is computed and verified at booking time)
- Optional /settings node in Firebase overrides carRates, longTripKm, airportMinPrice, roadFactor, distances, cityDistances — validated field by field, falls back to the built-in tables; set SX_SETTINGS_PATH = null in app.js to disable it
- sw.js: Cache First for the app shell, Firebase requests always go to the network and are never cached, offline Arabic fallback page, old caches deleted in activate
- Manual clear: sxCacheClear() and sxCacheInfo() in the console; for the SW cache: caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k))))

Booking Confirmation & Device Save (Dec 2026)
- After a booking saves, `showBookingConfirmation(booking)` fills the success modal (`#booking-success-modal`): booking id, route (from ← to), date+time in Arabic, car, price, phone, payment method, plus what happens next and the support WhatsApp number
- `rememberBookingClient(name, phone)` runs on every successful booking: it writes name+phone to localStorage `safariat_profile` (keeping the saved photo) so `openClientModal()` pre-fills them next time on the same device, and pushes the same name+phone to `/customers/{phone}` through `pushCustomerProfile`
- Never clear `safariat_profile` on a successful booking; the only place it is removed is `logoutUser()`
- The success modal card scrolls (`max-height: 88vh`) because it holds the detail rows on small phones
- SUPPORT_WHATSAPP_NUMBER is the business number 01098403012 (shown to customers as 0 + the number without the 20 prefix)

Driver Dispatch (Dec 2026) — التوزيع بالسواقين
- Register lives in `/drivers/{id}`: name, phone, gov (محافظة القاعدة), officeName/officePhone (لو الرقم لمكتب بيوفر عربيات), active, tripsDone, availToken
- Availability for the day: `/avail/{availToken}/date = YYYY-MM-DD` (Cairo). السواق بيعلم نفسه متاح من لينك شخصي `/?driver=<id>&t=<token>`؛ المكتب يقدر يعلّمها كمان من زر «متاح»
- A booking that lands in the office is offered from the office panel (`office.html`, زر «التوزيع والسواقين»): the system picks up to 3 drivers whose base governorate matches the booking's **departure** governorate (`fromGov`, written by the site at booking time), available first, then fewest offers that day
- `/dispatch/{bookingId}` = one wave: {createdAt, expiresAt (+10 min), state, offers:{driverId:{key,name,phone}}, acceptedBy}
- `/offers/{key}` = one driver's offer (the key is the secret in his WhatsApp link `/?offer=<key>`): booking snapshot + expiresAt + `response: accepted|rejected`
- First accept wins: the driver page writes `offers/{key}/response` then a transaction on `dispatch/{bookingId}/acceptedBy`; the rules refuse a second writer and any write after expiresAt
- Nobody answers in 10 minutes → `dispatch.state = returned` and the booking is back in the office panel; the panel also writes driverName/driverPhone/status='قيد التنفيذ' on the booking when a driver accepts
- WhatsApp: the panel opens a wa.me link per driver with the trip + his offer link (no Cloud API template yet, so the office taps send). Old route-based suggestion block in office.html is superseded by the panel
- office.html now ends with an additive `<style>`+`<script>` block (لوحة التوزيع والسواقين). It is injected by a build step: edit the block in place, keep it additive, and never touch the bundle above it

Security Notes
Never expose Firebase Admin SDK service account keys anywhere in chat, code, or client-side files
Anonymous Firebase Auth is used for all first-time visitors (auto sign-in)
isAdminAuthed() must always check: authenticated + not anonymous + role === 'admin'
Before Coding
Think before writing any code
Only edit what is necessary
Keep everything as simple as possible
Confirm the goal before starting
Deployment
GitHub Pages deployment: myehia2015-ship-it.github.io/Safriat-x/
Always test RTL layout after any UI change
After any meaningful change (colors, architecture, new rules), update this CLAUDE.md file to match
