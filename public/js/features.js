/* =====================================================================
   SufraGreen — الطبقة اللي بتوسّع التصميم من غير ما تغيّره
   - مطابخ تجارية بس (مطاعم/فنادق/مخابز/كترينج) بدل البيوت
   - دورة حياة الشحنة: الجمعية تقبل بميعاد أو ترفض
   - إقرار السلامة الغذائية
   - صفحة أثر المطبخ + إيصال شهري قابل للطباعة
   - الأدمن يضيف أدمن تاني
   ===================================================================== */
(function () {
  'use strict';

  /* ---------- 1) المطابخ التجارية بس ---------- */
  try {
    delete FIGHTER_CATEGORIES.home;
    // 'kitchen' هو النوع الافتراضي في التسجيل، وكان ناقص من الكاталوج هنا،
    // فأي مطبخ بيسجّل بنفسه كان بيكسر شاشة المطبخ (الكود بيدوّر على .singular).
    FIGHTER_CATEGORIES.kitchen = { id: 'kitchen', label: 'Kitchens', singular: 'Kitchen', icon: 'utensils', badgeBg: 'bg-orange-100 text-orange-900' };
    FIGHTER_CATEGORIES.restaurant = FIGHTER_CATEGORIES.restaurant || { id: 'restaurant', label: 'Restaurants', singular: 'Restaurant', icon: 'utensils', badgeBg: 'bg-orange-100 text-orange-900' };
    FIGHTER_CATEGORIES.bakery = { id: 'bakery', label: 'Bakeries', singular: 'Bakery', icon: 'croissant', badgeBg: 'bg-amber-100 text-amber-900' };
    FIGHTER_CATEGORIES.catering = { id: 'catering', label: 'Catering', singular: 'Catering', icon: 'utensils-crossed', badgeBg: 'bg-orange-100 text-orange-900' };
  } catch (e) {}

  // شبكة أمان: أي نوع مطبخ ييجي من السيرفر ومش في الكاتالوج بيتضاف بدل ما الشاشة تقع.
  // الاسم بيتكتب من الكود نفسه، مش "Kitchens"، عشان كل نوع يبان باسمه.
  function ensureCategory(id) {
    if (!id || FIGHTER_CATEGORIES[id]) return;
    var pretty = String(id).replace(/[_-]+/g, ' ').replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
    FIGHTER_CATEGORIES[id] = { id: id, label: pretty, singular: pretty, icon: 'utensils', badgeBg: 'bg-orange-100 text-orange-900' };
  }
  try {
    (state.fighters || []).forEach(function (f) {
      // النوع القديم 'home' اتشال من النظام؛ أي مطبخ لسه مسجل بيه بيظهر مطبخ عادي
      if (f && f.category === 'home') f.category = 'kitchen';
      ensureCategory(f && f.category);
    });
  } catch (e) {}
  window.SG_ENSURE_CATEGORY = ensureCategory;

  var WINDOWS = ['Today 5–7 PM', 'Today 8–10 PM', 'Tomorrow 7–9 AM', 'Tomorrow 12–2 PM'];

  /* ---------- وسوم السلامة الغذائية ---------- */
  var ALLERGEN_OPTS = [['nuts', 'Nuts'], ['dairy', 'Dairy'], ['gluten', 'Gluten'], ['eggs', 'Eggs'],
    ['fish', 'Fish'], ['soy', 'Soy'], ['sesame', 'Sesame']];
  var DIET_OPTS = [['halal', 'Halal'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan']];
  var USE_BY_CHOICES = [4, 6, 8, 12, 24];

  if (state.sgUseByHours == null) state.sgUseByHours = 8;
  if (!Array.isArray(state.sgAllergens)) state.sgAllergens = [];
  if (!Array.isArray(state.sgDietary)) state.sgDietary = ['halal'];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function catLabel(id) {
    try { return FIGHTER_CATEGORIES[id] ? FIGHTER_CATEGORIES[id].singular : 'Kitchen'; } catch (e) { return 'Kitchen'; }
  }
  function toast(m) { if (typeof showToast === 'function') showToast(m); }
  // رسالة قصيرة بالعربي أو الإنجليزي حسب لغة الموقع
  function TT(en, ar) { return (typeof SG_LANG === 'function' && SG_LANG() === 'ar') ? ar : en; }
  function isAr() { return (typeof SG_LANG === 'function' && SG_LANG() === 'ar'); }
  function icons() { if (typeof refreshIcons === 'function') refreshIcons(); }
  function num(n) { return Number(n || 0).toLocaleString(); }
  function me() { return (state.fighters || []).find(function (f) { return f.code === state.activeFighterCode; }) || state.fighters[0]; }

  /* ---------- 2) تعديل نصوص التصميم اللي بقت مش دقيقة ---------- */
  function fixWording(root) {
    // اسم المطبخ في فورم التسجيل: البيت مش جزء من النطاق، مكانه المخبز
    Array.prototype.forEach.call(root.querySelectorAll('input[placeholder]'), function (inp) {
      if (inp.placeholder === 'Restaurant / Home / Hotel Name') inp.placeholder = 'Restaurant / Hotel / Bakery Name';
    });
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var n;
    while ((n = walker.nextNode())) {
      if (n.nodeValue.indexOf('Homes') === -1) continue;
      // (الـ placeholder بيتظبط تحت في fixPlaceholders)
      n.nodeValue = n.nodeValue
        .replace('2. Fighters (Restaurants • Homes • Hotels)', '2. Kitchens')
        .replace('Fighters (Restaurants • Homes • Hotels)', 'Kitchens')
        .replace('Restaurants • Homes • Hotels', 'Restaurants • Hotels • Bakeries');
    }
  }

  /* ---------- 3) شريط التابات بتاع التصميم ---------- */
  function fighterTabs(f, active) {
    var t = function (id, label, on) {
      return '<button type="button" onclick="state.fighterSubView=\'' + id + '\'; renderWorkspace();" class="px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ' +
        (on ? 'bg-[#d97706] text-white' : 'bg-stone-100 text-stone-700') + '">' + label + '</button>';
    };
    return '<div class="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-stone-200">' +
      '<div class="flex items-center gap-2.5">' +
      '<span class="px-2.5 py-1 rounded-lg bg-[#064e3b] text-white font-mono text-xs font-black">#' + esc(f.code) + '</span>' +
      '<span class="font-extrabold text-sm text-stone-900">' + esc(f.name) + '</span>' +
      '<span class="text-xs text-stone-500">(' + catLabel(f.category) + ')</span></div>' +
      '<div class="flex items-center gap-2">' +
      t('donate', '1. Donate & Send Location', active === 'donate') +
      t('register', '2. Kitchens', active === 'register') +
      t('impact', '3. My Impact', active === 'impact') +
      '</div></div>';
  }

  // الإجمالي الحقيقي من السيرفر — القايمة نفسها بتجيب آخر 150 شحنة مقفولة
  function sgDonationTotal() {
    var c = state.donationCounts;
    if (c && typeof c.total === 'number') return c.total;
    return (state.donations || []).length;
  }

  function leaderTabs(l, active) {
    var pending = (state.donations || []).filter(function (d) { return d.status === 'Pending Pickup'; }).length;
    var t = function (id, label, on) {
      return '<button type="button" onclick="state.leaderSubView=\'' + id + '\'; renderWorkspace();" class="px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ' +
        (on ? 'bg-[#064e3b] text-white' : 'bg-stone-100 text-stone-700') + '">' + label + '</button>';
    };
    return '<div class="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-stone-200">' +
      '<div class="flex items-center gap-2.5">' +
      '<span class="px-2.5 py-1 rounded-lg bg-[#064e3b] text-white font-mono text-xs font-black">#' + esc(l.code) + '</span>' +
      '<span class="font-extrabold text-sm text-stone-900">' + esc(l.name) + '</span>' +
      '<span class="text-xs text-stone-500">(' + esc(l.kindLabel || l.specialtyLabel || '') + ')</span></div>' +
      '<div class="flex items-center gap-2">' +
      t('inbox', 'Leader Inbox (' + sgDonationTotal() + ')', active === 'inbox') +
      t('requests', 'Pickup Requests' + (pending ? ' (' + pending + ')' : ''), active === 'requests') +
      t('apply', 'Apply as New Leader', active === 'apply') +
      '</div></div>';
  }

  /* ---------- 4) صفحة أثر المطبخ ---------- */
  function renderImpact() {
    var f = me();
    if (!f) return;
    var im = state.impact || {};
    var maxKg = Math.max.apply(null, (im.monthly || []).map(function (m) { return m.kg; }).concat([1]));
    var bars = (im.monthly || []).map(function (m) {
      var h = Math.max(6, Math.round((m.kg / maxKg) * 100));
      return '<div class="flex-1 flex flex-col items-center justify-end gap-1.5">' +
        '<span class="text-[10px] font-bold text-stone-500">' + m.kg + '</span>' +
        '<div class="w-full rounded-t-lg bg-[#064e3b]/85" style="height:' + h + 'px"></div>' +
        '<span class="text-[10px] text-stone-500">' + m.month.slice(5) + '</span></div>';
    }).join('');
    var recent = (im.recent || []).map(function (r) {
      return '<div class="flex items-center justify-between gap-3 py-2 border-b border-stone-100 last:border-0">' +
        '<div class="min-w-0"><div class="text-xs font-bold text-stone-900 truncate">' + esc(r.itemsDesc) + '</div>' +
        '<div class="text-[11px] text-stone-500">' + esc(r.createdAt) + ' • #' + esc(r.id) + '</div></div>' +
        '<div class="shrink-0 flex items-center gap-2">' +
        (r.proof ? '<a href="' + esc(r.proof) + '" target="_blank" rel="noopener noreferrer" class="text-[10px] font-bold text-emerald-800 underline">' + TT('Photo', 'صورة') + '</a>' : '') +
        '<span class="text-xs font-mono font-bold text-emerald-900">' + r.weightKg + TT(' kg', ' كجم') + '</span></div></div>';
    }).join('') || '<div class="text-xs text-stone-500 py-3">No completed pickups yet.</div>';

    document.getElementById('mainWorkspace').innerHTML =
      '<div class="space-y-6">' + fighterTabs(f, 'impact') +
      '<div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">' +
        statCard('Surplus diverted', num(im.kgRescued) + TT(' kg', ' كجم'),
          isAr() ? ('طازج ' + num(im.freshKg) + ' كجم · بواقي ' + num(im.compostKg) + ' كجم')
                 : ('Fresh ' + num(im.freshKg) + ' kg · Scraps ' + num(im.compostKg) + ' kg')) +
        statCard('Meals provided', num(im.mealsSaved), 'From fresh surplus') +
        statCard('CO₂e avoided', num(im.co2Prevented) + TT(' kg', ' كجم'), 'Every kg counts') +
        statCard('Completed pickups', num(im.completed),
          isAr() ? (num(im.pending) + ' مستنية · ' + num(im.accepted) + ' مقبولة')
                 : (num(im.pending) + ' pending · ' + num(im.accepted) + ' accepted')) +
      '</div>' +
      '<div class="grid lg:grid-cols-12 gap-6 items-start">' +
        '<div class="lg:col-span-7 bg-white p-5 rounded-2xl border border-stone-200">' +
          '<h3 class="text-sm font-extrabold text-stone-900 mb-1">Monthly rescued volume</h3>' +
          '<p class="text-[11px] text-stone-500 mb-4">Kilograms collected from your kitchen, last six months.</p>' +
          '<div class="flex items-end gap-3 h-[150px]">' + (bars || '<div class="text-xs text-stone-500">No history yet.</div>') + '</div>' +
        '</div>' +
        '<div class="lg:col-span-5 bg-white p-5 rounded-2xl border border-stone-200">' +
          '<h3 class="text-sm font-extrabold text-stone-900 mb-2">Recent pickups</h3>' + recent +
        '</div>' +
      '</div>' +
      '<div class="bg-white p-5 rounded-2xl border border-stone-200 flex flex-wrap items-center justify-between gap-3">' +
        '<div><h3 class="text-sm font-extrabold text-stone-900">Monthly impact receipt</h3>' +
        '<p class="text-[11px] text-stone-500">A printable one-page record of everything collected from your kitchen — useful for CSR reporting and tax files.</p></div>' +
        '<div class="flex items-center gap-2">' +
          '<input id="sgReceiptMonth" type="month" class="px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs font-bold" />' +
          '<button type="button" onclick="sgOpenReceipt()" class="px-4 py-2.5 rounded-xl bg-[#064e3b] hover:bg-[#047857] text-white text-xs font-extrabold cursor-pointer">Open receipt</button>' +
        '</div></div>' +
      '</div>';
    var mEl = document.getElementById('sgReceiptMonth');
    if (mEl) mEl.value = new Date().toISOString().slice(0, 7);
    icons();
  }

  function statCard(title, big, sub) {
    return '<div class="bg-white p-4 rounded-2xl border border-stone-200">' +
      '<div class="text-[10px] font-bold uppercase tracking-wider text-stone-500">' + esc(title) + '</div>' +
      '<div class="text-2xl font-black text-[#064e3b] mt-1">' + esc(big) + '</div>' +
      '<div class="text-[11px] text-stone-500 mt-0.5">' + esc(sub) + '</div></div>';
  }

  /* ---------- 5) طلبات الاستلام عند الجمعية ---------- */
  function renderRequests() {
    var l = (state.leaders || []).find(function (x) { return x.code === state.activeLeaderCode; }) || state.leaders[0];
    if (!l) return;
    var pending = (state.donations || []).filter(function (d) { return d.status === 'Pending Pickup'; });
    var accepted = (state.donations || []).filter(function (d) { return d.status === 'Accepted'; });
    var cards = pending.map(function (d) {
      var fresh = d.stream === 'fresh';
      var safety = d.safetyOk
        ? '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-900">Safety declared</span>'
        : '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-900">Safety not declared</span>';
      var options = WINDOWS.map(function (w) { return '<option value="' + esc(w) + '">' + esc(w) + '</option>'; }).join('');
      return '<div class="bg-white p-4 rounded-2xl border border-stone-200 space-y-3">' +
        '<div class="flex items-start justify-between gap-3">' +
          '<div><div class="text-[11px] font-bold ' + (fresh ? 'text-amber-700' : 'text-emerald-800') + '">' + (fresh ? '🍎 Fresh surplus' : '🌱 Organic scraps') + ' • #' + esc(d.id) + '</div>' +
          '<div class="text-sm font-extrabold text-stone-900">' + esc(d.itemsDesc) + ' <span class="font-mono text-xs text-stone-500">(' + d.weightKg + ' kg)</span></div>' +
          '<div class="text-[11px] text-stone-500 mt-1">From ' + esc(d.fighterName) + ' (#' + esc(d.fighterCode) + ' · ' + catLabel(d.fighterCategory) + ') • ' + esc(d.createdAt) + '</div></div>' +
          '<div class="flex flex-col items-end gap-1">' + safety + '<a href="' + esc(d.mapUrl || '#') + '" target="_blank" rel="noopener noreferrer" class="text-[11px] font-bold text-emerald-800 underline">Open map</a></div>' +
        '</div>' +
        '<div class="text-[11px] text-stone-600">📍 ' + esc(d.pickupLocation || 'Cairo') + '</div>' +
        '<div class="flex flex-wrap items-center gap-1.5">' + shelfBadge(d) + tagBadges(d) + '</div>' +
        '<div class="flex flex-wrap items-center gap-2 pt-1">' +
          (d.expired ? '<span class="text-[11px] font-bold text-red-700">⌛ Closed automatically — use-by time passed before a pickup was arranged.</span>' :
          '<select id="sg-eta-' + esc(d.id) + '" class="px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs font-bold">' + options + '</select>' +
          '<button type="button" onclick="sgAccept(\'' + esc(d.id) + '\')" class="px-4 py-2.5 rounded-xl bg-[#064e3b] hover:bg-[#047857] text-white text-xs font-extrabold cursor-pointer">Accept pickup</button>' +
          '<input id="sg-reason-' + esc(d.id) + '" placeholder="Reason (optional)" class="px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs w-44" />' +
          '<button type="button" onclick="sgDecline(\'' + esc(d.id) + '\')" class="px-4 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-extrabold cursor-pointer border border-red-200">Decline</button>' +
          '<button type="button" onclick="sgOpenThread(\'' + esc(d.id) + '\')" class="px-4 py-2.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-100 text-stone-800 text-xs font-extrabold cursor-pointer">Message</button>') +
        '</div></div>';
    }).join('');

    var acceptedCards = accepted.map(function (d) {
      return '<div class="bg-white p-4 rounded-2xl border border-amber-200 space-y-3">' +
        '<div class="flex items-start justify-between gap-3">' +
          '<div><div class="text-[11px] font-bold text-amber-700">🚚 Accepted · ' + esc(d.eta || '') + ' • #' + esc(d.id) + '</div>' +
          '<div class="text-sm font-extrabold text-stone-900">' + esc(d.itemsDesc) + ' <span class="font-mono text-xs text-stone-500">(' + d.weightKg + ' kg)</span></div>' +
          '<div class="text-[11px] text-stone-500 mt-1">From ' + esc(d.fighterName) + ' (#' + esc(d.fighterCode) + ') · 📍 ' + esc(d.pickupLocation || 'Cairo') + '</div></div>' +
          '<a href="' + esc(d.mapUrl || '#') + '" target="_blank" rel="noopener noreferrer" class="text-[11px] font-bold text-emerald-800 underline shrink-0">Open map</a>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-1.5">' + shelfBadge(d) + tagBadges(d) + '</div>' +
        '<div class="flex flex-wrap items-center gap-2 pt-1">' +
          '<label class="px-4 py-2.5 rounded-xl bg-[#064e3b] hover:bg-[#047857] text-white text-xs font-extrabold cursor-pointer">' +
            'Complete handover with photo' +
            '<input type="file" accept="image/*" class="hidden" onchange="sgProofUpload(this, \'' + esc(d.id) + '\')" />' +
          '</label>' +
          '<button type="button" onclick="sgComplete(\'' + esc(d.id) + '\')" class="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-extrabold cursor-pointer">Complete without photo</button>' +
          '<button type="button" onclick="sgOpenThread(\'' + esc(d.id) + '\')" class="px-4 py-2.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-100 text-stone-800 text-xs font-extrabold cursor-pointer">Message</button>' +
        '</div></div>';
    }).join('');

    var expiredCards = (state.donations || []).filter(function (d) { return d.status === 'Expired'; }).slice(0, 5).map(function (d) {
      return '<div class="flex flex-wrap items-center justify-between gap-3 py-2.5 border-b border-stone-100 last:border-0">' +
        '<div class="min-w-0"><div class="text-xs font-bold text-stone-900 truncate">' + esc(d.itemsDesc) + ' <span class="font-mono text-[10px] text-stone-500">(' + d.weightKg + ' kg)</span></div>' +
        '<div class="text-[11px] text-stone-500">#' + esc(d.id) + ' · ' + esc(d.fighterName) + ' · use-by ' + esc(d.useByLabel || '—') + '</div></div>' +
        '<span class="px-2 py-0.5 rounded-lg bg-red-50 border border-red-200 text-[10px] font-bold text-red-700 shrink-0">Closed automatically</span></div>';
    }).join('');

    document.getElementById('mainWorkspace').innerHTML =
      '<div class="space-y-6">' + leaderTabs(l, 'requests') + capacityCard() + runSheetCard() +
      (accepted.length ? '<div class="bg-white p-5 rounded-2xl border border-stone-200">' +
        '<h3 class="text-sm font-extrabold text-stone-900">Accepted — ready to collect</h3>' +
        '<p class="text-[11px] text-stone-500 mb-4">When you have the food, attach a photo of what you collected. The kitchen sees the same proof and the handover closes.</p>' +
        '<div class="space-y-3">' + acceptedCards + '</div></div>' : '') +
      '<div class="bg-white p-5 rounded-2xl border border-stone-200">' +
        '<h3 class="text-sm font-extrabold text-stone-900">Pickup requests waiting for you</h3>' +
        '<p class="text-[11px] text-stone-500 mb-4">Accept with a pickup window so the kitchen knows when you arrive, or decline and the kitchen is notified instantly.</p>' +
        (cards || '<div class="text-xs text-stone-500 py-6 text-center">Nothing waiting. New shipments from kitchens will appear here.</div>') +
      '</div>' +
      (expiredCards ? '<div class="bg-white p-5 rounded-2xl border border-stone-200">' +
        '<h3 class="text-sm font-extrabold text-stone-900">Expired before pickup</h3>' +
        '<p class="text-[11px] text-stone-500 mb-2">These passed their use-by time before anyone answered, so the system closed them. Nothing was collected.</p>' +
        expiredCards + '</div>' : '') +
      '</div>';
    icons();
  }

  /* ---------- 6) إدارة الفريق عند الأدمن ---------- */
  function addAdminTeam() {
    var root = document.getElementById('mainWorkspace');
    if (!root || document.getElementById('sgTeam')) return;
    var admins = state.admins || [];
    var rows = admins.map(function (a) {
      return '<div class="flex items-center justify-between gap-3 py-2 border-b border-stone-100 last:border-0">' +
        '<div><div class="text-xs font-bold text-stone-900">' + esc(a.name) + '</div>' +
        '<div class="text-[11px] text-stone-500">' + esc(a.email || '—') + '</div></div>' +
        '' +
        '</div>';
    }).join('');
    var wrap = document.createElement('div');
    wrap.id = 'sgTeam';
    wrap.className = 'bg-white p-5 rounded-2xl border border-stone-200 space-y-4';
    wrap.innerHTML =
      '<div><h3 class="text-sm font-extrabold text-stone-900">Team & Access (' + admins.length + ')</h3>' +
      '<p class="text-[11px] text-stone-500">Add another admin who can approve partners and watch the whole network.</p></div>' +
      '<div class="space-y-1">' + (rows || '<div class="text-xs text-stone-500">No admins yet.</div>') + '</div>' +
      '<form onsubmit="sgAddAdmin(event)" class="grid sm:grid-cols-4 gap-2 items-end pt-2 border-t border-stone-100">' +
        '<div><label class="text-[10px] font-bold uppercase tracking-wider text-stone-500">Name</label>' +
        '<input name="name" required class="w-full px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs" placeholder="Nada Fathy" /></div>' +
        '<div><label class="text-[10px] font-bold uppercase tracking-wider text-stone-500">Email</label>' +
        '<input name="email" type="email" required class="w-full px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs" placeholder="nada@sufragreen.app" /></div>' +
        '<div><label class="text-[10px] font-bold uppercase tracking-wider text-stone-500">Password (8+)</label>' +
        '<input name="password" type="password" minlength="8" required class="w-full px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs" placeholder="••••••••" /></div>' +
        '<button type="submit" class="px-4 py-2.5 rounded-xl bg-[#064e3b] hover:bg-[#047857] text-white text-xs font-extrabold cursor-pointer">Add admin</button>' +
      '</form>';
    root.appendChild(wrap);
    icons();
  }

  /* ---------- 6.6) أداء الشركاء للأدمن ---------- */
  function addPartnerPanel() {
    var root = document.getElementById('mainWorkspace');
    if (!root || document.getElementById('sgPartners')) return;
    var wrap = document.createElement('div');
    wrap.id = 'sgPartners';
    wrap.className = 'bg-white p-5 rounded-2xl border border-stone-200 space-y-3';
    wrap.innerHTML = '<div class="flex flex-wrap items-center justify-between gap-2">' +
      '<div><h3 class="text-sm font-extrabold text-stone-900">Partner performance</h3>' +
      '<p class="text-[11px] text-stone-500">Who answers fast, who declines, and how much actually gets collected.</p></div>' +
      '<div class="flex flex-wrap items-center gap-2">' +
      '<a href="/admin/analytics" target="_blank" rel="noopener noreferrer" class="px-4 py-2.5 rounded-xl bg-[#064e3b] hover:bg-[#047857] text-white text-xs font-extrabold">Open analytics</a>' +
      '<a href="/api/admin/export.csv" class="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-extrabold">Download all shipments (CSV)</a>' +
      '<a href="/api/admin/export-fighters.csv" class="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-extrabold">Kitchens (CSV)</a>' +
      '<a href="/api/admin/export-leaders.csv" class="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-extrabold">Partners (CSV)</a></div>' +
      '<div id="sgPartnerRows" class="text-xs text-stone-500">Loading…</div>';
    root.appendChild(wrap);
    SG.api.get('/admin/partners').then(function (d) {
      var rows = (d.partners || []).map(function (p) {
        return '<div class="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-stone-100 last:border-0">' +
          '<div class="min-w-0"><div class="text-xs font-bold text-stone-900">' + esc(p.name) + ' <span class="font-mono text-[10px] text-stone-500">#' + esc(p.code) + '</span></div>' +
          '<div class="text-[11px] text-stone-500">' + esc(p.org || '') + ' · ' + esc(p.kindLabel || p.specialtyLabel || '') + '</div></div>' +
          '<div class="flex flex-wrap items-center justify-end gap-2 text-[11px]">' +
            '<span title="Answered within">⏱ ' + (p.avgResponseMin ? p.avgResponseMin + ' min' : '—') + '</span>' +
            '<span title="Answer rate">' + (p.answerRate === null ? '—' : p.answerRate + '% answered') + '</span>' +
            '<span>' + p.declined + ' declined</span>' +
            '<span class="font-mono font-bold text-emerald-900">' + p.kg + ' kg</span>' +
            (p.waiting ? '<span title="Offers waiting for an answer" class="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-extrabold">' + p.waiting + ' waiting</span>' : '') +
            (p.silentDays !== null && p.silentDays !== undefined && p.silentDays >= 7 ? '<span title="No answer for a while" class="px-2 py-0.5 rounded-md bg-red-100 text-red-800 text-[10px] font-extrabold">silent ' + p.silentDays + 'd</span>' : '') +
            '<button type="button" onclick="sgCopyCode(\'' + esc(p.code) + '\')" title="Copy the partner code to send it to them" class="px-2.5 py-1 rounded-lg bg-[#064e3b] hover:bg-[#047857] text-white text-[10px] font-extrabold cursor-pointer">Copy code</button>' +
            '<button type="button" onclick="sgTogglePartner(\'' + esc(p.code) + '\')" class="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-[10px] font-extrabold cursor-pointer">' + (p.status === 'approved' ? 'Suspend' : 'Reactivate') + '</button>' +
          '</div></div>';
      }).join('');
      var host = document.getElementById('sgPartnerRows');
      if (host) host.innerHTML = rows || 'No partners yet.';
    }).catch(function (e) {
      var host = document.getElementById('sgPartnerRows');
      if (host) host.textContent = e.message;
    });
  }

  /* ---------- 6.55) كود الأدمن الحقيقي في العنوان + تأكيد قبل مسح كل الداتا ---------- */
  function fixAdminCode() {
    var code = state.activeLeaderCode;
    if (!code) return;
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    var n;
    while ((n = walker.nextNode())) {
      if (n.nodeValue && n.nodeValue.indexOf('#10001') !== -1) {
        n.nodeValue = n.nodeValue.replace(/#10001/g, '#' + code);
      }
    }
  }

  // التصفير بقى بيسأل على باسورد الأدمن في bridge — مش محتاجين تأكيد تاني فوقه
  // (الرسالة القديمة كانت بتقول "هيحمّل بيانات تجريبية" وده مش صحيح بعد التغيير)

  /* ---------- 6.6) حالة النظام الفاضي: مفيش مطابخ ولا شركاء ---------- */
  function emptyState() {
    var root = document.getElementById('mainWorkspace');
    if (!root) return;
    var counts = state.sgCounts || { kitchens: 1, partners: 1 };
    var noKitchens = !counts.kitchens;
    var noPartners = !counts.partners;
    // كارت المطبخ المؤقت بيتشال خالص، وكل ذكر لكود 00000 بيتنضف
    if (noKitchens) {
      Array.prototype.forEach.call(root.querySelectorAll('div'), function (el) {
        if (el.className && String(el.className).indexOf('rounded-2xl') !== -1 && /^NEW?\s*No kitchen yet|No kitchen yet/.test(el.textContent.trim()) && el.textContent.indexOf('Donate') !== -1) el.remove();
      });
      var w0 = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      var n0;
      while ((n0 = w0.nextNode())) {
        if (n0.nodeValue && n0.nodeValue.indexOf('#00000') !== -1) {
          n0.nodeValue = n0.nodeValue.replace(/\s*\(#00000\)/g, '').replace(/#00000/g, '');
        }
      }
    }
    // عدّاد "الكل (١)" كان بيعد كارت المطبخ المؤقت، فبيقول مطبخ واحد والمطبخ مفيش
    var realKitchens = (state.fighters || []).filter(function (f) { return f && !f.isPlaceholder; }).length;
    Array.prototype.forEach.call(root.querySelectorAll('button'), function (b) {
      if (!/fighterFilter='all'/.test(String(b.getAttribute('onclick') || ''))) return;
      var t = String(b.textContent || '');
      if (!/\(\d+\)/.test(t)) return;
      var fixed = t.replace(/\(\d+\)/, '(' + realKitchens + ')');
      if (fixed !== t) b.textContent = fixed;
    });
    // أكواد "Quick codes" الجاهزة في التصميم بتاعت الداتا التجريبية — بتتشال لو مفيش أكواد حقيقية
    var realLeaderCodes = (state.leaders || []).filter(function (l) { return !l.isMaster && /^\d{5}$/.test(String(l.code || '')); });
    // "Quick codes" في التصميم أرقام تجريبية ثابتة — بنستبدلها بأكواد الجمعيات الحقيقية
    // (بنغيّر الأزرار بس، مش محتوى الكارت كله)
    var quickCandidates = Array.prototype.filter.call(root.querySelectorAll('div'), function (el) {
      var t = el.textContent || '';
      return (t.indexOf('Quick codes:') !== -1 || t.indexOf('أكواد سريعة') !== -1) && el.querySelectorAll('button').length > 0;
    });
    var quickBlock = quickCandidates.filter(function (el) {
      return !quickCandidates.some(function (other) { return other !== el && el.contains(other); });
    })[0];
    if (quickBlock && !quickBlock.getAttribute('data-sg-quick')) {
      quickBlock.setAttribute('data-sg-quick', '1');
      var qButtons = Array.prototype.slice.call(quickBlock.querySelectorAll('button'));
      if (!realLeaderCodes.length) {
        quickBlock.style.display = 'none';
      } else {
        qButtons.forEach(function (btn, i) {
          var l = realLeaderCodes[i];
          if (!l) { btn.remove(); return; }
          var nm = (typeof window.SG_T === 'function') ? window.SG_T(l.kind === 'collector' ? 'Collector' : 'Charity') : (l.kind === 'collector' ? 'Collector' : 'Charity');
          btn.textContent = l.code + ' (' + nm + ')';
          btn.setAttribute('onclick', "fillDemoLeader('" + l.code + "')");
        });
      }
    }
    if (!realLeaderCodes.length) {
      // مفيش شركاء لسه: نشيل الأكواد التجريبية من الحقول والـ placeholders
      Array.prototype.forEach.call(root.querySelectorAll('input'), function (inp) {
        if (/^\s*\d[\d\s]*$/.test(inp.value || '') && String(inp.value).replace(/\s/g, '').length === 5) inp.value = '';
        if (/^\s*\d[\d\s]*$/.test(inp.placeholder || '') && String(inp.placeholder).replace(/\s/g, '').length === 5) inp.placeholder = '•••••';
      });
    }
    if (noKitchens && state.mode === 'fighter' && !document.getElementById('sgNoKitchens')) {
      var box = document.createElement('div');
      box.id = 'sgNoKitchens';
      box.className = 'bg-white p-5 rounded-2xl border-2 border-dashed border-[#064e3b] space-y-2';
      box.innerHTML = '<h3 class="text-sm font-extrabold text-stone-900">No kitchens yet</h3>' +
        '<p class="text-[11px] text-stone-500">This is a fresh system. A kitchen registers once and gets its own 5-digit code — after that it can send food in three taps.</p>' +
        '<button type="button" id="sgNewKitchenBtn" class="px-4 py-2.5 rounded-xl bg-[#d97706] hover:bg-[#b45309] text-white text-xs font-extrabold cursor-pointer">Register the first kitchen</button>';
      var donate = root.querySelector('form[onsubmit*="sendDonation"]');
      var anchorEl = donate ? (donate.closest('div.bg-white') || donate) : null;
      if (anchorEl && anchorEl.parentElement) anchorEl.parentElement.insertBefore(box, anchorEl);
      else root.insertBefore(box, root.firstChild);
      var btn = document.getElementById('sgNewKitchenBtn');
      if (btn) btn.onclick = function () { state.fighterSubView = 'kitchens'; renderApp(); };
    }
    if (state.mode === 'admin' && noKitchens) {
      // سطر المطبخ المؤقت في قايمة الأدمن بيتشال
      Array.prototype.forEach.call(root.querySelectorAll('div'), function (el) {
        if (/^No kitchen yet/.test(el.textContent.trim()) && el.children.length <= 3 && String(el.className || '').indexOf('rounded-xl') !== -1) el.remove();
      });
      // العدّاد بيعد الكارت المؤقت، فبنصحّحه لصفر
      var walker2 = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      var t;
      while ((t = walker2.nextNode())) {
        if (t.nodeValue && /Registered Fighters \(\d+\)/.test(t.nodeValue)) t.nodeValue = t.nodeValue.replace(/Registered Fighters \(\d+\)/, 'Registered Fighters (0)');
      }
    }
    if (noPartners && state.mode === 'admin' && !document.getElementById('sgNoPartners')) {
      var box2 = document.createElement('div');
      box2.id = 'sgNoPartners';
      box2.className = 'bg-white p-5 rounded-2xl border border-stone-200 space-y-1';
      box2.innerHTML = '<h3 class="text-sm font-extrabold text-stone-900">No partners yet</h3>' +
        '<p class="text-[11px] text-stone-500">Charities and collectors apply from the landing page; you approve them here and the system issues their code.</p>';
      root.appendChild(box2);
    }
  }

  /* ---------- 6.65) بوابة دخول المطبخ: من غير كود مفيش إرسال ---------- */
  function kitchenGate() {
    var root = document.getElementById('mainWorkspace');
    if (!root || document.getElementById('sgGate')) return;
    if (state.sessionRole === 'fighter') return;
    var wrap = document.createElement('div');
    wrap.id = 'sgGate';
    wrap.className = 'bg-white p-5 rounded-2xl border-2 border-[#064e3b] space-y-3';
    wrap.innerHTML = '<div><h3 class="text-sm font-extrabold text-stone-900">Sign in to send food</h3>' +
      '<p class="text-[11px] text-stone-500">Enter your kitchen\'s 5-digit code. First time here? Create your kitchen below and you get one.</p></div>' +
      '<form id="sgGateForm" class="flex flex-wrap gap-2">' +
        '<input name="code" inputmode="numeric" maxlength="5" required class="flex-1 min-w-[140px] px-3 py-2.5 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-sm font-mono tracking-widest" placeholder="' + ((typeof SG_LANG === 'function' && SG_LANG() === 'ar') ? 'كود من ٥ أرقام' : '5-digit code') + '" />' +
        '<button type="submit" class="px-4 py-2.5 rounded-xl bg-[#064e3b] hover:bg-[#047857] text-white text-xs font-extrabold cursor-pointer">Sign in</button>' +
      '</form>';
    // الزائر الغريب ميشوفش واجهة مطبخ أصلًا: البوابة لوحدها، وباقي الصفحة مخفي.
    var gateOnly = !state.sessionRole;
    if (gateOnly) {
      wrap.innerHTML += '<div class="text-[11px] text-stone-500">مطخب جديد؟ ' +
        '<button type="button" id="sgGateRegister" class="font-extrabold text-[#064e3b] underline cursor-pointer">سجّل مطبخك من هنا</button></div>';
      root.classList.add('sg-gate-only');
      root.insertBefore(wrap, root.firstChild);
    } else {
      var donateForm = root.querySelector('form[onsubmit*="sendDonation"]');
      var anchorEl = donateForm ? (donateForm.closest('div.bg-white') || donateForm) : null;
      if (anchorEl && anchorEl.parentElement) anchorEl.parentElement.insertBefore(wrap, anchorEl);
      else root.insertBefore(wrap, root.firstChild);
    }
    // كود ضاع؟ الطلب بيروح لصاحب المنصة، والرد بيرجع على واتساب
    var lostLink = document.createElement('div');
    lostLink.className = 'text-[11px] text-stone-500';
    lostLink.innerHTML = '<button type="button" id="sgLostCode" class="font-extrabold text-[#064e3b] underline cursor-pointer">' +
      ((typeof SG_LANG === 'function' && SG_LANG() === 'ar') ? 'فقدت كودك؟' : 'Lost your code?') + '</button>';
    wrap.appendChild(lostLink);
    var regBtn = document.getElementById('sgGateRegister');
    if (regBtn) {
      regBtn.onclick = function () {
        state.sgNeedsGate = false;
        state.fighterSubView = 'register';
        // البوابة نفسها لازم تتشال، وإلا بتفضل فوق والفورم بيتولد تحتها بعيد عن الشاشة
        var gEl = document.getElementById('sgGate');
        if (gEl && gEl.parentElement) gEl.parentElement.removeChild(gEl);
        var r2 = document.getElementById('mainWorkspace');
        if (r2) r2.classList.remove('sg-gate-only');
        renderApp();
        var kForm = document.querySelector('form[onsubmit*="createFighter"]');
        if (kForm) {
          kForm.scrollIntoView({ block: 'start' });
          var kFirst = kForm.querySelector('input, select, textarea');
          if (kFirst && kFirst.focus) { try { kFirst.focus({ preventScroll: true }); } catch (e) {} }
        }
      };
    }
    var lostBtn = document.getElementById('sgLostCode');
    if (lostBtn) {
      lostBtn.onclick = function () {
        var ar2 = (typeof SG_LANG === 'function' && SG_LANG() === 'ar');
        var box = document.createElement('form');
        box.id = 'sgLostForm';
        box.className = 'grid gap-2 pt-2';
        box.innerHTML =
          '<input name="name" required placeholder="' + (ar2 ? 'اسم المطبخ زي ما سجلته' : 'Kitchen name as registered') + '" class="w-full px-3 py-2 rounded-xl border border-stone-300 bg-[#fdfbf7] text-sm" />' +
          '<input name="phone" required inputmode="tel" placeholder="' + (ar2 ? 'رقم واتساب' : 'WhatsApp number') + '" class="w-full px-3 py-2 rounded-xl border border-stone-300 bg-[#fdfbf7] text-sm" />' +
          '<input name="note" placeholder="' + (ar2 ? 'أي تفاصيل تساعدنا (اختياري)' : 'Anything that helps (optional)') + '" class="w-full px-3 py-2 rounded-xl border border-stone-300 bg-[#fdfbf7] text-sm" />' +
          '<button type="submit" class="px-3 py-2.5 rounded-xl bg-[#064e3b] text-white text-xs font-extrabold cursor-pointer">' + (ar2 ? 'ابعت الطلب' : 'Send request') + '</button>' +
          '<div class="text-[11px] text-stone-500">' + (ar2 ? 'هنبعتلك الكود على واتساب على الرقم ده.' : 'We will send the code to this WhatsApp number.') + '</div>';
        wrap.appendChild(box);
        box.onsubmit = function (ev) {
          ev.preventDefault();
          fetch('/api/code-requests', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin',
            body: JSON.stringify({ kind: 'fighter', name: box.name.value.trim(), phone: box.phone.value.trim(), note: box.note.value.trim() }) })
            .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
            .then(function (r) {
              if (r.status === 201) {
                box.innerHTML = '<div class="text-[11px] font-bold text-emerald-800">' + (ar2
                  ? 'وصل الطلب. هنبعتلك الكود على واتساب في أقرب وقت.'
                  : 'Request received. We will send the code on WhatsApp.') + '</div>';
              } else {
                toast((r.body && r.body.error) || (ar2 ? 'مش عارف أبعت الطلب' : 'Could not send the request'));
              }
            })
            .catch(function () { toast(ar2 ? 'مش قادر أوصل للسيرفر' : 'Could not reach the server'); });
        };
        lostBtn.style.display = 'none';
      };
    }
    var form = document.getElementById('sgGateForm');
    form.onsubmit = function (e) {
      e.preventDefault();
      var code = (form.code.value || '').replace(/\D/g, '').slice(0, 5);
      if (code.length !== 5) return toast(TT('The code is 5 digits.', 'الكود ٥ أرقام.'));
      SG.api.post('/auth/fighter', { code: code }).then(function (payload) {
        SG.apply(payload);
        state.activeFighterCode = code;
        if (typeof syncLocationFromActiveFighter === 'function') syncLocationFromActiveFighter();
        renderApp();
        toast(TT('Signed in · #', 'دخلت · #') + code);
      }).catch(function (err) { toast(err.message); });
    };
    icons();
  }

  /* ---------- 6.68) سجل النشاط: مين عمل إيه وامتى ---------- */
  var AUDIT_LABELS = {
    'admin.login': 'signed in as admin',
    'admin.password_changed': 'changed the admin password',
    'admin.password_reset': 'reset the admin password (CLI)',
    'admin.created': 'created an admin account',
    'admin.bootstrapped': 'created the owner account',
    'fighter.created': 'registered a kitchen',
    'fighter.login': 'kitchen signed in',
    'leader.login': 'partner signed in',
    'leader.requested': 'applied as a partner',
    'leader.approved': 'approved a partner',
    'leader.rejected': 'rejected a partner application',
    'donation.created': 'sent a shipment',
    'donation.accepted': 'accepted a pickup',
    'donation.declined': 'declined a pickup',
    'donation.completed': 'confirmed a handover',
    'donation.expired': 'offer expired automatically',
    'donation.auto_created': 'standing pickup created a shipment',
    'partner.suspended': 'suspended a partner',
    'partner.reactivated': 'reactivated a partner',
    'admin.password_changed ': 'changed the admin password',
    'database.seeded': 'loaded demo data',
    'database.wiped': 'wiped the database'
  };

  function auditLine(e) {
    var label = AUDIT_LABELS[e.action] || e.action;
    var actor = String(e.actor || 'system');
    if (actor.indexOf('fighter:') === 0) actor = 'kitchen';
    else if (actor.indexOf('leader:') === 0) actor = 'partner';
    else if (actor.indexOf('admin:') === 0) actor = 'admin';
    else if (actor.indexOf('schedule:') === 0) actor = 'schedule';
    // أسماء الأدوار في سجل النشاط بالعربي، وإلا "seed" و"system" بيظهروا إنجليزي
    if (isAr()) {
      actor = { kitchen: 'مطبخ', partner: 'جمعية', admin: 'أدمن', schedule: 'الجدول',
        system: 'النظام', seed: 'بيانات تجريبية', owner: 'صاحب المنصة', public: 'زائر' }[actor] || actor;
    }
    return { actor: actor, label: label, when: e.created_at, entity: e.entity_id };
  }

  /* ---------- 6.6.6) النسخ الاحتياطي: تنزيل نسخة بره السيرفر ---------- */
  function addBackupPanel() {
    var root = document.getElementById('mainWorkspace');
    if (!root || document.getElementById('sgBackup')) return;
    var wrap = document.createElement('div');
    wrap.id = 'sgBackup';
    wrap.className = 'bg-white p-5 rounded-2xl border border-stone-200 space-y-3';
    wrap.innerHTML = '<div><h3 class="text-sm font-extrabold text-stone-900">Backup</h3>' +
      '<p class="text-[11px] text-stone-500">A copy is taken automatically every day on the server. Download the newest one and keep it on your phone or computer, so you are covered even if the account itself is lost.</p></div>' +
      '<div id="sgBackupInfo" class="text-xs text-stone-500">Loading…</div>' +
      '<a href="/api/admin/backup/download" class="inline-block px-4 py-2.5 rounded-xl bg-[#064e3b] hover:bg-[#047857] text-white text-xs font-extrabold">Download newest backup</a>';
    root.appendChild(wrap);
    SG.api.get('/status').then(function (d) {
      var b = (d.admin && d.admin.backups) || { count: 0, newest: null };
      var host = document.getElementById('sgBackupInfo');
      if (!host) return;
      if (!b.count) { host.textContent = 'No backup yet. The first one is made within a minute of the server starting.'; return; }
      var when = b.newest ? new Date(b.newest) : null;
      var age = when ? Math.round((Date.now() - when.getTime()) / 36e5) : null;
      host.innerHTML = '<div>' + b.count + ' backup' + (b.count > 1 ? 's' : '') + ' on the server' +
        (age != null ? ' · newest is ' + (age < 1 ? 'less than an hour' : age + ' hours') + ' old' : '') + '</div>';
    }).catch(function (e) {
      var host = document.getElementById('sgBackupInfo');
      if (host) host.textContent = e.message;
    });
  }

  function addActivityPanel() {
    var root = document.getElementById('mainWorkspace');
    if (!root || document.getElementById('sgActivity')) return;
    var wrap = document.createElement('div');
    wrap.id = 'sgActivity';
    wrap.className = 'bg-white p-5 rounded-2xl border border-stone-200 space-y-3';
    wrap.innerHTML = '<div><h3 class="text-sm font-extrabold text-stone-900">Activity log</h3>' +
      '<p class="text-[11px] text-stone-500">Everything that happened in the system, newest first. Sign-ins, shipments, approvals and security changes.</p></div>' +
      '<div id="sgActivityRows" class="text-xs text-stone-500">Loading…</div>';
    root.appendChild(wrap);
    SG.api.get('/admin/audit').then(function (d) {
      var rows = (d.entries || []).slice(0, 15).map(function (e) {
        var l = auditLine(e);
        var when = e.created_at ? new Date(e.created_at) : null;
        var stamp = when ? when.toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
        return '<div class="flex items-start justify-between gap-3 py-1.5 border-b border-stone-100 last:border-0">' +
          '<div class="min-w-0"><span class="font-bold text-stone-800">' + esc(l.actor) + '</span> ' + esc(l.label) +
          (l.entity ? ' <span class="font-mono text-[10px] text-stone-500">' + esc(l.entity) + '</span>' : '') + '</div>' +
          '<span class="shrink-0 text-[10px] text-stone-400">' + esc(stamp) + '</span></div>';
      }).join('');
      var host = document.getElementById('sgActivityRows');
      if (host) host.innerHTML = rows || 'Nothing yet. The first sign-in or shipment will show up here.';
    }).catch(function (e) {
      var host = document.getElementById('sgActivityRows');
      if (host) host.textContent = e.message;
    });
  }

  /* ---------- 6.6.5) شحنات مستنية أكتر من ٣ ساعات ---------- */
  function addStalePanel() {
    var root = document.getElementById('mainWorkspace');
    if (!root || document.getElementById('sgStale')) return;
    var now = Date.now();
    var stale = (state.donations || []).filter(function (d) {
      return d.status === 'Pending Pickup' && !d.expired && d.createdAtIso &&
        (now - new Date(d.createdAtIso).getTime()) >= 3 * 36e5;
    }).sort(function (a, b) { return new Date(a.createdAtIso) - new Date(b.createdAtIso); });
    var rows = stale.map(function (d) {
      var h = Math.round((now - new Date(d.createdAtIso).getTime()) / 36e5);
      return '<div class="flex items-center justify-between gap-3 py-2 border-b border-stone-100 last:border-0">' +
        '<div class="min-w-0"><div class="text-xs font-bold text-stone-900 truncate">' + esc(d.itemsDesc) +
        ' <span class="font-mono text-[10px] text-stone-500">(#' + esc(d.id) + ')</span></div>' +
        '<div class="text-[11px] text-stone-500">' + esc(d.fighterName) + ' → ' + esc(d.leaderName) + ' • ' + esc(d.createdAt) + '</div></div>' +
        '<span class="shrink-0 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-900">' + h + 'h</span></div>';
    }).join('');
    var wrap = document.createElement('div');
    wrap.id = 'sgStale';
    wrap.className = 'bg-white p-5 rounded-2xl border border-stone-200 space-y-3';
    wrap.innerHTML = '<div><h3 class="text-sm font-extrabold text-stone-900">Shipments waiting over 3 hours</h3>' +
      '<p class="text-[11px] text-stone-500">No partner has answered these yet. Call the partner or reassign before the food goes to waste.</p></div>' +
      (rows ? '<div>' + rows + '</div>' : '<div class="text-xs text-stone-500">Nothing waiting over 3 hours.</div>');
    root.appendChild(wrap);
  }

  /* ---------- 6.6.6) شركاء مش بيردّوا: مين سايب الطلبات مركونة ---------- */
  function addPartnerResponsePanel() {
    var root = document.getElementById('mainWorkspace');
    if (!root || document.getElementById('sgPartnerResponse')) return;
    var now = Date.now();
    var WEEK = 7 * 24 * 36e5;
    var by = {};
    (state.donations || []).forEach(function (d) {
      var key = d.leaderCode || d.leaderName || '-';
      var p = by[key];
      if (!p) {
        p = by[key] = { name: d.leaderName || '-', code: d.leaderCode || '', waiting: 0, oldestH: 0, declined: 0, accepted: 0, done: 0 };
      }
      var t = d.createdAtIso ? new Date(d.createdAtIso).getTime() : 0;
      if (d.status === 'Pending Pickup' && !d.expired) {
        p.waiting += 1;
        if (t) p.oldestH = Math.max(p.oldestH, Math.round((now - t) / 36e5));
      }
      if (t && now - t <= WEEK) {
        if (d.status === 'Declined') p.declined += 1;
        else if (d.status === 'Accepted') p.accepted += 1;
        else if (d.status === 'Completed') p.done += 1;
      }
    });
    var list = Object.keys(by).map(function (k) { return by[k]; })
      .filter(function (p) { return p.oldestH >= 1 || p.declined >= 2; })
      .sort(function (a, b) { return (b.oldestH - a.oldestH) || (b.declined - a.declined); });

    function chip(p) {
      if (p.oldestH >= 3) return '<span class="px-2 py-0.5 rounded-lg bg-red-50 border border-red-200 text-[10px] font-bold text-red-800">not answering</span>';
      if (p.declined >= 2 && p.declined > p.accepted + p.done) return '<span class="px-2 py-0.5 rounded-lg bg-red-50 border border-red-200 text-[10px] font-bold text-red-800">declining a lot</span>';
      return '<span class="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-900">slow to answer</span>';
    }

    var rows = list.map(function (p) {
      return '<div class="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-stone-100 last:border-0">' +
        '<div class="min-w-0">' +
          '<div class="text-xs font-bold text-stone-900 truncate">' + esc(p.name) +
          (p.code ? ' <span class="font-mono text-[10px] text-stone-500">#' + esc(p.code) + '</span>' : '') + '</div>' +
          '<div class="text-[11px] text-stone-500 flex flex-wrap items-center gap-x-2">' +
            '<span>Waiting now </span><b class="text-stone-700">' + p.waiting + '</b>' +
            '<span class="text-stone-300">•</span>' +
            '<span>Oldest wait </span><b class="text-stone-700">' + (p.oldestH ? p.oldestH + 'h' : '-') + '</b>' +
            '<span class="text-stone-300">•</span>' +
            '<span>Declined (7d) </span><b class="text-stone-700">' + p.declined + '</b>' +
            '<span class="text-stone-300">•</span>' +
            '<span>Accepted (7d) </span><b class="text-stone-700">' + (p.accepted + p.done) + '</b>' +
          '</div>' +
        '</div>' + chip(p) + '</div>';
    }).join('');

    var wrap = document.createElement('div');
    wrap.id = 'sgPartnerResponse';
    wrap.className = 'bg-white p-5 rounded-2xl border border-stone-200 space-y-3';
    wrap.innerHTML = '<div><h3 class="text-sm font-extrabold text-stone-900">Partners not answering</h3>' +
      '<p class="text-[11px] text-stone-500">Which partner is sitting on requests. Call them before the food expires, or suspend them from the partner list.</p></div>' +
      (rows ? '<div>' + rows + '</div>' : '<div class="text-xs text-stone-500">Every partner is answering on time.</div>');
    root.appendChild(wrap);
  }

  /* ---------- 6.7) أمان الحساب: تغيير كلمة السر وتسجيل الخروج من كل الأجهزة ---------- */
  function addSecurityPanel() {
    var root = document.getElementById('mainWorkspace');
    if (!root || document.getElementById('sgSecurity')) return;
    var warn = state.warnings && state.warnings.adminPasswordIsPlaceholder;
    var wrap = document.createElement('div');
    wrap.id = 'sgSecurity';
    wrap.className = 'bg-white p-5 rounded-2xl border border-stone-200 space-y-3';
    wrap.innerHTML = '<div><h3 class="text-sm font-extrabold text-stone-900">Account security</h3>' +
      '<p class="text-[11px] text-stone-500">Change the Master Admin password and sign out every other device.</p></div>' +
      (warn ? '<div class="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900 font-bold">You are still using the placeholder password (CHANGE_ME). Set a real one before you go live.</div>' : '') +
      '<form id="sgPwForm" class="grid sm:grid-cols-3 gap-2">' +
        '<input name="current" type="password" required autocomplete="current-password" class="px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs" placeholder="Current password" />' +
        '<input name="next" type="password" required minlength="10" autocomplete="new-password" class="px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs" placeholder="New password (10+ chars)" />' +
        '<button type="submit" class="px-4 py-2.5 rounded-xl bg-[#064e3b] hover:bg-[#047857] text-white text-xs font-extrabold cursor-pointer">Change password</button>' +
      '</form>' +
      '<div class="flex flex-wrap items-center gap-2">' +
        '<button type="button" id="sgSignOutAll" class="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-extrabold cursor-pointer">Sign out everywhere</button>' +
        '<span class="text-[11px] text-stone-500">Every other device is signed out. This one stays in.</span>' +
      '</div>';
    root.appendChild(wrap);
    var form = document.getElementById('sgPwForm');
    if (form) {
      form.onsubmit = function (e) {
        e.preventDefault();
        var cur = form.current.value, nxt = form.next.value;
        if (nxt.length < 10) return toast(TT('Use at least 10 characters.', 'اكتب ١٠ حروف على الأقل.'));
        SG.api.post('/admin/password', { current: cur, next: nxt })
          .then(function () { form.reset(); toast(TT('Password changed. Other sessions signed out.', 'كلمة السر اتغيرت، وباقي الجلسات اتقفلت.')); })
          .catch(function (err) { toast(err.message); });
      };
    }
    var all = document.getElementById('sgSignOutAll');
    if (all) all.onclick = function () {
      SG.api.post('/auth/logout-all', {}).then(function () { toast(TT('Signed out everywhere else.', 'قفلت الجلسات التانية.')); })
        .catch(function (err) { toast(err.message); });
    };
    icons();
  }

  /* ---------- 7) إقرار السلامة الغذائية في فورم التبرع ---------- */
  function addSafetyBox() {
    var root = document.getElementById('mainWorkspace');
    if (!root || document.getElementById('sgSafety')) return;
    var form = root.querySelector('form[onsubmit*="sendDonation"]');
    if (!form) return;
    var box = document.createElement('label');
    box.id = 'sgSafety';
    box.className = 'flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 cursor-pointer';
    box.innerHTML = '<input type="checkbox" id="sgSafetyBox" ' + (state.safetyOk ? 'checked' : '') +
      ' onchange="state.safetyOk=this.checked" class="mt-0.5 w-4 h-4 accent-[#064e3b]" />' +
      '<span class="text-[11px] leading-relaxed text-stone-700"><strong class="text-stone-900">Food-safety declaration.</strong> ' +
      'Fresh surplus was kept at safe temperature, untouched by guests, and packed in sealed food-grade containers. ' +
      'Scraps are free of glass, plastic and chemicals.</span>';
    var submit = form.querySelector('button[type="submit"]');
    if (submit) form.insertBefore(box, submit); else form.appendChild(box);
  }

  /* ---------- 7.5) الجدول الدائم للمطبخ ---------- */
  var DAY_LABEL = { daily: 'Every day', weekdays: 'Sun–Thu', weekends: 'Fri–Sat' };
  function hourLabel(h) {
    var ap = h >= 12 ? 'PM' : 'AM', hh = h % 12 || 12;
    return hh + ':00 ' + ap;
  }

  function addStandingCard() {
    var root = document.getElementById('mainWorkspace');
    if (!root || document.getElementById('sgStanding')) return;
    var host = root.querySelector('.space-y-6') || root;
    var list = (state.schedules || []).map(function (s) {
      return '<div class="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-stone-100 last:border-0">' +
        '<div class="min-w-0"><div class="text-xs font-bold text-stone-900 truncate">' + esc(s.itemsDesc) + ' · ' + s.weightKg + ' kg</div>' +
        '<div class="text-[11px] text-stone-500">' + DAY_LABEL[s.days] + ' at ' + hourLabel(s.atHour) + ' → #' + esc(s.leaderCode) + ' ' + esc(s.leaderName) +
        (s.active ? '' : ' · <span class="text-amber-700 font-bold">paused</span>') + '</div></div>' +
        '<div class="flex items-center gap-2">' +
          '<button type="button" onclick="sgToggleSchedule(\'' + esc(s.id) + '\')" class="px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-[11px] font-extrabold cursor-pointer">' + (s.active ? 'Pause' : 'Resume') + '</button>' +
          '<button type="button" onclick="sgDeleteSchedule(\'' + esc(s.id) + '\')" class="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-extrabold cursor-pointer border border-red-200">Delete</button>' +
        '</div></div>';
    }).join('');

    var hours = '';
    for (var h = 0; h < 24; h++) hours += '<option value="' + h + '"' + (h === 22 ? ' selected' : '') + '>' + hourLabel(h) + '</option>';

    var card = document.createElement('div');
    card.id = 'sgStanding';
    card.className = 'bg-white p-5 rounded-2xl border border-stone-200 space-y-4';
    card.innerHTML =
      '<div><h3 class="text-sm font-extrabold text-stone-900">Standing pickup</h3>' +
      '<p class="text-[11px] text-stone-500">Same surplus every day? Set it once and SufraGreen creates the shipment for you at that hour, so your team never has to remember.</p></div>' +
      ((state.schedules || []).length ? '<div class="space-y-1">' + list + '</div>' : '') +
      '<form onsubmit="sgSaveSchedule(event)" class="grid sm:grid-cols-6 gap-2 items-end pt-2 border-t border-stone-100">' +
        '<div class="sm:col-span-2"><label class="text-[10px] font-bold uppercase tracking-wider text-stone-500">What you usually have</label>' +
        '<input name="itemsDesc" required class="w-full px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs" placeholder="End-of-day bread trays" /></div>' +
        '<div><label class="text-[10px] font-bold uppercase tracking-wider text-stone-500">Kg</label>' +
        '<input name="weightKg" type="number" min="1" step="1" value="15" required class="w-full px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs" /></div>' +
        '<div><label class="text-[10px] font-bold uppercase tracking-wider text-stone-500">Stream</label>' +
        '<select name="stream" class="w-full px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs"><option value="fresh">Fresh</option><option value="spoiled">Scraps</option></select></div>' +
        '<div><label class="text-[10px] font-bold uppercase tracking-wider text-stone-500">Hour</label>' +
        '<select name="atHour" class="w-full px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs">' + hours + '</select></div>' +
        '<div><label class="text-[10px] font-bold uppercase tracking-wider text-stone-500">Days</label>' +
        '<select name="days" class="w-full px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs"><option value="daily">Every day</option><option value="weekdays">Sun–Thu</option><option value="weekends">Fri–Sat</option></select></div>' +
        '<div class="sm:col-span-2"><label class="text-[10px] font-bold uppercase tracking-wider text-stone-500">Partner code</label>' +
        '<input name="leaderCode" required value="' + esc((state.verifiedLeader && state.verifiedLeader.code) || '20455') + '" class="w-full px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs font-mono" /></div>' +
        '<button type="submit" class="sm:col-span-4 px-4 py-2.5 rounded-xl bg-[#d97706] hover:bg-[#b45309] text-white text-xs font-extrabold cursor-pointer">Save standing pickup</button>' +
      '</form>';
    host.appendChild(card);
    icons();
  }

  window.sgSaveSchedule = function (e) {
    if (e) e.preventDefault();
    var f = e.target;
    SG.api.post('/schedules', {
      itemsDesc: f.itemsDesc.value.trim(), weightKg: Number(f.weightKg.value), stream: f.stream.value,
      atHour: Number(f.atHour.value), days: f.days.value, leaderCode: f.leaderCode.value.trim()
    }).then(function (p) { state.schedules = p.schedules; renderWorkspace(); toast(TT('Standing pickup saved.', 'الاستلام الثابت اتحفظ.')); })
      .catch(function (err) { toast(err.message); });
  };
  window.sgToggleSchedule = function (id) {
    SG.api.post('/schedules/' + encodeURIComponent(id) + '/toggle').then(function (p) { state.schedules = p.schedules; renderWorkspace(); })
      .catch(function (err) { toast(err.message); });
  };
  window.sgDeleteSchedule = function (id) {
    if (typeof window.confirm === 'function' && !window.confirm('Remove this standing pickup? The daily automatic shipment stops.')) return;
    fetch('/api/schedules/' + encodeURIComponent(id), { method: 'DELETE', credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (p) { state.schedules = p.schedules || []; renderWorkspace(); toast(TT('Standing pickup removed.', 'الاستلام الثابت اتشال.')); })
      .catch(function (err) { toast(err.message); });
  };

  /* ---------- 7.6) صلاحية الأكل + مسببات الحساسية في فورم التبرع ---------- */
  function useByDate() {
    return new Date(Date.now() + Number(state.sgUseByHours || 12) * 36e5);
  }
  function useByText() {
    var d = useByDate();
    var h = d.getHours(), ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    var sameDay = d.toDateString() === new Date().toDateString();
    return (sameDay ? 'Today' : 'Tomorrow') + ' • ' + h + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + ap;
  }

  function chip(active, label, handler, tone) {
    var on = active
      ? (tone === 'green' ? 'bg-[#064e3b] text-white border-[#064e3b]' : 'bg-[#d97706] text-white border-[#d97706]')
      : 'bg-white text-stone-700 border-stone-300';
    return '<button type="button" onclick="' + handler + '" class="px-2.5 py-1 rounded-lg border text-[11px] font-extrabold cursor-pointer ' + on + '">' + esc(label) + '</button>';
  }

  function addShelfLifeBox() {
    var root = document.getElementById('mainWorkspace');
    if (!root || document.getElementById('sgShelf')) return;
    var form = root.querySelector('form[onsubmit*="sendDonation"]');
    if (!form) return;
    var hours = USE_BY_CHOICES.map(function (h) {
      return chip(state.sgUseByHours === h, h + 'h', 'sgSetUseBy(' + h + ')', 'amber');
    }).join('');
    var allergens = ALLERGEN_OPTS.map(function (a) {
      return chip((state.sgAllergens || []).indexOf(a[0]) >= 0, a[1], 'sgToggleAllergen(\'' + a[0] + '\')', 'amber');
    }).join('');
    var dietary = DIET_OPTS.map(function (a) {
      return chip((state.sgDietary || []).indexOf(a[0]) >= 0, a[1], 'sgToggleDietary(\'' + a[0] + '\')', 'green');
    }).join('');
    var capNote = '';
    if (state.verifiedLeader && state.leaderCapacity && state.leaderCapacity.capacityKgDay > 0) {
      capNote = isAr()
        ? state.verifiedLeader.name + ' لسه يقدر يستلم ' + num(state.leaderCapacity.remainingToday) +
          ' كجم النهاردة (' + num(state.leaderCapacity.committedToday) + ' من ' + num(state.leaderCapacity.capacityKgDay) + ' كجم محجوزين)' +
          (state.leaderCapacity.note ? ' · ' + state.leaderCapacity.note : '')
        : state.verifiedLeader.name + ' can still take ' + num(state.leaderCapacity.remainingToday) +
          ' kg today (' + num(state.leaderCapacity.committedToday) + ' of ' + num(state.leaderCapacity.capacityKgDay) + ' kg committed)' +
          (state.leaderCapacity.note ? ' · ' + state.leaderCapacity.note : '');
    }

    var box = document.createElement('div');
    box.id = 'sgShelf';
    box.className = 'p-3.5 rounded-2xl bg-[#fdfbf7] border border-stone-300 space-y-3';
    box.innerHTML =
      '<div class="flex flex-wrap items-center justify-between gap-2">' +
        '<span class="text-xs font-extrabold text-stone-900 flex items-center gap-1.5">' +
          '<i data-lucide="clock" class="w-4 h-4 text-[#d97706]"></i><span>Safe to eat until</span></span>' +
        '<span class="text-[11px] font-bold text-emerald-900">' + esc(useByText()) + '</span>' +
      '</div>' +
      '<div class="flex flex-wrap items-center gap-1.5">' + hours +
        '<span class="text-[10px] text-stone-500 ml-1">from now</span></div>' +
      '<div><div class="text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1.5">Allergens in this food</div>' +
        '<div class="flex flex-wrap gap-1.5">' + allergens + '</div></div>' +
      '<div><div class="text-[10px] font-bold uppercase tracking-wider text-stone-500 mb-1.5">Suitable for</div>' +
        '<div class="flex flex-wrap gap-1.5">' + dietary + '</div></div>' +
      (capNote ? '<div class="flex items-start gap-1.5 text-[11px] text-stone-600"><i data-lucide="package-check" class="w-3.5 h-3.5 text-[#064e3b] mt-0.5"></i><span>' + esc(capNote) + '</span></div>' : '') +
      '<p class="text-[10px] leading-relaxed text-stone-500">Partners see these before they accept. If nobody answers before the use-by time, the offer closes itself so no old food stays in circulation.</p>';

    var submit = form.querySelector('button[type="submit"]');
    if (submit) form.insertBefore(box, submit); else form.appendChild(box);
    icons();
  }

  window.sgSetUseBy = function (h) { state.sgUseByHours = h; renderWorkspace(); };
  window.sgToggleAllergen = function (a) {
    var list = state.sgAllergens || [];
    var i = list.indexOf(a);
    if (i >= 0) list.splice(i, 1); else list.push(a);
    state.sgAllergens = list;
    renderWorkspace();
  };
  window.sgToggleDietary = function (a) {
    var list = state.sgDietary || [];
    var i = list.indexOf(a);
    if (i >= 0) list.splice(i, 1); else list.push(a);
    state.sgDietary = list;
    renderWorkspace();
  };

  function shelfBadge(d) {
    if (!d.useBy) return '';
    var h = d.hoursLeft;
    if (d.expired || (h != null && h <= 0)) {
      return '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-50 border border-red-200 text-[10px] font-bold text-red-700">⌛ Use-by passed</span>';
    }
    var urgent = h != null && h <= 2;
    var label = h == null ? 'Use by ' + (d.useByLabel || '') : (h >= 1 ? 'Use by in ' + Math.round(h) + 'h' : 'Use by in ' + Math.round(h * 60) + ' min');
    return '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg ' +
      (urgent ? 'bg-red-50 border border-red-200 text-red-700' : 'bg-amber-50 border border-amber-200 text-amber-900') +
      ' text-[10px] font-bold">⌛ ' + esc(label) + '</span>';
  }

  function tagBadges(d) {
    var out = [];
    (d.allergens || []).forEach(function (a) {
      out.push('<span class="px-2 py-0.5 rounded-lg bg-stone-100 border border-stone-200 text-[10px] font-bold text-stone-700">⚠ ' + esc(a) + '</span>');
    });
    (d.dietary || []).forEach(function (a) {
      out.push('<span class="px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-900">' + esc(a) + '</span>');
    });
    if (!out.length) return '<span class="px-2 py-0.5 rounded-lg bg-stone-100 border border-stone-200 text-[10px] font-bold text-stone-500">no allergens declared</span>';
    return out.join('');
  }

  /* ---------- 10) شات الشحنة بين المطبخ والجمعية ---------- */
  var threadId = null;
  var QUICK = {
    fighter: ['Food is packed and ready.', 'Gate code is 4412, ask for the chef.', 'Please come to the loading dock.'],
    leader: ['On my way.', 'Running about 10 minutes late.', 'Can we pick it up earlier?']
  };

  function threadModal() {
    var m = document.getElementById('sgThread');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'sgThread';
    m.className = 'hidden fixed inset-0 z-[80] items-center justify-center p-4 bg-stone-950/65 backdrop-blur-xs';
    m.innerHTML = '<div class="relative w-full max-w-md bg-white rounded-3xl border border-stone-200 shadow-2xl overflow-hidden">' +
      '<div class="px-5 py-4 bg-[#064e3b] text-white flex items-start justify-between gap-3">' +
        '<div class="min-w-0"><div id="sgThreadMeta" class="text-[11px] font-bold uppercase opacity-90"></div>' +
        '<h3 class="text-base font-extrabold">Messages</h3>' +
        '<p id="sgThreadWho" class="text-[11px] opacity-85 truncate"></p></div>' +
        '<button type="button" onclick="sgCloseThread()" class="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>' +
      '</div>' +
      '<div id="sgThreadList" class="p-4 space-y-2 max-h-[45vh] overflow-y-auto custom-scroll bg-[#fdfbf7] text-xs text-stone-500">Loading…</div>' +
      '<div class="p-3 border-t border-stone-200 space-y-2">' +
        '<div id="sgThreadQuick" class="flex flex-wrap gap-1.5"></div>' +
        '<div class="flex items-center gap-2">' +
          '<input id="sgThreadInput" placeholder="Type a message…" class="flex-1 px-3 py-2 rounded-xl border-2 border-stone-200 bg-white text-xs" onkeydown="if(event.key===&quot;Enter&quot;){event.preventDefault();sgSendMessage();}" />' +
          '<button type="button" onclick="sgSendMessage()" class="px-4 py-2.5 rounded-xl bg-[#d97706] hover:bg-[#ea580c] text-white text-xs font-extrabold cursor-pointer">Send</button>' +
        '</div></div></div>';
    document.body.appendChild(m);
    return m;
  }

  function renderThread(data) {
    var list = document.getElementById('sgThreadList');
    if (!list) return;
    var d = (state.donations || []).find(function (x) { return x.id === threadId; });
    if (d) {
      var meta = document.getElementById('sgThreadMeta');
      var who = document.getElementById('sgThreadWho');
      if (meta) meta.textContent = 'Shipment #' + d.id + ' · ' + d.weightKg + ' kg · ' + (d.status || '');
      if (who) who.textContent = d.fighterName + ' ↔ ' + d.leaderName;
    }
    var items = (data.messages || []).map(function (m) {
      return '<div class="flex ' + (m.mine ? 'justify-end' : 'justify-start') + '">' +
        '<div class="max-w-[85%] rounded-2xl px-3 py-2 ' + (m.mine ? 'bg-[#064e3b] text-white' : 'bg-white border border-stone-200 text-stone-800') + '">' +
        '<div class="text-[10px] font-bold ' + (m.mine ? 'text-white/70' : 'text-stone-500') + '">' + esc(m.authorName) + ' · ' + esc(m.createdAt) + '</div>' +
        '<div class="text-xs mt-0.5 break-words">' + esc(m.body) + '</div></div></div>';
    }).join('');
    list.innerHTML = items || '<div class="text-center py-6 text-stone-500">No messages yet. Say when you are coming, or share the gate code.</div>';
    list.scrollTop = list.scrollHeight;
  }

  window.sgOpenThread = function (id) {
    threadId = id;
    var m = threadModal();
    m.classList.remove('hidden');
    m.classList.add('flex');
    var role = state.mode === 'leader' ? 'leader' : 'fighter';
    var q = document.getElementById('sgThreadQuick');
    if (q) q.innerHTML = (QUICK[role] || QUICK.fighter).map(function (t) {
      return '<button type="button" onclick="sgQuickMessage(this)" class="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 border border-stone-200 text-[11px] font-bold text-stone-700 cursor-pointer">' + esc(t) + '</button>';
    }).join('');
    SG.api.get('/donations/' + encodeURIComponent(id) + '/messages')
      .then(renderThread).catch(function (e) { toast(e.message); });
    icons();
    setTimeout(function () { var i = document.getElementById('sgThreadInput'); if (i) i.focus(); }, 80);
  };

  window.sgCloseThread = function () {
    var m = document.getElementById('sgThread');
    if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
  };

  window.sgQuickMessage = function (btn) {
    var i = document.getElementById('sgThreadInput');
    if (!i || !btn) return;
    i.value = btn.textContent;
    sgSendMessage();
  };

  window.sgSendMessage = function () {
    var i = document.getElementById('sgThreadInput');
    if (!i || !threadId) return;
    var text = i.value.trim();
    if (!text) return;
    i.value = '';
    SG.api.post('/donations/' + encodeURIComponent(threadId) + '/messages', { body: text })
      .then(renderThread)
      .catch(function (e) { toast(e.message); i.value = text; });
  };

  // زرار "رسالة" جنب زرار الـ QR في كل شحنة (عند المطبخ والجمعية)
  function injectThreadButtons(root) {
    if (!root) return;
    var btns = root.querySelectorAll('button[onclick*="openHandoverModal("]');
    for (var k = 0; k < btns.length; k++) {
      var btn = btns[k];
      if (btn.getAttribute('data-sg-msg')) continue;
      var m = String(btn.getAttribute('onclick') || '').match(/openHandoverModal\('([^']+)'\)/);
      if (!m) continue;
      btn.setAttribute('data-sg-msg', '1');
      var b = document.createElement('button');
      b.type = 'button';
      b.title = 'Message the other side';
      b.className = 'px-2.5 py-1.5 rounded-lg bg-white border border-stone-300 text-xs font-bold cursor-pointer';
      b.textContent = 'Msg';
      b.onclick = (function (id) { return function (ev) { ev.stopPropagation(); sgOpenThread(id); }; })(m[1]);
      btn.parentNode.insertBefore(b, btn);
    }
  }

  var _openHandover = window.openHandoverModal;
  window.openHandoverModal = function (id) {
    var out = _openHandover.apply(this, arguments);
    var c = document.getElementById('handoverModalContent');
    if (c && !c.querySelector('[data-sg-thread]')) {
      var wrap = document.createElement('div');
      wrap.setAttribute('data-sg-thread', '1');
      wrap.className = 'px-5 pb-5';
      wrap.innerHTML = '<button type="button" onclick="sgOpenThread(\'' + esc(id) + '\')" class="w-full py-2.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-100 text-stone-800 font-extrabold text-xs cursor-pointer">Message the other side</button>';
      c.appendChild(wrap);
    }
    return out;
  };

  /* ---------- 11) سعة الشريك اليومية ---------- */
  function capacityCard() {
    var c = state.capacity;
    if (!c) return '';
    var cap = Number(c.capacityKgDay || 0);
    var committed = Number(c.committedToday || 0);
    var pct = cap > 0 ? Math.min(100, Math.round((committed / cap) * 100)) : 0;
    var right = cap > 0
      ? '<div class="text-lg font-black text-[#064e3b]">' + num(Math.max(0, cap - committed)) + ' kg left today</div>' +
        '<div class="text-[11px] text-stone-500">' + num(committed) + ' of ' + num(cap) + ' kg committed</div>'
      : '<div class="text-lg font-black text-stone-500">No daily limit</div><div class="text-[11px] text-stone-500">Set a limit and kitchens will see it</div>';
    return '<div class="bg-white p-5 rounded-2xl border border-stone-200 space-y-3">' +
      '<div class="flex flex-wrap items-center justify-between gap-3">' +
        '<div><h3 class="text-sm font-extrabold text-stone-900">Daily capacity</h3>' +
        '<p class="text-[11px] text-stone-500 max-w-md">How much you can take in one day. Kitchens see the remaining room before they send, and a shipment that would go over it is stopped before it reaches you.</p></div>' +
        '<div class="text-right">' + right + '</div>' +
      '</div>' +
      (cap > 0 ? '<div class="h-2 rounded-full bg-stone-100 overflow-hidden"><div class="h-full ' + (pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-[#d97706]' : 'bg-[#064e3b]') + '" style="width:' + pct + '%"></div></div>' : '') +
      '<form onsubmit="sgSaveCapacity(event)" class="grid sm:grid-cols-4 gap-2 items-end pt-2 border-t border-stone-100">' +
        '<div><label class="text-[10px] font-bold uppercase tracking-wider text-stone-500">Daily limit (kg, 0 = none)</label>' +
        '<input name="kg" type="number" min="0" step="1" value="' + cap + '" class="w-full px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs" /></div>' +
        '<div class="sm:col-span-2"><label class="text-[10px] font-bold uppercase tracking-wider text-stone-500">Note for kitchens</label>' +
        '<input name="note" value="' + esc(c.note || '') + '" placeholder="Cold storage 2 · van available 6–10 PM" class="w-full px-3 py-2 rounded-xl border-2 border-stone-200 bg-[#fdfbf7] text-xs" /></div>' +
        '<button type="submit" class="px-4 py-2.5 rounded-xl bg-[#064e3b] hover:bg-[#047857] text-white text-xs font-extrabold cursor-pointer">Save capacity</button>' +
      '</form></div>';
  }

  function runSheetCard() {
    var accepted = (state.donations || []).filter(function (d) { return d.status === 'Accepted'; }).length;
    return '<div class="bg-white p-5 rounded-2xl border border-stone-200 flex flex-wrap items-center justify-between gap-3">' +
      '<div><h3 class="text-sm font-extrabold text-stone-900">Driver run sheet</h3>' +
      '<p class="text-[11px] text-stone-500 max-w-lg">One printable page with every accepted pickup: address, window, use-by, PIN and a tick box per stop. Hand it to the driver instead of screenshots on WhatsApp.</p></div>' +
      '<a href="/api/leader/run-sheet" target="_blank" rel="noopener noreferrer" class="px-4 py-2.5 rounded-xl bg-[#d97706] hover:bg-[#ea580c] text-white text-xs font-extrabold">Print run sheet (' + accepted + ' stop' + (accepted === 1 ? '' : 's') + ')</a></div>';
  }

  window.sgSaveCapacity = function (e) {
    if (e) e.preventDefault();
    var f = e.target;
    SG.api.post('/capacity', { kg: Number(f.kg.value), note: f.note.value.trim() })
      .then(function (p) { state.capacity = p.capacity; renderWorkspace(); toast(TT('Daily capacity saved.', 'سعة اليوم اتحفظت.')); })
      .catch(function (err) { toast(err.message); });
  };

  /* ---------- 12) ربط الرسم ---------- */
  // الأدوار على الشاشة: مطبخ بأنواعه (مطبخ/مخبز/فندق) والمستلم بأنواعه (جمعية/جامع).
  // صاحب المنصة بيدخل من الكارت التالت. التصميم الأصلي فيه أسماء تانية، فبنكتب
  // الأسماء هنا من غير ما نلمس index.html.
  function roleCards() {
    var ar = (typeof SG_LANG === 'function') && SG_LANG() === 'ar';
    function setCard(id, title, sub) {
      var card = document.getElementById(id);
      if (!card) return;
      var t = card.querySelector('.text-lg');
      var pEl = card.querySelector('p');
      if (t && title) t.textContent = title;
      if (pEl && sub) pEl.textContent = sub;
    }
    setCard('cardModeFighter', ar ? 'أنا مطبخ' : "I'm a Fighter",
      ar ? 'مطبخ · مخبز · فندق — افتح الوارد وابعت الفايض'
         : 'Kitchen · Bakery · Hotel — open the inbox and send the surplus');
    setCard('cardModeLeader', ar ? 'أنا أدمن' : "I'm an Admin",
      ar ? 'جمعية خيرية أو جامع — افتح الوارد، شوف المكان، واستلم'
         : 'Charity or collector — open the inbox, see the location, and collect');
    setCard('cardModeAdmin', ar ? 'دخول' : 'Sign in', '');
    // صاحب المنصة مش إعلان: الكارت بتاعه بيتشال من الصف خالص، والدخول بيبقى لينك
    // صغير في الشريط العلوي. الشاشة بتفضل شغالة زي ما هي بعد الدخول.
    var adminCard = document.getElementById('cardModeAdmin');
    if (adminCard) {
      adminCard.style.display = 'none';
      adminCard.setAttribute('aria-hidden', 'true');
      var cardGrid = adminCard.parentElement;
      if (cardGrid && cardGrid.className.indexOf('md:grid-cols-3') > -1) {
        cardGrid.className = cardGrid.className.replace('md:grid-cols-3', 'md:grid-cols-2');
      }
    }
    // نوع المستلم في فورم التقديم: جمعية (طازج) أو جامع (بواقي)
    var sel = document.querySelector('select[onchange*="appSpec"]');
    if (sel) {
      for (var i = 0; i < sel.options.length; i++) {
        var v = sel.options[i].value;
        if (v === 'charity') sel.options[i].textContent = ar ? 'جمعية خيرية (فايض طازج)' : 'Charity (fresh surplus)';
        else if (v === 'compost') sel.options[i].textContent = ar ? 'جامع (بواقي للكمبوست)' : 'Collector (scraps for compost)';
        else if (v === 'both') sel.options[i].textContent = ar ? 'الاتنين' : 'Both';
      }
    }
  }
  window.SG_ROLE_CARDS = roleCards;

  // بعد ما الجمعية تبعت الطلب: تقولها بالظبط هيحصل إيه بعد كده وإزاي هيوصلها الكود
  function applicationNotice() {
    var nodes = document.querySelectorAll('div.bg-emerald-50');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var t = el.textContent || '';
      if (!/Submitted|تم إرسال|اتقدم/.test(t)) continue;
      if (el.getAttribute('data-sg-notice') === '1') continue;
      var arN = (typeof SG_LANG === 'function' && SG_LANG() === 'ar');
      el.innerHTML = arN
        ? '<div class="font-bold">تم إرسال طلبك ✓</div><div class="mt-1 font-normal">صاحب المنصة بيراجع الطلبات. لو اتقبل، كود الدخول بيوصلك على واتساب على الرقم اللي كتبته، عادةً في خلال يوم. لو محصلش، ارجع للصفحة دي واضغط «فقدت كودك؟».</div>'
        : '<div class="font-bold">Application sent ✓</div><div class="mt-1 font-normal">The platform owner reviews applications. If yours is approved, the sign-in code comes to your WhatsApp number, usually within a day. If it does not arrive, come back to this page and use "Lost your code?".</div>';
      el.setAttribute('data-sg-notice', '1');
    }
  }

  // «فقدت كودك؟» جنب خانة كود الجمعية كمان
  function lostCodeBeside() {
    var input = document.querySelector('input[name="leaderCode"]');
    if (!input || document.getElementById('sgLostLeader')) return;
    var ar3 = (typeof SG_LANG === 'function' && SG_LANG() === 'ar');
    var wrap = document.createElement('div');
    wrap.id = 'sgLostLeader';
    wrap.className = 'text-[11px] text-stone-500 mt-1';
    wrap.innerHTML = '<button type="button" class="font-extrabold text-[#064e3b] underline cursor-pointer">' +
      (ar3 ? 'فقدت كودك؟' : 'Lost your code?') + '</button>';
    wrap.firstChild.onclick = function () {
      var phone = window.prompt(ar3 ? 'اكتب رقم الواتساب اللي نبعت عليه الكود' : 'WhatsApp number to send the code to');
      if (!phone) return;
      var name = window.prompt(ar3 ? 'اسم الجمعية أو الجامع زي ما سجلته' : 'Partner name as registered');
      if (!name) return;
      fetch('/api/code-requests', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ kind: 'leader', name: name, phone: phone }) })
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
        .then(function (r) {
          if (r.status === 201) toast(ar3 ? 'وصل الطلب، هنبعتلك الكود على واتساب' : 'Request received, the code comes on WhatsApp');
          else toast((r.body && r.body.error) || (ar3 ? 'مش عارف أبعت الطلب' : 'Could not send'));
        })
        .catch(function () { toast(ar3 ? 'مش قادر أوصل للسيرفر' : 'Could not reach the server'); });
    };
    input.parentElement.appendChild(wrap);
  }

  // طبقة الأكل المتساقط كانت حروف إيموجي، وبتطلع مربع فاضي على أي جهاز ملهوش
  // خط إيموجي. بنرسم ورقة خضراء للطازج ودائرة مشطوبة للبواقي بدالها.
  function shapeSvg(spoiled, size) {
    var s = Math.max(16, Math.round(size));
    if (spoiled) {
      // دائرة مشطوبة: البواقي اللي مش صالحة
      return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" aria-hidden="true">' +
        '<circle cx="12" cy="12" r="8.6" fill="rgba(252,211,77,.22)" stroke="#fcd34d" stroke-width="1.7"/>' +
        '<line x1="6.4" y1="17.6" x2="17.6" y2="6.4" stroke="#fcd34d" stroke-width="1.7" stroke-linecap="round"/></svg>';
    }
    // ورقة خضراء: الفايض الطازج
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M4.5 19.5C4.5 10.5 10.5 4.5 20 4.5c0 9.5-6 15.5-15.5 15.5z" fill="rgba(167,243,208,.18)" stroke="#a7f3d0" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M4.5 19.5C7.5 14 11.5 9.5 16.5 6.5" stroke="#a7f3d0" stroke-width="1.4" stroke-linecap="round"/></svg>';
  }

  function drawFallingShapes() {
    var layer = document.getElementById('fallingFoodLayer');
    if (!layer) return;
    var items = layer.children;
    for (var i = 0; i < items.length; i++) {
      var el = items[i];
      if (el.getAttribute('data-sg-shape') === '1') continue;
      var spoiled = (el.className || '').indexOf('spoiled-item') > -1;
      var size = parseFloat(el.style.fontSize) || 22;
      el.innerHTML = shapeSvg(spoiled, size);
      el.setAttribute('data-sg-shape', '1');
    }
  }
  window.SG_DRAW_FALLING = drawFallingShapes;

  var _initFallingFood = window.initFallingFoodLayer;
  if (typeof _initFallingFood === 'function') {
    window.initFallingFoodLayer = function () {
      var r = _initFallingFood.apply(this, arguments);
      drawFallingShapes();
      return r;
    };
  }
  // الطبقة بتترسم قبل ما الملف ده يتحمّل، فبنعيد الرسم فورًا وبعد كام لحظة،
  // وكل مرة الصفحة تعيد الرسم.
  drawFallingShapes();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', drawFallingShapes);
  }
  var _fallTicks = 0;
  var _fallTimer = setInterval(function () {
    drawFallingShapes();
    if (++_fallTicks > 12) clearInterval(_fallTimer);
  }, 400);

  var _renderApp = window.renderApp;
  window.renderApp = function () {
    var out = _renderApp.apply(this, arguments);
    drawFallingShapes();
    fixWording(document.body);
    bell();
    extraTabs();
    roleCards();
    return out;
  };

  /* ---------- 6.4) تابات إضافية في شريط التصميم ---------- */
  function addTab(anchorSel, label, subview, key, activeBg) {
    var root = document.getElementById('mainWorkspace');
    if (!root) return;
    var anchor = root.querySelector(anchorSel);
    if (!anchor) return;
    if (root.querySelector('button[data-sg-tab="' + subview + '"]')) return;
    if (root.querySelector('button[onclick*="' + key + '=\'' + subview + '\'"]')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-sg-tab', subview);
    btn.className = 'px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ' +
      (state[key] === subview ? activeBg + ' text-white' : 'bg-stone-100 text-stone-700');
    btn.textContent = label;
    btn.onclick = function () { state[key] = subview; renderWorkspace(); };
    anchor.parentNode.insertBefore(btn, anchor.nextSibling);
  }

  function extraTabs() {
    if (state.mode === 'fighter' || state.mode === 'home') {
      addTab('button[onclick*="fighterSubView=\'register\'"]', '3. My Impact', 'impact', 'fighterSubView', 'bg-[#d97706]');
    }
    if (state.mode === 'leader') {
      var pending = (state.donations || []).filter(function (d) { return d.status === 'Pending Pickup'; }).length;
      addTab('button[onclick*="leaderSubView=\'inbox\'"]', 'Pickup Requests' + (pending ? ' (' + pending + ')' : ''), 'requests', 'leaderSubView', 'bg-[#064e3b]');
    }
  }

  /* ---------- 6.5) جرس الإشعارات ---------- */
  function bell() {
    var bar = document.getElementById('topQuickBar');
    if (!bar) return;
    var old = document.getElementById('sgBell');
    if (old) old.remove();
    var n = state.notifications || { unread: 0, items: [] };
    var btn = document.createElement('button');
    btn.id = 'sgBell';
    btn.type = 'button';
    btn.className = 'relative px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-xs font-bold text-stone-600 cursor-pointer';
    btn.innerHTML = '<i data-lucide="bell" class="w-4 h-4"></i>' +
      (n.unread ? '<span class="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#d97706] text-white text-[10px] font-black flex items-center justify-center">' + n.unread + '</span>' : '');
    btn.onclick = function (e) { e.stopPropagation(); sgToggleNotifications(); };
    if (state.sessionRole && state.sessionRole !== 'fighter') {
      var out = document.createElement('button');
      out.type = 'button';
      out.title = 'Sign out';
      out.className = 'px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-stone-600 cursor-pointer';
      out.innerHTML = '<i data-lucide="log-out" class="w-4 h-4"></i>';
      out.onclick = function (e) {
        e.stopPropagation();
        SG.api.post('/auth/logout').then(function () { location.reload(); }).catch(function () { location.reload(); });
      };
      bar.appendChild(out);
    }
    if (!state.sessionRole) {
      var quiet = document.createElement('button');
      quiet.type = 'button';
      quiet.id = 'sgQuietSignIn';
      quiet.className = 'px-1.5 py-1.5 rounded-lg border border-stone-200 bg-white text-[11px] font-bold text-stone-600 whitespace-nowrap hover:bg-stone-100 hover:text-[#064e3b] cursor-pointer';
      quiet.textContent = (typeof SG_LANG === 'function' && SG_LANG() === 'ar') ? 'دخول' : 'Sign in';
      quiet.onclick = function (e) {
        e.stopPropagation();
        if (typeof selectMode === 'function') selectMode('admin');
      };
      bar.insertBefore(quiet, bar.firstChild);
    }
    var langBtn = document.createElement('button');
    langBtn.type = 'button';
    langBtn.title = 'Arabic / English';
    langBtn.className = 'px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-xs font-extrabold text-stone-700 cursor-pointer';
    langBtn.textContent = (typeof SG_LANG === 'function' && SG_LANG() === 'ar') ? 'EN' : 'ع';
    langBtn.onclick = function (e) { e.stopPropagation(); sgToggleLang(); };
    bar.appendChild(langBtn);
    var link = document.createElement('a');
    link.href = '/impact';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = 'Live impact page (public)';
    link.className = 'px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-stone-600 cursor-pointer';
    link.innerHTML = '<i data-lucide="external-link" class="w-4 h-4"></i>';
    bar.appendChild(link);
    bar.appendChild(btn);
    icons();
  }

  // شريط صغير جوه الصفحة بدل الزحمة في الشريط العلوي
  // «إعادة» زر تجريبي مالوش لازمة لزائر — بيبان لصاحب المنصة بس
  function hideDemoReset() {
    var btns = document.querySelectorAll('button[onclick="resetDemoData()"]');
    for (var i = 0; i < btns.length; i++) {
      if (state.sessionRole === 'admin') { btns[i].style.display = ''; continue; }
      btns[i].style.display = 'none';
      btns[i].setAttribute('aria-hidden', 'true');
    }
  }

  // مطبخ سجّل بنفسه ولسه مستني موافقة صاحب المنصة — شريط فوق مساحة المطبخ
  function pendingKitchenStrip(root) {
    if (!root || !state.sessionRole) return;
    var f = (state.fighters || []).find(function (x) { return x.code === state.activeFighterCode; });
    if (!f || f.approved !== false) return;
    if (document.getElementById('sgPendingKitchen')) return;
    var box = document.createElement('div');
    box.id = 'sgPendingKitchen';
    box.className = 'bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 space-y-1';
    // العربي بس في الوضع العربي: السطر الإنجليزي كان بيتعرض تحت العربي في أول شاشة بيشوفها المطبخ
    var isAr2 = (typeof SG_LANG === 'function' && SG_LANG() === 'ar');
    box.innerHTML = (isAr2
      ? '<h3 class="text-sm font-extrabold text-amber-900">حسابك مستني موافقة صاحب المنصة</h3>' +
        '<p class="text-[11px] text-amber-800 leading-relaxed">كودك شغال وتقدر تشوف كل حاجة، بس أول طلب استلام بيفتح بعد الموافقة. لو مستعجل، ابعت من صفحة «محتاج الكود؟» في الموقع.</p>'
      : '<h3 class="text-sm font-extrabold text-amber-900">Your kitchen is waiting for the operator to approve it</h3>' +
        '<p class="text-[11px] text-amber-800 leading-relaxed">Your code works and you can see everything, but posting a pickup opens once it is approved. If you are in a hurry, send a request from the "Lost your code?" page.</p>');
    root.insertBefore(box, root.firstChild);
  }

  // إيميل اختياري في فورم تسجيل المطبخ وفورم انضمام الجمعية — قناة تانية للتنبيهات
  function emailFields(root) {
    if (!root) return;
    var isAr = (typeof SG_LANG === 'function' && SG_LANG() === 'ar');
    var emailLabel = isAr ? 'إيميل للتنبيهات (اختياري)' : 'Email for alerts (optional)';
    var emailHint = isAr ? 'إيميلك (اختياري)' : 'Your email (optional)';
    var kitchenForm = root.querySelector('form[onsubmit*="createFighter"]');
    if (kitchenForm && !document.getElementById('sgKitchenEmail')) {
      var klab = document.createElement('label');
      klab.setAttribute('for', 'sgKitchenEmail');
      klab.id = 'sgKitchenEmailLabel';
      klab.className = 'block text-[11px] font-extrabold text-stone-600 pt-1';
      klab.textContent = emailLabel;
      var ki = document.createElement('input');
      ki.id = 'sgKitchenEmail';
      ki.type = 'email';
      ki.inputMode = 'email';
      ki.autocomplete = 'email';
      ki.placeholder = emailHint;
      ki.className = 'w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm bg-white';
      var kbtn = kitchenForm.querySelector('button[type=submit]') || kitchenForm.lastElementChild;
      if (kbtn && kbtn.parentElement) {
        kbtn.parentElement.insertBefore(klab, kbtn);
        kbtn.parentElement.insertBefore(ki, kbtn);
      } else {
        kitchenForm.appendChild(klab);
        kitchenForm.appendChild(ki);
      }
    }
    var appForm = root.querySelector('form[onsubmit*="submitLeaderApp"]');
    if (appForm && !document.getElementById('sgLeaderEmail')) {
      var alab = document.createElement('label');
      alab.setAttribute('for', 'sgLeaderEmail');
      alab.id = 'sgLeaderEmailLabel';
      alab.className = 'block text-[11px] font-extrabold text-stone-600 pt-1';
      alab.textContent = emailLabel;
      var ai = document.createElement('input');
      ai.id = 'sgLeaderEmail';
      ai.type = 'email';
      ai.inputMode = 'email';
      ai.autocomplete = 'email';
      ai.placeholder = emailHint;
      ai.className = 'w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm bg-white';
      var abtn = appForm.querySelector('button[type=submit]') || appForm.lastElementChild;
      if (abtn && abtn.parentElement) {
        abtn.parentElement.insertBefore(alab, abtn);
        abtn.parentElement.insertBefore(ai, abtn);
      } else {
        appForm.appendChild(alab);
        appForm.appendChild(ai);
      }
    }
  }

  // بيانات المطبخ: العنوان والإيميل — المطبخ بيصححهم بنفسه بدل ما يستنى صاحب المنصة
  function kitchenProfileCard(root) {
    if (!root || state.sessionRole !== 'fighter') return;
    if (document.getElementById('sgProfileCard')) return;
    var f = me();
    if (!f || f.isPlaceholder) return;
    var ar = (typeof SG_LANG === 'function' && SG_LANG() === 'ar');
    var box = document.createElement('div');
    box.id = 'sgProfileCard';
    box.className = 'bg-white p-4 rounded-2xl border border-stone-200 space-y-2';
    box.innerHTML = '<h3 class="text-sm font-extrabold text-stone-900">' + (ar ? 'بيانات مطبخي' : 'My kitchen details') + '</h3>' +
      '<p class="text-[11px] text-stone-500">' + (ar ? 'لو العنوان اتغير أو الإيميل غلط، صححه هنا. الاسم والكود بيتظبطوا من صاحب المنصة.'
        : 'If your address changed or the email is wrong, fix it here. Name and code are changed by the operator.') + '</p>' +
      '<input id="sgProfArea" dir="auto" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-[#fdfbf7]" placeholder="' + (ar ? 'المنطقة' : 'Area') + '">' +
      '<input id="sgProfAddress" dir="auto" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-[#fdfbf7]" placeholder="' + (ar ? 'العنوان' : 'Address') + '">' +
      '<input id="sgProfEmail" dir="auto" type="email" inputmode="email" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-[#fdfbf7]" placeholder="' + (ar ? 'الإيميل (اختياري)' : 'Email (optional)') + '">' +
      '<button type="button" id="sgProfSave" class="w-full py-2.5 rounded-xl bg-[#064e3b] text-white text-xs font-extrabold cursor-pointer">' + (ar ? 'احفظ البيانات' : 'Save details') + '</button>';
    var first = root.firstChild;
    if (first && first.nextSibling) root.insertBefore(box, first.nextSibling);
    else root.appendChild(box);
    var areaEl = box.querySelector('#sgProfArea');
    var addrEl = box.querySelector('#sgProfAddress');
    var mailEl = box.querySelector('#sgProfEmail');
    if (areaEl) areaEl.value = f.neighborhood || '';
    if (addrEl) addrEl.value = f.address || '';
    if (mailEl) mailEl.value = f.email || '';
    box.querySelector('#sgProfSave').onclick = function () {
      SG.api.post('/fighter/profile', { neighborhood: areaEl.value.trim(), address: addrEl.value.trim(), email: mailEl.value.trim() })
        .then(function () { return SG.refresh(); })
        .then(function () { toast(ar ? 'بيانات المطبخ اتحفظت.' : 'Kitchen details saved.'); })
        .catch(function (e) { toast(e.message); });
    };
  }

  function pushStrip(root) {
    if (!state.sessionRole || !root) return;
    if (document.getElementById('sgPushStrip')) return;
    if (window.Notification && Notification.permission === 'granted') return;
    var ar = (typeof SG_LANG === 'function' && SG_LANG() === 'ar');
    var strip = document.createElement('div');
    strip.id = 'sgPushStrip';
    strip.className = 'bg-[#ecfdf5] border border-[#a7f3d0] rounded-2xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap';
    strip.innerHTML = '<div class="text-[11px] font-bold text-[#065f46]">' + (ar ? 'فعّل إشعارات الموبايل عشان تعرف بالشحنة الجديدة أول ما تيجي.' : 'Turn on phone alerts so you hear about a new shipment right away.') + '</div>' +
      '<button type="button" id="sgPushBtn" class="px-3 py-1.5 rounded-lg bg-[#064e3b] text-white text-[11px] font-extrabold cursor-pointer">' + (ar ? 'تفعيل' : 'Enable') + '</button>';
    root.insertBefore(strip, root.firstChild);
    var btn = document.getElementById('sgPushBtn');
    btn.onclick = function () { enablePush(ar); };
  }

  // ---------- إشعارات الويب على الموبايل ----------
  function enablePush(ar) {
    var ua = navigator.userAgent || '';
    var isIOS = /iPad|iPhone|iPod/.test(ua);
    var standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      toast(ar ? (isIOS && !standalone
        ? 'على الآيفون: ضيف الموقع للشاشة الرئيسية الأول (مشاركة ← إضافة إلى الشاشة الرئيسية)، وبعدين افتحه من الأيقونة وفعّل الإشعارات.'
        : 'المتصفح ده مش بيدعم الإشعارات. هتفضل تشوفها جوه الموقع.')
        : (isIOS && !standalone ? 'On iPhone: add the site to your home screen first, then open it from there and enable alerts.' : 'This browser cannot show alerts. The in-app badge still works.'));
      return;
    }
    navigator.serviceWorker.register('/sw.js').then(function (reg) {
      return Notification.requestPermission().then(function (perm) {
        if (perm !== 'granted') {
          toast(ar ? 'من غير إذن الإشعارات مش هنقدر نبعتلك حاجة.' : 'Without permission we cannot send alerts.');
          return null;
        }
        return fetch('/api/push/key', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) {
          var raw = j.key.replace(/-/g, '+').replace(/_/g, '/');
          var pad = raw.length % 4 ? '='.repeat(4 - (raw.length % 4)) : '';
          var bin = atob(raw + pad);
          var arr = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: arr });
        });
      });
    }).then(function (sub) {
      if (!sub) return;
      return fetch('/api/push/subscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ subscription: sub.toJSON ? sub.toJSON() : sub }) })
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
        .then(function (r) {
          if (r.status === 201) { toast(ar ? 'الإشعارات اتفعّلت على الجهاز ده.' : 'Alerts are on for this device.'); var st = document.getElementById('sgPushStrip'); if (st) st.remove(); }
          else toast((r.body && r.body.error) || (ar ? 'مش عارف أفعّل الإشعارات' : 'Could not enable alerts'));
        });
    }).catch(function () { toast(ar ? 'مش قادر أفعّل الإشعارات على المتصفح ده.' : 'Could not enable alerts in this browser.'); });
  }
  window.SG_ENABLE_PUSH = enablePush;

  function panel() {
    var p = document.getElementById('sgNotifPanel');
    if (!p) {
      p = document.createElement('div');
      p.id = 'sgNotifPanel';
      p.className = 'hidden fixed z-[70] top-16 right-3 sm:right-6 w-[340px] max-w-[92vw] max-h-[70vh] overflow-auto bg-white rounded-2xl border border-stone-200 shadow-2xl';
      document.body.appendChild(p);
      document.addEventListener('click', function (ev) {
        if (!p.classList.contains('hidden') && !p.contains(ev.target) && ev.target.id !== 'sgBell') p.classList.add('hidden');
      });
    }
    return p;
  }

  var NOTIF_ICON = { 'shipment.new': '📥', 'shipment.accepted': '✅', 'shipment.declined': '⛔', 'shipment.completed': '🎉', 'shipment.expired': '⌛', 'shipment.message': '💬' };

  window.sgToggleNotifications = function () {
    var p = panel();
    if (!p.classList.contains('hidden')) { p.classList.add('hidden'); return; }
    SG.api.get('/notifications').then(function (data) {
      state.notifications = data;
      var items = (data.items || []).map(function (n) {
        return '<div class="px-4 py-3 border-b border-stone-100 last:border-0 ' + (n.read ? '' : 'bg-emerald-50/40') + '">' +
          '<div class="flex items-start gap-2.5">' +
          '<span class="text-sm leading-5">' + (NOTIF_ICON[n.kind] || '•') + '</span>' +
          '<div class="min-w-0"><div class="text-xs font-extrabold text-stone-900">' + esc(n.title) + '</div>' +
          (n.body ? '<div class="text-[11px] text-stone-600 mt-0.5 break-words">' + esc(n.body) + '</div>' : '') +
          '<div class="text-[10px] text-stone-400 mt-1">' + esc(n.createdAt) + '</div></div></div></div>';
      }).join('');
      p.innerHTML = '<div class="flex items-center justify-between px-4 py-3 border-b border-stone-200 sticky top-0 bg-white">' +
        '<span class="text-xs font-extrabold text-stone-900">Notifications</span>' +
        '<span class="text-[10px] font-bold text-stone-500">' + (data.unread || 0) + ' new</span></div>' +
        (items || '<div class="px-4 py-6 text-center text-xs text-stone-500">Nothing yet. Accept, decline and handover events land here.</div>');
      p.classList.remove('hidden');
      if (data.unread) {
        SG.api.post('/notifications/read').then(function (fresh) {
          state.notifications = fresh;
          bell();
        }).catch(function () {});
      }
    }).catch(function (e) { toast(e.message); });
  };

  var _renderWorkspace = window.renderWorkspace;
  window.renderWorkspace = function () {
    var mode = state.mode;
    if ((mode === 'fighter' || mode === 'home') && state.fighterSubView === 'impact') return renderImpact();
    if (mode === 'leader' && state.leaderSubView === 'requests') return renderRequests();
    var out = _renderWorkspace.apply(this, arguments);
    var root = document.getElementById('mainWorkspace');
    if (root) {
      fixWording(root);
      extraTabs();
      if (mode === 'fighter' || mode === 'home') {
        if (state.fighterSubView === 'donate') { addShelfLifeBox(); addSafetyBox(); addStandingCard(); }
      }
      if (mode === 'fighter') pointsCard();
      if (mode === 'fighter') pendingKitchenStrip(root);
      if (mode === 'fighter') kitchenProfileCard(root);
      emailFields(root);
      pushStrip(root);
      hideDemoReset();
      if (mode === 'leader' || mode === 'admin') lostCodeBeside();
      applicationNotice();
      if (mode === 'fighter' && state.sgNeedsGate) kitchenGate();
      var r3 = document.getElementById('mainWorkspace');
      if (r3 && !document.getElementById('sgGate')) r3.classList.remove('sg-gate-only');
      emptyState();
      if (mode === 'admin' && state.isMasterLoggedIn) fixAdminCode();
      if (mode === 'admin' && state.isMasterLoggedIn) { addAdminTeam(); addPartnerPanel(); addSecurityPanel(); addBackupPanel(); addActivityPanel(); addStalePanel(); addPartnerResponsePanel(); }
      injectThreadButtons(root);
      if (mode === 'leader' && state.leaderSubView === 'requests') injectThreadButtons(root);
    }
    return out;
  };

  /* ---------- 8.9) نقاط المكافآت للمطبخ ---------- */
  // النقاط بتتحسب عند تأكيد الشريك للاستلام. الأمثلة التجريبية بتظهر معلّمة
  // إنها أمثلة ومش بتتصرف، لحد ما صاحب المنصة يظبط شريك حقيقي.
  var pointsCache = null;
  function pointsCard() {
    var root = document.getElementById('mainWorkspace');
    if (!root) return;
    if (state.sessionRole !== 'fighter') {
      var old0 = document.getElementById('sgPoints');
      if (old0) old0.remove();
      return;
    }
    if (document.getElementById('sgPoints')) return;
    var ar = (typeof SG_LANG === 'function' && SG_LANG() === 'ar');
    var box = document.createElement('div');
    box.id = 'sgPoints';
    box.className = 'bg-white p-5 rounded-2xl border border-stone-200 space-y-3';
    box.innerHTML = '<h3 class="text-sm font-extrabold text-stone-900">' + (ar ? 'نقاطك' : 'Your points') + '</h3>' +
      '<p class="text-[11px] text-stone-500">' + (ar ? 'بتتحسب لما الشريك يأكّد الاستلام.' : 'Counted when the partner confirms the pickup.') + '</p>' +
      '<div class="text-2xl font-black text-[#064e3b]" id="sgPointsBalance">—</div>' +
      '<div id="sgPointsBody" class="space-y-2"></div>';
    root.appendChild(box);
    loadPoints(box, ar);
  }

  function loadPoints(box, ar) {
    Promise.all([
      fetch('/api/points', { credentials: 'same-origin' }).then(function (r) { return r.json(); }),
      fetch('/api/rewards', { credentials: 'same-origin' }).then(function (r) { return r.json(); })
    ]).then(function (out) {
      var p = out[0] || {}, rw = out[1] || {};
      var bal = document.getElementById('sgPointsBalance');
      if (bal) bal.textContent = Number(p.balance || 0).toLocaleString() + (ar ? ' نقطة' : ' pts');
      var body = document.getElementById('sgPointsBody');
      if (!body) return;
      var rates = p.rates || {};
      var html = '<div class="text-[11px] text-stone-500">' + (ar
        ? 'المعدل: ' + rates.fresh + ' نقطة لكل كجم طازج · ' + rates.scraps + ' لكل كجم بواقي'
        : 'Rate: ' + rates.fresh + ' per kg fresh · ' + rates.scraps + ' per kg scraps') + '</div>';
      var hist = (p.history || []).slice(0, 5);
      if (hist.length) {
        html += '<div class="text-[11px] font-bold text-stone-700 pt-1">' + (ar ? 'آخر الحركة' : 'Recent') + '</div>';
        html += hist.map(function (h) {
          var plus = h.delta > 0;
          var label = h.reason === 'earn' ? (ar ? 'استلام اتأكد' : 'pickup confirmed')
            : (h.reason.indexOf('void:') === 0 ? (ar ? 'قسيمة اتلغت' : 'voucher voided') : (ar ? 'صرف مكافأة' : 'reward redeemed'));
          return '<div class="flex items-center justify-between text-[11px]"><span class="text-stone-600">' + label + '</span>' +
            '<span class="font-extrabold ' + (plus ? 'text-emerald-700' : 'text-stone-500') + '">' + (plus ? '+' : '') + h.delta + '</span></div>';
        }).join('');
      }
      var rewards = rw.rewards || [];
      // مفيش مكافآت لسه: نقول للمطبخ إن النقاط بتتحسب، بدل ما يشوف الرصيد وبعده فراغ
      if (!rewards.length) {
        html += '<div class="text-[11px] text-stone-500 pt-2">' + (ar
          ? 'مفيش مكافآت متاحة لسه. نقاطك بتتحسب وبتزيد، وأول ما صاحب المنصة يضيف مكافآت هتلاقيها هنا.'
          : 'No rewards yet. Your points keep counting, and rewards appear here once the operator adds them.') + '</div>';
      }
      if (rewards.length) {
        // أقرب مكافأة لسه مش واصلة للرصيد: نقول كام نقطة ناقصة
        var realRewards = rewards.filter(function (w) { return !w.isDemo; });
        var cheapest = realRewards.length ? Math.min.apply(null, realRewards.map(function (w) { return Number(w.cost) || 0; })) : null;
        var short = (cheapest !== null && Number(p.balance || 0) < cheapest) ? (cheapest - Number(p.balance || 0)) : null;
        html += '<div class="text-[11px] font-bold text-stone-700 pt-2">' + (ar ? 'مكافآت' : 'Rewards') + '</div>';
        if (rewards.some(function (w) { return w.isDemo; })) {
          html += '<div class="text-[11px] text-stone-500">' + (ar
            ? 'اللي جنبه «مثال» ده شكل المكافأة بس — مش مكافأة حقيقية ومش بتتصرف.'
            : 'The ones marked "example" only show the shape of a reward — they are not real and cannot be redeemed.') + '</div>';
        }
        if (short) {
          html += '<div class="text-[11px] text-stone-500">' + (ar
            ? 'فاضل ' + short + ' نقطة على أرخص مكافأة.'
            : short + ' points to go before the cheapest reward.') + '</div>';
        }
        html += rewards.map(function (w) {
          var affordable = Number(p.balance || 0) >= w.cost;
          var demo = w.isDemo;
          return '<div class="flex items-center justify-between gap-2 border border-stone-200 rounded-xl px-3 py-2">' +
            '<div><div class="text-[11px] font-extrabold text-stone-800">' + w.brand + '</div>' +
            '<div class="text-[10px] text-stone-500">' + w.item + ' · ' + w.cost + (ar ? ' نقطة' : ' pts') + '</div></div>' +
            (demo
              ? '<span class="text-[10px] font-bold text-amber-700">' + (ar ? 'مثال' : 'Example') + '</span>'
              : '<button type="button" class="sg-redeem px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer ' +
                (affordable ? 'bg-[#064e3b] text-white' : 'bg-stone-100 text-stone-400') + '" data-id="' + w.id + '"' +
                (affordable ? '' : ' disabled') + '>' + (ar ? 'اصرف' : 'Redeem') + '</button>') +
            '</div>';
        }).join('');
      }
      var vs = rw.vouchers || [];
      if (vs.length) {
        html += '<div class="text-[11px] font-bold text-stone-700 pt-2">' + (ar ? 'قسايمك' : 'Your vouchers') + '</div>';
        html += vs.map(function (v) {
          var live = v.status !== 'void';
          return '<div class="flex items-center justify-between gap-2 text-[11px]">' +
            (live
              ? '<button type="button" class="sg-copy-voucher font-mono font-extrabold underline decoration-dotted cursor-pointer" data-code="' + v.code + '">' + v.code + '</button>'
              : '<span class="font-mono font-extrabold text-stone-400 line-through">' + v.code + '</span>') +
            '<span class="text-stone-500">' + (v.status === 'void' ? (ar ? 'ملغي' : 'void') : (ar ? 'ينتهي ' : 'expires ') + String(v.expiresAt).slice(0, 10)) + '</span></div>' +
            (live ? '<div class="text-[10px] text-stone-400">' + (ar ? 'اضغط على الكود عشان تنسخه' : 'Tap the code to copy it') + '</div>' : '');
        }).join('');
      }
      body.innerHTML = html;
      body.querySelectorAll('.sg-copy-voucher').forEach(function (b) {
        b.onclick = function () {
          var code = b.getAttribute('data-code');
          var done = function () { toast((ar ? 'اتنسخ الكود: ' : 'Copied: ') + code); };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(code).then(done).catch(done);
          } else { done(); }
        };
      });
      body.querySelectorAll('.sg-redeem').forEach(function (btn) {
        btn.onclick = function () {
          btn.disabled = true;
          fetch('/api/rewards/redeem', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin',
            body: JSON.stringify({ reward_id: Number(btn.getAttribute('data-id')) }) })
            .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
            .then(function (r) {
              if (r.status === 201) { toast((ar ? 'قسيمتك: ' : 'Your voucher: ') + r.body.voucher.code); var b2 = document.getElementById('sgPoints'); if (b2) b2.remove(); pointsCard(); }
              else { toast((r.body && r.body.error) || 'مش عارف أصرف'); btn.disabled = false; }
            });
        };
      });
    }).catch(function () { /* الشبكة وقعت — نسيبه يجرّب تاني */ });
  }

  /* ---------- 9) الأفعال ---------- */
  // نسخ كود الجمعية عشان الأدمن يبعته لها (الكود مش ظاهر للزوار)
  window.sgCopyCode = function (code) {
    var text = String(code);
    var done = function () { toast('Code #' + text + ' copied'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { toast('Code #' + text); });
    } else { toast('Code #' + text); }
  };

  window.sgAccept = function (id) {
    var sel = document.getElementById('sg-eta-' + id);
    var eta = sel ? sel.value : WINDOWS[0];
    SG.api.post('/donations/' + encodeURIComponent(id) + '/accept', { eta: eta })
      .then(function () { return SG.refresh(); })
      .then(function () { toast(TT('Pickup accepted · ', 'الاستلام اتقبل · ') + eta); })
      .catch(function (e) { toast(e.message); });
  };

  window.sgDecline = function (id) {
    var inp = document.getElementById('sg-reason-' + id);
    var reason = inp && inp.value.trim() ? inp.value.trim() : 'No capacity for this pickup';
    SG.api.post('/donations/' + encodeURIComponent(id) + '/decline', { reason: reason })
      .then(function () { return SG.refresh(); })
      .then(function () { toast(TT('Pickup declined — the kitchen is notified.', 'الاستلام اترفض — المطبخ هيتبلغ.')); })
      .catch(function (e) { toast(e.message); });
  };

  function shrinkImage(file, max, cb) {
    var img = new Image();
    var url = URL.createObjectURL(file);
    img.onload = function () {
      var scale = Math.min(1, max / Math.max(img.width, img.height));
      var c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      cb(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = function () { URL.revokeObjectURL(url); cb(null); };
    img.src = url;
  }

  window.sgProofUpload = function (input, id) {
    var file = input && input.files && input.files[0];
    if (!file) return;
    toast('Uploading handover photo…');
    shrinkImage(file, 900, function (dataUrl) {
      if (!dataUrl) return toast('Could not read that image.');
      SG.api.post('/donations/' + encodeURIComponent(id) + '/complete', { proof: dataUrl })
        .then(function () { return SG.refresh(); })
        .then(function () { toast('Handover completed with photo proof.'); })
        .catch(function (e) { toast(e.message); });
    });
  };

  window.sgComplete = function (id) {
    SG.api.post('/donations/' + encodeURIComponent(id) + '/complete', {})
      .then(function () { return SG.refresh(); })
      .then(function () { toast(TT('Handover completed.', 'التسليم اتأكد.')); })
      .catch(function (e) { toast(e.message); });
  };

  window.sgTogglePartner = function (code) {
    SG.api.post('/admin/partners/' + encodeURIComponent(code) + '/toggle')
      .then(function (p) { return SG.refresh().then(function () { return p; }); })
      .then(function (p) { toast(p.status === 'suspended' ? 'Partner suspended.' : 'Partner reactivated.'); })
      .catch(function (e) { toast(e.message); });
  };

  window.sgAddAdmin = function (e) {
    if (e) e.preventDefault();
    var f = e.target;
    SG.api.post('/admin/admins', {
      name: f.name.value.trim(), email: f.email.value.trim(), password: f.password.value
    }).then(function () { return SG.refresh(); })
      .then(function () { toast('Admin added.'); })
      .catch(function (err) { toast(err.message); });
  };

  window.sgOpenReceipt = function () {
    var f = me();
    var m = document.getElementById('sgReceiptMonth');
    var month = m && m.value ? m.value : new Date().toISOString().slice(0, 7);
    if (!f) return;
    window.open('/api/fighters/' + encodeURIComponent(f.code) + '/receipt?month=' + encodeURIComponent(month), '_blank');
  };

  roleCards();
  setTimeout(roleCards, 600);
  if (typeof refreshIcons === 'function') setTimeout(refreshIcons, 100);
})();
