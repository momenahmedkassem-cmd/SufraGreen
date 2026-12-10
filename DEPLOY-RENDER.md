# النشر على Render (خطوة بخطوة)

1. ارفع محتوى المجلد على ريبو GitHub (الملفات نفسها في الجذر: Dockerfile و render.yaml و server/ و public/).
2. في Render: New > Blueprint > اختار الريبو. هيقرا render.yaml ويطلب SG_ADMIN_PASSWORD (باسورد قوي 10 حروف على الأقل، اكتبه بنفسك ومتبعتوش لحد).
   - الخطة Starter مدفوعة وفيها Persistent Disk (/data). ده المطلوب لو الداتا حقيقية.
3. للتجربة المجانية بس: New > Web Service > الريبو > Language: Docker > Instance Type: Free. ضيف Environment: SG_ADMIN_PASSWORD, SG_ADMIN_EMAIL=momenahmedkassem@gmail.com, SG_TRUST_PROXY=1, SG_COOKIE_SECURE=1. الداتا هتتمسح مع كل restart (مفيش disk في المجاني).
4. افتح الرابط اللي Render يديهولك. تأكد: /api/health يرجع {"ok":true}. ادخل Master Admin بالإيميل والباسورد اللي حطيتهم.
5. تحديث: أي push على الريبو بيعمل deploy تلقائي (autoDeploy).
