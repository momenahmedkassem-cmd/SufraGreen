/* =====================================================================
   SufraGreen — طبقة الربط بالسيرفر
   الواجهة الأصلية (التصميم) زي ما هي بالحرف. الملف ده بيستبدل بس
   الدوال اللي كانت بتتعامل مع localStorage/البيانات الوهمية، وبيخليها
   تكلّم الـ API الحقيقي بنفس الأسماء ونفس شكل البيانات.
   ===================================================================== */
(function () {
  'use strict';

  // رسالة قصيرة بالعربي أو الإنجليزي حسب لغة الموقع
  function TT(en, ar) { return (typeof SG_LANG === 'function' && SG_LANG() === 'ar') ? ar : en; }

  var api = {
    get: function (path) { return request('GET', path); },
    post: function (path, body) { return request('POST', path, body); }
  };

  function request(method, path, body) {
    return fetch('/api' + path, {
      method: method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error(friendlyError(res.status, data && data.error));
          err.status = res.status;
          throw err;
        }
        return data;
      });
    }).catch(function (err) {
      // مشكلة شبكة أو السيرفر واقف — رسالة مفهومة بدل "Failed to fetch"
      if (!err.status && /fetch|network|load failed/i.test(String(err.message || ''))) {
        err.message = 'Lost the connection to the server. Check your internet and try again.';
      }
      throw err;
    });
  }

  function friendlyError(status, message) {
    if (message) return message;
    if (status === 401) return 'Your session ended. Sign in again.';
    if (status === 403) return 'You do not have access to this.';
    if (status === 404) return 'That item was not found.';
    if (status === 429) return 'Too many tries. Wait a minute and try again.';
    if (status >= 500) return 'The server had a problem. Try again in a moment.';
    return 'Something went wrong (' + status + ').';
  }

  var DB = { fighters: [], leaders: [], pendingLeaders: [], donations: [], metrics: { mealsSaved: 0, compostKg: 0, co2Prevented: 0 } };
  var sessionRole = null;
  var ready = false;

  function applyPayload(payload) {
    if (!payload) return;
    if (payload.fighters) DB.fighters = payload.fighters;
    if (payload.leaders) DB.leaders = payload.leaders;
    if (payload.pendingLeaders) DB.pendingLeaders = payload.pendingLeaders;
    if (payload.donations) DB.donations = payload.donations;
    if (payload.metrics) DB.metrics = payload.metrics;
    if (payload.impact !== undefined) state.impact = payload.impact;
    if (payload.admins) state.admins = payload.admins;
    if (payload.notifications) state.notifications = payload.notifications;
    if (payload.schedules) state.schedules = payload.schedules;
    if (payload.capacity !== undefined) state.capacity = payload.capacity;
    sessionRole = payload.session ? payload.session.role : null;
    state.sessionRole = sessionRole;
    state.fighters = DB.fighters;
    state.leaders = DB.leaders;
    state.pendingLeaders = DB.pendingLeaders;
    state.donations = DB.donations;
    // أعداد الشحنات الحقيقية من السيرفر (اللي في الرد بيبقى آخر 150 مقفولة بس)
    if (payload.donationCounts) state.donationCounts = payload.donationCounts;
    state.metrics = DB.metrics;
    state.isMasterLoggedIn = !!payload.isMasterLoggedIn;
    // الأعداد الحقيقية (قبل أي كائن مؤقت للرسم) — بتفرق بين نظام فاضي ونظام فيه داتا
    if (payload.fighters) state.sgCounts = Object.assign({}, state.sgCounts, { kitchens: payload.fighters.length });
    if (payload.leaders) state.sgCounts = Object.assign({}, state.sgCounts, { partners: payload.leaders.length });
    // بعد الدخول، الكارت العلوي لازم يعرض كود الحساب الحقيقي مش الكود القديم المحفوظ
    if (payload.session && payload.session.leader && payload.session.leader.code) {
      state.activeLeaderCode = payload.session.leader.code;
    }
    if (payload.session && payload.session.fighter && payload.session.fighter.code) {
      state.activeFighterCode = payload.session.fighter.code;
    }
  }

  // التصميم الأصلي بيفترض إن فيه مطبخ وجمعية على الأقل. النظام الفاضي لازم يشتغل
  // من غير ما يقع، فبنحط كائن مؤقت وقت الرسم بس (مش بيتخزن ولا بيتبعت للسيرفر).
  var PLACEHOLDER_FIGHTER = { code: '00000', name: 'No kitchen yet', category: 'restaurant', neighborhood: '', address: '', mapUrl: '', totalDonatedKg: 0, isPlaceholder: true };
  var PLACEHOLDER_LEADER = { code: '00000', name: 'No partner yet', org: '', kind: 'charity', kindLabel: 'Charity', specialty: 'charity', specialtyLabel: 'Charity', neighborhood: '', isMaster: false, status: 'approved', isPlaceholder: true };

  function withPlaceholders(fn) {
    var addedF = false, addedL = false;
    if (!state.fighters.length) { state.fighters = [PLACEHOLDER_FIGHTER]; DB.fighters = state.fighters; addedF = true; }
    if (!state.leaders.length) { state.leaders = [PLACEHOLDER_LEADER]; DB.leaders = state.leaders; addedL = true; }
    try { return fn(); }
    finally {
      if (addedF) { state.fighters = []; DB.fighters = []; }
      if (addedL) { state.leaders = []; DB.leaders = []; }
    }
  }

  function defaultFighter() {
    return state.fighters.find(function (f) { return f.code === state.activeFighterCode; }) || state.fighters[0];
  }

  function syncLocationFromActiveFighter() {
    var f = defaultFighter();
    if (f) {
      state.donationLocationText = f.address || f.neighborhood || '';
      state.donationMapUrl = f.mapUrl || '';
    }
  }

  /* ---------- 1) مصدر البيانات بقى السيرفر ---------- */
  window.getSeedFighters = function () { return DB.fighters.slice(); };
  window.getSeedLeaders = function () { return DB.leaders.slice(); };
  window.getSeedPendingLeaders = function () { return DB.pendingLeaders.slice(); };
  window.getSeedDonations = function () { return DB.donations.slice(); };

  // مفيش كتابة بيانات في المتصفح: السيرفر هو مصدر الحقيقة
  window.saveState = function () {
    try {
      localStorage.setItem('sg_loc_mode', state.mode);
      localStorage.removeItem('sg_loc_fighters');
      localStorage.removeItem('sg_loc_leaders');
      localStorage.removeItem('sg_loc_pending');
      localStorage.removeItem('sg_loc_donations');
      localStorage.removeItem('sg_loc_metrics');
    } catch (e) {}
  };

  /* ---------- 2) الدوال اللي بقت بتكلّم الـ API ---------- */
  function useByIso() {
    var h = Number(state.sgUseByHours || 12);
    return new Date(Date.now() + h * 36e5).toISOString();
  }

  // من غير جلسة مطبخ مفيش إرسال — بنقول للناس تدخل بكود مطبخها بدل رسالة خطأ جافة
  function needKitchen() {
    if (sessionRole === 'fighter') return true;
    state.sgNeedsGate = true;
    showToast('Sign in first: enter your kitchen\'s 5-digit code.');
    if (typeof state.fighterSubView !== 'undefined') { state.fighterSubView = 'kitchens'; }
    renderApp();
    return false;
  }

  window.sendDonation = function (e) {
    if (e) e.preventDefault();
    if (!needKitchen()) return;
    if (!state.verifiedLeader || !state.donationDesc.trim()) return;
    if (!state.safetyOk) { showToast(TT('Tick the food-safety declaration first.', 'علّم على إقرار السلامة الغذائية الأول.')); return; }
    var fighter = defaultFighter();
    if (!fighter) return showToast(TT('Create a Fighter profile first.', 'سجّل المطبخ الأول.'));
    var w = Number(state.donationWeight) || 5;
    var locText = state.donationLocationText.trim() || fighter.address || fighter.neighborhood;
    var mapHref = buildMapLink(locText, state.donationMapUrl);
    api.post('/donations', {
      leaderCode: state.verifiedLeader.code,
      stream: state.donationStream,
      itemsDesc: state.donationDesc.trim(),
      weightKg: w,
      pickupLocation: locText,
      mapUrl: mapHref,
      notes: state.donationNotes.trim() || 'Ready at main entrance',
      safetyOk: true,
      useBy: useByIso(),
      allergens: state.sgAllergens || [],
      dietary: state.sgDietary || []
    }).then(function (payload) {
      applyPayload({ fighters: payload.fighters, metrics: payload.metrics });
      state.donations = [payload.donation].concat(state.donations);
      DB.donations = state.donations;
      state.donationDesc = '';
      state.donationNotes = '';
      saveState();
      renderApp();
      openHandoverModal(payload.donation.id);
      showToast(TT('Shipment & pickup location sent to Leader!', 'الشحنة ومكان الاستلام اتبعتوا للجمعية!'));
    }).catch(function (err) { showToast(err.message); });
  };

  window.createFighter = function (e) {
    if (e) e.preventDefault();
    if (!state.newFighterName.trim()) return;
    var addr = state.newFighterAddress.trim() || state.newFighterArea;
    var mUrl = buildMapLink(addr, state.newFighterMapUrl);
    var emailEl = document.getElementById('sgKitchenEmail');
    api.post('/fighters', {
      name: state.newFighterName.trim(),
      category: state.newFighterCat,
      neighborhood: state.newFighterArea,
      address: addr,
      mapUrl: mUrl,
      email: emailEl && emailEl.value ? emailEl.value.trim() : undefined
    }).then(function (payload) {
      applyPayload(payload);
      state.activeFighterCode = payload.fighter.code;
      state.donationLocationText = addr;
      state.donationMapUrl = mUrl;
      state.newFighterName = '';
      state.newFighterAddress = '';
      state.newFighterMapUrl = '';
      state.fighterSubView = 'donate';
      saveState();
      renderApp();
      showToast(TT('Created! Your Fighter Code is #', 'تم! كود مطبخك #') + payload.fighter.code);
    }).catch(function (err) { showToast(err.message); });
  };

  window.switchFighter = function (code) {
    // الأكواد مخفية عن الزوار، فمفيش دخول بكارت مكتوب عليه كود مقنّع
    if (!/^\d{5}$/.test(String(code || ''))) {
      state.sgNeedsGate = true;
      if (typeof window.renderApp === 'function') window.renderApp();
      showToast(TT('Enter your 5-digit kitchen code to sign in.', 'اكتب كود مطبخك (٥ أرقام) عشان تدخل.'));
      return;
    }
    api.post('/auth/fighter', { code: code }).then(function (payload) {
      applyPayload(payload);
      state.activeFighterCode = code;
      syncLocationFromActiveFighter();
      state.fighterSubView = 'donate';
      saveState();
      renderApp();
      showToast(TT('Active Fighter: #', 'المطبخ الحالي: #') + code);
    }).catch(function (err) { showToast(err.message); });
  };

  window.loginLeader = function (e) {
    if (e) e.preventDefault();
    var code = state.leaderCodeLogin.trim();
    api.post('/auth/leader', { code: code }).then(function (payload) {
      applyPayload(payload);
      var found = state.leaders.find(function (l) { return l.code === code; });
      state.activeLeaderCode = code;
      state.leaderCodeLogin = '';
      saveState();
      renderApp();
      showToast(TT('Signed in as ', 'دخلت كـ ') + (found ? found.name : 'Leader') + ' (#' + code + ')');
    }).catch(function () {
      showToast(TT('Invalid or unapproved Leader code.', 'الكود غلط أو الجمعية لسه ما اتعمدتش.'));
    });
  };

  window.submitLeaderApp = function (e) {
    if (e) e.preventDefault();
    if (!state.appName.trim() || !state.appOrg.trim()) return;
    var appEmail = document.getElementById('sgLeaderEmail');
    api.post('/leader-requests', {
      name: state.appName.trim(),
      org: state.appOrg.trim(),
      kind: state.appSpec === 'compost' ? 'collector' : 'charity',
      specialty: state.appSpec,
      neighborhood: state.appArea,
      phone: state.appPhone.trim() || '01000000000',
      email: appEmail && appEmail.value ? appEmail.value.trim() : undefined
    }).then(function () {
      state.appName = '';
      state.appOrg = '';
      state.appPhone = '';
      state.appSubmitted = true;
      saveState();
      renderApp();
      showToast(TT('Sent to Master Leader Momen Ahmed Kassem!', 'اتبعت لصاحب المنصة، وهنرد عليك في أقرب وقت.'));
    }).catch(function (err) { showToast(err.message); });
  };

  window.loginAdmin = function (e) {
    if (e) e.preventDefault();
    api.post('/auth/admin', { email: state.adminEmail.trim(), password: state.adminPass }).then(function (payload) {
      applyPayload(payload);
      state.isMasterLoggedIn = true;
      state.adminError = '';
      saveState();
      // صاحب المنصة بيدخل على لوحة واحدة فيها كل حاجة، مش على تابات متفرقة
      if (payload && payload.isOwner) { window.location.href = '/owner'; return; }
      renderApp();
      showToast(TT('Welcome, Momen Ahmed Kassem!', 'أهلاً بيك يا مؤمن!'));
    }).catch(function () {
      state.adminError = 'Invalid email or password.';
      renderWorkspace();
    });
  };

  window.approveLeader = function (reqId) {
    var req = state.pendingLeaders.find(function (r) { return r.id === reqId; });
    api.post('/admin/requests/' + encodeURIComponent(reqId) + '/approve').then(function (payload) {
      applyPayload(payload);
      saveState();
      renderApp();
      showToast(TT('Approved ', 'اتعمدت ') + (req ? req.name : 'request') + TT(' — Code #', ' — الكود #') + payload.leader.code);
    }).catch(function (err) { showToast(err.message); });
  };

  window.rejectLeader = function (reqId) {
    api.post('/admin/requests/' + encodeURIComponent(reqId) + '/reject').then(function (payload) {
      applyPayload(payload);
      saveState();
      renderApp();
      showToast(TT('Request rejected.', 'الطلب اترفض.'));
    }).catch(function (err) { showToast(err.message); });
  };

  window.completeHandover = function (id) {
    api.post('/donations/' + encodeURIComponent(id) + '/complete').then(function (payload) {
      var idx = state.donations.findIndex(function (d) { return d.id === id; });
      if (idx >= 0) state.donations[idx] = payload.donation;
      else state.donations.unshift(payload.donation);
      DB.donations = state.donations;
      state.metrics = payload.metrics;
      closeHandoverModal();
      saveState();
      renderApp();
      showToast(TT('Pickup confirmed & impact updated!', 'الاستلام اتأكد والأرقام اتحدّثت!'));
    }).catch(function (err) { showToast(err.message); });
  };

  window.lookupLeader = function (e) {
    if (e) e.preventDefault();
    var code = state.lookupCode.trim();
    if (!/^\d{5}$/.test(code)) {
      state.verifiedLeader = null;
      state.lookupError = 'Enter a 5-digit Leader code.';
      return renderWorkspace();
    }
    api.get('/leaders/lookup?code=' + encodeURIComponent(code)).then(function (payload) {
      state.verifiedLeader = payload.leader;
      state.leaderCapacity = payload.capacity || null;
      state.lookupError = '';
      if (payload.leader.kind === 'charity') state.donationStream = 'fresh';
      if (payload.leader.kind === 'collector') state.donationStream = 'spoiled';
      renderWorkspace();
      showToast(TT('Leader verified: ', 'الجمعية اتأكدت: ') + payload.leader.name);
    }).catch(function () {
      state.verifiedLeader = null;
      state.leaderCapacity = null;
      state.lookupError = 'Code #' + code + ' not found.';
      renderWorkspace();
    });
  };

  // التصفير بيمسح كل الشحنات والمطابخ والجمعيات — لازم باسورد الأدمن،
  // ومش بنسأل حد غير الأدمن أصلًا
  window.resetDemoData = function () {
    if (sessionRole !== 'admin') {
      showToast(TT('Sign in as Master Admin to reset the system.', 'ادخل كصاحب المنصة عشان تعمل تصفير للنظام.'));
      return;
    }
    var pass = window.prompt('Reset deletes every kitchen, partner, shipment and message for good, and leaves the system empty.\n\nType your admin password to confirm:');
    if (!pass) return;
    api.post('/admin/reset', { password: pass }).then(function (payload) {
      applyPayload(payload);
      var f = state.fighters.find(function (x) { return x.code === '48291'; }) || state.fighters[0];
      state.activeFighterCode = f ? f.code : '';
      state.activeLeaderCode = '10001';
      syncLocationFromActiveFighter();
      state.verifiedLeader = null;
      state.lookupCode = '';
      state.lookupError = '';
      state.appSubmitted = false;
      saveState();
      renderApp();
      showToast(TT('System reset. Everything starts empty.', 'النظام اتصفّر. كل حاجة بقت فاضية.'));
    }).catch(function (err) {
      showToast(err.status === 403 ? TT('Wrong password — the reset was cancelled.', 'كلمة السر غلط — التصفير اتلغى.') : err.message);
    });
  };

  /* ---------- 3) لو رجع لوضع المتبرع بعد ما كان جمعية/أدمن ---------- */
  // اختيار "I'm a Fighter" مش بيسجّل دخول لوحده — المطبخ لازم يدخل بكوده
  // (الدخول التلقائي كان بيخلي أي زائر يبقى مطبخ من غير ما يعرف).
  // الزائر اللي مش داخل بيتقابل بالبوابة من أول ما الصفحة تفتح، مش بواجهة مطبخ فاضية
  document.addEventListener('DOMContentLoaded', function () {
    if (!sessionRole && (state.mode === 'fighter' || state.mode === 'home')) {
      state.sgNeedsGate = true;
      if (typeof window.renderApp === 'function') window.renderApp();
    }
  });

  var originalSelectMode = window.selectMode;
  window.selectMode = function (mode) {
    if (typeof originalSelectMode === 'function') originalSelectMode(mode);
    if (mode === 'fighter' && sessionRole !== 'fighter') {
      state.sgNeedsGate = true;
      if (typeof window.renderApp === 'function') window.renderApp();
    }
  };

  /* ---------- 3.5) واجهة صغيرة للطبقة اللي بتوسّع التصميم ---------- */
  window.SG = {
    api: api,
    apply: applyPayload,
    refresh: function () { return api.get('/bootstrap').then(function (p) { applyPayload(p); renderApp(); return p; }); }
  };

  /* ---------- 4) خطوط وأيقونات محلية (لو النت مقطوع) ---------- */
  function loadScript(src) {
    return new Promise(function (resolve) {
      var el = document.createElement('script');
      el.src = src;
      el.onload = function () { resolve(true); };
      el.onerror = function () { resolve(false); };
      document.head.appendChild(el);
    });
  }

  function ensureAssets() {
    var jobs = [];
    // الخطوط من ملف محلي (نفس Inter و Plus Jakarta Sans اللي في التصميم)
    if (!document.querySelector('link[data-sg-fonts]')) {
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/vendor/fonts.css';
      link.setAttribute('data-sg-fonts', '1');
      document.head.appendChild(link);
    }
    if (typeof window.tailwind === 'undefined') jobs.push(loadScript('/vendor/tailwind.js'));
    if (typeof window.lucide === 'undefined') jobs.push(loadScript('/vendor/lucide.js'));
    if (typeof window.SG_T === 'undefined') jobs.push(loadScript('/js/i18n.js'));
    if (typeof window.sgAccept === 'undefined') jobs.push(loadScript('/js/features.js'));
    return Promise.all(jobs).then(function () {
      if (typeof window.refreshIcons === 'function') setTimeout(window.refreshIcons, 60);
    });
  }

  /* ---------- 5) الإقلاع ---------- */
  var originalRenderApp = window.renderApp;
  window.renderApp = function () {
    if (!ready) return;           // ما نرسمش بيانات وهمية قبل وصول البيانات
    return withPlaceholders(function () { return originalRenderApp.apply(window, arguments); });
  };

  function boot() {
    ensureAssets().then(function () {
      return api.get('/bootstrap');
    }).then(function (payload) {
      applyPayload(payload);
      if (payload.session && payload.session.fighter) {
        state.activeFighterCode = payload.session.fighter.code;
      } else {
        var f = state.fighters[0];
        if (f) state.activeFighterCode = f.code;
      }
      var masterLeader = state.leaders.find(function (l) { return l.isMaster; });
      if (masterLeader) state.activeLeaderCode = masterLeader.code;
      syncLocationFromActiveFighter();
      ready = true;
      renderApp();
    }).catch(function (err) {
      ready = true;
      renderApp();
      showToast(TT('Could not reach the server: ', 'مش قادر أوصل للسيرفر: ') + err.message);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
