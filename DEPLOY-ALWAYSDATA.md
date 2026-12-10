# نشر SufraGreen على alwaysdata (مجاني، بدون كارت بنكي)

alwaysdata: استضافة فرنسية، الخطة المجانية 0 €/شهر مدى الحياة، من غير أي بيانات دفع.
1 جيجا مساحة، 256 ميجا رام، Node.js نسخة 22 أو 24، شهادة HTTPS مجانية، وملفاتك بتفضل محفوظة على السيرفر
(يعني قاعدة بيانات SQLite بتعيش بين إعادة التشغيل).

الرابط اللي هيطلع: `https://<اسم-الحساب>.alwaysdata.net`

> ملاحظة: الخطة المجانية للاستخدام الشخصي/التجريبي وممنوع استخدامها للتجارة. لو النظام بقى بيبيع فعلاً،
> لازم خطة مدفوعة (Plus، حوالي 5 يورو في الشهر) أو سيرفر خاص.

## 1) إنشاء الحساب

1. افتح https://www.alwaysdata.com/en/register/
2. اكتب بريدك وكلمة سر، وعلّم على الموافقة على سياسة البيانات، واضغط زر إنشاء الحساب.
3. افتح رسالة التأكيد في بريدك واضغط الرابط.
4. ادخل على https://admin.alwaysdata.com بنفس البريد وكلمة السر.
5. اضغط "Add an account" / "Create an account" واكتب اسم الحساب (مثال: `sufragreen`).
   ده اللي هيبقى عنوانك: `sufragreen.alwaysdata.net`.

## 2) تنزيل الكود على السيرفر

من لوحة alwaysdata: Remote access > SSH/SFTP > تأكد إن فيه مستخدم SSH بكلمة سر (أو اعمل واحد).

افتح طرفية الويب من المتصفح: `https://ssh-<اسم-الحساب>.alwaysdata.net`
وسجّل الدخول باسم الحساب وكلمة السر، وبعدين نفّذ:

```bash
mkdir -p ~/www && git clone https://github.com/momenahmedkassem-cmd/SufraGreen.git ~/www/sufragreen
```

مفيش أي مكتبات خارجية، فمش محتاج `npm install`.

## 3) تعريف الموقع

في اللوحة: Web > Sites > Add a site

- Addresses: `sufragreen.alwaysdata.net`
- Type: **Node.js**
- Node.js version: **22** (أو 24)
- Command: `node --no-warnings server/index.js`
- Working directory: `www/sufragreen`
- Environment: أضف المتغيرات دي
  - `SG_ADMIN_EMAIL` = بريدك
  - `SG_ADMIN_PASSWORD` = كلمة سر قوية للأدمن
  - `SG_TRUST_PROXY` = `1`
  - `SG_COOKIE_SECURE` = `1`
- SSL: علّم على "Force HTTPS" (شهادة Let's Encrypt مجانية وبتتصدر لوحدها)

اضغط Submit، وبعد ثانية افتح `https://<اسم-الحساب>.alwaysdata.net/api/health`

لازم تشوف `{"ok":true,...,"database":"ok","dataDirWritable":true}`.

## 4) بعد كده

- الدخول كأدمن من نفس الرابط: تبويب الأدمن، بالإيميل وكلمة السر اللي حطتها في `SG_ADMIN_PASSWORD`.
- النسخ الاحتياطي: من SSH `npm run backup` (بيحفظ نسخة في `backups/`).
- تغيير كلمة سر الأدمن: من SSH `npm run admin:pass` أو غيّر متغير البيئة وأعد تشغيل الموقع.
- لو الموقع مش راضي يقوم: Web > Sites > Logs، وشوف `~/admin/logs/sites/`.
