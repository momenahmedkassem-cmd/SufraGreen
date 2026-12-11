'use strict';
// Server-side checks: auth, roles, the whole shipment lifecycle, capacity,
// rate limiting, CSV exports, audit log, backups, and the empty-database start.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { suite, ok, eq, includes, notIncludes, client, startServer, makeBackup, makePng } = require('./lib');

const PKG_VERSION = require('../package.json').version;
const KITCHEN = { code: '48291', name: 'El-Maadi Artisan Bakery' }; // F-101
const CHARITY = { code: '20455', name: 'Mahmoud Abdelrahman' };     // L-002
const COMPOST = { code: '30912' };                                   // L-003

function futureIso(hours) { return new Date(Date.now() + hours * 3600e3).toISOString(); }

async function seededSuite({ base, dataDir, adminEmail, adminPassword }) {
  const s = suite('api (seeded database)');
  const anon = client(base);
  const fighter = client(base);
  const leader = client(base);
  const admin = client(base);
  const state = {};

  // ---------- health, static pages, and the web surface ----------
  await s.check('health reports ok, database ok, writable data dir, current version', async () => {
    const r = await anon.get('/api/health');
    eq(r.status, 200, 'health status');
    eq(r.json.ok, true, 'ok');
    eq(r.json.database, 'ok', 'database');
    eq(r.json.dataDirWritable, true, 'dataDirWritable');
    eq(r.json.version, PKG_VERSION, 'version');
    eq(r.json.adminPasswordIsPlaceholder, false, 'placeholder password');
  });

  await s.check('landing page and status page load', async () => {
    const home = await anon.get('/');
    eq(home.status, 200, 'landing status');
    includes(home.text, 'SufraGreen', 'landing body');
    const st = await anon.get('/status');
    eq(st.status, 200, 'status page');
    includes(st.text, 'SufraGreen', 'status page body');
    const api = await anon.get('/api/status');
    eq(api.status, 200, 'status api');
    eq(api.json.version, PKG_VERSION, 'status api version');
    // الصفحات بتتحمّل من جذر public، فالمسار الصح /js/i18n.js.
    // (قبل كده كان الاختبار بيطلب /public/js/i18n.js ويعدّي، لأن أي مسار
    // مش موجود كان بيرجّع الواجهة بحالة 200 — يعني الاختبار كان بيكدب.)
    const js = await anon.get('/js/i18n.js');
    eq(js.status, 200, 'i18n.js');
    includes(js.text, 'SufraGreen', 'and it is really the script, not the page');
  });

  await s.check('the analytics page is admin only and carries its Arabic copy', async () => {
    const anonAnalytics = await anon.get('/admin/analytics');
    eq(anonAnalytics.status, 403, 'anonymous analytics');
    const c = client(base);
    await c.post('/api/auth/admin', { email: adminEmail, password: adminPassword });
    const r = await c.get('/admin/analytics');
    eq(r.status, 200, 'admin analytics');
    includes(r.text, 'data-ar=', 'Arabic copy is in the page');
    includes(r.text, 'تحليلات سفرة خضراء', 'Arabic heading present');
  });

  await s.check('the status page loads in Arabic and carries its English copy', async () => {
    const r = await anon.get('/status');
    eq(r.status, 200, 'status page');
    includes(r.text, 'حالة نظام SufraGreen', 'Arabic heading');
    includes(r.text, 'data-en=', 'English copy is in the page');
    includes(r.text, 'SufraGreen system status', 'English heading present');
  });

  await s.check('the public impact page loads in English and carries its Arabic copy', async () => {
    const r = await anon.get('/impact');
    eq(r.status, 200, 'impact status');
    includes(r.text, 'Food rescued from commercial kitchens', 'English heading');
    includes(r.text, 'data-ar=', 'Arabic copy is in the page');
    includes(r.text, 'أكل اتنقذ من مطابخ ومحلات تجارية', 'Arabic heading present');
  });

  await s.check('the database file is never served over the web', async () => {
    const r = await anon.get('/data/sufragreen.db');
    notIncludes(r.buf.slice(0, 15).toString('latin1'), 'SQLite format 3', 'served bytes');
  });

  await s.check('a cross-site POST is refused', async () => {
    const r = await anon.req('POST', '/api/auth/fighter', { code: KITCHEN.code }, { origin: 'https://evil.example' });
    eq(r.status, 403, 'cross-site status');
  });

  // ---------- anonymous visitor ----------
  await s.check('an anonymous visitor gets no session and sees the public data', async () => {
    const r = await anon.get('/api/bootstrap');
    eq(r.status, 200, 'bootstrap status');
    eq(r.json.session, null, 'session');
    eq(r.json.fighters.length, 6, 'kitchen count');
    ok(r.json.metrics && typeof r.json.metrics === 'object', 'metrics present');
  });

  await s.check('partner codes are masked for anonymous visitors', async () => {
    const r = await anon.get('/api/bootstrap');
    const codes = r.json.leaders.map((l) => String(l.code));
    ok(codes.every((c) => !/^\d{5}$/.test(c)), 'no raw 5-digit partner code in public payload: ' + codes.join(','));
  });

  await s.check('sending food while signed out is refused', async () => {
    const r = await anon.post('/api/donations', { leaderCode: CHARITY.code, itemsDesc: 'x', weightKg: 5 });
    eq(r.status, 403, 'anonymous send');
  });

  // ---------- kitchen sign-in ----------
  await s.check('a wrong kitchen code is refused with a clear message', async () => {
    const r = await anon.post('/api/auth/fighter', { code: '00000' });
    eq(r.status, 404, 'wrong code status');
    includes(r.json.error, 'kitchen code', 'message');
  });

  await s.check('a real kitchen code signs in and the session cookie is HttpOnly', async () => {
    const r = await fighter.post('/api/auth/fighter', { code: KITCHEN.code });
    eq(r.status, 200, 'sign-in status');
    eq(r.json.session.role, 'fighter', 'role');
    eq(r.json.session.fighter.name, KITCHEN.name, 'kitchen name');
    const cookie = r.setCookies.join(' ');
    includes(cookie, 'HttpOnly', 'cookie flags');
    includes(cookie, 'SameSite', 'cookie flags');
    ok(fighter.cookie().startsWith('sg_sid='), 'cookie stored');
  });

  // ---------- sending a shipment ----------
  await s.check('a shipment with no description is refused', async () => {
    const r = await fighter.post('/api/donations', { leaderCode: CHARITY.code, weightKg: 5, useBy: futureIso(6) });
    eq(r.status, 400, 'status');
    includes(r.json.error, 'food', 'message');
  });

  await s.check('a shipment with zero weight is refused', async () => {
    const r = await fighter.post('/api/donations', { leaderCode: CHARITY.code, itemsDesc: 'Bread', weightKg: 0, useBy: futureIso(6) });
    eq(r.status, 400, 'status');
  });

  await s.check('a use-by time in the past is refused', async () => {
    const r = await fighter.post('/api/donations', {
      leaderCode: CHARITY.code, itemsDesc: 'Bread', weightKg: 4, useBy: new Date(Date.now() - 3600e3).toISOString()
    });
    eq(r.status, 400, 'status');
    includes(r.json.error, 'use-by', 'message');
  });

  await s.check('a valid shipment is created as Pending Pickup with a PIN', async () => {
    const r = await fighter.post('/api/donations', {
      leaderCode: CHARITY.code,
      itemsDesc: 'Fresh bread and pastries',
      weightKg: 12,
      stream: 'fresh',
      useBy: futureIso(6),
      safetyOk: true,
      allergens: ['gluten', 'dairy'],
      dietary: ['halal']
    });
    eq(r.status, 201, 'status');
    const d = r.json.donation;
    ok(/^DON-\d+$/.test(d.id), 'donation id: ' + d.id);
    eq(d.status, 'Pending Pickup', 'status');
    ok(/^\d{4}$/.test(String(d.pin)), 'pin is 4 digits');
    eq(d.weightKg, 12, 'weight');
    state.donation = d.id;
  });

  // ---------- partner side: capacity, accept, messages ----------
  await s.check('a partner code signs in as leader', async () => {
    const r = await leader.post('/api/auth/leader', { code: CHARITY.code });
    eq(r.status, 200, 'status');
    eq(r.json.session.role, 'leader', 'role');
  });

  await s.check('a partner cannot sign in with a kitchen code', async () => {
    const c = client(base);
    const r = await c.post('/api/auth/leader', { code: KITCHEN.code });
    eq(r.status, 404, 'status');
  });

  await s.check('the daily capacity guard refuses a shipment over the limit', async () => {
    const set = await leader.post('/api/capacity', { kg: 1 });
    eq(set.status, 200, 'capacity set');
    const r = await fighter.post('/api/donations', {
      leaderCode: CHARITY.code, itemsDesc: 'Too much food', weightKg: 5, useBy: futureIso(6)
    });
    eq(r.status, 409, 'over capacity status');
    includes(r.json.error, 'capacity', 'message');
    const clear = await leader.post('/api/capacity', { kg: 0 });
    eq(clear.status, 200, 'capacity cleared');
  });

  await s.check('an out-of-range capacity value is refused', async () => {
    const r = await leader.post('/api/capacity', { kg: 999999 });
    eq(r.status, 400, 'status');
  });

  await s.check('a partner accepts the pickup with a window', async () => {
    const r = await leader.post('/api/donations/' + state.donation + '/accept', { eta: '6:00 - 8:00 PM' });
    eq(r.status, 200, 'status');
    eq(r.json.donation.status, 'Accepted', 'status');
    eq(r.json.donation.eta, '6:00 - 8:00 PM', 'eta');
  });

  await s.check('accepting the same pickup twice is refused', async () => {
    const r = await leader.post('/api/donations/' + state.donation + '/accept', { eta: '7 PM' });
    eq(r.status, 400, 'status');
  });

  await s.check('the two sides can message each other on a shipment', async () => {
    const empty = await fighter.post('/api/donations/' + state.donation + '/messages', { body: '   ' });
    eq(empty.status, 400, 'empty message');
    const sent = await fighter.post('/api/donations/' + state.donation + '/messages', { body: 'Ask for Chef Hany at the back door.' });
    eq(sent.status, 201, 'send status');
    const seen = await leader.get('/api/donations/' + state.donation + '/messages');
    eq(seen.status, 200, 'read status');
    ok(seen.json.messages.some((m) => /Chef Hany/.test(m.body)), 'partner can read the message');
  });

  await s.check('a stranger cannot read a shipment conversation', async () => {
    const other = client(base);
    await other.post('/api/auth/leader', { code: COMPOST.code });
    const r = await other.get('/api/donations/' + state.donation + '/messages');
    eq(r.status, 403, 'status');
  });

  await s.check('the handover is confirmed with a photo and the proof is served', async () => {
    const png = makePng(64);
    ok(png.length > 512, 'test photo is over the 512-byte floor (' + png.length + ' bytes)');
    const done = await fighter.post('/api/donations/' + state.donation + '/complete', { proof: 'data:image/png;base64,' + png.toString('base64') });
    eq(done.status, 200, 'status');
    eq(done.json.donation.status, 'Completed', 'status');
    ok(done.json.donation.proof, 'proof recorded');
    const img = await fighter.get('/api/donations/' + state.donation + '/proof');
    eq(img.status, 200, 'proof status');
    includes(img.headers.get('content-type'), 'image/png', 'proof content type');
    const anonImg = await anon.get('/api/donations/' + state.donation + '/proof');
    eq(anonImg.status, 403, 'anonymous proof access');
  });

  await s.check('a confirmed handover earns the kitchen points', async () => {
    const r = await fighter.get('/api/points');
    eq(r.status, 200, 'status');
    eq(r.json.rates.fresh, 20, 'default points per kilo for fresh surplus');
    eq(r.json.rates.scraps, 5, 'default points per kilo for scraps');
    eq(r.json.balance, 240, '12 kg of fresh surplus at 20 a kilo');
    ok(r.json.history.length >= 1, 'history has the earning');
    eq(r.json.history[0].delta, 240, 'history delta');
    eq(r.json.history[0].reason, 'earn', 'history reason');
    const anonPoints = await anon.get('/api/points');
    eq(anonPoints.status, 401, 'a visitor cannot read a balance');
  });

  await s.check('the owner sets the rates and the next handover pays them', async () => {
    const signin = await admin.post('/api/auth/admin', { email: adminEmail, password: adminPassword });
    eq(signin.status, 200, 'the owner signs in for the points checks');
    const set = await admin.post('/api/admin/points-config', { fresh_rate: 10, scraps_rate: 3 });
    eq(set.status, 200, 'status');
    eq(set.json.rates.fresh, 10, 'fresh rate saved');
    eq(set.json.rates.scraps, 3, 'scraps rate saved');
    const made = await fighter.post('/api/donations', {
      leaderCode: CHARITY.code, itemsDesc: 'Two kilos of rice', weightKg: 2, stream: 'fresh', useBy: futureIso(6), safetyOk: true
    });
    eq(made.status, 201, 'second donation created');
    const done = await fighter.post('/api/donations/' + made.json.donation.id + '/complete', {});
    eq(done.status, 200, 'second handover confirmed');
    const after = await fighter.get('/api/points');
    eq(after.json.balance, 260, '240 plus 2 kg at the new rate');
    const bad = await admin.post('/api/admin/points-config', { fresh_rate: -5, scraps_rate: 3 });
    eq(bad.status, 400, 'a negative rate is refused');
  });

  await s.check('the example rewards are marked as examples and cannot be redeemed', async () => {
    const r = await fighter.get('/api/rewards');
    eq(r.status, 200, 'status');
    ok(r.json.rewards.length >= 5, 'the catalogue is there');
    ok(r.json.rewards.every((x) => x.isDemo), 'every seeded reward is marked as an example');
    const brands = Array.from(new Set(r.json.rewards.map((x) => x.brand)));
    eq(brands.length, 5, 'exactly five example partners');
    const redeem = await fighter.post('/api/rewards/redeem', { reward_id: r.json.rewards[0].id });
    eq(redeem.status, 400, 'an example cannot be redeemed');
    includes(redeem.json.error || '', 'example', 'the refusal says it is an example');
  });

  await s.check('a real reward can be added by the owner and redeemed for a voucher', async () => {
    const made = await admin.post('/api/admin/rewards', { brand: 'Test Cafe', item: 'Free coffee', cost: 100 });
    eq(made.status, 200, 'status');
    const reward = made.json.rewards.find((x) => x.brand === 'Test Cafe');
    ok(reward && !reward.isDemo, 'the new reward is not marked as an example');
    const redeem = await fighter.post('/api/rewards/redeem', { reward_id: reward.id });
    eq(redeem.status, 201, 'redeemed');
    ok(/^[A-Z0-9]{8}$/.test(redeem.json.voucher.code), 'voucher code shape: ' + redeem.json.voucher.code);
    eq(redeem.json.balance, 160, 'balance after spending 100');
    ok(new Date(redeem.json.voucher.expiresAt) > new Date(), 'the voucher has a future expiry');
    state.voucher = redeem.json.voucher;
    const tooExpensive = await fighter.post('/api/rewards/redeem', { reward_id: reward.id });
    eq(tooExpensive.status, 201, 'a second coffee is affordable');
    state.voucher2 = tooExpensive.json.voucher;
  });

  await s.check('the owner voids a voucher and the points come back', async () => {
    const list = await admin.get('/api/admin/rewards');
    eq(list.status, 200, 'owner can read the catalogue');
    ok(list.json.vouchers.some((v) => v.id === state.voucher.id), 'the issued voucher is in the owner list');
    const back = await fighter.get('/api/points');
    eq(back.json.balance, 60, 'two coffees spent 200');
    const voided = await admin.post('/api/admin/vouchers/' + state.voucher2.id + '/void', {});
    eq(voided.status, 200, 'status');
    eq(voided.json.vouchers.find((v) => v.id === state.voucher2.id).status, 'void', 'voucher is void');
    const refunded = await fighter.get('/api/points');
    eq(refunded.json.balance, 160, 'the points came back');
    const twice = await admin.post('/api/admin/vouchers/' + state.voucher2.id + '/void', {});
    eq(twice.status, 400, 'voiding twice is refused');
  });

  await s.check('push notifications can be switched on per device', async () => {
    const key = await anon.get('/api/push/key');
    eq(key.status, 200, 'the public VAPID key is served');
    ok(/^[A-Za-z0-9_-]{80,}$/.test(key.json.key || ''), 'the key looks like a P-256 public key');
    const anonSub = await anon.post('/api/push/subscribe', { subscription: { endpoint: 'https://example.invalid/x' } });
    eq(anonSub.status, 401, 'a visitor cannot subscribe');
    const sub = await fighter.post('/api/push/subscribe', { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/test-endpoint-1', keys: { p256dh: 'x', auth: 'y' } } });
    eq(sub.status, 201, 'a kitchen can subscribe');
    const pending = await fighter.get('/api/push/pending');
    eq(pending.status, 200, 'the pending endpoint answers');
    const anonPending = await anon.get('/api/push/pending');
    eq(anonPending.status, 401, 'a visitor cannot read the queue');
    const test = await admin.post('/api/admin/push/test', {});
    eq(test.status, 200, 'the owner can send a test push');
    const notOwner = await leader.post('/api/admin/push/test', {});
    eq(notOwner.status, 403, 'a partner cannot send a test push');
  });

  await s.check('the owner can cancel a stuck shipment, and the points it earned come back', async () => {
    const k = client(base);
    await k.post('/api/auth/fighter', { code: KITCHEN.code });
    const created = await k.post('/api/donations', {
      leaderCode: CHARITY.code, stream: 'fresh', itemsDesc: 'Cancel me', weightKg: 4,
      useBy: new Date(Date.now() + 6 * 36e5).toISOString(), safetyOk: true
    });
    eq(created.status, 201, 'created');
    const id = created.json.donation.id;
    const pin = created.json.donation.pin;
    const before = (await k.get('/api/points')).json.balance;
    const p2 = client(base);
    await p2.post('/api/auth/leader', { code: CHARITY.code });
    eq((await p2.post('/api/donations/' + id + '/accept', { eta: '8 PM' })).status, 200, 'accepted');
    const done = await p2.post('/api/donations/' + id + '/complete', { pin: pin });
    eq(done.status, 200, 'completed');
    const earned = (await k.get('/api/points')).json.balance - before;
    ok(earned > 0, 'the kitchen earned points: ' + earned);
    const noConfirm = await admin.post('/api/admin/shipments/' + id + '/cancel', { reason: 'test' });
    eq(noConfirm.status, 400, 'a completed shipment needs confirmation');
    const cancelled = await admin.post('/api/admin/shipments/' + id + '/cancel', { reason: 'test', confirm_completed: true });
    eq(cancelled.status, 200, 'cancelled');
    eq(cancelled.json.donation.status, 'Cancelled', 'the status is cancelled');
    eq(cancelled.json.pointsReversed, earned, 'the points came back');
    const after = (await k.get('/api/points')).json.balance;
    eq(after, before, 'the kitchen balance is back where it was');
    const again = await admin.post('/api/admin/shipments/' + id + '/cancel', {});
    eq(again.status, 400, 'cancelling twice is refused');
    const kitchenCancel = await k.post('/api/admin/shipments/' + id + '/cancel', {});
    eq(kitchenCancel.status, 403, 'a kitchen cannot cancel shipments');
  });

  await s.check('terms and privacy are real pages, in Arabic, linked from the public page', async () => {
    const terms = await anon.get('/terms');
    eq(terms.status, 200, 'terms');
    includes(terms.text, 'شروط الاستخدام', 'terms title');
    includes(terms.text, 'النقاط', 'terms covers the points programme');
    const privacy = await anon.get('/privacy');
    eq(privacy.status, 200, 'privacy');
    includes(privacy.text, 'الخصوصية', 'privacy title');
    includes(privacy.text, 'مين بيشوف إيه', 'privacy says who sees what');
    const impact = await anon.get('/impact');
    includes(impact.text, 'href="/terms"', 'the public page links the terms');
    includes(impact.text, 'href="/privacy"', 'and the privacy page');
    notIncludes(terms.text, 'momenahmedkassem@gmail.com', 'his email is not published on the terms page');
  });

  await s.check('a wrong address answers 404 instead of pretending the page exists', async () => {
    const miss = await anon.get('/no-such-page-here');
    eq(miss.status, 404, 'an unknown page is a 404');
    includes(miss.text, 'الصفحة مش موجودة', 'the 404 page is in Arabic');
    includes(miss.text, 'افتح الصفحة الرئيسية', 'and offers a way back');
    const missingAsset = await anon.get('/js/nope-not-here.js');
    eq(missingAsset.status, 404, 'a missing script is a 404 too');
    const home = await anon.get('/');
    eq(home.status, 200, 'the home page still works');
    const status = await anon.get('/status');
    eq(status.status, 200, 'the status page still works');
  });

  await s.check('the owner can run a health check on demand, and only the owner', async () => {
    const anonCheck = await anon.post('/api/admin/health/check', {});
    eq(anonCheck.status, 401, 'a visitor cannot run a health check');
    const notOwner = await fighter.post('/api/admin/health/check', {});
    eq(notOwner.status, 403, 'a kitchen cannot run a health check');
    const r = await admin.post('/api/admin/health/check', {});
    eq(r.status, 200, 'status');
    eq(r.json.ok, true, 'a healthy install reports no problems');
    eq(Array.isArray(r.json.problems), true, 'problems is a list');
    eq(r.json.problems.length, 0, 'nothing to report');
    eq(typeof r.json.devices, 'number', 'the device count comes back');
    const page = await admin.get('/owner');
    eq(page.status, 200, 'owner page');
    includes(page.text, 'فحص النظام', 'the owner page shows the health card');
    includes(page.text, 'كله تمام', 'and says the last check was clean');
  });

  await s.check('a real problem at check time reaches the owner once, not every hour', async () => {
    const fsx = require('node:fs');
    const bdir = path.join(dataDir, 'backups');
    fsx.mkdirSync(bdir, { recursive: true });
    // نسخة قديمة (٣ أيام) عشان الفحص يلاقي حاجة تستاهل تنبيه
    const stale = path.join(bdir, 'sufragreen-2099-01-01-000000.db');
    fsx.writeFileSync(stale, 'not really a database');
    const threeDaysAgo = new Date(Date.now() - 3 * 864e5);
    fsx.utimesSync(stale, threeDaysAgo, threeDaysAgo);
    try {
      const first = await admin.post('/api/admin/health/check', {});
      eq(first.status, 200, 'status');
      eq(first.json.ok, false, 'a stale backup counts as a problem');
      ok(first.json.problems.some((p) => p.code === 'oldbackup'), 'the problem is named');
      eq(first.json.alerted, true, 'the owner is alerted the first time');
      // الصندوق فيه إشعارات قديمة من فحوصات تانية — بنقرا لحد ما نلاقي تنبيه الفحص
      const seen = [];
      for (let i = 0; i < 12; i++) {
        const pending = await admin.get('/api/push/pending');
        eq(pending.status, 200, 'the owner reads the push queue');
        if (!pending.json.item) break;
        seen.push(pending.json.item.title);
      }
      ok(seen.some((t) => String(t).includes('فحص النظام')), 'the alert reaches the owner in Arabic: got ' + JSON.stringify(seen));
      const second = await admin.post('/api/admin/health/check', {});
      eq(second.json.alerted, false, 'the same problem does not alert again within six hours');
    } finally {
      fsx.rmSync(stale, { force: true });
    }
    const clean = await admin.post('/api/admin/health/check', {});
    eq(clean.json.ok, true, 'once the stale copy is gone the check is clean again');
  });

  await s.check("the owner's own phone is the one that gets the owner notifications", async () => {
    const sub = await admin.post('/api/push/subscribe', {
      subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/owner-phone-1', keys: { p256dh: 'x', auth: 'y' } }
    });
    eq(sub.status, 201, 'the owner can switch notifications on');
    const test = await admin.post('/api/admin/push/test', {});
    eq(test.status, 200, 'status');
    ok(test.json.subscriptions >= 1, 'the test counts the owner device: got ' + test.json.subscriptions);
    const seen = [];
    for (let i = 0; i < 12; i++) {
      const pending = await admin.get('/api/push/pending');
      eq(pending.status, 200, 'status');
      if (!pending.json.item) break;
      seen.push(pending.json.item.title);
    }
    ok(seen.some((t) => String(t).includes('إشعار')), 'the owner reads his own queue: got ' + JSON.stringify(seen));
  });

  await s.check('a missing database file does not come up silently as an empty system', async () => {
    const { execFileSync } = require('node:child_process');
    const fsx = require('node:fs');
    const osx = require('node:os');
    const pathx = require('node:path');
    const root = pathx.join(__dirname, '..');
    const runDb = (dir) => execFileSync(process.execPath, ['--no-warnings', '-e',
      'const d=require("./server/db"); console.log(JSON.stringify({recreated:d.databaseRecreated()}));'],
      { cwd: root, env: Object.assign({}, process.env, { SG_DATA_DIR: dir, SG_LOG_LEVEL: 'silent' }), encoding: 'utf8' });

    // قاعدة جديدة جنب نسخ احتياطية قديمة = علامة واضحة
    const dir = fsx.mkdtempSync(pathx.join(osx.tmpdir(), 'sg-recreated-'));
    fsx.mkdirSync(pathx.join(dir, 'backups'), { recursive: true });
    fsx.writeFileSync(pathx.join(dir, 'backups', 'old-backup.db'), 'x');
    includes(runDb(dir), '"recreated":true', 'the flag is set when a database is recreated next to old backups');

    // ملف تالف = يوقف بmessage مفهوم، مش يكمل
    const bad = fsx.mkdtempSync(pathx.join(osx.tmpdir(), 'sg-corrupt-'));
    fsx.writeFileSync(pathx.join(bad, 'sufragreen.db'), 'not a database at all');
    let corrupt = null;
    try { runDb(bad); } catch (e) { corrupt = e; }
    ok(!!corrupt, 'a corrupt database stops the server');
    includes(String((corrupt && (corrupt.stderr || corrupt.stdout)) || ''), 'npm run restore', 'the message says how to restore');
  });

  await s.check('a kitchen that lost its code can ask for it, and the owner sees the request', async () => {
    const anon2 = client(base);
    const bad = await anon2.post('/api/code-requests', { kind: 'fighter', name: 'X', phone: '12' });
    eq(bad.status, 400, 'a short phone number is refused');
    const req = await anon2.post('/api/code-requests', { kind: 'fighter', name: 'El-Maadi Artisan Bakery', phone: '01012345678' });
    eq(req.status, 201, 'the request is accepted');
    const list = await admin.get('/api/admin/code-requests');
    eq(list.status, 200, 'the owner can read the queue');
    const mine = list.json.requests.find((r) => r.name === 'El-Maadi Artisan Bakery');
    ok(!!mine, 'the request is in the queue');
    eq(mine.phone, '201012345678', 'the phone is stored in the WhatsApp shape');
    const done = await admin.post('/api/admin/code-requests/' + mine.id + '/done', {});
    eq(done.status, 200, 'the owner closes the request');
    const after = await admin.get('/api/admin/code-requests');
    eq(after.json.requests.find((r) => r.id === mine.id).status, 'done', 'it is marked done');
    const notOwner = await leader.get('/api/admin/code-requests');
    eq(notOwner.status, 403, 'a partner cannot read the queue');
  });

  await s.check('a partner cannot touch the rewards catalogue', async () => {
    const r = await leader.post('/api/admin/rewards', { brand: 'X', item: 'Y', cost: 10 });
    eq(r.status, 403, 'a partner is refused');
    const cfg = await leader.post('/api/admin/points-config', { fresh_rate: 999, scraps_rate: 999 });
    eq(cfg.status, 403, 'a partner cannot change the rates');
  });

  await s.check('a text file renamed as a photo is refused', async () => {
    const r = await fighter.post('/api/donations', {
      leaderCode: CHARITY.code, itemsDesc: 'Rolls', weightKg: 3, useBy: futureIso(5)
    });
    eq(r.status, 201, 'donation created');
    const fake = await fighter.post('/api/donations/' + r.json.donation.id + '/complete', {
      proof: 'data:image/png;base64,' + Buffer.from('this is not really a png, just text pretending').toString('base64')
    });
    eq(fake.status, 400, 'status');
    state.second = r.json.donation.id;
  });

  await s.check('a partner can decline with a reason', async () => {
    const r = await leader.post('/api/donations/' + state.second + '/decline', { reason: 'No van available tonight' });
    eq(r.status, 200, 'status');
    eq(r.json.donation.status, 'Declined', 'status');
    eq(r.json.donation.declineReason, 'No van available tonight', 'reason');
  });

  await s.check('an offer past its use-by time cannot be accepted', async () => {
    const made = await fighter.post('/api/donations', {
      leaderCode: CHARITY.code, itemsDesc: 'Rice trays', weightKg: 6, useBy: futureIso(3)
    });
    eq(made.status, 201, 'donation created');
    const id = made.json.donation.id;
    const db = new DatabaseSync(path.join(dataDir, 'sufragreen.db'));
    db.prepare('UPDATE donations SET use_by = ? WHERE id = ?').run(new Date(Date.now() - 3600e3).toISOString(), id);
    db.close();
    const r = await leader.post('/api/donations/' + id + '/accept', { eta: '8 PM' });
    eq(r.status, 409, 'status');
    includes(r.json.error, 'use-by', 'message');
  });

  // ---------- admin ----------
  await s.check('a wrong admin password is refused', async () => {
    const r = await admin.post('/api/auth/admin', { email: adminEmail, password: 'definitely-wrong' });
    eq(r.status, 401, 'status');
  });

  await s.check('the admin signs in and sees the master dashboard', async () => {
    const r = await admin.post('/api/auth/admin', { email: adminEmail, password: adminPassword });
    eq(r.status, 200, 'status');
    eq(r.json.session.role, 'admin', 'role');
    eq(r.json.isMasterLoggedIn, true, 'master');
    eq(r.json.warnings.adminPasswordIsPlaceholder, false, 'placeholder warning');
  });

  await s.check('a kitchen session cannot read the audit log', async () => {
    const r = await fighter.get('/api/admin/audit');
    eq(r.status, 403, 'status');
  });

  await s.check('a fighter registers with a kind, and the kind comes back', async () => {
    const c = client(base);
    const made = await c.post('/api/fighters', { name: 'Balcony Bakery', kind: 'bakery', neighborhood: 'Maadi' });
    eq(made.status, 201, 'register');
    eq(made.json.fighter.kind, 'bakery', 'kind');
    eq(made.json.fighter.kindLabel, 'Bakery', 'kind label');
    const dflt = await client(base).post('/api/fighters', { name: 'No Kind Kitchen', kind: 'not-a-kind' });
    eq(dflt.status, 201, 'register with a bad kind');
    eq(dflt.json.fighter.kind, 'kitchen', 'falls back to kitchen');
  });

  await s.check('the phone gets Arabic when the owner approves a kitchen', async () => {
    const c = client(base);
    const made = await c.post('/api/fighters', { name: 'Arabic Notice Kitchen', kind: 'kitchen', neighborhood: 'Maadi' });
    eq(made.status, 201, 'register');
    await admin.post('/api/admin/fighters/' + made.json.fighter.id + '/approve', {});
    const seen = [];
    for (let i = 0; i < 12; i++) {
      const p = await c.get('/api/push/pending');
      if (!p.json || !p.json.item) break;
      seen.push(p.json.item.title + ' | ' + (p.json.item.body || ''));
    }
    const approval = seen.find((t) => t.indexOf('مطبخك اتوافق') !== -1);
    ok(!!approval, 'the approval notice is in Arabic: ' + JSON.stringify(seen));
    const latin = approval.replace(/[\d#·]+/g, '').match(/[A-Za-z]{3,}/g) || [];
    eq(latin.length, 0, 'no English left in the approval notice: ' + JSON.stringify(latin));
  });

  await s.check('a kitchen that registers itself waits for the owner before its first pickup', async () => {
    const c = client(base);
    const made = await c.post('/api/fighters', { name: 'Self Registered Kitchen', kind: 'kitchen', neighborhood: 'Dokki' });
    eq(made.status, 201, 'register');
    eq(made.json.fighter.approved, false, 'it starts unapproved');
    const blocked = await c.post('/api/donations', {
      leaderCode: CHARITY.code, itemsDesc: 'Too early', weightKg: 3, useBy: futureIso(6), safetyOk: true
    });
    eq(blocked.status, 403, 'a pending kitchen cannot post a pickup');
    includes(blocked.json.error, 'approve', 'and the message says why');
    const notOwner = await leader.post('/api/admin/fighters/' + made.json.fighter.id + '/approve', {});
    eq(notOwner.status, 403, 'a partner cannot approve a kitchen');
    const approved = await admin.post('/api/admin/fighters/' + made.json.fighter.id + '/approve', {});
    eq(approved.status, 200, 'the owner can approve it');
    eq(approved.json.fighter.approved, true, 'it is approved now');
    const twice = await admin.post('/api/admin/fighters/' + made.json.fighter.id + '/approve', {});
    eq(twice.status, 400, 'approving twice is refused');
    const allowed = await c.post('/api/donations', {
      leaderCode: CHARITY.code, itemsDesc: 'Now it can', weightKg: 3, useBy: futureIso(6), safetyOk: true
    });
    eq(allowed.status, 201, 'and now it can post');
  });

  await s.check('a kitchen keeps the kind it chose, and the email it left is kept for later', async () => {
    const c = client(base);
    const made = await c.post('/api/fighters', {
      name: 'Bakery Through The App', category: 'bakery', neighborhood: 'Zamalek', email: 'owner@bakery.example'
    });
    eq(made.status, 201, 'register');
    eq(made.json.fighter.kind, 'bakery', 'the kind the form sent is kept');
    const page = await admin.get('/owner');
    includes(page.text, 'owner@bakery.example', 'the email shows on the owner page');
    const applied = await client(base).post('/api/leader-requests', {
      name: 'New Charity', org: 'Food Bank', kind: 'charity', phone: '01000000009', email: 'charity@example.org'
    });
    eq(applied.status, 201, 'application');
    const page2 = await admin.get('/owner');
    includes(page2.text, 'charity@example.org', 'the application email shows too');
  });

  await s.check('a new kitchen and a new application also reach the owner by email', async () => {
    const fsx = require('node:fs');
    const osx = require('node:os');
    const box = fsx.mkdtempSync(path.join(osx.tmpdir(), 'sgmail-'));
    const out = path.join(box, 'out.txt');
    const fake = path.join(box, 'fake-sendmail.sh');
    fsx.writeFileSync(fake, '#!/bin/sh\ncat >> ' + out + '\n');
    fsx.chmodSync(fake, 0o755);
    const srv2 = await startServer({
      port: Number(process.env.SG_TEST_PORT || 3171) + 3,
      dataDir: path.join(box, 'data'),
      label: 'mail server',
      env: {
        SG_SEED_DEMO: '1', SG_ADMIN_EMAIL: 'owner@example.com', SG_ADMIN_PASSWORD: 'OwnerPass12345',
        SG_SESSION_SECRET: 'mail-secret', SG_SENDMAIL: fake, SG_MAIL_FROM: 'sufragreen@alwaysdata.net'
      }
    });
    try {
      const c = client(srv2.base);
      const made = await c.post('/api/fighters', { name: 'Mail Test Kitchen', kind: 'bakery', neighborhood: 'Maadi', email: 'kitchen@example.com' });
      eq(made.status, 201, 'register');
      await client(srv2.base).post('/api/leader-requests', { name: 'Mail Test Charity', org: 'Bank', kind: 'charity', phone: '01000000001' });
      await new Promise((r) => setTimeout(r, 600));
      const text = fsx.existsSync(out) ? fsx.readFileSync(out, 'utf8') : '';
      includes(text, 'To: owner@example.com', 'it is addressed to the owner');
      includes(text, 'Mail Test Kitchen', 'the kitchen is named');
      includes(text, 'kitchen@example.com', 'and its email is in the message');
      includes(text, 'Mail Test Charity', 'the application is there too');
    } finally {
      await srv2.stop();
    }
  });

  await s.check('an unknown kitchen category from the database does not break the client', async () => {
    const { DatabaseSync } = require('node:sqlite');
    const dbx = new DatabaseSync(path.join(dataDir, 'sufragreen.db'));
    dbx.prepare("UPDATE fighters SET category = 'flat' WHERE name = 'Bakery Through The App'").run();
    dbx.close();
    const b = await anon.get('/api/bootstrap');
    eq(b.status, 200, 'bootstrap');
    const f = (b.json.fighters || []).find((x) => x.name === 'Bakery Through The App');
    ok(!!f, 'the kitchen is there');
    eq(f.category, 'kitchen', 'the client gets a category it knows');
  });

  await s.check('a kitchen stays signed in far longer than the owner does', async () => {
    const k = client(base);
    const r = await k.post('/api/auth/fighter', { code: KITCHEN.code });
    eq(r.status, 200, 'kitchen sign-in');
    const kAge = Number((/Max-Age=([0-9]+)/.exec((r.setCookies || []).join(' ')) || [])[1] || 0);
    ok(kAge > 90 * 86400, 'the kitchen cookie lasts months: ' + kAge);
    const a = client(base);
    const ar = await a.post('/api/auth/admin', { email: adminEmail, password: adminPassword });
    eq(ar.status, 200, 'admin sign-in');
    const aAge = Number((/Max-Age=([0-9]+)/.exec((ar.setCookies || []).join(' ')) || [])[1] || 0);
    ok(aAge > 0 && aAge <= 31 * 86400, 'the owner cookie stays at a month: ' + aAge);
    ok(kAge > aAge, 'the kitchen lasts longer than the owner');
  });

  await s.check('a partner applies as charity or collector, and the kind survives approval', async () => {
    const applied = await client(base).post('/api/leader-requests', {
      name: 'Hand Collector', org: 'Solo', kind: 'collector', neighborhood: 'Dokki', phone: '01000000000'
    });
    eq(applied.status, 201, 'application');
    eq(applied.json.request.kind, 'collector', 'kind on the request');
    const approved = await admin.post('/api/admin/requests/' + applied.json.request.id + '/approve', {});
    eq(approved.status, 200, 'approve');
    eq(approved.json.leader.kind, 'collector', 'kind on the new partner');
    eq(approved.json.leader.kindLabel, 'Collector', 'label');
  });

  await s.check('the partners export carries the kind, not the old specialty', async () => {
    const r = await admin.get('/api/admin/export-leaders.csv');
    eq(r.status, 200, 'export');
    const header = r.text.replace(/^\uFEFF/, '').split('\r\n')[0];
    includes(header, 'kind', 'header');
    notIncludes(header, 'specialty', 'header');
  });

  await s.check('the owner has the destructive powers and an ordinary admin does not', async () => {
    const ownerToggle = await admin.post('/api/admin/partners/99999/toggle', {});
    eq(ownerToggle.status, 404, 'owner reaches the partner toggle');
    const ownerReset = await admin.post('/api/admin/reset', { password: 'not-the-password' });
    eq(ownerReset.status, 403, 'owner reaches the reset (only the password stops it)');
    const made = await admin.post('/api/admin/admins', { name: 'Ops Admin', email: 'ops@example.com', password: 'OpsPass12345' });
    eq(made.status, 201, 'owner can add a user');

    const ops = client(base);
    const signin = await ops.post('/api/auth/admin', { email: 'ops@example.com', password: 'OpsPass12345' });
    eq(signin.status, 200, 'the new admin can sign in');
    eq(signin.json.session.role, 'admin', 'and is a normal admin');
    eq(signin.json.isOwner, false, 'not the owner');

    const opsToggle = await ops.post('/api/admin/partners/99999/toggle', {});
    eq(opsToggle.status, 403, 'an ordinary admin cannot suspend a partner');
    const opsAdd = await ops.post('/api/admin/admins', { name: 'X', email: 'x@example.com', password: 'Xpass12345' });
    eq(opsAdd.status, 403, 'an ordinary admin cannot add a user');
    const opsReset = await ops.post('/api/admin/reset', { password: 'OpsPass12345' });
    eq(opsReset.status, 403, 'an ordinary admin cannot reset the system');
    const opsApprove = await ops.post('/api/admin/requests/REQ-501/approve', {});
    eq(opsApprove.status, 403, 'an ordinary admin cannot approve a partner');
    const opsAudit = await ops.get('/api/admin/audit');
    eq(opsAudit.status, 200, 'an ordinary admin can still read the audit log');
    const opsExport = await ops.get('/api/admin/export.csv');
    eq(opsExport.status, 200, 'and still export');
  });

  await s.check('the owner can add a partner directly and edit it; an ordinary admin cannot', async () => {
    const made = await admin.post('/api/admin/partners', { name: 'Nile Hand Collectors', org: 'Zamalek', kind: 'collector', neighborhood: 'Zamalek' });
    eq(made.status, 201, 'create');
    eq(made.json.leader.kind, 'collector', 'kind on the new partner');
    ok(/^\d{5}$/.test(String(made.json.leader.code)), 'a 5-digit code was issued');
    const code = made.json.leader.code;

    const signedIn = await client(base).post('/api/auth/leader', { code });
    eq(signedIn.status, 200, 'the new partner can sign in with its code');
    eq(signedIn.json.session.role, 'leader', 'as a partner');

    const edited = await admin.post('/api/admin/partners/' + code + '/edit', { name: 'Nile Collectors', org: 'Zamalek & Downtown', kind: 'charity' });
    eq(edited.status, 200, 'edit');
    eq(edited.json.leader.name, 'Nile Collectors', 'new name');
    eq(edited.json.leader.kind, 'charity', 'new kind');
    const bootstrapAfter = await admin.get('/api/bootstrap');
    const seen = bootstrapAfter.json.leaders.find((l) => String(l.code) === String(code));
    ok(!!seen && seen.kindLabel === 'Charity', 'the change is visible to everyone');

    const ops = client(base);
    await ops.post('/api/auth/admin', { email: 'ops@example.com', password: 'OpsPass12345' });
    const opsCreate = await ops.post('/api/admin/partners', { name: 'X', org: 'Y', kind: 'charity' });
    eq(opsCreate.status, 403, 'ordinary admin cannot add a partner');
    const opsEdit = await ops.post('/api/admin/partners/' + code + '/edit', { name: 'Hijack' });
    eq(opsEdit.status, 403, 'ordinary admin cannot edit a partner');
  });

  await s.check('the audit log records what happened', async () => {
    const r = await admin.get('/api/admin/audit');
    eq(r.status, 200, 'status');
    const actions = r.json.entries.map((e) => e.action);
    for (const a of ['admin.login', 'donation.created', 'donation.accepted', 'donation.completed', 'donation.declined']) {
      ok(actions.includes(a), 'audit has ' + a);
    }
  });

  await s.check('the CSV exports download with an Excel-friendly BOM', async () => {
    const ship = await admin.get('/api/admin/export.csv');
    eq(ship.status, 200, 'shipments export');
    includes(ship.headers.get('content-type'), 'text/csv', 'content type');
    eq(ship.buf.slice(0, 3).toString('hex'), 'efbbbf', 'utf-8 BOM');
    includes(ship.text, 'shipment', 'header row');
    const kits = await admin.get('/api/admin/export-fighters.csv');
    eq(kits.status, 200, 'kitchens export');
    includes(kits.text, KITCHEN.name, 'kitchen row');
    const partners = await admin.get('/api/admin/export-leaders.csv');
    eq(partners.status, 200, 'partners export');
    const anonExport = await anon.get('/api/admin/export.csv');
    eq(anonExport.status, 403, 'anonymous export');
  });

  await s.check('a backup can be downloaded as a real database file', async () => {
    await makeBackup(dataDir);
    const r = await admin.get('/api/admin/backup/download');
    eq(r.status, 200, 'status');
    includes(r.headers.get('content-type'), 'sqlite', 'content type');
    includes(r.buf.slice(0, 15).toString('latin1'), 'SQLite format 3', 'file header');
    const anonBackup = await anon.get('/api/admin/backup/download');
    eq(anonBackup.status, 403, 'anonymous backup');
  });

  await s.check('signing out ends the session', async () => {
    const out = await admin.post('/api/auth/logout');
    eq(out.status, 200, 'logout status');
    const after = await admin.get('/api/admin/audit');
    eq(after.status, 403, 'audit after logout');
  });

  await s.check('the driver run sheet and the monthly receipt carry their Arabic copy', async () => {
    const made = await fighter.post('/api/donations', {
      leaderCode: CHARITY.code, itemsDesc: 'Run sheet bread', weightKg: 7, useBy: futureIso(6)
    });
    eq(made.status, 201, 'donation created');
    const accepted = await leader.post('/api/donations/' + made.json.donation.id + '/accept', { eta: '7 PM' });
    eq(accepted.status, 200, 'accepted');
    const sheet = await leader.get('/api/leader/run-sheet');
    eq(sheet.status, 200, 'run sheet');
    includes(sheet.text, 'data-ar=', 'Arabic copy in the run sheet');
    includes(sheet.text, 'ورقة مشوار الاستلام', 'Arabic run-sheet heading');
    includes(sheet.text, 'Run sheet bread', 'the stop is listed');
    const month = new Date().toISOString().slice(0, 7);
    const receipt = await fighter.get('/api/fighters/' + KITCHEN.code + '/receipt?month=' + month);
    eq(receipt.status, 200, 'receipt');
    includes(receipt.text, 'data-ar=', 'Arabic copy in the receipt');
    includes(receipt.text, 'إيصال الإنقاذ الشهري', 'Arabic receipt heading');
  });

  await s.check('the owner page is for the owner only', async () => {
    const anonPage = await anon.get('/owner');
    eq(anonPage.status, 403, 'signed-out visitor');
    const ops = client(base);
    await ops.post('/api/auth/admin', { email: 'ops@example.com', password: 'OpsPass12345' });
    const opsPage = await ops.get('/owner');
    eq(opsPage.status, 403, 'ordinary admin');
    const ownerAgain = client(base);
    const ownerSignIn = await ownerAgain.post('/api/auth/admin', { email: adminEmail, password: adminPassword });
    eq(ownerSignIn.status, 200, 'owner signs in again');
    const ownerPage = await ownerAgain.get('/owner');
    eq(ownerPage.status, 200, 'owner');
    includes(ownerPage.text, 'لوحة صاحب المنصة', 'heading');
    for (const id of ['addUser', 'pwForm', 'resetForm', 'data-act="toggle"']) {
      includes(ownerPage.text, id, 'control ' + id);
    }
  });

  await s.check('his own password change survives a restart', async () => {
    const c = client(base);
    await c.post('/api/auth/admin', { email: adminEmail, password: adminPassword });
    const changed = await c.post('/api/admin/password', { current: adminPassword, next: 'NewOwnPass12345' });
    eq(changed.status, 200, 'change the password');
    // simulate what happens on every restart: the startup sync must not undo his choice
    const { execFileSync } = require('node:child_process');
    execFileSync(process.execPath, ['--no-warnings', '-e', 'require("./server/seed").syncAdminPassword()'], {
      cwd: require('node:path').join(__dirname, '..'),
      env: Object.assign({}, process.env, { SG_DATA_DIR: dataDir, SG_ADMIN_EMAIL: adminEmail, SG_ADMIN_PASSWORD: adminPassword, SG_LOG_LEVEL: 'silent' }),
      encoding: 'utf8'
    });
    const fresh = client(base);
    const oldLogin = await fresh.post('/api/auth/admin', { email: adminEmail, password: adminPassword });
    eq(oldLogin.status, 401, 'the env password no longer signs in');
    const newLogin = await fresh.post('/api/auth/admin', { email: adminEmail, password: 'NewOwnPass12345' });
    eq(newLogin.status, 200, 'the password he chose still works after a restart');
  });

  await s.check('sign out of other devices keeps the current one', async () => {
    const c = client(base);
    await c.post('/api/auth/leader', { code: CHARITY.code });
    const r = await c.post('/api/auth/logout-all');
    eq(r.status, 200, 'status');
    const still = await c.get('/api/capacity');
    eq(still.status, 200, 'still signed in');
  });

  // بعد فحص تغيير الباسورد بنرجّع باسورد الاختبار زي ما كان، عشان فحوصات المتصفح
  // اللي بتشتغل بعده تدخل بنفس البيانات.
  await s.check('the test password is restored for the browser checks', async () => {
    const c = client(base);
    const inNow = await c.post('/api/auth/admin', { email: adminEmail, password: 'NewOwnPass12345' });
    eq(inNow.status, 200, 'sign in with the changed password');
    const back = await c.post('/api/admin/password', { current: 'NewOwnPass12345', next: adminPassword });
    eq(back.status, 200, 'password restored');
    const again = client(base);
    const ok2 = await again.post('/api/auth/admin', { email: adminEmail, password: adminPassword });
    eq(ok2.status, 200, 'the original test password signs in again');
  });

  return s;
}

async function emptySuite({ base, adminEmail, adminPassword }) {
  const s = suite('api (brand new empty database)');
  const anon = client(base);

  await s.check('a brand new install is healthy with no data at all', async () => {
    const r = await anon.get('/api/health');
    eq(r.status, 200, 'health');
    eq(r.json.database, 'ok', 'database');
    const b = await anon.get('/api/bootstrap');
    eq(b.status, 200, 'bootstrap');
    eq(b.json.fighters.length, 0, 'kitchens');
    eq(b.json.donations.length, 0, 'shipments');
  });

  await s.check('a wrong code on an empty install is refused, not a crash', async () => {
    const r = await anon.post('/api/auth/fighter', { code: '12345' });
    eq(r.status, 404, 'status');
  });

  await s.check('the owner account works on a fresh install', async () => {
    const admin = client(base);
    const r = await admin.post('/api/auth/admin', { email: adminEmail, password: adminPassword });
    eq(r.status, 200, 'status');
    eq(r.json.session.role, 'admin', 'role');
    const b = await admin.get('/api/bootstrap');
    eq(b.json.warnings.adminPasswordIsPlaceholder, false, 'placeholder warning');
  });

  await s.check('a system reset needs the admin password', async () => {
    const admin = client(base);
    await admin.post('/api/auth/admin', { email: adminEmail, password: adminPassword });
    const wrong = await admin.post('/api/admin/reset', { password: 'nope' });
    eq(wrong.status, 403, 'wrong password');
    const right = await admin.post('/api/admin/reset', { password: adminPassword });
    eq(right.status, 200, 'reset');
    eq(right.json.wiped.kitchens, 0, 'wiped kitchens');
    eq(right.json.session.role, 'admin', 'still signed in after reset');
  });

  await s.check('repeated wrong passwords are rate limited', async () => {
    const c = client(base);
    let last = 0;
    for (let i = 0; i < 12; i++) {
      const r = await c.post('/api/auth/admin', { email: adminEmail, password: 'wrong-' + i });
      last = r.status;
      if (r.status === 429) break;
    }
    eq(last, 429, 'blocked after repeated failures');
    const evenCorrect = await c.post('/api/auth/admin', { email: adminEmail, password: adminPassword });
    eq(evenCorrect.status, 429, 'still blocked with the right password');
  });

  return s;
}

module.exports = { seededSuite, emptySuite };
