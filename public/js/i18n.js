/* =====================================================================
   SufraGreen — تبديل اللغة (عربي / إنجليزي)
   التصميم الأصلي ما بيتغيرش: الطبقة دي بترجم النصوص في مكانها وبتقلب
   اتجاه الصفحة لليمين، وبتفضل شغالة مع كل إعادة رسم.
   ===================================================================== */
(function () {
  'use strict';

  var KEY = 'sg_lang';
  // العربي هو الافتراضي — الزائر بيغيّره لإنجليزي لو حب، واختياره بيفضل محفوظ
  var lang = 'ar';
  try { lang = localStorage.getItem(KEY) === 'en' ? 'en' : 'ar'; } catch (e) {}

  var AR = {
    /* ---------- شاشات ورسائل أضيفت مع نسخة الإنتاج ---------- */
    'Backup': 'النسخ الاحتياطي',
    'A copy is taken automatically every day on the server. Download the newest one and keep it on your phone or computer, so you are covered even if the account itself is lost.': 'السيرفر بياخد نسخة لوحده كل يوم. نزّل أحدث نسخة واحفظها على تليفونك أو الكمبيوتر، عشان تبقى في أمان حتى لو الحساب نفسه ضاع.',
    'Download newest backup': 'نزّل أحدث نسخة',
    'No backup yet. The first one is made within a minute of the server starting.': 'مفيش نسخة لسه. أول نسخة بتتعمل بعد دقيقة من تشغيل السيرفر.',
    'Account security': 'أمان الحساب',
    'Change the Master Admin password and sign out every other device.': 'غيّر كلمة سر الأدمن واقفل أي جهاز تاني.',
    'Current password': 'كلمة السر الحالية',
    'New password (10+ chars)': 'كلمة سر جديدة (١٠ حروف على الأقل)',
    'Change password': 'تغيير كلمة السر',
    'Sign out everywhere': 'خروج من كل الأجهزة',
    'Every other device is signed out. This one stays in.': 'كل الأجهزة التانية بتتقفل، والجهاز ده بيفضل داخل.',
    'You are still using the placeholder password (CHANGE_ME). Set a real one before you go live.': 'لسه على كلمة السر الافتراضية (CHANGE_ME). حدّد واحدة حقيقية قبل الإطلاق.',
    'Sign in to send food': 'سجّل دخول عشان تبعت أكل',
    "Enter your kitchen's 5-digit code. First time here? Create your kitchen below and you get one.": 'اكتب كود مطبخك (٥ أرقام). أول مرة؟ سجّل مطبخك من تحت وهتاخد كود.',
    'Sign in': 'دخول',
    'No kitchens yet': 'مفيش مطابخ لسه', 'No kitchen yet': 'مفيش مطبخ لسه',
    'Pickup Requests': 'طلبات الاستلام',
    'Restaurant / Hotel / Bakery Name': 'اسم المطبخ أو المطعم أو الفندق',
    'Open Location on Google Maps': 'افتح الموقع على خرائط جوجل',
    'Cold storage 2 · van available 6–10 PM': 'تلاجة ٢ · عربية متاحة ٦–١٠ م', 'Reviewed by': 'بيراجعه', 'Reviewed by Master Leader': 'بيراجعه صاحب المنصة',
    'This is a fresh system. A kitchen registers once and gets its own 5-digit code — after that it can send food in three taps.': 'النظام جديد وفاضي. المطبخ بيسجّل مرة واحدة وبياخد كوده، وبعدها بيبعت الأكل في ٣ ضغطات.',
    'Register the first kitchen': 'سجّل أول مطبخ',
    'No partners yet': 'مفيش جمعيات لسه',
    'Charities and collectors apply from the landing page; you approve them here and the system issues their code.': 'الجمعيات والجامعين بيقدّموا من الصفحة الرئيسية؛ انت بتعتمدهم هنا والنظام بيطلع لهم الكود.',
    'The code is 5 digits.': 'الكود ٥ أرقام.',
    'Use at least 10 characters.': 'استخدم ١٠ حروف على الأقل.',
    'Password changed. Other sessions signed out.': 'اتغيرت كلمة السر، وكل الجلسات التانية اتقفلت.',
    'Signed out everywhere else.': 'اتقفلت كل الأجهزة التانية.',
    'Standing pickup saved.': 'الجدول الدائم اتحفظ.',
    'Standing pickup removed.': 'الجدول الدائم اتشال.',
    'Daily capacity saved.': 'السعة اليومية اتحفظت.',
    'Pickup declined — the kitchen is notified.': 'الاستلام اترفض — المطبخ اتبلغ.',
    'Nothing waiting. New shipments from kitchens will appear here.': 'مفيش حاجة مستنية. الشحنات الجديدة من المطابخ هتظهر هنا.',
    'No admins yet.': 'مفيش أدمنة لسه.',
    'Loading…': 'بيحمّل…',
    'Uploading handover photo…': 'بيرفع صورة التسليم…',
    'Could not read that image.': 'مقدرناش نقرا الصورة دي.',
    'Handover completed with photo proof.': 'التسليم اتأكد بالصورة.',
    'Handover completed.': 'التسليم اتأكد.',
    'Admin added.': 'الأدمن اتضاف.',
    'Partner suspended.': 'الجمعية اتوقفت.',
    'Partner reactivated.': 'الجمعية رجعت.',
    'No capacity for this pickup': 'مفيش سعة للاستلام ده',
    'Arabic / English': 'عربي / إنجليزي',
    'Live impact page (public)': 'صفحة الأثر العامة',
    'Sign out': 'خروج',
    'Copy code': 'انسخ الكود',
    'Activity log': 'سجل النشاط',
    'Everything that happened in the system, newest first. Sign-ins, shipments, approvals and security changes.': 'كل اللي حصل في النظام، الأحدث الأول. دخول، شحنات، اعتمادات، وتغييرات أمنية.',
    'Kitchens (CSV)': 'المطابخ (CSV)', 'Partners (CSV)': 'الجمعيات (CSV)',
    'Nothing yet. The first sign-in or shipment will show up here.': 'لسه مفيش حاجة. أول دخول أو شحنة هتظهر هنا.',
    'signed in as admin': 'دخل كأدمن', 'changed the admin password': 'غيّر كلمة سر الأدمن',
    'reset the admin password (CLI)': 'عمل إعادة تعيين لكلمة السر (من السيرفر)',
    'created an admin account': 'أنشأ حساب أدمن', 'created the owner account': 'أنشأ حساب المالك',
    'registered a kitchen': 'سجّل مطبخ', 'kitchen signed in': 'مطبخ دخل',
    'partner signed in': 'جمعية دخلت', 'applied as a partner': 'قدّم طلب انضمام كجمعية',
    'approved a partner': 'اعتمد جمعية', 'rejected a partner application': 'رفض طلب انضمام',
    'sent a shipment': 'بعت شحنة', 'accepted a pickup': 'قبل استلام',
    'declined a pickup': 'رفض استلام', 'confirmed a handover': 'أكد التسليم',
    'offer expired automatically': 'عرض انتهى تلقائيًا',
    'standing pickup created a shipment': 'الجدول الدائم عمل شحنة',
    'suspended a partner': 'أوقف جمعية', 'reactivated a partner': 'رجّع جمعية',
    'loaded demo data': 'حمّل داتا تجريبية', 'wiped the database': 'مسح قاعدة البيانات',
    'kitchen': 'مطبخ', 'partner': 'جمعية', 'admin': 'أدمن', 'system': 'النظام', 'schedule': 'الجدول',
    'Charity': 'جمعية', 'Compost': 'جامع',
    'Code copied': 'الكود اتنسخ',
    'Partner performance': 'أداء الجمعيات',
    'Who answers fast, who declines, and how much actually gets collected.': 'مين بيرد بسرعة، مين بيرفض، وقد إيه بيتجمع فعلًا.',
    'Open analytics': 'افتح التحليلات',
    'Download all shipments (CSV)': 'نزّل كل الشحنات (CSV)',
    'No partners yet.': 'مفيش جمعيات لسه.',
    'Suspend': 'إيقاف', 'Reactivate': 'تفعيل',
    'Team & Access': 'الفريق والصلاحيات',
    'Add another admin who can approve partners and watch the whole network.': 'ضيف أدمن تاني يعتمد الجمعيات ويتابع الشبكة كلها.',
    'NAME': 'الاسم', 'EMAIL': 'الإيميل', 'PASSWORD (8+)': 'كلمة السر (٨+)',
    'Add admin': 'ضيف أدمن',
    'Approved Leaders': 'الجمعيات المعتمدة',
    'Registered Fighters': 'المطابخ المسجلة',
    'Pending Leader Requests': 'طلبات انضمام معلقة',
    'No pending requests.': 'مفيش طلبات معلقة.',

    /* ---------- الهيدر والغلاف ---------- */
    'Reset': 'إعادة', 'Sign Out': 'خروج', 'Sign In': 'دخول', 'Sign In ': 'دخول ',
    'Rescue Fresh Food & Compost Scraps': 'أنقذ الأكل الطازج وبواقي الخضار',
    '🍎 Fresh meals → Charity \u00a0•\u00a0 🍌 Spoiled scraps → Organic Compost': 'أكل طازج → جمعيات \u00a0•\u00a0 بواقي → جامع',
    'Motion: On': 'الحركة: مفعّلة', 'Motion: Off': 'الحركة: موقوفة',
    "I'm a Fighter": 'أنا مطبخ', "I'm a Leader": 'أنا جمعية', 'Master Admin': 'أدمن',
    'Restaurants • Hotels • Bakeries — Enter 5-digit Leader code & send location': 'مطاعم • فنادق • مخابز — اكتب كود الجمعية وابعت الموقع',
    'Restaurants • Homes • Hotels — Enter 5-digit Leader code & send location': 'مطاعم • فنادق • مخابز — اكتب كود الجمعية وابعت الموقع',
    'Charity or Compost Leader — Open inbox, view map location & collect': 'جمعية أو جامع — افتح الوارد، شوف الموقع، واستلم',
    'Momen Ahmed Kassem — Approve Leaders & issue 5-digit codes': 'مؤمن أحمد قاسم — اعتماد الجمعيات وإصدار الأكواد',
    'Step 1 • Donors': '١ • المطابخ', 'Step 2 • Collectors': '٢ • الجمعيات',
    'Enter 5-Digit Leader Code': 'اكتب كود الجمعية (٥ أرقام)',
    'Verify': 'تحقق', 'Use': 'استخدم', 'Quick codes:': 'أكواد سريعة:',
    '20455 (Charity)': '20455 (جمعية)', '30912 (Compost)': '30912 (جامع)',
    'Admin': 'أدمن', 'MASTER': 'أساسي',

    /* ---------- تابات المطبخ ---------- */
    '1. Donate & Send Location': '١. تبرع وابعت الموقع',
    '2. Kitchens': '٢. المطابخ',
    '3. My Impact': '٣. أثري',
    'Get Your 5-Digit Fighter Code': 'خد كود المطبخ (٥ أرقام)',
    'Create Fighter & Get 5-Digit Code': 'سجّل المطبخ وخد الكود',
    'Default Pickup Location': 'مكان الاستلام الافتراضي',
    'Use My GPS': 'استخدم الـ GPS', 'Locating...': 'بيحدد الموقع...',
    'Preview Map': 'معاينة الخريطة',
    'Restaurant / Home / Hotel Name': 'اسم المطعم / الفندق / المخبز',
    'Street address or Google Maps link': 'العنوان أو لينك جوجل ماب',
    'Charity (Meals)': 'جمعية (وجبات)', 'Compost (Scraps)': 'جامع (بواقي)', 'Both Streams': 'الاتنين',
    'Pickup Location (Sent to Leader)': 'مكان الاستلام (بيتبعت للجمعية)',
    'Street address, landmark, or paste Google Maps link': 'العنوان أو علامة مميزة أو لينك جوجل ماب',
    'Pickup window / gate notes (optional)': 'وقت الاستلام / ملاحظات البوابة (اختياري)',
    'What are you donating? (e.g., 20 meals or 15kg fruit peels)': 'بتتبرع بإيه؟ (مثال: ٢٠ وجبة أو ١٥ كجم قشور فاكهة)',
    'Weight (kg)': 'الوزن (كجم)',
    'Fresh Edible Food': 'أكل طازج صالح', 'Community meals': 'وجبات للمحتاجين',
    'Spoiled / Scraps': 'بواقي / تالف', 'Organic compost': 'بواقي',
    'No shipments yet.': 'مفيش شحنات لسه.',
    'No shipments assigned to this code yet.': 'مفيش شحنات متعينة للكود ده لسه.',
    'Map': 'خريطة', 'Msg': 'رسالة', 'Message': 'رسالة',
    'Open map': 'افتح الخريطة', 'Open Map': 'افتح الخريطة', 'Open Location': 'افتح الموقع',
    'Verify QR': 'تحقق QR', 'QR': 'QR',
    'Handover QR, PIN & Pickup Map': 'كود التسليم والـ PIN والخريطة',
    'Handover PIN': 'كود التسليم (PIN)',
    'Confirm Pickup': 'تأكيد الاستلام', 'Close': 'إغلاق',
    'Completed': 'مكتمل', '✓ Completed': '✓ مكتمل',
    'Fighter:': 'المطبخ:', 'Leader:': 'الجمعية:', 'From': 'من',
    'Message the other side': 'كلّم الطرف التاني',
    'Photo': 'صورة',
    'Messages': 'الرسائل', 'Send': 'إرسال', 'Type a message…': 'اكتب رسالة…',
    'On my way.': 'في السكة.',
    'Running about 10 minutes late.': 'متأخر حوالي ١٠ دقايق.',
    'Can we pick it up earlier?': 'ينفع نستلم بدري؟',
    'Food is packed and ready.': 'الأكل متغلف وجاهز.',
    'Gate code is 4412, ask for the chef.': 'كود البوابة 4412، اسأل عن الشيف.',
    'Please come to the loading dock.': 'تعالى على رصيف التحميل.',
    'No messages yet. Say when you are coming, or share the gate code.': 'مفيش رسائل لسه. قول إمتى جاي أو ابعت كود البوابة.',

    /* ---------- الجمعية ---------- */
    'Apply as New Leader': 'طلب انضمام كجمعية',
    'Switch Leader (5-Digit Code)': 'تغيير الجمعية (كود ٥ أرقام)',
    'Master Admin Login': 'دخول الأدمن',
    'Password': 'كلمة السر', 'Email': 'الإيميل', 'Name': 'الاسم', 'Phone Number': 'رقم الموبايل',
    'Your Full Name': 'اسمك بالكامل',
    'Charity or Collector Name': 'اسم الجمعية أو الجامع',
    'Submit Leader Request': 'ابعت طلب الانضمام',
    'Reviewed by Master Leader': 'بيتراجع من',
    '✓ Submitted! Master Admin can now approve it.': '✓ تم الإرسال! الأدمن هيراجعه.',
    'Sent to Master Leader Momen Ahmed Kassem!': 'اتبعت للأدمن مؤمن أحمد قاسم!',
    'Sign in as Master Admin to reset the system.': 'ادخل كأدمن عشان تصفّر النظام.',
    'Only the account owner can do that.': 'صاحب الحساب بس اللي يعمل كده.',
    'Only an admin can do that.': 'الأدمن بس اللي يعمل كده.',
    'No pending requests.': 'مفيش طلبات معلقة.',
    'Approve & Issue 5-Digit Code': 'اعتمد واصدر كود', 'Reject': 'رفض',
    'Pickup requests waiting for you': 'طلبات استلام مستنية ردك',
    'Accept with a pickup window so the kitchen knows when you arrive, or decline and the kitchen is notified instantly.':
      'اقبل بميعاد عشان المطبخ يعرف توصل امتى، أو ارفض وبيوصل إشعار للمطبخ فورًا.',
    'Accepted — ready to collect': 'مقبول — جاهز للاستلام',
    'When you have the food, attach a photo of what you collected. The kitchen sees the same proof and the handover closes.':
      'لما تستلم، ارفق صورة للحاجة اللي خدتها. المطبخ بيشوف نفس الإثبات والتسليم بيتقفل.',
    'Complete handover with photo': 'أكمل التسليم بصورة',
    'Complete without photo': 'أكمل من غير صورة',
    'Accept pickup': 'اقبل الاستلام', 'Decline': 'رفض',
    'Reason (optional)': 'السبب (اختياري)',
    'Safety declared': 'إقرار سلامة', 'Safety not declared': 'من غير إقرار سلامة',
    'Expired before pickup': 'انتهت قبل الاستلام', 'Closed automatically': 'اتقفلت تلقائيًا',
    'These passed their use-by time before anyone answered, so the system closed them. Nothing was collected.':
      'دي عدّى وقت صلاحيتها قبل ما حد يرد، فالنظام قفلها. محصلش استلام.',
    'Daily capacity': 'السعة اليومية',
    'Daily limit (kg, 0 = none)': 'الحد اليومي (كجم، ٠ = بدون حد)',
    'Save capacity': 'احفظ السعة', 'Note for kitchens': 'ملاحظة للمطابخ',
    'How much you can take in one day. Kitchens see the remaining room before they send, and a shipment that would go over it is stopped before it reaches you.':
      'بتقدر تستقبل كام في اليوم. المطابخ بتشوف الباقي قبل ما تبعت، وأي شحنة هتعدي الحد بتتوقف قبل ما توصلك.',
    'Driver run sheet': 'ورقة مشوار السواق',
    'One printable page with every accepted pickup: address, window, use-by, PIN and a tick box per stop. Hand it to the driver instead of screenshots on WhatsApp.':
      'صفحة واحدة للطباعة فيها كل استلام مقبول: العنوان، الميعاد، آخر وقت للصلاحية، الـ PIN، وخانة تأكيد لكل وقفة. اديها للسواق بدل السكرين شوتس.',
    'Standing pickup': 'استلام ثابت يومي',
    'Same surplus every day? Set it once and SufraGreen creates the shipment for you at that hour, so your team never has to remember.':
      'نفس الفائض كل يوم؟ ظبطها مرة والسيرفر بيعمل الشحنة لوحده في الميعاد، وفريقك مش محتاج يفتكر.',
    'What you usually have': 'اللي بيبقى عندك عادة',
    'End-of-day bread trays': 'صواني عيش آخر اليوم',
    'Kg': 'كجم', 'Stream': 'النوع', 'Hour': 'الساعة', 'Days': 'الأيام', 'Partner code': 'كود الجمعية',
    'Save standing pickup': 'احفظ الاستلام الثابت',
    'Pause': 'إيقاف مؤقت', 'Resume': 'تشغيل', 'Delete': 'مسح',
    'Every day': 'كل يوم', 'Sun–Thu': 'الحد–الخميس', 'Fri–Sat': 'الجمعة–السبت',
    'Fresh': 'طازج', 'Scraps': 'بواقي',

    /* ---------- الأثر ---------- */
    'Surplus diverted': 'فائض اتوجه', 'Meals provided': 'وجبات اتقدمت',
    'CO₂e avoided': 'انبعاثات اتجنبناها', 'Completed pickups': 'استلامات مكتملة',
    'From fresh surplus': 'من الفائض الطازج', 'Every kg counts': 'كل كيلو بيفرق',
    'Monthly rescued volume': 'اللي اتلم كل شهر',
    'Kilograms collected from your kitchen, last six months.': 'الكيلوهات اللي اتلمت من مطبخك في آخر ٦ شهور.',
    'Recent pickups': 'آخر الاستلامات',
    'Monthly impact receipt': 'إيصال الأثر الشهري',
    'A printable one-page record of everything collected from your kitchen — useful for CSR reporting and tax files.':
      'صفحة واحدة قابلة للطباعة بكل اللي اتلم من مطبخك — تفيد في تقارير المسؤولية الاجتماعية والملفات الضريبية.',
    'Open receipt': 'افتح الإيصال',
    'No history yet.': 'مفيش سجل لسه.', 'No completed pickups yet.': 'مفيش استلامات مكتملة لسه.',

    /* ---------- صندوق السلامة والصلاحية ---------- */
    'Safe to eat until': 'آمن للأكل لحد',
    'Allergens in this food': 'مسببات الحساسية',
    'Suitable for': 'مناسب لـ', 'from now': 'من دلوقتي',
    'Nuts': 'مكسرات', 'Dairy': 'ألبان', 'Gluten': 'جلوتين', 'Eggs': 'بيض',
    'Fish': 'سمك', 'Soy': 'صويا', 'Sesame': 'سمسم',
    'Halal': 'حلال', 'Vegetarian': 'نباتي', 'Vegan': 'نباتي صرف',
    'Partners see these before they accept. If nobody answers before the use-by time, the offer closes itself so no old food stays in circulation.':
      'الجمعية بتشوف دي قبل ما تقبل. لو محدش رد قبل ميعاد الصلاحية، العرض بيتقفل لوحده عشان مفيش أكل قديم يفضل داير.',
    'Food-safety declaration.': 'إقرار السلامة الغذائية.',
    'Fresh surplus was kept at safe temperature, untouched by guests, and packed in sealed food-grade containers. Scraps are free of glass, plastic and chemicals.':
      'الفائض الطازج اتخزن في درجة حرارة آمنة، ملوش دعوة بالضيوف، ومتغلف في علب محكمة. البواقي خالية من الزجاج والبلاستيك والكيماويات.',

    /* ---------- الأدمن ---------- */
    'Add another admin who can approve partners and watch the whole network.':
      'ضيف أدمن تاني يقدر يعتمد الشركاء ويتابع الشبكة كلها.',
    'Add admin': 'ضيف أدمن', 'Password (8+)': 'كلمة السر (٨+)',
    'Partner performance': 'أداء الشركاء',
    'Who answers fast, who declines, and how much actually gets collected.':
      'مين بيرد بسرعة، مين بيرفض، وقد إيه بيتلم فعلًا.',
    'Download all shipments (CSV)': 'نزّل كل الشحنات (CSV)',
    'Open analytics': 'افتح التحليلات',
    'Suspend': 'إيقاف', 'Reactivate': 'تفعيل',
    'Nada Fathy': 'ندى فتحي',
    'Notifications': 'الإشعارات',
    'Nothing yet. Accept, decline and handover events land here.':
      'مفيش حاجة لسه. القبول والرفض والتسليم بيوصلوا هنا.',

    /* ---------- حالات ---------- */
    'Meals Saved': 'وجبات اتوفرت', 'Organic Compost': 'بواقي', 'CO2 Prevented': 'CO₂ اتجنب',
    'Rescue Fresh Food': 'أنقذ الأكل الطازج',
    'Pending Pickup': 'مستنية استلام', 'Accepted': 'مقبول', 'Declined': 'مرفوض', 'Expired': 'منتهية', 'Cancelled': 'ملغية',
    'Pending': 'معلق',
    'Today 5–7 PM': 'النهاردة ٥–٧ م', 'Today 8–10 PM': 'النهاردة ٨–١٠ م',
    'Tomorrow 7–9 AM': 'بكرة ٧–٩ ص', 'Tomorrow 12–2 PM': 'بكرة ١٢–٢ م',

    /* ---------- فئات المطابخ والجمعيات ---------- */
    'Bakeries': 'مخابز', 'Hotels': 'فنادق', 'Restaurants': 'مطاعم', 'Catering': 'تموين', 'Kitchens': 'مطابخ', 'Homes': 'بيوت',
    'Bakery': 'مخبز', 'Hotel': 'فندق', 'Restaurant': 'مطعم',
    'Edible Meals': 'وجبات صالحة', 'Compost': 'جامع', 'Collector': 'جامع', 'Kitchen': 'مطبخ', 'Bakery': 'مخبز', 'Hotel': 'فندق',
    'Meals + Compost': 'وجبات + بواقي', 'Organic Compost': 'بواقي',
    'Master Admin': 'أدمن', 'Open': 'افتح',

    /* ---------- رسايل أخطاء في الواجهة ---------- */
    'Enter a 5-digit Leader code.': 'اكتب كود الجمعية (٥ أرقام).',
    'Invalid email or password.': 'الإيميل أو كلمة السر غلط.',
    'Admins are managed in Team & Access.': 'الأدمنز بيتظبطوا من صفحة الفريق والصلاحيات.',
    'Enter a valid email.': 'اكتب إيميل صحيح.',
    'Name is required.': 'الاسم مطلوب.',
    'No backup yet. One is made automatically within a minute of starting.': 'مفيش نسخة احتياطية لسه. بتتعمل أوتوماتيك في أول دقيقة من التشغيل.',
    'No photo for this shipment.': 'مفيش صورة على الشحنة دي.',
    'Pick a real password, not the placeholder.': 'اختار كلمة سر حقيقية، مش القيمة الافتراضية.',
    'Pick an hour of the day.': 'اختار الساعة.',
    'The new password must be at least 10 characters.': 'كلمة السر الجديدة لازم ١٠ حروف على الأقل.',
    'Too many messages in the last hour.': 'بعتها كتير في آخر ساعة. استنى شوية وجرب تاني.',
    'Write a message first.': 'اكتب رسالة الأول.',

    /* ---------- صفحة الأثر ---------- */
    'Surplus diverted': 'فائض اتوجه',
    'Meals provided': 'وجبات اتوفرت',
    'CO₂e avoided': 'كجم CO₂e اتجنب',
    'Completed pickups': 'استلامات مكتملة',
    'Monthly rescued volume': 'الكميات اللي اتنجّت شهريًا',
    'Kilograms collected from your kitchen, last six months.': 'الكيلوجرامات اللي اتجمعت من مطبخك في آخر ٦ شهور.',
    'Recent pickups': 'آخر الاستلامات',
    'No completed pickups yet.': 'مفيش استلامات مكتملة لسه.',
    'No history yet.': 'مفيش سجل لسه.',
    'Monthly impact receipt': 'إيصال الأثر الشهري',
    'A printable one-page record of everything collected from your kitchen — useful for CSR reporting and tax files.': 'ورقة واحدة قابلة للطباعة فيها كل اللي اتجمع من مطبخك — تفيدك في تقارير المسؤولية الاجتماعية والملفات الضريبية.',
    'Open receipt': 'افتح الإيصال',

    /* ---------- شاشة طلبات الاستلام عند الجمعية ---------- */
    'Accepted — ready to collect': 'مقبول — جاهز للاستلام',
    'When you have the food, attach a photo of what you collected. The kitchen sees the same proof and the handover closes.': 'لما تستلم الأكل، ارفع صورة للي استلمته. المطبخ بيشوف نفس الصورة والتسليم بيتقفل.',
    'Complete handover with photo': 'أكمل التسليم بصورة',
    'Complete without photo': 'تسليم بدون صورة',
    'Pickup requests waiting for you': 'طلبات استلام مستنية ردك',
    'Accept with a pickup window so the kitchen knows when you arrive, or decline and the kitchen is notified instantly.': 'اقبل وحدد ميعاد الاستلام عشان المطبخ يعرف توصل إمتى، أو ارفض والمطبخ بيتبلغ فورًا.',
    'Safety declared': 'إقرار السلامة موجود',
    'Safety not declared': 'السلامة مش مقررة',
    'Accept pickup': 'اقبل الاستلام',
    'Decline': 'ارفض',
    'Reason (optional)': 'السبب (اختياري)',
    'Expired before pickup': 'عدّت قبل الاستلام',
    'Closed automatically': 'اتقفلت تلقائيًا',
    'These passed their use-by time before anyone answered, so the system closed them. Nothing was collected.': 'دي عدّى وقت صلاحيتها قبل ما حد يرد، فالنظام قفلها. مفيش حاجة اتجمعت.',
    'Nothing waiting. New shipments from kitchens will appear here.': 'مفيش حاجة مستنية. شحنات جديدة من المطابخ هتظهر هنا.',
    'Run sheet': 'ورقة المشوار',
    'Shipments waiting over 3 hours': 'شحنات مستنية أكتر من ٣ ساعات',
    'That action does not exist. Reload the page and try again.': 'الإجراء ده مش موجود. اعمل تحديث للصفحة وجرب تاني.',
    'That action is not available here. Reload the page and try again.': 'الإجراء ده مش متاح هنا. اعمل تحديث للصفحة وجرب تاني.',
    'Something went wrong on our side. Try again in a moment.': 'حصلت مشكلة من عندنا. جرب تاني بعد لحظة.',
    'That did not work. Try again.': 'دي ماشتغلتش. جرب تاني.',
    'Too many tries from this device. Wait 15 minutes, then try again.': 'محاولات كتير من الجهاز ده. استنى ١٥ دقيقة وجرب تاني.',
    'Wrong kitchen code. Check the 5 digits and try again.': 'كود المطبخ غلط. راجع الـ٥ أرقام وجرب تاني.',
    'No kitchen with that code. Check the 5 digits.': 'مفيش مطبخ بالكود ده. راجع الـ٥ أرقام.',
    'That kitchen is no longer registered.': 'المطبخ ده مش مسجل تاني.',
    'That partner account no longer exists.': 'حساب الشريك ده مش موجود تاني.',
    'This partner code is not approved yet. Ask the admin to approve the partner.': 'كود الشريك لسه مش معتمد. اطلب من الأدمن يعتمد الشريك.',
    'That shipment is no longer in the system.': 'الشحنة دي مش موجودة في النظام تاني.',
    'Someone already answered this request.': 'حد رد على الطلب ده قبل كده.',
    'That standing pickup was removed.': 'الجدول الدائم ده اتشال.',
    'This handover was already confirmed.': 'التسليم ده اتأكد قبل كده.',
    'Sign in first, then try again.': 'سجّل دخول الأول وبعدين جرب تاني.',
    'Sign in with your kitchen code first.': 'سجّل دخول بكود المطبخ الأول.',
    'Sign in with your partner code first.': 'سجّل دخول بكود الشريك الأول.',
    'Sign in with your partner code to confirm this pickup.': 'سجّل دخول بكود الشريك عشان تأكد الاستلام.',
    'Sign in to see your notifications.': 'سجّل دخول عشان تشوف الإشعارات.',
    'Sign in to see your impact numbers.': 'سجّل دخول عشان تشوف أرقام أثرك.',
    'Sign in with your kitchen code to send food.': 'سجّل دخول بكود المطبخ عشان تبعت أكل.',
    'Only the partner this was sent to can answer it.': 'الشريك اللي اتبعتله هو بس اللي يقدر يرد.',
    'This pickup was sent to a different partner.': 'الاستلام ده اتبعت لشريك تاني.',
    'Only the kitchen that sent it can confirm the handover.': 'المطبخ اللي بعت الشحنة هو بس اللي يأكد التسليم.',
    'Only the kitchen and the partner can open this photo.': 'المطبخ والشريك بس هما اللي يقدروا يفتحوا الصورة دي.',
    'This receipt belongs to that kitchen only.': 'الإيصال ده بتاع المطبخ ده بس.',
    'Use at least 8 characters for the password.': 'كلمة السر لازم ٨ حروف على الأقل.',
    'Pick a use-by time within the next 7 days.': 'اختار وقت صلاحية خلال ٧ أيام من دلوقتي.',
    'Pick a use-by time at least 15 minutes from now, so a partner can reach you.': 'اختار وقت صلاحية بعد ١٥ دقيقة على الأقل عشان الشريك يلحق يجي.',
    'Enter a weight above zero.': 'اكتب وزن أكبر من صفر.',
    'Use a JPEG, PNG or WebP photo.': 'استخدم صورة JPEG أو PNG أو WebP.',
    'That image type is not supported. Use JPEG, PNG or WebP.': 'نوع الصورة ده مش مدعوم. استخدم JPEG أو PNG أو WebP.',
    'That photo is too big. Use one under 3 MB.': 'الصورة كبيرة. استخدم صورة أقل من ٣ ميجا.',
    'That email already has an account. Sign in instead.': 'الإيميل ده عنده حساب بالفعل. سجّل دخول بدل كده.',
    'Only the Master Admin can do that.': 'الأدمن بس اللي يعمل كده.',
    'Only a partner leader can do that.': 'قائد الشريك بس اللي يعمل كده.',
    'Wrong email or password. Check both and try again.': 'الإيميل أو كلمة السر غلط. راجعهم وجرب تاني.',
    'You sent a lot in the last hour. Wait a bit, then send again.': 'بعتت كتير في آخر ساعة. استنى شوية وبعدين ابعت تاني.',
    'Say what the food is. A few words is enough.': 'اكتب الأكل إيه. كلمتين كفاية.',
    'Say what you usually have. A few words is enough.': 'اكتب عندك إيه عادةً. كلمتين كفاية.',
    'Enter the 5-digit partner code.': 'اكتب كود الشريك (٥ أرقام).',
    'Add your name and your organization.': 'اكتب اسمك واسم الجهة.',
    'Add the kitchen name.': 'اكتب اسم المطبخ.',
    'Choose when the partner can collect.': 'اختار ميعاد الاستلام.',
    'Enter a daily capacity between 0 and 100000 kg. 0 means no limit.': 'اكتب سعة يومية بين ٠ و١٠٠٠٠٠ كجم. صفر يعني بلا حد.',
    'Partners not answering': 'شركاء مش بيردّوا',
    'Which partner is sitting on requests. Call them before the food expires, or suspend them from the partner list.': 'مين الشريك اللي سايب الطلبات مركونة. كلّمه قبل ما الأكل يبوظ، أو أوقفه من لستة الشركاء.',
    'Every partner is answering on time.': 'كل الشركاء بيردّوا في وقتهم.',
    'not answering': 'مش بيرد',
    'declining a lot': 'بيرفض كتير',
    'slow to answer': 'بطيء في الرد',
    'Waiting now': 'مستني دلوقتي',
    'Oldest wait': 'أقدم انتظار',
    'Declined (7d)': 'رفض (٧ أيام)',
    'Accepted (7d)': 'قبل (٧ أيام)',
    'No partner has answered these yet. Call the partner or reassign before the food goes to waste.': 'مفيش جمعية ردت على دي لسه. كلّم الجمعية أو وزّعها على غيرها قبل ما الأكل يبوظ.',
    'Nothing waiting over 3 hours.': 'مفيش شحنة مستنية أكتر من ٣ ساعات.'
  };

  // قواعد للجمل اللي فيها أرقام أو أسماء
  var RULES = [
    [/^Verified Leader \(#(\d+)\)$/, 'جمعية موثقة (#$1)'],
    [/^🚚 Accepted · (.+?) • #(.+)$/, function (full, when, id) { return '🚚 مقبول · ' + translateText(when) + ' • #' + id; }],
    [/^(Bakeries|Hotels|Restaurants|Catering) • ([A-Za-z][A-Za-z ]{1,20})$/, function (full, cat, rest) {
      var m = { 'Bakeries': 'مخابز', 'Hotels': 'فنادق', 'Restaurants': 'مطاعم', 'Catering': 'تموين', 'Kitchens': 'مطابخ' };
      return (m[cat] || cat) + ' • ' + rest;
    }],
    [/^Master Admin • #(\d+)$/, 'أدمن • #$1'],
    [/^Today (\d+)-(\d+) (AM|PM)$/, function (full, a, b, half) { return 'النهاردة ' + a + '–' + b + ' ' + (half === 'AM' ? 'ص' : 'م'); }],
    [/^Tomorrow (\d+)-(\d+) (AM|PM)$/, function (full, a, b, half) { return 'بكرة ' + a + '–' + b + ' ' + (half === 'AM' ? 'ص' : 'م'); }],
    [/^From (.+?) \(#(\d+)\) • PIN: (\d+)$/, 'من $1 (#$2) • كود التسليم: $3'],
    [/^\(([A-Za-z +]+)\)$/, function (full, word) {
      var m = { 'Bakery': 'مخبز', 'Hotel': 'فندق', 'Restaurant': 'مطعم', 'Catering': 'تموين', 'Kitchen': 'مطبخ', 'Edible Meals': 'وجبات صالحة', 'Compost': 'جامع',
        'Bakeries': 'مخابز', 'Hotels': 'فنادق', 'Restaurants': 'مطاعم', 'Charities': 'جمعيات', 'Charity': 'جمعية', 'Meals + Compost': 'وجبات + بواقي' };
      return m[word] ? '(' + m[word] + ')' : full;
    }],
    // كود متخفي في شحنات المطبخ: "Your Shipments (#48•••)"
    [/^Your Shipments \(#([\d\u2022]+)\)$/, 'شحناتك (#$1)'],
    // عنوان الشحنات من غير كود (لوحة الأدمن في النظام الفاضي)
    [/^Your Shipments$/, 'شحناتك'],
    // تاريخ في سجل الأثر: "8 Dec • 01:38 AM • #DON-951"
    [/^(\d{1,2}) ([A-Z][a-z]{2}) • (\d{1,2}:\d{2}) (AM|PM) • (#\S+)$/, function (full, day, mon, time, half, id) {
      var m = { Jan: 'يناير', Feb: 'فبراير', Mar: 'مارس', Apr: 'أبريل', May: 'مايو', Jun: 'يونيو',
        Jul: 'يوليو', Aug: 'أغسطس', Sep: 'سبتمبر', Oct: 'أكتوبر', Nov: 'نوفمبر', Dec: 'ديسمبر' };
      if (!m[mon]) return full;
      return day + ' ' + m[mon] + ' • ' + time + ' ' + (half === 'AM' ? 'ص' : 'م') + ' • ' + id;
    }],
    // تاريخ سجل النشاط: "Dec 11, 12:11 AM" → "11 ديسمبر، 12:11 ص"
    [/^([A-Z][a-z]{2}) (\d{1,2}), (\d{1,2}:\d{2}) (AM|PM)$/, function (full, mon, day, time, half) {
      var m = { Jan: 'يناير', Feb: 'فبراير', Mar: 'مارس', Apr: 'أبريل', May: 'مايو', Jun: 'يونيو',
        Jul: 'يوليو', Aug: 'أغسطس', Sep: 'سبتمبر', Oct: 'أكتوبر', Nov: 'نوفمبر', Dec: 'ديسمبر' };
      if (!m[mon]) return full;
      return day + ' ' + m[mon] + '، ' + time + ' ' + (half === 'AM' ? 'ص' : 'م');
    }],
    [/^Signed in · #(\d+)$/, 'دخلت · #$1'],
    [/^Sign in first: enter your kitchen's 5-digit code\.$/, 'سجّل دخول الأول: اكتب كود مطبخك (٥ أرقام).'],
    [/^Enter your 5-digit kitchen code to sign in\.$/, 'اكتب كود مطبخك (٥ أرقام) عشان تدخل.'],
    [/^Pickup accepted · (.+)$/, function (full, when) { return 'الاستلام اتقبل · ' + translateText(when); }],
    [/^Approved (.+?) — Code #(\d+)$/, 'اتعمدت $1 — الكود #$2'],
    [/^New kitchen registered · (.+)$/, 'مطبخ جديد سجّل · $1'],
    [/^New partner application · (.+)$/, 'طلب انضمام جديد · $1'],
    [/^Your Shipments \(#(\d+)\)$/, 'شحناتك (#$1)'],
    [/^Incoming Shipments & Locations for #(\d+)$/, 'شحنات ومواقع واردة لكود #$1'],
    [/^Leader Inbox \((\d+)\)$/, 'صندوق الوارد ($1)'],
    [/^Pickup Requests \((\d+)\)$/, 'طلبات الاستلام ($1)'],
    // "Reviewed by أدمن" — الدور بيتبدّل قبل الترجمة فالنص بيبقى مختلط
    [/^Reviewed by (.+)$/, 'بيراجعه $1'],
    // "Change the أدمن password and sign out every other device." — الدور بيتبدّل قبل الترجمة
    [/^Change the (.+?) password and sign out every other device\.$/, 'غيّر كلمة سر $1 واقفل أي جهاز تاني.'],
    // سطر نوع المطبخ في الكارت لما المنطقة فاضية: "Restaurants •"
    [/^(Bakeries|Hotels|Restaurants|Catering|Kitchens) •$/, function (full, cat) {
      var m = { 'Bakeries': 'مخابز', 'Hotels': 'فنادق', 'Restaurants': 'مطاعم', 'Catering': 'تموين', 'Kitchens': 'مطابخ' };
      return (m[cat] || cat) + ' •';
    }],
    // جملة المراجعة اللي تحت تنبيه الشريك: " (mail@x) to issue your 5-digit code."
    [/^\(([^)]+@[^)]+)\) to issue your 5-digit code\.$/, '($1) عشان يديك كود الدخول (٥ أرقام).'],
    [/^Pending Leader Requests \((\d+)\)$/, 'طلبات انضمام معلقة ($1)'],
    [/^Registered Fighters \((\d+)\)$/, 'المطابخ المسجلة ($1)'],
    [/^Approved Leaders \((\d+)\)$/, 'الجمعيات المعتمدة ($1)'],
    [/^Team & Access \((\d+)\)$/, 'الفريق والصلاحيات ($1)'],
    [/^All \((\d+)\)$/, 'الكل ($1)'],
    [/^Send Shipment & Location to (.+)$/, 'ابعت الشحنة والموقع لـ $1'],
    [/^Print run sheet \((\d+) stops?\)$/, 'اطبع ورقة المشوار ($1 وقفة)'],
    [/^(\d+) stops?$/, '$1 وقفة'],
    [/^(\d+) of ([\d,.]+) kg committed$/, '$1 من $2 كجم محجوز'],
    [/^([\d,.]+) kg left today$/, '$1 كجم متاح النهاردة'],
    [/^No daily limit$/, 'بدون حد يومي'],
    [/^Set a limit and kitchens will see it$/, 'حدد حد والمطابخ هتشوفه'],
    [/^(\d+) pending · (\d+) accepted$/, '$1 معلقة · $2 مقبولة'],
    [/^(\d+) declined$/, '$1 مرفوض'],
    [/^(\d+) new$/, '$1 جديد'],
    [/^(\d+)% answered$/, '$1% نسبة الرد'],
    [/^avg (\d+) min to answer$/, 'متوسط الرد $1 دقيقة'],
    [/^Fresh ([\d,]+) kg · Scraps ([\d,]+) kg$/, 'طازج $1 كجم · بواقي $2 كجم'],
    [/^([\d,.]+) kg$/, '$1 كجم'],
    [/^([\d,.]+) of ([\d,.]+) kg committed$/, '$1 من $2 كجم محجوز'],
    [/^To #(\d+) • ([\d.]+) kg •$/, 'إلى #$1 • $2 كجم •'],
    [/^From (.+?) \(#(\d+) · (\w+)\) • (.+)$/, 'من $1 (#$2) • $4'],
    [/^From (.+?) \(#(\d+)\) · (.+)$/, 'من $1 (#$2) · $3'],
    [/^Today • (.+)$/, 'النهاردة • $1'],
    [/^Yesterday • (.+)$/, 'إمبارح • $1'],
    // وقت رسالة جوه محادثة الاستلام: "Mahmoud · Today • 04:21 ص"
    [/^(.+?) · Today • (.+)$/, '$1 · النهاردة • $2'],
    [/^(.+?) · Tomorrow • (.+)$/, '$1 · بكرة • $2'],
    [/^(.+?) · Yesterday • (.+)$/, '$1 · إمبارح • $2'],
    // كارت سعة الجمعية: "95 kg left today"
    [/^(\d+) kg left today$/, '$1 كجم فاضلة النهاردة'],
    [/^Tomorrow • (.+)$/, 'بكرة • $1'],
    [/^(\d{1,2}):(\d{2}) AM$/, '$1:$2 ص'],
    [/^(\d{1,2}):(\d{2}) PM$/, '$1:$2 م'],
    [/^(\d+)h$/, '$1 س'],
    [/^Use by in (\d+)h$/, 'الصلاحية باقي $1 ساعة'],
    [/^Use by in (\d+) min$/, 'الصلاحية باقي $1 دقيقة'],
    [/^Use by passed$/, 'عدّى وقت الصلاحية'],
    [/^Leader verified: (.+)$/, 'تم التحقق من الجمعية: $1'],
    [/^Welcome, (.+)!$/, 'أهلًا $1!'],
    [/^Signed in as (.+?) \(#(\d+)\)$/, 'داخل باسم $1 (#$2)'],
    [/^Created! Your Fighter Code is #(\d+)$/, 'تم! كود مطبخك #$1'],
    [/^Active Fighter: #(\d+)$/, 'المطبخ النشط: #$1'],
    [/^(.+) can still take ([\d,.]+) kg today \(([\d,.]+) of ([\d,.]+) kg committed\)(.*)$/, '$1 يقدر يستقبل $2 كجم النهاردة (من $3 لـ $4 كجم)$5'],
    [/^(.+) · paused$/, '$1 · موقوف'],
    [/^Accepted · (.+)$/, function (full, when) { return 'مقبول · ' + translateText(when); }],
    [/^Expired · (.+)$/, 'منتهية · $1'],
    [/^Pending Pickup · (.+)$/, function (full, when) { return 'مستنية استلام · ' + translateText(when); }],
    [/^Fresh surplus · (.+)$/, 'فائض طازج · $1'],
    [/^Organic scraps · (.+)$/, 'بواقي عضوية · $1'],
    [/^(\d+) Pending$/, '$1 معلقة'],
    [/^(\d+) min$/, '$1 دقيقة'],
    // "⏱ 40 min" — الأيقونة قبل الرقم بتمنع القاعدة اللي فوق
    [/^[^\d]{0,4}(\d+(?:\.\d+)?) min$/, '⏱ $1 دقيقة'],
    [/^(\d+) waiting$/, '$1 مستني'],
    [/^(.+) • Today$/, '$1 • النهاردة'],
    [/^(.+) • Yesterday$/, '$1 • إمبارح'],
    [/^(.+?) • (\d{1,2}:\d{2}) (AM|PM)$/, function (full, head, time, half) {
      return translateText(head) + ' • ' + time + ' ' + (half === 'AM' ? 'ص' : 'م');
    }],
    [/^(.+) · (Edible Meals|Organic Compost|Meals \+ Compost)$/, function (full, head, label) {
      var m = { 'Edible Meals': 'وجبات صالحة', 'Organic Compost': 'جامع', 'Meals + Compost': 'وجبات + بواقي' };
      return head + ' · ' + (m[label] || label);
    }],
    [/^(Edible Meals|Organic Compost|Meals \+ Compost) • (.+)$/, function (full, label, rest) {
      var m = { 'Edible Meals': 'وجبات صالحة', 'Organic Compost': 'بواقي', 'Meals + Compost': 'وجبات + بواقي' };
      return (m[label] || label) + ' • ' + rest;
    }],
    [/^(.+?) \((Kitchen|Bakery|Hotel|Charity|Collector)\)$/, function (full, head, kind) {
      var m = { Kitchen: 'مطبخ', Bakery: 'مخبز', Hotel: 'فندق', Charity: 'جمعية', Collector: 'جامع' };
      return head + ' (' + (m[kind] || kind) + ')';
    }],
    [/^(.+?) · (Kitchen|Bakery|Hotel|Charity|Collector)$/, function (full, head, kind) {
      var m = { Kitchen: 'مطبخ', Bakery: 'مخبز', Hotel: 'فندق', Charity: 'جمعية', Collector: 'جامع' };
      return head + ' · ' + (m[kind] || kind);
    }],
    [/^Master Admin: (.+)$/, 'أدمن: $1'],
    [/^(Fresh Surplus|Organic Scraps) • (#\S+)$/, function (full, kind, id) {
      return (kind === 'Fresh Surplus' ? 'فائض طازج' : 'بواقي عضوية') + ' • ' + id;
    }],
    [/^(\d+) backups? on the server · newest is less than an hour old$/, '$1 نسخة على السيرفر · أحدثها عمرها أقل من ساعة'],
    [/^(\d+) backups? on the server · newest is (\d+) hours? old$/, function (full, n, h) {
      var hn = Number(h);
      var age = hn === 1 ? 'ساعة' : (hn === 2 ? 'ساعتين' : (hn <= 10 ? hn + ' ساعات' : hn + ' ساعة'));
      return n + ' نسخة على السيرفر · أحدثها عمرها ' + age;
    }],
    [/^(\d+) backups? on the server$/, '$1 نسخة على السيرفر'],
    [/^(\d+)h$/, '$1 ساعة'],
    [/^Shipment #(\S+) · ([\d.]+) kg · (.+)$/, function (full, id, kg, status) {
      return 'شحنة #' + id + ' · ' + kg + ' كجم · ' + (DICT[status] || status);
    }],
    [/^(\S+) ↔ (\S.*)$/, '$1 ↔ $2'],
    [/^(.*) · (Pending Pickup|Accepted|Completed|Declined|Expired|Cancelled)$/, function (full, head, status) {
      var map = { 'Pending Pickup': 'مستنية استلام', 'Accepted': 'مقبول', 'Completed': 'مكتمل', 'Declined': 'مرفوض', 'Expired': 'منتهية', 'Cancelled': 'ملغية' };
      return head + ' · ' + map[status];
    }]
  ];

  // نسخة من القاموس بمفاتيح منظفة (المسافات غير القابلة للكسر بتبقى مسافة عادية)
  var DICT = {};
  Object.keys(AR).forEach(function (k) { DICT[k.replace(/\s+/g, ' ').trim()] = AR[k]; });

  function lookup(key) {
    if (Object.prototype.hasOwnProperty.call(DICT, key)) return DICT[key];
    for (var i = 0; i < RULES.length; i++) {
      if (!RULES[i][0].test(key)) continue;
      var out = key.replace(RULES[i][0], RULES[i][1]);
      if (out !== key) return out;
    }
    return null;
  }

  // أي وقت لسه مكتوب AM/PM بيتحول لص/م حتى لو جوه جملة
  function fixTimes(v) {
    return String(v).replace(/(\d{1,2}:\d{2})\s*AM/g, '$1 ص').replace(/(\d{1,2}:\d{2})\s*PM/g, '$1 م');
  }

  function translateText(s) {
    if (!s) return s;
    var key = s.replace(/\s+/g, ' ').trim();
    if (!key) return s;
    var hit = lookup(key);
    if (hit !== null) return fixTimes(hit);
    // لو النص بيبدأ بإيموجي أو رمز (زي "⌛ Use by in 5h") نترجم الباقي ونرجّع الرمز
    var m = key.match(/^([^A-Za-z\u0600-\u06FF]{1,4})([\s\S]+)$/);
    if (m) {
      var rest = lookup(m[2].trim());
      if (rest !== null) return m[1] + fixTimes(rest);
    }
    return s;
  }

  var originals = new WeakMap();

  function translateNode(node) {
    if (!node || !node.nodeValue) return;
    var raw = node.nodeValue;
    var trimmed = raw.trim();
    if (!trimmed || !/[A-Za-z]/.test(trimmed)) return;
    var lead = raw.slice(0, raw.indexOf(trimmed));
    var tail = raw.slice(raw.indexOf(trimmed) + trimmed.length);
    var out = translateText(trimmed);
    if (out === trimmed) return;
    if (!originals.has(node)) originals.set(node, raw);
    node.nodeValue = lead + out + tail;
  }

  var attrOriginals = new WeakMap();

  function translateElement(el) {
    if (!el || el.nodeType !== 1 || !el.getAttribute) return;
    var store = attrOriginals.get(el);
    ['placeholder', 'title', 'aria-label'].forEach(function (attr) {
      var v = el.getAttribute(attr);
      if (!v || !/[A-Za-z]/.test(v)) return;
      if (!store) { store = {}; attrOriginals.set(el, store); }
      if (!store[attr]) store[attr] = v;
      var out = translateText(v);
      if (out !== v) el.setAttribute(attr, out);
    });
  }

  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { translateNode(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, null);
    var n = w.currentNode;
    while (n) {
      try {
        if (n.nodeType === 3) translateNode(n);
        else if (n.nodeType === 1) {
          var tag = n.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE') { n = w.nextSibling(); continue; }
          translateElement(n);
          if (tag === 'OPTION' || tag === 'TEXTAREA') {
            for (var c = 0; c < n.childNodes.length; c++) translateNode(n.childNodes[c]);
          }
        }
      } catch (e) { /* عنصر غريب — نكمل الباقي */ }
      n = w.nextNode();
    }
  }

  function applyDirection() {
    var html = document.documentElement;
    html.lang = lang === 'ar' ? 'ar' : 'en';
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.body && document.body.classList.toggle('sg-ar', lang === 'ar');
    injectBaseStyles();
  }

  // إصلاحات عرض بسيطة:
  // ١) الجريد في التصميم الأصلي مالوش أعمدة على الموبايل، فالعمود الضمني كان بيكبر
  //    لمحتواه والصفحة تبقى أعرض من الشاشة ٥٠ بكسل — فنحدد عمود واحد مرن على الموبايل بس.
  // ٢) المودال الثابت كان يتزح لبره الشاشة في العربي فيتقص جزء منه.
  function injectBaseStyles() {
    if (document.getElementById('sgBaseFix')) return;
    var s = document.createElement('style');
    s.id = 'sgBaseFix';
    s.textContent = [
      '#mainWorkspace.sg-gate-only>*:not(#sgGate){display:none!important}',
      '@media (max-width:359px){header .font-heading{font-size:16px}header .w-9{width:2rem;height:2rem}header a[href="/impact"]{display:none}}',
      '@media (max-width:1023px){.grid.lg\\:grid-cols-12{grid-template-columns:minmax(0,1fr)}}',
      '@media (max-width:767px){.grid.md\\:grid-cols-2,.grid.md\\:grid-cols-3{grid-template-columns:minmax(0,1fr)}}',
      '@media (max-width:639px){.grid.sm\\:grid-cols-2,.grid.sm\\:grid-cols-3{grid-template-columns:minmax(0,1fr)}}',
      '#mainWorkspace input.flex-1{min-width:0}',
      'html[dir="rtl"] #handoverModal{left:auto;right:0;width:100vw}',
      // ٣) زينة الطعام الطايرة في الهيدر بتطلع جزء بره الشاشة على الموبايل الصغير،
      //    فالصفحة كانت تتحرك ٢ بكسل يمين وشمال. بنقص الزيادة من غير ما نخفي الزينة.
      'html,body{overflow-x:clip}',
      // ٤) صف الهيدر على الموبايل كان أعرض من الشاشة: ٣٦٢ بكسل للزائر و٤٠٨ للمطبخ
      //    أو الجمعية المسجّلة، فزرار الإشعارات كان بيطلع بره الشاشة خالص على أي
      //    موبايل أقل من ٤٠٨ بكسل. بنضيّق المسافات تحت ٤٣٠ بكسل بس، من غير ما
      //    نغيّر أي حاجة في الشاشات الأكبر ولا نخفي أي زرار.
      '@media (max-width:430px){' +
        'header>div{padding-left:.5rem;padding-right:.5rem;gap:.25rem}' +
        'header>div>button:first-child>div{width:1.9rem;height:1.9rem}' +
        'header>div>button:first-child>span{font-size:.95rem}' +
        '#topQuickBar{gap:.25rem;min-width:0}' +
        '#topQuickBar>*{padding-left:.25rem;padding-right:.25rem}' +
      '}'
    ].join('\n');
    document.head.appendChild(s);
  }

  // مفيش "أدمن رئيسي" ولا "Super Admin" على الشاشة، بالعربي ولا بالإنجليزي.
  // التصميم الأصلي فيه الاسم ده في كام مكان، والصلاحية نفسها مش مربوطة بالاسم:
  // السيرفر بيحددها من صف الحساب. فبنستبدل الاسم هنا في العرض بس.
  var ROLE_LABELS_AR = { 'Master Admin': 'أدمن', 'Master Leader': 'أدمن', 'Super Admin': 'أدمن',
    'MASTER': 'أدمن', 'أدمن رئيسي': 'أدمن', 'أدمن المنصة': 'أدمن' };
  var ROLE_LABELS_EN = { 'Master Admin': 'Admin', 'Master Leader': 'Admin', 'Super Admin': 'Admin', 'MASTER': 'ADMIN' };
  function scrubRoles(root) {
    var map = lang === 'ar' ? ROLE_LABELS_AR : ROLE_LABELS_EN;
    var node = root && root.nodeType === 1 ? root : document.body;
    if (!node) return;
    var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null);
    var n, jobs = [];
    while ((n = walker.nextNode())) {
      var t = n.nodeValue;
      if (!t) continue;
      var out = t;
      for (var k in map) { if (out.indexOf(k) > -1) out = out.split(k).join(map[k]); }
      if (out !== t) jobs.push([n, out]);
    }
    for (var i = 0; i < jobs.length; i++) jobs[i][0].nodeValue = jobs[i][1];
  }

  // نصوص إنجليزي لسه بتقول "Organic Compost" كأنه نوع شريك. بعد ما بقى عندنا
  // نوعين بس — جمعية خيرية وجامع — بنصلّحها وقت العرض، من غير ما نلمس تصميم
  // الصفحة الأصلي (public/index.html بيفضل زي ما هو بالحرف).
  var COPY_EN = [
    ['Step 1 • Donors', '1 • Kitchens'],
    ['Step 2 • Collectors', '2 • Charities'],
    ['\ud83c\udf4e Fresh meals → Charity \u00a0•\u00a0 \ud83c\udf4c Spoiled scraps → Organic Compost', 'Fresh meals → Charity \u00a0•\u00a0 Scraps → Collector'],
    ['Rescue Fresh Food & Compost Scraps', 'Rescue Fresh Food & Scraps'],
    ['Spoiled scraps → Organic Compost', 'Spoiled scraps → Collector'],
    ['Charity or Compost Leader — Open inbox, view map location & collect', 'Charity or Collector — Open inbox, view map location & collect'],
    ['Charity or Compost Facility Name', 'Charity or Collector Name'],
    ['Compost (Scraps)', 'Collector (Scraps)'],
    ['30912 (Compost)', '30912 (Collector)'],
    ['Meals + Compost', 'Meals + Scraps'],
    ['Organic Compost', 'Scraps']
  ];

  function scrubCopyEn(root) {
    if (lang !== 'en') return;
    var node = root && root.nodeType === 1 ? root : document.body;
    if (!node) return;
    var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null);
    var n, jobs = [];
    while ((n = walker.nextNode())) {
      var t = n.nodeValue;
      if (!t) continue;
      var out = t;
      for (var i = 0; i < COPY_EN.length; i++) {
        if (out.indexOf(COPY_EN[i][0]) > -1) out = out.split(COPY_EN[i][0]).join(COPY_EN[i][1]);
      }
      if (out !== t) jobs.push([n, out]);
    }
    for (var j = 0; j < jobs.length; j++) jobs[j][0].nodeValue = jobs[j][1];
  }

  // سطر الأرقام تحت كان بيبدأ بإيموجي، وبيطلع مربع فاضي على أي جهاز ملهوش خط
  // إيموجي. بنشيله ونسيب الكلام والأرقام لوحدهم.
  var EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;
  function stripStatEmoji() {
    var box = document.getElementById('compactFooterStats');
    if (!box) return;
    // بريد صاحب المنصة مكانه مش في صفحة عامة
    var kids = box.querySelectorAll('span');
    for (var k = 0; k < kids.length; k++) {
      var t0 = kids[k].textContent || '';
      if (/@/.test(t0) && /admin|أدمن/i.test(t0)) kids[k].style.display = 'none';
    }
    var w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, null), n;
    while ((n = w.nextNode())) {
      var t = n.nodeValue || '';
      var out = t.replace(EMOJI_RE, ' ').replace(/\s{2,}/g, ' ');
      if (out !== t) n.nodeValue = out;
    }
  }

  var labelTimer = null;
  function scheduleLabels() {
    if (labelTimer) return;
    labelTimer = setTimeout(function () { labelTimer = null; labelControls(); }, 200);
  }

  var observer = null;
  function startObserver() {
    if (observer) return;
    observer = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var j = 0; j < added.length; j++) { if (lang === 'ar') walk(added[j]); scrubRoles(added[j]); scrubCopyEn(added[j]); }
        stripStatEmoji();
      }
      scheduleLabels();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  window.SG_LANG = function () { return lang; };
  window.SG_T = function (s) { return lang === 'ar' ? translateText(s) : s; };
  window.sgSetLang = function (next) {
    try { localStorage.setItem(KEY, next === 'ar' ? 'ar' : 'en'); } catch (e) {}
    location.reload();
  };
  window.sgToggleLang = function () { window.sgSetLang(lang === 'ar' ? 'en' : 'ar'); };

  // أسماء الأزرار والخانات لقارئ الشاشة: التصميم فيه أيقونات من غير كلام،
  // والخانات جنبها عناوين مرئية مش مربوطة بيها. بنحط الأسماء دي في الكود
  // من غير ما نلمس تصميم الصفحة نفسه.
  function labelControls() {
    var ar = lang === 'ar';
    var map = {
      'input[name="weightKg"]': ar ? 'الوزن بالكيلو' : 'Weight in kg',
      'input[name="leaderCode"]': ar ? 'كود الجمعية' : 'Partner code',
      'input[name="itemsDesc"]': ar ? 'وصف الأكل' : 'Food description',
      'input[name="email"]': ar ? 'الإيميل' : 'Email',
      'input[name="password"]': ar ? 'كلمة السر' : 'Password',
      'input[name="code"]': ar ? 'الكود' : 'Code',
      'select[name="atHour"]': ar ? 'الساعة' : 'Hour',
      'select[name="days"]': ar ? 'الأيام' : 'Days',
      'select[name="stream"]': ar ? 'نوع الطعام' : 'Food type',
      '#sgBell': ar ? 'الإشعارات' : 'Notifications'
    };
    Object.keys(map).forEach(function (sel) {
      var list = document.querySelectorAll(sel);
      for (var i = 0; i < list.length; i++) {
        if (!list[i].getAttribute('aria-label') || list[i].getAttribute('data-sg-label')) {
          list[i].setAttribute('aria-label', map[sel]);
          list[i].setAttribute('data-sg-label', '1');
        }
      }
    });
  }

  function boot() {
    applyDirection();
    labelControls();
    startObserver();
    if (lang === 'ar') walk(document.body);
    scrubRoles(document.body);
    scrubCopyEn(document.body);
    stripStatEmoji();
    // بعض المكوّنات بتترسم بعد كده — نعيد الترجمة والأسماء كل شوية في أول ثواني
    var ticks = 0;
    var iv = setInterval(function () {
      if (lang === 'ar') walk(document.body);
      scrubCopyEn(document.body);
      stripStatEmoji();
      labelControls();
      if (++ticks > 20) clearInterval(iv);
    }, 250);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
