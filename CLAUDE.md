Safariat X — Project Guidelines
Project Structure
Single HTML file only: index.html
Do NOT create separate CSS or JS files
All styles and scripts must stay inside the HTML file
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
WhatsApp Notifications
New bookings trigger a fire-and-forget webhook call to a Pipedream endpoint
Pipedream forwards the message to a WhatsApp group via Green API
No secrets/API keys are stored in index.html — only the public Pipedream webhook URL is client-side
Never hardcode Firebase Admin SDK keys or Green API tokens into index.html
Driver Registration (Nov 2026)
- Driver self-registration was removed from the app at the owner's request: no signup form, no signup button, no signup code
- Drivers are added by the admin only (Firebase Console, or the admin panel list which still approves/rejects/deletes existing records)
- Security rules: the driver role has no access to /bookings (list, single record, or status updates); /drivers can be written by an admin only
- There is no driver-facing screen in the app

Security Hardening (Nov 2026)
- Bookings create rule: status must be "جديد" on create, priceValue must be a number 0..50000, id must be a number within the last 7 days, price text must end with " ج.م", name <= 60 chars, car <= 20 chars
- Admin login uses SESSION persistence (closing the tab ends the admin session) and auto-logs-out after 30 minutes idle
- New admin passwords must be 12+ characters
- The WhatsApp webhook payload now includes v:2 and the booking id so the receiver can verify the booking exists and de-duplicate
- firebase-rules.json is NOT deployed by the hosting workflow - apply it in Firebase Console > Realtime Database > Rules (or `firebase deploy --only database`)
- sw.js CACHE_NAME must be bumped on every deploy, otherwise clients keep the cached app.js

Maps (Dec 2026)
- الخريطة MapLibre GL بستايل OpenFreeMap (بيانات OpenStreetMap): مجانية للاستخدام التجاري، من غير مفتاح ولا حساب ولا كارت
- البحث في مودال الوجهة/الانطلاق بيدور في قايمة المدن المحلية الأول (سعرها من الجدول بالظبط)، وبعدين في Photon لأي مكان أو عنوان
- Photon خدمة عامة مجانية: بتتحمل استخدام معقول بس ومفيش ضمان توفر. لو الترافيك كبر، الحل تشغيل نسخة خاصة (الكود مفتوح)
- أي مكان مش من القايمة: بين محافظتين → مسافة الجدول المنشورة؛ جوه نفس المحافظة → المسافة الحقيقية × ROAD_FACTOR
- زرار دبوس جنب خانة الوجهة بيفتح وضع "حدد على الخريطة" على طول
- لو الخريطة مش اتحملت (متصفح من غير WebGL أو شبكة)، الصفحة بتكمل شغل: اختيار المدينة والسعر والحجز كلهم شغالين
- reverse geocoding للدبوس على الخريطة لسه على Nominatim (مجاني)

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
