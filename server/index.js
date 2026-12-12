'use strict';
// SufraGreen — سيرفر واحد بدون أي مكتبات خارجية (Node 22.5+)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { db, DATA_DIR, UPLOAD_DIR, audit, notify, nextId, uniqueCode, tx } = require('./db');
const { seed, seedIfEmpty, ensureMasterAdmin, displayDate, hashPassword, syncAdminPassword, MASTER_EMAIL, MASTER_CODE, PLACEHOLDER_PASS } = require('./seed');
const { databaseRecreated, clearRecreatedMark, vapidKeys, pushNotify, setting, setSetting } = require('./db');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const VERSION = require('../package.json').version;

// ---------- إعدادات التشغيل (كلها من متغيرات بيئة — مشفرة في .env.example) ----------
const CFG = {
  sessionDays: Number(process.env.SG_SESSION_DAYS || 30),
  sessionIdleDays: Number(process.env.SG_SESSION_IDLE_DAYS || 7),
  trustProxy: process.env.SG_TRUST_PROXY === '1',
  forceSecureCookie: process.env.SG_COOKIE_SECURE === '1',
  rateLimitPerMin: Number(process.env.SG_RATE_LIMIT_PER_MIN || 300),
  writeLimitPerHour: Number(process.env.SG_WRITE_LIMIT_PER_HOUR || 120),
  maxLoginAttempts: Number(process.env.SG_MAX_LOGIN_ATTEMPTS || 10),
  logLevel: String(process.env.SG_LOG_LEVEL || 'info').toLowerCase(),
  publicUrl: process.env.SG_PUBLIC_URL || '',
  // 0 (الافتراضي) = أكواد المطابخ والجمعيات متخفية عن الزوار، 1 = ظاهرة زي الأول
  publicCodes: process.env.SG_PUBLIC_CODES === '1',
  // توقيت المطابخ — الجدول الدائم بيتحسب بالتوقيت ده مش بتوقيت السيرفر (اللي بيبقى UTC على الاستضافة)
  timezone: process.env.SG_TIMEZONE || 'Africa/Cairo'
};
const SESSION_DAYS = CFG.sessionDays;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};

const LABELS = { charity: 'Edible Meals', compost: 'Scraps', both: 'Meals + Scraps' };
// نوع المستلم: جمعية خيرية بتاخد الفايض الطازج، وجامع بياخد البواقي للكمبوست.
const PARTNER_KINDS = ['charity', 'collector'];
const PARTNER_KIND_LABELS = { charity: 'Charity', collector: 'Collector' };
// نوع المتبرع: مطبخ أو مخبز أو فندق — دور واحد بأنواع.
// الأنواع اللي فورم التسجيل بيعرضها. قبل كده السيرفر كان يعرف تلاتة بس،
// فالمطعم والتموين كانوا بيتخزنوا 'kitchen' واختيار صاحب المطبخ بيضيع.
const FIGHTER_KINDS = ['kitchen', 'bakery', 'hotel', 'restaurant', 'catering'];
const FIGHTER_KIND_LABELS = { kitchen: 'Kitchen', bakery: 'Bakery', hotel: 'Hotel', restaurant: 'Restaurant', catering: 'Catering' };
const FIGHTER_KIND_AR = { kitchen: 'مطبخ', bakery: 'مخبز', hotel: 'فندق', restaurant: 'مطعم', catering: 'تموين' };
function partnerKind(row) {
  if (row && PARTNER_KINDS.includes(row.kind)) return row.kind;
  return row && row.specialty === 'compost' ? 'collector' : 'charity';
}
function fighterKind(row) {
  if (row && FIGHTER_KINDS.includes(row.kind)) return row.kind;
  return row && ['bakery', 'hotel'].includes(row.category) ? row.category : 'kitchen';
}

// وسوم السلامة الغذائية اللي المطبخ بيعلّمها على الشحنة
const ALLERGENS = ['nuts', 'dairy', 'gluten', 'eggs', 'fish', 'soy', 'sesame'];
const DIETARY = ['halal', 'vegetarian', 'vegan'];
const MAX_USE_BY_DAYS = 7;
// السكريبت المشترك للصفحات اللي بتتفتح لوحدها (ورقة المشوار والإيصال): بتقرأ نفس
// مفتاح اللغة بتاع التطبيق (sg_lang) أو ?lang=، وبتحوّل النصوص من data-ar.
// العربي هو الافتراضي زي التطبيق: الصفحات دي كانت بتفتح إنجليزي لأي حد لسه ما اختارش لغة
// العربي هو الافتراضي زي التطبيق: الصفحات دي كانت بتفتح إنجليزي لأي حد لسه ما اختارش لغة.
// (الشرطة المائلة مضاعفة لأن دي سلسلة جافاسكريبت بتتطبع في الصفحة.)
const PAGE_LANG_SCRIPT = '<script>(function(){var lang=\'ar\';try{lang=localStorage.getItem(\'sg_lang\')===\'en\'?\'en\':\'ar\';}catch(e){}' +
  'var q=location.search;if(q.indexOf(\'lang=ar\')>-1)lang=\'ar\';else if(q.indexOf(\'lang=en\')>-1)lang=\'en\';' +
  'if(lang!==\'ar\')return;var h=document.documentElement;h.lang=\'ar\';h.dir=\'rtl\';' +
  'var els=document.querySelectorAll(\'[data-ar]\');for(var i=0;i<els.length;i++){els[i].textContent=els[i].getAttribute(\'data-ar\');}' +
  'var MO={Jan:\'يناير\',Feb:\'فبراير\',Mar:\'مارس\',Apr:\'أبريل\',May:\'مايو\',Jun:\'يونيو\',Jul:\'يوليو\',Aug:\'أغسطس\',Sep:\'سبتمبر\',Oct:\'أكتوبر\',Nov:\'نوفمبر\',Dec:\'ديسمبر\'};' +
  'var DY={Saturday:\'السبت\',Sunday:\'الأحد\',Monday:\'الاتنين\',Tuesday:\'التلات\',Wednesday:\'الأربع\',Thursday:\'الخميس\',Friday:\'الجمعة\'};' +
  'var tw=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),tn;' +
  'while((tn=tw.nextNode())){var v=tn.nodeValue;if(!v||!/[A-Za-z]/.test(v))continue;' +
  'v=v.replace(/ kg/g,\' كجم\');' +
  'v=v.replace(/\\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\b/g,function(m){return MO[m]||m;});' +
  'v=v.replace(/\\b(Saturday|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday)\\b/g,function(m){return DY[m]||m;});' +
  'v=v.replace(/(\\d{1,2}:\\d{2})\\s*AM/g,\'$1 ص\').replace(/(\\d{1,2}:\\d{2})\\s*PM/g,\'$1 م\');' +
  'if(v!==tn.nodeValue)tn.nodeValue=v;}' +
  '})();</script>';

function parseTags(raw) {
  if (!raw) return [];
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; }
  catch { return String(raw).split(',').map((s) => s.trim()).filter(Boolean); }
}
function cleanTags(list, allowed) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const raw of list) {
    const v = String(raw || '').toLowerCase().trim();
    if (allowed.includes(v) && !out.includes(v)) out.push(v);
  }
  return out;
}

// ---------- حد لمحاولات الدخول (منع تخمين الأكواد) ----------
const MAX_ATTEMPTS = Number(process.env.SG_MAX_LOGIN_ATTEMPTS || 10);
const ATTEMPT_WINDOW_MIN = 15;

function clientIp(req) {
  if (CFG.trustProxy) {
    // آخر عنوان في الهيدر هو اللي ضافه البروكسي؛ اللي قبله ممكن العميل يزوّره بنفسه
    const parts = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return req.socket.remoteAddress || 'unknown';
}

// كود المطبخ/الجمعية هو وسيلة الدخول، فمينفعش يبقى معروض لأي زائر على الصفحة
function maskCode(code) {
  if (!code) return code;
  const c = String(code);
  return c.slice(0, 2) + '•'.repeat(Math.max(0, c.length - 2));
}
function revealCodesFor(session) {
  if (CFG.publicCodes) return true;
  return !!session && session.role === 'admin';
}

// ---------- رؤوس أمان على كل رد ----------
function securityHeaders(req) {
  const h = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'geolocation=(self), camera=(self), microphone=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': [
      "default-src 'self'",
      "img-src 'self' data: blob:",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'self'"
    ].join('; ')
  };
  if (isHttps(req)) h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  return h;
}

function isHttps(req) {
  if (req.socket && req.socket.encrypted) return true;
  return CFG.trustProxy && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

// ---------- منع الطلبات اللي جاية من موقع تاني (CSRF) ----------
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // fetch من نفس الموقع أو curl مبيبعتش Origin
  try {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    return new URL(origin).host === host;
  } catch { return false; }
}

// ---------- حد عام للطلبات لكل IP في الدقيقة (حماية من الإغراق) ----------
const rateBuckets = new Map();
function overRateLimit(req) {
  if (!CFG.rateLimitPerMin) return false;
  const now = Date.now();
  const ip = clientIp(req);
  const b = rateBuckets.get(ip);
  if (!b || now - b.start > 60e3) { rateBuckets.set(ip, { start: now, count: 1 }); return false; }
  b.count += 1;
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) if (now - v.start > 120e3) rateBuckets.delete(k);
  }
  return b.count > CFG.rateLimitPerMin;
}

// ---------- حد للعمليات الكتابية لكل جلسة في الساعة ----------
const writeBuckets = new Map();
function overWriteLimit(key) {
  if (!CFG.writeLimitPerHour) return false;
  const now = Date.now();
  const b = writeBuckets.get(key);
  if (!b || now - b.start > 3600e3) { writeBuckets.set(key, { start: now, count: 1 }); return false; }
  b.count += 1;
  return b.count > CFG.writeLimitPerHour;
}

function tooManyAttempts(req, kind) {
  const since = new Date(Date.now() - ATTEMPT_WINDOW_MIN * 60e3).toISOString();
  const row = db.prepare('SELECT COUNT(*) c FROM auth_attempts WHERE ip = ? AND kind = ? AND created_at >= ?')
    .get(clientIp(req), kind, since);
  return row.c >= MAX_ATTEMPTS;
}

function recordFailure(req, kind) {
  db.prepare('INSERT INTO auth_attempts (ip, kind, created_at) VALUES (?, ?, ?)').run(clientIp(req), kind, new Date().toISOString());
}

function clearAttempts(req, kind) {
  db.prepare('DELETE FROM auth_attempts WHERE ip = ? AND kind = ?').run(clientIp(req), kind);
}

// ---------- sessions ----------
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
// التوكن اللي في الكوكي مبيتخزنش في الداتابيز زي ما هو — بنخزن الهاش بس،
// فلو حد قرأ ملف قاعدة البيانات مش هيقدر يستخدم جلسات حد.
function hashToken(t) {
  return crypto.createHash('sha256').update(String(t)).digest('hex');
}

function cookieAttrs(req, maxAge) {
  const parts = ['Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (CFG.forceSecureCookie || isHttps(req)) parts.push('Secure');
  return parts.join('; ');
}

function getSession(req) {
  const token = parseCookies(req).sg_sid;
  if (!token) return null;
  const id = hashToken(token);
  const row = db.prepare('SELECT * FROM sessions WHERE token = ?').get(id);
  if (!row) return null;
  const now = Date.now();
  if (new Date(row.expires_at).getTime() < now) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(id);
    return null;
  }
  const idleMs = Number(row.last_seen_at ? now - new Date(row.last_seen_at).getTime() : 0);
  if (row.last_seen_at && idleMs > idleDaysFor(row.role) * 864e5) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(id);
    return null;
  }
  if (!row.last_seen_at || idleMs > 36e5) {
    db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token = ?').run(new Date(now).toISOString(), id);
  }
  return row;
}

// المطبخ بيدخل من موبايله بكود من ٥ أرقام، ومينفعش يتقفل عليه كل شهر.
// فجلسة المطبخ أطول بكتير من جلسة صاحب المنصة أو الجمعية.
const ROLE_SESSION_DAYS = { fighter: Number(process.env.SG_FIGHTER_SESSION_DAYS || 180) };
const ROLE_IDLE_DAYS = { fighter: Number(process.env.SG_FIGHTER_IDLE_DAYS || 120) };
function sessionDaysFor(role) {
  return ROLE_SESSION_DAYS[role] || SESSION_DAYS;
}
function idleDaysFor(role) {
  return ROLE_IDLE_DAYS[role] || CFG.sessionIdleDays;
}

function setSession(req, res, role, refId) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const days = sessionDaysFor(role);
  const exp = new Date(now.getTime() + days * 864e5);
  db.prepare('INSERT INTO sessions (token, role, ref_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(hashToken(token), role, refId || null, now.toISOString(), exp.toISOString(), now.toISOString());
  res.setHeader('Set-Cookie', `sg_sid=${token}; ${cookieAttrs(req, days * 86400)}`);
  return token;
}

function clearSession(req, res) {
  const token = parseCookies(req).sg_sid;
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(hashToken(token));
  res.setHeader('Set-Cookie', `sg_sid=; ${cookieAttrs(req, 0)}`);
}

function clearSessionsFor(refId, exceptToken) {
  const keep = exceptToken ? hashToken(exceptToken) : null;
  if (keep) db.prepare('DELETE FROM sessions WHERE ref_id = ? AND token <> ?').run(refId, keep);
  else db.prepare('DELETE FROM sessions WHERE ref_id = ?').run(refId);
}

// تنظيف الجلسات المنتهية — بيتنادى مع كل إقلاع وكل ساعة
function sweepSessions() {
  const now = new Date().toISOString();
  const idleCut = new Date(Date.now() - CFG.sessionIdleDays * 864e5).toISOString();
  const fighterIdleCut = new Date(Date.now() - idleDaysFor('fighter') * 864e5).toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  db.prepare("DELETE FROM sessions WHERE role <> 'fighter' AND last_seen_at IS NOT NULL AND last_seen_at < ?").run(idleCut);
  db.prepare("DELETE FROM sessions WHERE role = 'fighter' AND last_seen_at IS NOT NULL AND last_seen_at < ?").run(fighterIdleCut);
  db.prepare('DELETE FROM auth_attempts WHERE created_at < ?').run(new Date(Date.now() - 2 * 864e5).toISOString());
}

// ---------- data shapers (أسماء الحقول زي ما التصميم بيستخدمها بالظبط) ----------
// الواجهة عندها كاتالوج بأنواع المطابخ (kitchen/bakery/hotel/restaurant/catering).
// أي قيمة تانية في قاعدة البيانات (صفوف قديمة، نوع جديد) كانت بتكسر الشاشة،
// فبنبعت للواجهة قيمة تعرفها.
const CLIENT_FIGHTER_CATEGORIES = new Set(['kitchen', 'bakery', 'hotel', 'restaurant', 'catering']);
function clientCategory(raw) {
  const c = String(raw || '').toLowerCase();
  return CLIENT_FIGHTER_CATEGORIES.has(c) ? c : 'kitchen';
}

function fighterOut(f) {
  const kind = fighterKind(f);
  return {
    id: f.id, code: f.code, category: clientCategory(f.category), name: f.name,
    kind, kindLabel: FIGHTER_KIND_LABELS[kind],
    neighborhood: f.neighborhood, address: f.address, mapUrl: f.map_url,
    totalDonatedKg: Math.round(f.total_kg),
    approved: (f.status || 'approved') === 'approved'
  };
}
function leaderOut(l, { withCode = true } = {}) {
  const kind = partnerKind(l);
  return {
    id: l.id, code: withCode ? l.code : null, name: l.name, org: l.org,
    kind, kindLabel: PARTNER_KIND_LABELS[kind],
    specialty: l.specialty, specialtyLabel: LABELS[l.specialty],
    neighborhood: l.neighborhood, isMaster: !!l.is_master, status: l.status
  };
}
function requestOut(r) {
  const kind = partnerKind(r);
  return {
    id: r.id, name: r.name, org: r.org, kind, kindLabel: PARTNER_KIND_LABELS[kind],
    specialty: r.specialty, specialtyLabel: LABELS[r.specialty],
    neighborhood: r.neighborhood, phone: r.phone
  };
}
function donationOut(d) {
  const useByMs = d.use_by ? new Date(d.use_by).getTime() : null;
  return {
    id: d.id,
    fighterCode: d.fighter_code, fighterName: d.fighter_name, fighterCategory: clientCategory(d.fighter_category),
    leaderCode: d.leader_code, leaderName: d.leader_name,
    stream: d.stream, itemsDesc: d.items_desc, weightKg: d.weight_kg,
    pickupLocation: d.pickup_location, mapUrl: d.map_url, notes: d.notes,
    pin: d.pin, status: d.status, createdAt: displayDate(d.created_at), createdAtIso: d.created_at || null,
    safetyOk: !!d.safety_ok, eta: d.eta || null, acceptedAt: d.accepted_at || null,
    declineReason: d.decline_reason || null,
    useBy: d.use_by || null,
    useByLabel: d.use_by ? displayDate(d.use_by) : null,
    hoursLeft: useByMs == null ? null : Math.round(((useByMs - Date.now()) / 36e5) * 10) / 10,
    expired: useByMs != null && useByMs < Date.now() && d.status === 'Pending Pickup',
    allergens: parseTags(d.allergens),
    dietary: parseTags(d.dietary),
    proof: d.proof_path ? '/api/donations/' + d.id + '/proof' : null
  };
}
const DONATION_SELECT = `
  SELECT d.*, f.code AS fighter_code, f.name AS fighter_name, f.category AS fighter_category,
         l.code AS leader_code, l.name AS leader_name
  FROM donations d
  JOIN fighters f ON f.id = d.fighter_id
  JOIN leaders  l ON l.id = d.leader_id`;

function metrics() {
  const m = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN stream = 'fresh'   AND status = 'Completed' THEN weight_kg END), 0) AS fresh,
      COALESCE(SUM(CASE WHEN stream = 'spoiled' AND status = 'Completed' THEN weight_kg END), 0) AS compost
    FROM donations WHERE status = 'Completed'`).get();
  return {
    mealsSaved: Math.round(m.fresh * 2.5),
    compostKg: Math.round(m.compost),
    co2Prevented: Math.round((m.fresh + m.compost) * 2.4)
  };
}

// الشحنات المفتوحة دايمًا بتيجي كاملة. المقفولة (تم/مرفوض/انتهى) بنجيب آخر 150 بس،
// عشان بعد سنة استخدام الصفحة تفضل تفتح بسرعة على الموبايل. الأعداد الحقيقية بتيجي في donationCounts.
const HISTORY_LIMIT = 150;
const ACTIVE_STATUSES = "('Pending Pickup','Accepted')";

function boundedDonations(column, refId) {
  const active = db.prepare(`${DONATION_SELECT} WHERE d.${column} = ? AND d.status IN ${ACTIVE_STATUSES} ORDER BY d.created_at DESC`).all(refId);
  const closed = db.prepare(`${DONATION_SELECT} WHERE d.${column} = ? AND d.status NOT IN ${ACTIVE_STATUSES} ORDER BY d.created_at DESC LIMIT ${HISTORY_LIMIT}`).all(refId);
  return active.concat(closed).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(donationOut);
}

function visibleDonations(session) {
  if (!session) return [];
  if (session.role === 'admin') return db.prepare(`${DONATION_SELECT} ORDER BY d.created_at DESC LIMIT 200`).all().map(donationOut);
  if (session.role === 'fighter') return boundedDonations('fighter_id', session.ref_id);
  const me = db.prepare('SELECT * FROM leaders WHERE id = ?').get(session.ref_id);
  if (!me) return [];
  if (me.is_master) return db.prepare(`${DONATION_SELECT} ORDER BY d.created_at DESC LIMIT 200`).all().map(donationOut);
  return boundedDonations('leader_id', session.ref_id);
}

// أعداد الشحنات الحقيقية (مش عدد اللي اتبعت في الرد) — الواجهة بتعرضها في العناوين
function donationCounts(session) {
  const empty = { total: 0, pending: 0, accepted: 0, completed: 0, declined: 0, expired: 0 };
  if (!session) return empty;
  let where = '', arg = null;
  if (session.role === 'admin') where = '1 = 1';
  else if (session.role === 'fighter') { where = 'fighter_id = ?'; arg = session.ref_id; }
  else {
    const me = db.prepare('SELECT * FROM leaders WHERE id = ?').get(session.ref_id);
    if (!me) return empty;
    if (me.is_master) where = '1 = 1';
    else { where = 'leader_id = ?'; arg = session.ref_id; }
  }
  const rows = arg ? db.prepare(`SELECT status, COUNT(*) c FROM donations WHERE ${where} GROUP BY status`).all(arg)
                   : db.prepare('SELECT status, COUNT(*) c FROM donations GROUP BY status').all();
  const out = Object.assign({}, empty);
  for (const r of rows) {
    out.total += r.c;
    if (r.status === 'Pending Pickup') out.pending = r.c;
    else if (r.status === 'Accepted') out.accepted = r.c;
    else if (r.status === 'Completed') out.completed = r.c;
    else if (r.status === 'Declined') out.declined = r.c;
    else if (r.status === 'Expired') out.expired = r.c;
  }
  return out;
}

// الجدول الدائم: كل يوم الساعة المحددة يتعمل شحنة تلقائيًا للمطبخ
// الساعة واليوم في توقيت المكان اللي المطابخ فيه
function zonedClock(date, tz) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short'
    }).formatToParts(date).reduce((acc, p) => (acc[p.type] = p.value, acc), {});
    const days = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    return {
      date: `${parts.year}-${parts.month}-${parts.day}`,
      hour: Number(parts.hour) % 24,
      minute: Number(parts.minute),
      dow: days[parts.weekday]
    };
  } catch (e) {
    return { date: date.toISOString().slice(0, 10), hour: date.getHours(), minute: date.getMinutes(), dow: date.getDay() };
  }
}

function materializeSchedules() {
  const now = new Date();
  const clock = zonedClock(now, CFG.timezone);
  const today = clock.date;
  const dow = clock.dow;
  const rows = db.prepare("SELECT * FROM schedules WHERE active = 1").all();
  for (const s of rows) {
    if (s.last_run === today) continue;
    if (clock.hour < s.at_hour) continue;
    const weekend = dow === 5 || dow === 6;
    if (s.days === 'weekdays' && weekend) continue;
    if (s.days === 'weekends' && !weekend) continue;
    const fighter = db.prepare('SELECT * FROM fighters WHERE id = ?').get(s.fighter_id);
    const leader = db.prepare("SELECT * FROM leaders WHERE id = ? AND status = 'approved'").get(s.leader_id);
    if (!fighter || !leader) continue;
    const id = nextId('donations', 'DON-', 901);
    const pin = String(1000 + crypto.randomInt(9000));
    db.prepare(`INSERT INTO donations (id, fighter_id, leader_id, stream, items_desc, weight_kg, pickup_location, map_url, notes, pin, status, safety_ok, use_by, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Auto-created from your standing pickup', ?, 'Pending Pickup', 1, ?, ?)`)
      .run(id, fighter.id, leader.id, s.stream, s.items_desc, s.weight_kg, fighter.address, fighter.map_url, pin,
        new Date(now.getTime() + 12 * 36e5).toISOString(), now.toISOString());
    db.prepare('UPDATE fighters SET total_kg = total_kg + ? WHERE id = ?').run(s.weight_kg, fighter.id);
    db.prepare('UPDATE schedules SET last_run = ? WHERE id = ?').run(today, s.id);
    notify('leader', leader.id, 'shipment.new', 'Standing pickup from ' + fighter.name,
      s.items_desc + ' · ' + s.weight_kg + ' kg (automatic daily pickup)', id);
    audit('schedule:' + s.id, 'donation.auto_created', 'donation', id);
  }
}

// الشحنة اللي عدّى ميعاد "يُستهلك قبل" من غير رد بتتقفل تلقائيًا — مفيش أكل قديم بيدور في النظام
function expireOverdue() {
  const rows = db.prepare(`${DONATION_SELECT} WHERE d.status = 'Pending Pickup' AND d.use_by IS NOT NULL AND d.use_by < ?`)
    .all(new Date().toISOString());
  for (const r of rows) {
    db.prepare("UPDATE donations SET status = 'Expired' WHERE id = ?").run(r.id);
    notify('fighter', r.fighter_id, 'shipment.expired', 'Offer expired · ' + r.items_desc,
      'No partner answered before the use-by time, so the offer was closed automatically.', r.id);
    notify('leader', r.leader_id, 'shipment.expired', 'Offer expired · ' + r.items_desc,
      'It passed its use-by time before a pickup could be arranged.', r.id);
    audit('system', 'donation.expired', 'donation', r.id);
  }
  return rows.length;
}

function schedulesFor(fighterId) {
  return db.prepare(`SELECT s.*, l.code AS leader_code, l.name AS leader_name
                     FROM schedules s JOIN leaders l ON l.id = s.leader_id
                     WHERE s.fighter_id = ? ORDER BY s.created_at DESC`).all(fighterId).map((s) => ({
    id: s.id, stream: s.stream, itemsDesc: s.items_desc, weightKg: s.weight_kg,
    atHour: s.at_hour, days: s.days, active: !!s.active, lastRun: s.last_run,
    leaderCode: s.leader_code, leaderName: s.leader_name
  }));
}

function notificationsFor(session) {
  let where = '', args = [];
  if (session.role === 'fighter') { where = "audience = 'fighter' AND ref_id = ?"; args = [session.ref_id]; }
  else if (session.role === 'leader') { where = "audience = 'leader' AND ref_id = ?"; args = [session.ref_id]; }
  else { where = "audience = 'admin'"; }
  const items = db.prepare(`SELECT * FROM notifications WHERE ${where} ORDER BY created_at DESC LIMIT 30`).all(...args)
    .map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, donationId: n.donation_id, read: !!n.read_at, createdAt: displayDate(n.created_at) }));
  const unread = db.prepare(`SELECT COUNT(*) c FROM notifications WHERE ${where} AND read_at IS NULL`).get(...args).c;
  return { items, unread };
}

// كام عرض قاعد مستني رد الشريك، وبقاله كام يوم ماردش على أي حاجة
function waitingFor(leaderId) {
  return db.prepare("SELECT COUNT(*) c FROM donations WHERE leader_id = ? AND status = 'Pending Pickup'").get(leaderId).c;
}
function silentDays(leaderId) {
  const last = db.prepare(`SELECT MAX(COALESCE(accepted_at, completed_at, created_at)) t FROM donations
                           WHERE leader_id = ? AND status IN ('Accepted','Declined','Completed')`).get(leaderId).t;
  if (!last) return null;
  return Math.floor((Date.now() - new Date(last).getTime()) / 864e5);
}

// ---------- سعة الشريك اليومية ----------
function capacityFor(leaderId) {
  const l = db.prepare('SELECT * FROM leaders WHERE id = ?').get(leaderId);
  if (!l) return null;
  const today = new Date().toISOString().slice(0, 10);
  const row = db.prepare(`SELECT COALESCE(SUM(weight_kg), 0) kg FROM donations
                          WHERE leader_id = ? AND status IN ('Pending Pickup','Accepted')
                            AND substr(created_at, 1, 10) = ?`).get(leaderId, today);
  const cap = Number(l.capacity_kg_day || 0);
  const committed = Math.round(row.kg * 10) / 10;
  return {
    capacityKgDay: cap,
    committedToday: committed,
    remainingToday: cap > 0 ? Math.max(0, Math.round((cap - committed) * 10) / 10) : null,
    note: l.capacity_note || null
  };
}

// ---------- رسائل الشحنة ----------
function canSeeDonation(session, row) {
  return !!session && (session.role === 'admin'
    || (session.role === 'fighter' && row.fighter_id === session.ref_id)
    || (session.role === 'leader' && row.leader_id === session.ref_id));
}

function messagesFor(donationId, session) {
  return db.prepare('SELECT * FROM shipment_messages WHERE donation_id = ? ORDER BY id ASC').all(donationId)
    .map((m) => ({
      id: m.id, authorName: m.author_name, authorRole: m.author_role,
      mine: !!session && m.author_role === session.role && m.author_id === session.ref_id,
      body: m.body, createdAt: displayDate(m.created_at)
    }));
}

function impactFor(fighterId) {
  // كله بيتحسب في قاعدة البيانات — مش بنجيب كل شحنات المطبخ في الذاكرة
  const agg = db.prepare(`SELECT
      COALESCE(SUM(CASE WHEN stream = 'fresh'   THEN weight_kg END), 0) AS fresh,
      COALESCE(SUM(CASE WHEN stream = 'spoiled' THEN weight_kg END), 0) AS compost,
      COUNT(*) AS done
    FROM donations WHERE fighter_id = ? AND status = 'Completed'`).get(fighterId);
  const freshKg = agg.fresh;
  const compostKg = agg.compost;
  const counts = donationCounts({ role: 'fighter', ref_id: fighterId });
  const monthly = db.prepare(`SELECT substr(created_at, 1, 7) AS month, SUM(weight_kg) AS kg
      FROM donations WHERE fighter_id = ? AND status = 'Completed'
      GROUP BY 1 ORDER BY 1 DESC LIMIT 6`).all(fighterId).reverse();
  const recentRows = db.prepare(`${DONATION_SELECT} WHERE d.fighter_id = ? AND d.status = 'Completed' ORDER BY d.created_at DESC LIMIT 6`).all(fighterId);
  return {
    kgRescued: Math.round(freshKg + compostKg),
    freshKg: Math.round(freshKg),
    compostKg: Math.round(compostKg),
    mealsSaved: Math.round(freshKg * 2.5),
    co2Prevented: Math.round((freshKg + compostKg) * 2.4),
    completed: agg.done,
    pending: counts.pending,
    accepted: counts.accepted,
    declined: counts.declined,
    monthly,
    recent: recentRows.map((r) => ({
      id: r.id, itemsDesc: r.items_desc, weightKg: r.weight_kg, stream: r.stream, createdAt: displayDate(r.created_at),
      proof: r.proof_path ? '/api/donations/' + r.id + '/proof' : null
    }))
  };
}

function fightersOut(session) {
  const reveal = revealCodesFor(session);
  return db.prepare('SELECT * FROM fighters ORDER BY created_at ASC').all().map((f) => {
    const o = fighterOut(f);
    const mine = session && session.role === 'fighter' && session.ref_id === f.id;
    if (!reveal && !mine) o.code = maskCode(o.code);
    // الإيميل بيظهر للمطبخ نفسه بس، مش للزوار
    if (mine) o.email = f.email || '';
    return o;
  });
}

function bootstrapPayload(session) {
  const reveal = revealCodesFor(session);
  const signedIn = !!session;
  const fighters = fightersOut(session);
  const leaders = db.prepare("SELECT * FROM leaders WHERE status = 'approved' ORDER BY is_master DESC, created_at ASC").all().map((l) => {
    const o = leaderOut(l);
    // أكواد الجمعيات لازم تبان للمطبخ عشان يبعت لها، وبتبان للجمعيات وبس للأدمن غير كده
    if (!reveal && !signedIn) o.code = maskCode(o.code);
    return o;
  });
  const pending = db.prepare("SELECT * FROM leader_requests WHERE status = 'pending' ORDER BY created_at DESC").all().map(requestOut);
  let me = null, isMasterLoggedIn = false, impact = null, admins = [];
  if (session) {
    if (session.role === 'fighter') {
      const f = db.prepare('SELECT * FROM fighters WHERE id = ?').get(session.ref_id);
      if (f) { me = { role: 'fighter', fighter: fighterOut(f) }; impact = impactFor(f.id); }
    } else if (session.role === 'leader' || session.role === 'admin') {
      const l = db.prepare('SELECT * FROM leaders WHERE id = ?').get(session.ref_id);
      if (l) {
        me = { role: session.role === 'admin' ? 'admin' : 'leader', leader: leaderOut(l) };
        isMasterLoggedIn = session.role === 'admin' || !!l.is_master;
        if (l.is_admin) admins = db.prepare('SELECT * FROM leaders WHERE is_admin = 1 ORDER BY created_at ASC').all()
          .map((a) => ({ id: a.id, name: a.name, email: a.email, isMaster: !!a.is_master, createdAt: a.created_at }));
      }
    }
  }
  return {
    session: me,
    isMasterLoggedIn,
    isOwner: ownerOf(session),
    fighters,
    leaders,
    pendingLeaders: session && (session.role === 'admin') ? pending : pending.filter(() => false),
    donations: visibleDonations(session),
    donationCounts: donationCounts(session),
    notifications: session ? notificationsFor(session) : { items: [], unread: 0 },
    metrics: metrics(),
    impact,
    warnings: session && session.role === 'admin' ? { adminPasswordIsPlaceholder: isPlaceholderPassword() } : null,
    schedules: session && session.role === 'fighter' ? schedulesFor(session.ref_id) : [],
    capacity: session && (session.role === 'leader' || session.role === 'admin') ? capacityFor(session.ref_id) : null,
    admins
  };
}

// ---------- helpers ----------
function acceptsGzip(res) {
  const req = res.req;
  const ae = (req && req.headers && req.headers['accept-encoding']) || '';
  return /\bgzip\b/.test(ae);
}
// الردود الكبيرة (زي /api/bootstrap) بتتضغط: 600 كيلو بتبقى حوالي 60 كيلو على الموبايل
function json(res, code, body) {
  let buf = Buffer.from(JSON.stringify(body));
  const head = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Vary': 'Accept-Encoding' };
  if (buf.length > 1024 && acceptsGzip(res)) {
    buf = zlib.gzipSync(buf, { level: 6 });
    head['Content-Encoding'] = 'gzip';
  }
  head['Content-Length'] = buf.length;
  res.writeHead(code, head);
  res.end(buf);
}
function readBody(req, maxBytes = 128 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0, overflow = false;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > maxBytes) { overflow = true; chunks.length = 0; return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (overflow) return reject(Object.assign(new Error('Payload too large'), { status: 413 }));
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('Invalid JSON body'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}
const str = (v, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const need = (cond, msg, status = 400) => { if (!cond) throw Object.assign(new Error(msg), { status }); };

function verifyPassword(pw, stored) {
  if (!stored) return false;
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const test = crypto.scryptSync(pw, salt, 64).toString('hex');
  const a = Buffer.from(hash, 'hex'), b = Buffer.from(test, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// صاحب الحساب: الصلاحيات الكاملة بتتحدد من صف الحساب نفسه في قاعدة البيانات
// (is_master)، مش من أي حاجة المتصفح بيبعتها. الأدمن العادي بيشوف ويصدّر،
// لكن مش بيضيف حد ولا يمسح حد ولا يصفّر النظام.
// أرقام الموبايل المصرية بتيجي باشكال كتير — بنحوّلها للشكل اللي واتساب بيفهمه
function waNumber(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '20' + d.slice(1);
  if (d.length === 10 && d.startsWith('1')) d = '20' + d;
  return d;
}

function waLink(phone, text) {
  const n = waNumber(phone);
  if (!n) return null;
  return 'https://wa.me/' + n + '?text=' + encodeURIComponent(text || '');
}

// إيميل اختياري: بنقبله لو شكله معقول، وبنخزنه زي ما هو (من غير تأكيد ملكية)
function cleanEmail(v) {
  const e = String(v || '').trim().toLowerCase();
  if (!e || e.length > 160) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : null;
}

function pointsRates() {
  const row = db.prepare('SELECT fresh_rate, scraps_rate FROM points_config WHERE id = 1').get();
  return { fresh: row ? row.fresh_rate : 20, scraps: row ? row.scraps_rate : 5 };
}

function pointsBalance(fighterId) {
  const row = db.prepare('SELECT COALESCE(SUM(delta), 0) AS n FROM points_ledger WHERE fighter_id = ?').get(fighterId);
  return Math.max(0, Math.round(row ? row.n : 0));
}

function pointsHistory(fighterId, limit) {
  return db.prepare(`SELECT id, delta, reason, donation_id, created_at FROM points_ledger
                     WHERE fighter_id = ? ORDER BY id DESC LIMIT ?`).all(fighterId, limit || 30);
}

// النقاط بتتحسب لحظة ما الشريك يأكّد الاستلام — مش وقت النشر
function creditPoints(donation) {
  const rates = pointsRates();
  const rate = donation.stream === 'spoiled' ? rates.scraps : rates.fresh;
  const points = Math.round(Number(donation.weight_kg || 0) * rate);
  if (!(points > 0)) return 0;
  const already = db.prepare("SELECT 1 FROM points_ledger WHERE donation_id = ? AND reason = 'earn'").get(donation.id);
  if (already) return 0;
  db.prepare(`INSERT INTO points_ledger (fighter_id, donation_id, delta, reason, created_at) VALUES (?, ?, ?, 'earn', ?)`)
    .run(donation.fighter_id, donation.id, points, new Date().toISOString());
  return points;
}

function rewardsOut(opts) {
  const all = opts && opts.all;
  const rows = db.prepare(`SELECT * FROM rewards ${all ? '' : 'WHERE active = 1'} ORDER BY is_demo DESC, cost ASC, id ASC`).all();
  // العلامة «مثال» بتتقال في سطر لوحدها، فمش محتاجينها جوّه اسم الشريك
  return rows.map((r) => ({ id: r.id, brand: String(r.brand).replace(/\s*\(مثال\)\s*$/, '').trim(),
    item: r.item, cost: r.cost, isDemo: !!r.is_demo, active: !!r.active }));
}

function voucherOut(v) {
  const r = db.prepare('SELECT brand, item FROM rewards WHERE id = ?').get(v.reward_id) || {};
  return { id: v.id, code: v.code, rewardId: v.reward_id, brand: r.brand || '', item: r.item || '', cost: v.cost,
    issuedAt: v.issued_at, expiresAt: v.expires_at, status: v.status, fighterId: v.fighter_id };
}

function vouchersOut(opts) {
  const fighterId = opts && opts.fighterId;
  const rows = fighterId
    ? db.prepare('SELECT * FROM vouchers WHERE fighter_id = ? ORDER BY issued_at DESC').all(fighterId)
    : db.prepare('SELECT * FROM vouchers ORDER BY issued_at DESC LIMIT 200').all();
  return rows.map(voucherOut);
}

function voucherCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 50; i++) {
    let out = '';
    for (let k = 0; k < 8; k++) out += chars[Math.floor(Math.random() * chars.length)];
    if (!db.prepare('SELECT 1 FROM vouchers WHERE code = ?').get(out)) return out;
  }
  throw new Error('تعذّر توليد كود القسيمة');
}

function ownerOf(session) {
  if (!session || (session.role !== 'admin' && session.role !== 'leader')) return false;
  const row = db.prepare('SELECT is_master FROM leaders WHERE id = ?').get(session.ref_id);
  return !!(row && row.is_master);
}
function needOwner(session) {
  need(ownerOf(session), 'Only the account owner can do that.', 403);
}

// الجهاز بيتسجل باسم اللي بيتبعت له الإشعار، مش باسم الدور: صاحب المنصة اسمه
// 'owner' (زي ما notify('admin') بيبعت)، والمطبخ 'fighter'، والجمعية 'leader'.
// قبل كده جلسة الأدمن كانت بتتسجل 'leader'، فإشعارات صاحب المنصة مكانت
// بتوصلش تليفونه خالص.
function pushTargetFor(session) {
  if (session.role === 'fighter') return { kind: 'fighter', id: String(session.ref_id) };
  if (ownerOf(session)) return { kind: 'owner', id: 'owner' };
  return { kind: 'leader', id: String(session.ref_id) };
}

// ---------- routes ----------
async function api(req, res, url) {
  const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const method = req.method;
  const session = getSession(req);
  const p = parts.join('/');

  // الجلسة الحالية + كل بيانات الشاشة
  if (method === 'GET' && p === 'bootstrap') {
    materializeSchedules();
    expireOverdue();
    // الزائر الغريب مبياخدش جلسة: بيشوف البيانات العامة بس (المطابخ، الأرقام، صفحة الأثر)
    // ولازم يدخل بكوده. الدخول التلقائي كان بيخلي أي حد يبقى "مطبخ" من غير كلمة سر.
    return json(res, 200, bootstrapPayload(session));
  }

  if (method === 'POST' && p === 'auth/fighter') {
    need(!tooManyAttempts(req, 'fighter'), 'Too many tries from this device. Wait 15 minutes, then try again.', 429);
    const body = await readBody(req);
    const code = str(body.code, 10);
    const f = db.prepare('SELECT * FROM fighters WHERE code = ?').get(code);
    if (!f) { recordFailure(req, 'fighter'); need(false, 'Wrong kitchen code. Check the 5 digits and try again.', 404); }
    clearAttempts(req, 'fighter');
    setSession(req, res, 'fighter', f.id);
    return json(res, 200, { ok: true, session: { role: 'fighter', fighter: fighterOut(f) }, ...bootstrapPayload({ role: 'fighter', ref_id: f.id }) });
  }

  if (method === 'POST' && p === 'auth/leader') {
    need(!tooManyAttempts(req, 'leader'), 'Too many tries from this device. Wait 15 minutes, then try again.', 429);
    const body = await readBody(req);
    const code = str(body.code, 10);
    const l = db.prepare("SELECT * FROM leaders WHERE code = ? AND status = 'approved'").get(code);
    if (!l) { recordFailure(req, 'leader'); need(false, 'This partner code is not approved yet. Ask the admin to approve the partner.', 404); }
    clearAttempts(req, 'leader');
    const role = l.is_master ? 'admin' : 'leader';
    setSession(req, res, role, l.id);
    return json(res, 200, { ok: true, ...bootstrapPayload({ role, ref_id: l.id }) });
  }

  if (method === 'POST' && p === 'auth/admin') {
    need(!tooManyAttempts(req, 'admin'), 'Too many tries from this device. Wait 15 minutes, then try again.', 429);
    const body = await readBody(req);
    const email = str(body.email, 200).toLowerCase();
    const pass = typeof body.password === 'string' ? body.password : '';
    const l = db.prepare('SELECT * FROM leaders WHERE is_admin = 1 AND lower(email) = ?').get(email);
    if (!l || !verifyPassword(pass, l.password_hash)) { recordFailure(req, 'admin'); need(false, 'Wrong email or password. Check both and try again.', 401); }
    clearAttempts(req, 'admin');
    setSession(req, res, 'admin', l.id);
    audit('admin:' + l.id, 'admin.login', 'leader', l.id);
    return json(res, 200, { ok: true, ...bootstrapPayload({ role: 'admin', ref_id: l.id }) });
  }

  if (method === 'POST' && p === 'auth/logout') {
    clearSession(req, res);
    return json(res, 200, { ok: true });
  }

  // تسجيل الخروج من كل الأجهزة التانية مع إبقاء الجلسة الحالية
  if (method === 'POST' && p === 'auth/logout-all') {
    need(!!session, 'Sign in first, then try again.', 401);
    clearSessionsFor(session.ref_id, parseCookies(req).sg_sid);
    audit(session.role + ':' + session.ref_id, 'auth.logout_all', 'session', session.ref_id);
    return json(res, 200, { ok: true });
  }

  if (method === 'GET' && parts[0] === 'leaders' && parts[1] === 'lookup') {
    const code = str(url.searchParams.get('code'), 10);
    need(/^\d{5}$/.test(code), 'Enter the 5-digit partner code.');
    const l = db.prepare("SELECT * FROM leaders WHERE code = ? AND status = 'approved'").get(code);
    need(!!l, `Code #${code} not found.`, 404);
    return json(res, 200, { leader: leaderOut(l), capacity: capacityFor(l.id) });
  }

  if (method === 'POST' && p === 'fighters') {
    const body = await readBody(req);
    const name = str(body.name, 120);
    need(name, 'Add the kitchen name.');
    // الواجهة بتبعت النوع في category (مش kind)، وقبل كده كان بيتجاهله
    // فكل مطبخ كان بيتسجل 'kitchen' حتى لو اختار مخبز أو فندق.
    const kind = FIGHTER_KINDS.includes(body.kind) ? body.kind
      : (FIGHTER_KINDS.includes(body.category) ? body.category : 'kitchen');
    const category = kind;
    const id = nextId('fighters', 'F-', 101);
    const code = uniqueCode();
    db.prepare(`INSERT INTO fighters (id, code, category, kind, name, neighborhood, address, map_url, total_kg, created_at, status, email)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'pending', ?)`)
      .run(id, code, category, kind, name, str(body.neighborhood, 80), str(body.address, 200), str(body.mapUrl, 500), new Date().toISOString(), cleanEmail(body.email));
    setSession(req, res, 'fighter', id);
    audit('fighter:' + id, 'fighter.created', 'fighter', id);
    notify('admin', null, 'fighter.new', 'New kitchen registered · ' + name,
      '#' + code + ' · ' + (str(body.neighborhood, 80) || 'no area') + ' — approve it in /owner before they can post a pickup.', null);
    const f = db.prepare('SELECT * FROM fighters WHERE id = ?').get(id);
    mailOwner('مطبخ جديد على سفرة خضراء: ' + name,
      'مطبخ سجّل بنفسه ومستني موافقتك.\n\nالاسم: ' + name +
      '\nالكود: #' + code + '\nالنوع: ' + kind +
      '\nالمنطقة: ' + (str(body.neighborhood, 80) || 'مش مكتوبة') +
      '\nالإيميل: ' + (f.email || 'مش مكتوب') +
      '\n\nوافق عليه من: https://sufragreen.alwaysdata.net/owner');
    return json(res, 201, { ok: true, fighter: fighterOut(f), ...bootstrapPayload({ role: 'fighter', ref_id: id }) });
  }

  // المطبخ يعدّل بياناته هو (العنوان والمنطقة والإيميل) — من غير ما يستنى صاحب المنصة.
  // الاسم والكود والنوع مش من هنا.
  if (method === 'POST' && p === 'fighter/profile') {
    need(!!session && session.role === 'fighter', 'Sign in with your kitchen code first.', 403);
    const f = db.prepare('SELECT * FROM fighters WHERE id = ?').get(session.ref_id);
    need(!!f, 'That kitchen is gone.', 404);
    const body = await readBody(req, 8 * 1024);
    const emailRaw = String(body.email == null ? '' : body.email).trim();
    const email = cleanEmail(emailRaw);
    need(!emailRaw || !!email, 'الإيميل شكله مش صح.', 400);
    const address = str(body.address, 200) || null;
    db.prepare('UPDATE fighters SET neighborhood = ?, address = ?, email = ? WHERE id = ?')
      .run(str(body.neighborhood, 80) || null, address, email, f.id);
    audit('fighter:' + f.id, 'fighter.self_updated', 'fighter', f.id);
    return json(res, 200, { ok: true, fighter: fighterOut(db.prepare('SELECT * FROM fighters WHERE id = ?').get(f.id)),
      ...bootstrapPayload({ role: 'fighter', ref_id: f.id }) });
  }

  if (method === 'POST' && p === 'leader-requests') {
    const body = await readBody(req);
    const name = str(body.name, 120), org = str(body.org, 120);
    need(name && org, 'Add your name and your organization.');
    const kind = PARTNER_KINDS.includes(body.kind) ? body.kind : 'charity';
    const specialty = kind === 'collector' ? 'compost' : 'charity';
    const id = nextId('leader_requests', 'REQ-', 501);
    // النوع بيتحفظ في specialty (charity/compost) والقراءة بتحوّله لنوع (charity/collector)
    db.prepare(`INSERT INTO leader_requests (id, name, org, specialty, neighborhood, phone, status, created_at, email)
                VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`)
      .run(id, name, org, specialty, str(body.neighborhood, 80), str(body.phone, 30) || '01000000000', new Date().toISOString(), cleanEmail(body.email));
    audit('public', 'leader.requested', 'leader_request', id);
    notify('admin', null, 'partner.requested', 'New partner application · ' + name,
      org + ' · ' + PARTNER_KIND_LABELS[kind] + (str(body.neighborhood, 80) ? ' · ' + str(body.neighborhood, 80) : '') + ' — approve it to issue their code.', null);
    const reqRow = db.prepare('SELECT * FROM leader_requests WHERE id = ?').get(id);
    mailOwner('طلب انضمام جديد على سفرة خضراء: ' + name,
      'جمعية أو جامع قدّم طلب انضمام ومستني قرارك.\n\nالاسم: ' + name +
      '\nالجهة: ' + org + '\nالنوع: ' + PARTNER_KIND_LABELS[kind] +
      '\nالمنطقة: ' + (str(body.neighborhood, 80) || 'مش مكتوبة') +
      '\nالتليفون: ' + (str(body.phone, 30) || 'مش مكتوب') +
      '\nالإيميل: ' + (reqRow.email || 'مش مكتوب') +
      '\n\nاعتمد الطلب من: https://sufragreen.alwaysdata.net/owner');
    return json(res, 201, { ok: true, request: requestOut(reqRow) });
  }

  if (method === 'POST' && p === 'donations') {
    need(!!session && session.role === 'fighter', 'Sign in with your kitchen code to send food.', 403);
    need(!overWriteLimit('donation:' + session.ref_id), 'You sent a lot in the last hour. Wait a bit, then send again.', 429);
    const body = await readBody(req);
    const fighter = db.prepare('SELECT * FROM fighters WHERE id = ?').get(session.ref_id);
    need(!!fighter, 'No kitchen with that code. Check the 5 digits.', 404);
    need((fighter.status || 'approved') === 'approved',
      'Your kitchen is waiting for the operator to approve it. You can look around now; posting a pickup opens as soon as it is approved.', 403);
    const leaderCode = str(body.leaderCode, 10);
    const leader = db.prepare("SELECT * FROM leaders WHERE code = ? AND status = 'approved'").get(leaderCode);
    need(!!leader, 'That partner account no longer exists.', 404);
    const desc = str(body.itemsDesc, 300);
    need(desc, 'Say what the food is. A few words is enough.');
    const stream = body.stream === 'spoiled' ? 'spoiled' : 'fresh';
    const weight = Number(body.weightKg);
    need(Number.isFinite(weight) && weight > 0 && weight <= 100000, 'Enter a weight above zero.');
    // سعة الشريك اليومية: لو الشحنة تكسّر سعته، نوقفها برسالة واضحة قبل ما تتحول لرفض
    const cap = capacityFor(leader.id);
    if (cap && cap.capacityKgDay > 0 && cap.remainingToday != null && weight > cap.remainingToday) {
      need(false, leader.name + ' can only take ' + cap.remainingToday + ' kg more today (daily capacity ' +
        cap.capacityKgDay + ' kg). Reduce the weight or send it to another partner.', 409);
    }
    const id = nextId('donations', 'DON-', 901);
    const pin = String(1000 + crypto.randomInt(9000));
    const now = new Date().toISOString();
    // "يُستهلك قبل": إجباري — من غير ميعاد الأكل مش آمن ومش قابل للقبول
    const useByRaw = str(body.useBy, 40);
    let useByMs = useByRaw ? new Date(useByRaw).getTime() : NaN;
    if (!Number.isFinite(useByMs)) useByMs = Date.now() + 12 * 36e5;
    need(useByMs > Date.now() + 15 * 60e3, 'Pick a use-by time at least 15 minutes from now, so a partner can reach you.');
    need(useByMs < Date.now() + MAX_USE_BY_DAYS * 864e5, 'Pick a use-by time within the next 7 days.');
    const useBy = new Date(useByMs).toISOString();
    const allergens = cleanTags(body.allergens, ALLERGENS);
    const dietary = cleanTags(body.dietary, DIETARY);
    tx(() => {
      db.prepare(`INSERT INTO donations (id, fighter_id, leader_id, stream, items_desc, weight_kg, pickup_location, map_url, notes, pin, status, safety_ok, use_by, allergens, dietary, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Pickup', ?, ?, ?, ?, ?)`)
        .run(id, fighter.id, leader.id, stream, desc, weight, str(body.pickupLocation, 300), str(body.mapUrl, 500),
          str(body.notes, 400) || 'Ready at main entrance', pin, body.safetyOk ? 1 : 0, useBy,
          JSON.stringify(allergens), JSON.stringify(dietary), now);
      db.prepare('UPDATE fighters SET total_kg = total_kg + ? WHERE id = ?').run(weight, fighter.id);
      audit('fighter:' + fighter.id, 'donation.created', 'donation', id);
      notify('leader', leader.id, 'shipment.new', 'New pickup request from ' + fighter.name,
        desc + ' · ' + weight + ' kg · ' + (stream === 'fresh' ? 'Fresh surplus' : 'Organic scraps') +
        (allergens.length ? ' · contains ' + allergens.join(', ') : '') + ' · use by ' + displayDate(useBy), id);
    });
    const row = db.prepare(`${DONATION_SELECT} WHERE d.id = ?`).get(id);
    return json(res, 201, { ok: true, donation: donationOut(row), metrics: metrics(), fighters: fightersOut(session) });
  }

  if (method === 'POST' && parts[0] === 'donations' && parts[2] === 'complete') {
    const id = parts[1];
    const row = db.prepare(`${DONATION_SELECT} WHERE d.id = ?`).get(id);
    need(!!row, 'That shipment is no longer in the system.', 404);
    need(!!session, 'Sign in with your partner code to confirm this pickup.', 401);
    const allowed = session.role === 'admin'
      || (session.role === 'fighter' && row.fighter_id === session.ref_id)
      || (session.role === 'leader' && row.leader_id === session.ref_id);
    need(allowed, 'Only the kitchen that sent it can confirm the handover.', 403);
    need(row.status !== 'Completed', 'This handover was already confirmed.');
    const body = await readBody(req, 5 * 1024 * 1024);
    let proofPath = row.proof_path || null;
    if (body && typeof body.proof === 'string' && body.proof.startsWith('data:image/')) {
      const m = body.proof.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
      need(!!m, 'That image type is not supported. Use JPEG, PNG or WebP.');
      const buf = Buffer.from(m[2], 'base64');
      need(buf.length > 512 && buf.length <= 3 * 1024 * 1024, 'That photo is too big. Use one under 3 MB.');
      // نتأكد إن ده فعلًا ملف صورة، مش نص متسمّى صورة
      const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      const isWebp = buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
      need(isJpeg || isPng || isWebp, 'Use a JPEG, PNG or WebP photo.');
      const ext = m[1] === 'jpeg' || m[1] === 'jpg' ? 'jpg' : m[1];
      const file = path.join(UPLOAD_DIR, id + '.' + ext);
      fs.writeFileSync(file, buf);
      proofPath = file;
      db.prepare('UPDATE donations SET proof_path = ? WHERE id = ?').run(file, id);
      audit(session.role + ':' + session.ref_id, 'donation.proof_uploaded', 'donation', id);
    }
    tx(() => {
      db.prepare("UPDATE donations SET status = 'Completed', completed_at = ? WHERE id = ?").run(new Date().toISOString(), id);
      creditPoints(row);
      audit(session.role + ':' + session.ref_id, 'donation.completed', 'donation', id);
      notify('fighter', row.fighter_id, 'shipment.completed', 'Pickup completed · ' + row.weight_kg + ' kg rescued', row.items_desc + ' was collected by ' + row.leader_name + '.', id);
      notify('leader', row.leader_id, 'shipment.completed', 'Handover confirmed', row.items_desc + ' from ' + row.fighter_name + ' is now counted in your impact.', id);
    });
    const updated = db.prepare(`${DONATION_SELECT} WHERE d.id = ?`).get(id);
    return json(res, 200, { ok: true, donation: donationOut(updated), metrics: metrics() });
  }

  /* ---------- إشعارات الويب ---------- */
  if (method === 'GET' && parts[0] === 'push' && parts[1] === 'key') {
    return json(res, 200, { ok: true, key: vapidKeys().publicKey });
  }

  if (method === 'POST' && parts[0] === 'push' && parts[1] === 'subscribe') {
    need(!!session, 'Sign in first.', 401);
    const body = await readBody(req, 16 * 1024);
    const sub = body && body.subscription;
    need(!!sub && typeof sub.endpoint === 'string' && sub.endpoint.length > 10, 'That subscription is not valid.');
    const target = pushTargetFor(session);
    const kind = target.kind;
    const ownerId = target.id;
    db.prepare(`INSERT INTO push_subscriptions (owner_kind, owner_id, endpoint, p256dh, auth, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(endpoint) DO UPDATE SET owner_kind = excluded.owner_kind, owner_id = excluded.owner_id, failures = 0`)
      .run(kind, String(ownerId), sub.endpoint, (sub.keys && sub.keys.p256dh) || null, (sub.keys && sub.keys.auth) || null, new Date().toISOString());
    audit(session.role + ':' + ownerId, 'push.subscribed', 'push', null);
    return json(res, 201, { ok: true });
  }

  if (method === 'POST' && parts[0] === 'push' && parts[1] === 'unsubscribe') {
    need(!!session, 'Sign in first.', 401);
    const body = await readBody(req, 8 * 1024);
    if (body && body.endpoint) db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(String(body.endpoint));
    return json(res, 200, { ok: true });
  }

  // الـ service worker بيسأل هنا لما يوصله إشعار
  if (method === 'GET' && parts[0] === 'push' && parts[1] === 'pending') {
    need(!!session, 'Sign in first.', 401);
    const target = pushTargetFor(session);
    const row = db.prepare('SELECT * FROM push_outbox WHERE owner_kind = ? AND owner_id = ? AND seen_at IS NULL ORDER BY id ASC LIMIT 1')
      .get(target.kind, target.id);
    if (row) db.prepare('UPDATE push_outbox SET seen_at = ? WHERE id = ?').run(new Date().toISOString(), row.id);
    return json(res, 200, { ok: true, item: row ? { title: row.title, body: row.body, link: row.link } : null });
  }

  // فحص النظام دلوقتي — صاحب المنصة بس
  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'health' && parts[2] === 'check') {
    need(!!session, 'Sign in first.', 401);
    needOwner(session);
    const result = runHealthCheck();
    const alerted = announceHealth(result);
    return json(res, 200, {
      ok: result.ok, problems: result.problems, checkedAt: result.at,
      alerted, devices: ownerPushDevices()
    });
  }

  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'push' && parts[2] === 'test') {
    need(!!session, 'Sign in first.', 401);
    needOwner(session);
    pushNotify('owner', 'owner', 'تجربة إشعار', 'لو شفت الرسالة دي على الموبايل، الإشعارات شغالة.', '/owner');
    return json(res, 200, { ok: true, subscriptions: db.prepare("SELECT COUNT(*) c FROM push_subscriptions WHERE owner_kind = 'owner'").get().c });
  }

  // طلب استرجاع الكود — من غير جلسة، ومحدود بالمعدل زي أي مدخل تاني
  if (method === 'POST' && parts[0] === 'code-requests' && !parts[1]) {
    const body = await readBody(req, 16 * 1024);
    const kind = body && body.kind === 'leader' ? 'leader' : 'fighter';
    const name = str(body && body.name, 80);
    const phone = str(body && body.phone, 30);
    need(name.length > 1, 'اكتب اسم المطعم أو الجمعية زي ما سجّلته.');
    need(waNumber(phone).length >= 10, 'اكتب رقم موبايل صحيح عشان نقدر نبعتلك الكود.');
    const recent = db.prepare("SELECT COUNT(*) c FROM code_requests WHERE created_at > ?").get(new Date(Date.now() - 36e5).toISOString()).c;
    need(recent < 60, 'في طلبات كتير دلوقتي — جرّب بعد شوية.');
    const r = db.prepare('INSERT INTO code_requests (kind, name, phone, note, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(kind, name, waNumber(phone), str(body && body.note, 160) || null, new Date().toISOString());
    audit('public', 'code.requested', 'code_request', String(r.lastInsertRowid));
    return json(res, 201, { ok: true });
  }

  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'dismiss-recreated') {
    need(!!session, 'Sign in first.', 401);
    needOwner(session);
    clearRecreatedMark();
    audit('owner:' + session.ref_id, 'db.recreated_dismissed', 'settings', '1');
    return json(res, 200, { ok: true });
  }

  if (method === 'GET' && parts[0] === 'admin' && parts[1] === 'code-requests') {
    need(!!session, 'Sign in first.', 401);
    needOwner(session);
    const rows = db.prepare('SELECT * FROM code_requests ORDER BY status = \'done\', id DESC LIMIT 100').all();
    return json(res, 200, { ok: true, requests: rows.map((r) => ({
      id: r.id, kind: r.kind, name: r.name, phone: r.phone, note: r.note, status: r.status, createdAt: r.created_at })) });
  }

  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'code-requests' && parts[3] === 'done') {
    need(!!session, 'Sign in first.', 401);
    needOwner(session);
    const row = db.prepare('SELECT * FROM code_requests WHERE id = ?').get(Number(parts[2]));
    need(!!row, 'That request is gone.', 404);
    db.prepare("UPDATE code_requests SET status = 'done', done_at = ? WHERE id = ?").run(new Date().toISOString(), row.id);
    audit('owner:' + session.ref_id, 'code.request_done', 'code_request', String(row.id));
    return json(res, 200, { ok: true });
  }

  /* ---------- نقاط المكافآت ---------- */
  if (method === 'GET' && parts[0] === 'points' && !parts[1]) {
    need(!!session && (session.role === 'fighter' || session.role === 'admin'), 'Sign in to see your points.', 401);
    const fighterId = session.role === 'fighter' ? session.ref_id : (url.searchParams.get('fighter') || null);
    return json(res, 200, { ok: true, rates: pointsRates(), balance: fighterId ? pointsBalance(fighterId) : 0,
      history: fighterId ? pointsHistory(fighterId) : [] });
  }

  if (method === 'GET' && parts[0] === 'rewards' && !parts[1]) {
    need(!!session, 'Sign in to see the rewards.', 401);
    const fighterId = session.role === 'fighter' ? session.ref_id : null;
    return json(res, 200, { ok: true, rewards: rewardsOut(), balance: fighterId ? pointsBalance(fighterId) : 0,
      vouchers: fighterId ? vouchersOut({ fighterId }) : [] });
  }

  if (method === 'POST' && parts[0] === 'rewards' && parts[1] === 'redeem') {
    need(!!session && session.role === 'fighter', 'Sign in with your kitchen code to redeem.', 401);
    const body = await readBody(req, 64 * 1024);
    const rewardId = Number(body && body.reward_id);
    const reward = db.prepare('SELECT * FROM rewards WHERE id = ? AND active = 1').get(rewardId);
    need(!!reward, 'That reward is not available.', 404);
    need(!reward.is_demo, 'This is an example reward, not a real partner yet. Redemption opens once the owner sets up a real partner.');
    const balance = pointsBalance(session.ref_id);
    need(balance >= reward.cost, 'You need ' + (reward.cost - balance) + ' more points for this reward.');
    const now = new Date();
    const expires = new Date(now.getTime() + 30 * 864e5);
    const voucher = { id: nextId('vouchers', 'V', 1), code: voucherCode(), reward_id: reward.id, fighter_id: session.ref_id,
      cost: reward.cost, issued_at: now.toISOString(), expires_at: expires.toISOString() };
    tx(() => {
      db.prepare(`INSERT INTO points_ledger (fighter_id, donation_id, delta, reason, created_at) VALUES (?, ?, ?, ?, ?)`)
        .run(session.ref_id, null, -reward.cost, 'redeem:' + reward.id, now.toISOString());
      db.prepare(`INSERT INTO vouchers (id, code, reward_id, fighter_id, cost, issued_at, expires_at, status)
                  VALUES (?, ?, ?, ?, ?, ?, ?, 'issued')`)
        .run(voucher.id, voucher.code, voucher.reward_id, voucher.fighter_id, voucher.cost, voucher.issued_at, voucher.expires_at);
      audit('fighter:' + session.ref_id, 'points.redeemed', 'voucher', voucher.id);
    });
    return json(res, 201, { ok: true, voucher: voucherOut(voucher), balance: pointsBalance(session.ref_id) });
  }

  if (parts[0] === 'admin' && parts[1] === 'rewards') {
    need(!!session, 'Sign in first.', 401);
    needOwner(session);
    if (method === 'GET') {
      return json(res, 200, { ok: true, rates: pointsRates(), rewards: rewardsOut({ all: true }),
        vouchers: vouchersOut({}) });
    }
    if (method === 'POST' && !parts[2]) {
      const body = await readBody(req, 64 * 1024);
      const brand = str(body && body.brand, 80);
      const item = str(body && body.item, 120);
      const cost = Number(body && body.cost);
      need(brand.length > 1 && item.length > 1, 'Write the partner name and the reward.');
      need(Number.isFinite(cost) && cost > 0 && cost <= 1000000, 'The cost must be a positive number of points.');
      const now = new Date().toISOString();
      if (body && body.id) {
        const row = db.prepare('SELECT * FROM rewards WHERE id = ?').get(Number(body.id));
        need(!!row, 'That reward is gone.', 404);
        db.prepare('UPDATE rewards SET brand = ?, item = ?, cost = ?, active = ? WHERE id = ?')
          .run(brand, item, Math.round(cost), body && body.active === false ? 0 : 1, row.id);
        audit('owner:' + session.ref_id, 'reward.updated', 'reward', String(row.id));
      } else {
        const r = db.prepare('INSERT INTO rewards (brand, item, cost, is_demo, active, created_at) VALUES (?, ?, ?, 0, 1, ?)')
          .run(brand, item, Math.round(cost), now);
        audit('owner:' + session.ref_id, 'reward.created', 'reward', String(r.lastInsertRowid));
      }
      return json(res, 200, { ok: true, rewards: rewardsOut({ all: true }) });
    }
    if (method === 'POST' && parts[2] && parts[3] === 'delete') {
      const row = db.prepare('SELECT * FROM rewards WHERE id = ?').get(Number(parts[2]));
      need(!!row, 'That reward is gone.', 404);
      db.prepare('DELETE FROM rewards WHERE id = ?').run(row.id);
      audit('owner:' + session.ref_id, 'reward.deleted', 'reward', String(row.id));
      return json(res, 200, { ok: true, rewards: rewardsOut({ all: true }) });
    }
  }

  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'points-config') {
    need(!!session, 'Sign in first.', 401);
    needOwner(session);
    const body = await readBody(req, 16 * 1024);
    const fresh = Number(body && body.fresh_rate);
    const scraps = Number(body && body.scraps_rate);
    need(Number.isFinite(fresh) && fresh >= 0 && fresh <= 1000, 'Points per kilo for fresh surplus must be between 0 and 1000.');
    need(Number.isFinite(scraps) && scraps >= 0 && scraps <= 1000, 'Points per kilo for scraps must be between 0 and 1000.');
    db.prepare('UPDATE points_config SET fresh_rate = ?, scraps_rate = ?, updated_at = ? WHERE id = 1')
      .run(Math.round(fresh), Math.round(scraps), new Date().toISOString());
    audit('owner:' + session.ref_id, 'points.config', 'settings', '1');
    return json(res, 200, { ok: true, rates: pointsRates() });
  }

  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'vouchers' && parts[3] === 'void') {
    need(!!session, 'Sign in first.', 401);
    needOwner(session);
    const row = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(parts[2]);
    need(!!row, 'That voucher is gone.', 404);
    need(row.status !== 'void', 'That voucher is already void.');
    tx(() => {
      db.prepare("UPDATE vouchers SET status = 'void' WHERE id = ?").run(row.id);
      db.prepare(`INSERT INTO points_ledger (fighter_id, donation_id, delta, reason, created_at) VALUES (?, ?, ?, ?, ?)`)
        .run(row.fighter_id, null, row.cost, 'void:' + row.id, new Date().toISOString());
      audit('owner:' + session.ref_id, 'voucher.voided', 'voucher', row.id);
    });
    return json(res, 200, { ok: true, vouchers: vouchersOut({}) });
  }

  // الموافقة على مطبخ سجّل بنفسه — صاحب المنصة بس
  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'fighters' && parts[3] === 'approve') {
    need(!!session, 'Sign in first.', 401);
    needOwner(session);
    const f = db.prepare('SELECT * FROM fighters WHERE id = ?').get(parts[2]);
    need(!!f, 'That kitchen is gone.', 404);
    need((f.status || 'approved') !== 'approved', 'That kitchen is already approved.');
    db.prepare("UPDATE fighters SET status = 'approved' WHERE id = ?").run(f.id);
    notify('fighter', f.id, 'fighter.approved', 'Your kitchen is approved', 'You can post your first pickup now. Post it from the app and a partner will answer.', null);
    audit('owner:' + session.ref_id, 'fighter.approved', 'fighter', f.id);
    return json(res, 200, { ok: true, fighter: fighterOut(db.prepare('SELECT * FROM fighters WHERE id = ?').get(f.id)) });
  }

  // صاحب المنصة يضيف مطبخ بنفسه — للمطابخ اللي بتكلمه على واتساب ومش هتسجل لوحدها.
  // المطبخ بيتضاف معتمد، والكود بيرجع في الرد عشان يبعتهوله.
  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'fighters' && parts.length === 2) {
    need(!!session, 'Sign in first.', 401);
    needOwner(session);
    const body = await readBody(req, 8 * 1024);
    const name = str(body.name, 120);
    need(!!name, 'اسم المطبخ مطلوب.', 400);
    const kind = FIGHTER_KINDS.includes(body.kind) ? body.kind : 'kitchen';
    const emailRaw = String(body.email == null ? '' : body.email).trim();
    const email = cleanEmail(emailRaw);
    need(!emailRaw || !!email, 'الإيميل شكله مش صح.', 400);
    const id = nextId('fighters', 'F-', 101);
    const code = uniqueCode();
    db.prepare(`INSERT INTO fighters (id, code, category, kind, name, neighborhood, address, map_url, total_kg, created_at, status, email)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'approved', ?)`)
      .run(id, code, kind, kind, name, str(body.neighborhood, 80) || null, str(body.address, 200) || null,
        str(body.mapUrl, 500) || null, new Date().toISOString(), email);
    audit('owner:' + session.ref_id, 'fighter.added_by_owner', 'fighter', id);
    return json(res, 201, { ok: true, fighter: fighterOut(db.prepare('SELECT * FROM fighters WHERE id = ?').get(id)), code });
  }

  // تعديل بيانات مطبخ — صاحب المنصة بس. الكود والحالة والأرقام مبتتغيرش من هنا.
  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'fighters' && parts[3] === 'update') {
    need(!!session, 'Sign in first.', 401);
    needOwner(session);
    const f = db.prepare('SELECT * FROM fighters WHERE id = ?').get(parts[2]);
    need(!!f, 'That kitchen is gone.', 404);
    const body = await readBody(req, 8 * 1024);
    const name = str(body.name, 120);
    need(!!name, 'The kitchen needs a name.', 400);
    const kind = FIGHTER_KINDS.includes(body.kind) ? body.kind : fighterKind(f);
    const emailRaw = String((body.email == null ? '' : body.email)).trim();
    const email = cleanEmail(emailRaw);
    need(!emailRaw || !!email, 'That email does not look right.', 400);
    db.prepare(`UPDATE fighters SET name = ?, kind = ?, category = ?, neighborhood = ?, address = ?, email = ? WHERE id = ?`)
      .run(name, kind, kind, str(body.neighborhood, 80) || null, str(body.address, 200) || null, email, f.id);
    audit('owner:' + session.ref_id, 'fighter.updated', 'fighter', f.id);
    return json(res, 200, { ok: true, fighter: fighterOut(db.prepare('SELECT * FROM fighters WHERE id = ?').get(f.id)) });
  }

  // مسح مطبخ — صاحب المنصة بس، وبكود المطبخ كتأكيد. مبيتمسحش أي تاريخ:
  // لو المطبخ له شحنات أو قسايم أو نقاط، الطلب بيترفض وبيقول السبب.
  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'fighters' && parts[3] === 'delete') {
    need(!!session, 'Sign in first.', 401);
    needOwner(session);
    const f = db.prepare('SELECT * FROM fighters WHERE id = ?').get(parts[2]);
    need(!!f, 'That kitchen is gone.', 404);
    const body = await readBody(req, 8 * 1024);
    const typed = String((body && body.confirm) || '').trim();
    need(typed === f.code, 'اكتب كود المطبخ #' + f.code + ' عشان نأكد المسح.', 400);
    const hist = {
      shipments: db.prepare('SELECT COUNT(*) c FROM donations WHERE fighter_id = ?').get(f.id).c,
      schedules: db.prepare('SELECT COUNT(*) c FROM schedules WHERE fighter_id = ?').get(f.id).c,
      vouchers: db.prepare('SELECT COUNT(*) c FROM vouchers WHERE fighter_id = ?').get(f.id).c,
      points: db.prepare('SELECT COUNT(*) c FROM points_ledger WHERE fighter_id = ?').get(f.id).c
    };
    need(hist.shipments + hist.schedules + hist.vouchers + hist.points === 0,
      'المطبخ ده له تاريخ في النظام (شحنات: ' + hist.shipments + ' · قسايم: ' + hist.vouchers +
      ' · حركات نقاط: ' + hist.points + '). المسح هيمسح التاريخ ده معاه، فمش بنمسحه.', 409);
    tx(() => {
      db.prepare("DELETE FROM notifications WHERE audience = 'fighter' AND ref_id = ?").run(f.id);
      db.prepare("DELETE FROM push_subscriptions WHERE owner_kind = 'fighter' AND owner_id = ?").run(f.id);
      db.prepare("DELETE FROM sessions WHERE role = 'fighter' AND ref_id = ?").run(f.id);
      db.prepare('DELETE FROM fighters WHERE id = ?').run(f.id);
      audit('owner:' + session.ref_id, 'fighter.deleted', 'fighter', f.id);
    });
    return json(res, 200, { ok: true, deleted: f.id, code: f.code });
  }

  // إلغاء شحنة — صاحب المنصة بس. للشحنات الواقفة اللي محدش بيتحرك فيها.
  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'shipments' && parts[3] === 'cancel') {
    need(!!session, 'Sign in first.', 401);
    needOwner(session);
    const body = await readBody(req, 8 * 1024);
    const row = db.prepare(`${DONATION_SELECT} WHERE d.id = ?`).get(parts[2]);
    need(!!row, 'That shipment is gone.', 404);
    need(row.status !== 'Cancelled', 'That shipment is already cancelled.');
    need(row.status !== 'Declined', 'The partner already declined that one.');
    if (row.status === 'Completed') {
      need(!!(body && body.confirm_completed),
        'This one was completed. Cancelling it removes the weight from the numbers and takes back the points it earned.', 400);
    }
    const reason = String((body && body.reason) || '').trim().slice(0, 200);
    const reversed = tx(() => {
      db.prepare("UPDATE donations SET status = 'Cancelled' WHERE id = ?").run(row.id);
      const earned = db.prepare('SELECT COALESCE(SUM(delta), 0) AS n FROM points_ledger WHERE donation_id = ?').get(row.id).n;
      if (earned > 0) {
        db.prepare(`INSERT INTO points_ledger (fighter_id, donation_id, delta, reason, created_at) VALUES (?, ?, ?, ?, ?)`)
          .run(row.fighter_id, row.id, -earned, 'cancel:' + row.id, new Date().toISOString());
      }
      const note = reason ? ' · ' + reason : '';
      db.prepare(`INSERT INTO shipment_messages (donation_id, author_role, author_id, author_name, body, created_at)
                  VALUES (?, 'admin', ?, 'SufraGreen', ?, ?)`)
        .run(row.id, String(session.ref_id), 'تم إلغاء الطلب من إدارة المنصة' + note, new Date().toISOString());
      notify('fighter', row.fighter_id, 'shipment.cancelled', 'Pickup cancelled by the operator', row.items_desc + note, row.id);
      notify('leader', row.leader_id, 'shipment.cancelled', 'Pickup cancelled by the operator', row.items_desc + note, row.id);
      audit('owner:' + session.ref_id, 'donation.cancelled', 'donation', row.id);
      return earned > 0 ? earned : 0;
    });
    return json(res, 200, {
      ok: true,
      pointsReversed: reversed,
      donation: donationOut(db.prepare(`${DONATION_SELECT} WHERE d.id = ?`).get(row.id))
    });
  }

  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'requests' && parts[3] === 'approve') {
    needOwner(session);
    const reqRow = db.prepare("SELECT * FROM leader_requests WHERE id = ? AND status = 'pending'").get(parts[2]);
    need(!!reqRow, 'Someone already answered this request.', 404);
    const id = nextId('leaders', 'L-', 1, 3);
    const code = uniqueCode();
    const now = new Date().toISOString();
    const reqKind = partnerKind(reqRow);
    db.prepare(`INSERT INTO leaders (id, code, name, org, specialty, kind, neighborhood, phone, is_master, status, approved_at, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'approved', ?, ?)`)
      .run(id, code, reqRow.name, reqRow.org, reqRow.specialty, reqKind, reqRow.neighborhood, reqRow.phone, now, now);
    db.prepare("UPDATE leader_requests SET status = 'approved' WHERE id = ?").run(reqRow.id);
    audit('admin:' + session.ref_id, 'leader.approved', 'leader', id);
    return json(res, 200, { ok: true, leader: leaderOut(db.prepare('SELECT * FROM leaders WHERE id = ?').get(id)), ...bootstrapPayload(session) });
  }

  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'requests' && parts[3] === 'reject') {
    needOwner(session);
    const reqRow = db.prepare("SELECT * FROM leader_requests WHERE id = ? AND status = 'pending'").get(parts[2]);
    need(!!reqRow, 'Someone already answered this request.', 404);
    db.prepare("UPDATE leader_requests SET status = 'rejected' WHERE id = ?").run(reqRow.id);
    audit('admin:' + session.ref_id, 'leader.rejected', 'leader_request', reqRow.id);
    return json(res, 200, { ok: true, ...bootstrapPayload(session) });
  }

  // تصفير النظام: بيمسح كل حاجة. عشان كده بيطلب باسورد الأدمن نفسه
  // (زرار في الواجهة مش كفاية لمسح شغل سنة) وسجل التدقيق بيفضل موجود.
  if (method === 'POST' && p === 'admin/reset') {
    needOwner(session);
    const me = db.prepare('SELECT * FROM leaders WHERE id = ?').get(session.ref_id);
    const body = await readBody(req);
    const pass = typeof body.password === 'string' ? body.password : '';
    need(!!me && verifyPassword(pass, me.password_hash), 'Type your admin password to confirm the reset.', 403);
    const counts = {
      kitchens: db.prepare('SELECT COUNT(*) c FROM fighters').get().c,
      partners: db.prepare('SELECT COUNT(*) c FROM leaders').get().c,
      shipments: db.prepare('SELECT COUNT(*) c FROM donations').get().c
    };
    tx(() => {
      db.exec('DELETE FROM shipment_messages; DELETE FROM notifications; DELETE FROM donations; DELETE FROM leader_requests;');
      db.exec("DELETE FROM sessions WHERE token <> '" + hashToken(parseCookies(req).sg_sid || '') + "'");
      db.exec('DELETE FROM leaders; DELETE FROM fighters;');
      if (process.env.SG_SEED_DEMO === '1') seed(); else ensureMasterAdmin();
      audit('admin:' + session.ref_id, 'admin.reset', 'database', null);
    });
    console.log(`[reset] wiped ${JSON.stringify(counts)} by admin:${session.ref_id}`);
    return json(res, 200, { ok: true, wiped: counts, ...bootstrapPayload(session) });
  }

  if (method === 'GET' && p === 'admin/audit') {
    need(!!session && session.role === 'admin', 'Only a partner leader can do that.', 403);
    return json(res, 200, { entries: db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 100').all() });
  }

  // ---------- دورة حياة الشحنة: قبول / رفض من الجمعية ----------
  if (method === 'POST' && parts[0] === 'donations' && (parts[2] === 'accept' || parts[2] === 'decline')) {
    const id = parts[1];
    const row = db.prepare(`${DONATION_SELECT} WHERE d.id = ?`).get(id);
    need(!!row, 'That shipment is no longer in the system.', 404);
    need(!!session && (session.role === 'admin' || session.role === 'leader'), 'Only the partner this was sent to can answer it.', 403);
    need(session.role === 'admin' || row.leader_id === session.ref_id, 'This pickup was sent to a different partner.', 403);
    need(row.status === 'Pending Pickup', `This pickup is already ${row.status.toLowerCase()}.`);
    need(!(row.use_by && new Date(row.use_by).getTime() < Date.now()),
      'This offer passed its use-by time. Ask the kitchen to send a fresh one.', 409);
    const body = await readBody(req);
    if (parts[2] === 'accept') {
      const eta = str(body.eta, 80);
      need(!!eta, 'Choose when the partner can collect.');
      tx(() => {
        db.prepare("UPDATE donations SET status = 'Accepted', eta = ?, accepted_at = ? WHERE id = ?")
          .run(eta, new Date().toISOString(), id);
        audit(session.role + ':' + session.ref_id, 'donation.accepted', 'donation', id);
        notify('fighter', row.fighter_id, 'shipment.accepted', 'Pickup accepted by ' + row.leader_name,
          row.items_desc + ' · window ' + eta, id);
      });
    } else {
      const reason = str(body.reason, 200) || 'No capacity for this pickup';
      tx(() => {
        db.prepare("UPDATE donations SET status = 'Declined', decline_reason = ? WHERE id = ?").run(reason, id);
        audit(session.role + ':' + session.ref_id, 'donation.declined', 'donation', id);
        notify('fighter', row.fighter_id, 'shipment.declined', 'Pickup declined by ' + row.leader_name, reason, id);
      });
    }
    const updated = db.prepare(`${DONATION_SELECT} WHERE d.id = ?`).get(id);
    return json(res, 200, { ok: true, donation: donationOut(updated), metrics: metrics() });
  }

  // ---------- أداء الشركاء + تصدير CSV ----------
  // تصدير المطابخ والجمعيات — نفس أسلوب تصدير الشحنات (UTF-8 + BOM عشان Excel العربي)
  if (method === 'GET' && (p === 'admin/export-fighters.csv' || p === 'admin/export-leaders.csv')) {
    need(!!session && session.role === 'admin', 'Only an admin can do that.', 403);
    const q = (v) => {
      const t = v == null ? '' : String(v);
      return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    let header, lines;
    if (p === 'admin/export-fighters.csv') {
      header = ['code', 'name', 'category', 'neighborhood', 'address', 'total_kg', 'shipments', 'created_at'];
      lines = db.prepare(`
        SELECT f.code, f.name, f.category, f.neighborhood, f.address, f.total_kg, f.created_at,
               (SELECT COUNT(*) FROM donations d WHERE d.fighter_id = f.id) AS shipments
        FROM fighters f ORDER BY f.created_at ASC`).all()
        .map((r) => [r.code, r.name, r.category, r.neighborhood, r.address, Math.round(r.total_kg), r.shipments, r.created_at]);
    } else {
      header = ['code', 'name', 'org', 'kind', 'neighborhood', 'phone', 'status', 'capacity_kg_day', 'accepted', 'declined', 'completed', 'kg_collected'];
      lines = db.prepare(`
        SELECT l.code, l.name, l.org, l.kind, l.specialty, l.neighborhood, l.phone, l.status, l.capacity_kg_day,
          (SELECT COUNT(*) FROM donations d WHERE d.leader_id = l.id AND d.status IN ('Accepted','Completed')) AS accepted,
          (SELECT COUNT(*) FROM donations d WHERE d.leader_id = l.id AND d.status = 'Declined') AS declined,
          (SELECT COUNT(*) FROM donations d WHERE d.leader_id = l.id AND d.status = 'Completed') AS completed,
          (SELECT COALESCE(SUM(weight_kg),0) FROM donations d WHERE d.leader_id = l.id AND d.status = 'Completed') AS kg
        FROM leaders l WHERE l.is_admin = 0 ORDER BY l.created_at ASC`).all()
        .map((r) => [r.code, r.name, r.org, partnerKind(r), r.neighborhood, r.phone, r.status, r.capacity_kg_day, r.accepted, r.declined, r.completed, Math.round(r.kg)]);
    }
    const csv = '\uFEFF' + [header.join(','), ...lines.map((row) => row.map(q).join(','))].join('\r\n');
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="sufragreen-${p.includes('fighters') ? 'kitchens' : 'partners'}-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store'
    });
    return res.end(csv);
  }

  if (method === 'GET' && p === 'admin/partners') {
    need(!!session && session.role === 'admin', 'Only an admin can do that.', 403);
    const rows = db.prepare(`
      SELECT l.id, l.code, l.name, l.org, l.kind, l.specialty, l.status,
        COALESCE(SUM(CASE WHEN d.status IN ('Accepted','Completed') THEN 1 ELSE 0 END), 0) AS accepted,
        COALESCE(SUM(CASE WHEN d.status = 'Declined' THEN 1 ELSE 0 END), 0) AS declined,
        COALESCE(SUM(CASE WHEN d.status = 'Completed' THEN 1 ELSE 0 END), 0) AS completed,
        COALESCE(SUM(CASE WHEN d.status = 'Completed' THEN d.weight_kg END), 0) AS kg,
        COALESCE(AVG(CASE WHEN d.accepted_at IS NOT NULL THEN (julianday(d.accepted_at) - julianday(d.created_at)) * 1440 END), 0) AS avg_min
      FROM leaders l LEFT JOIN donations d ON d.leader_id = l.id
      WHERE l.is_admin = 0
      GROUP BY l.id ORDER BY kg DESC`).all();
    return json(res, 200, {
      partners: rows.map((r) => ({
        code: r.code, name: r.name, org: r.org, status: r.status, kind: partnerKind(r), kindLabel: PARTNER_KIND_LABELS[partnerKind(r)],
        accepted: r.accepted, declined: r.declined, completed: r.completed,
        kg: Math.round(r.kg), avgResponseMin: Math.round(r.avg_min),
        answerRate: r.accepted + r.declined ? Math.round((r.accepted / (r.accepted + r.declined)) * 100) : null,
        waiting: waitingFor(r.id),
        silentDays: silentDays(r.id)
      }))
    });
  }

  // صاحب المنصة يضيف جمعية أو جامع على طول، من غير ما يستنى تقديم
  if (method === 'POST' && p === 'admin/partners') {
    needOwner(session);
    const body = await readBody(req);
    const name = str(body.name, 120);
    const org = str(body.org, 120);
    need(!!name && !!org, 'Add the name and the organization.');
    const kind = PARTNER_KINDS.includes(body.kind) ? body.kind : 'charity';
    const id = nextId('leaders', 'L-', 1, 3);
    const code = uniqueCode();
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO leaders (id, code, name, org, specialty, kind, neighborhood, phone, is_master, is_admin, status, approved_at, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'approved', ?, ?)`)
      .run(id, code, name, org, kind === 'collector' ? 'compost' : 'charity', kind,
        str(body.neighborhood, 80), str(body.phone, 30) || '01000000000', now, now);
    audit('admin:' + session.ref_id, 'partner.created', 'leader', id);
    return json(res, 201, { ok: true, leader: leaderOut(db.prepare('SELECT * FROM leaders WHERE id = ?').get(id)) });
  }

  // وتعديل بيانات جمعية موجودة (الاسم، الجهة، النوع)
  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'partners' && parts[3] === 'edit') {
    needOwner(session);
    const row = db.prepare('SELECT * FROM leaders WHERE code = ?').get(parts[2]);
    need(!!row, 'That partner account no longer exists.', 404);
    need(!row.is_admin, 'Admins are managed in Team & Access.', 400);
    const body = await readBody(req);
    const name = str(body.name, 120) || row.name;
    const org = str(body.org, 120) || row.org;
    const kind = PARTNER_KINDS.includes(body.kind) ? body.kind : partnerKind(row);
    db.prepare('UPDATE leaders SET name = ?, org = ?, kind = ?, specialty = ? WHERE id = ?')
      .run(name, org, kind, kind === 'collector' ? 'compost' : 'charity', row.id);
    audit('admin:' + session.ref_id, 'partner.edited', 'leader', row.id);
    return json(res, 200, { ok: true, leader: leaderOut(db.prepare('SELECT * FROM leaders WHERE id = ?').get(row.id)) });
  }

  if (method === 'POST' && parts[0] === 'admin' && parts[1] === 'partners' && parts[3] === 'toggle') {
    needOwner(session);
    const row = db.prepare('SELECT * FROM leaders WHERE code = ?').get(parts[2]);
    need(!!row, 'That partner account no longer exists.', 404);
    need(!row.is_admin, 'Admins are managed in Team & Access.', 400);
    const next = row.status === 'approved' ? 'suspended' : 'approved';
    db.prepare('UPDATE leaders SET status = ? WHERE id = ?').run(next, row.id);
    audit('admin:' + session.ref_id, 'partner.' + (next === 'suspended' ? 'suspended' : 'reactivated'), 'leader', row.id);
    notify('leader', row.id, 'partner.status', next === 'suspended' ? 'Your partner access was suspended' : 'Your partner access was restored',
      next === 'suspended' ? 'Contact the SufraGreen admin to restore it.' : 'You can sign in again with your code.', null);
    return json(res, 200, { ok: true, status: next });
  }

  if (method === 'GET' && p === 'admin/export.csv') {
    need(!!session && session.role === 'admin', 'Only an admin can do that.', 403);
    const rows = db.prepare(`${DONATION_SELECT} ORDER BY d.created_at DESC`).all();
    const head = ['shipment', 'created_at', 'status', 'kitchen_code', 'kitchen', 'category', 'partner_code', 'partner',
      'stream', 'items', 'weight_kg', 'safety_declared', 'use_by', 'allergens', 'dietary', 'pickup_window', 'decline_reason', 'completed_at', 'proof'];
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const csv = [head.join(',')].concat(rows.map((r) => [
      r.id, r.created_at, r.status, r.fighter_code, r.fighter_name, r.fighter_category, r.leader_code, r.leader_name,
      r.stream, r.items_desc, r.weight_kg, r.safety_ok ? 'yes' : 'no', r.use_by || '',
      parseTags(r.allergens).join(' '), parseTags(r.dietary).join(' '), r.eta || '', r.decline_reason || '',
      r.completed_at || '', r.proof_path ? 'yes' : 'no'
    ].map(esc).join(','))).join('\r\n');
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="sufragreen-shipments-' + new Date().toISOString().slice(0, 10) + '.csv"',
      'Cache-Control': 'no-store'
    });
    return res.end('\uFEFF' + csv);
  }

  // ---------- تنزيل أحدث نسخة احتياطية (للأدمن فقط) ----------
  // النسخ التلقائية على نفس القرص، فالتنزيل ده هو اللي يخلي نسخة بره السيرفر
  if (method === 'GET' && p === 'admin/backup/download') {
    need(!!session && session.role === 'admin', 'Only an admin can do that.', 403);
    // Automatic copies are single files in data/backups; a manual `npm run backup`
    // makes a dated folder in backups/. Download whichever of the two is newest.
    const found = [];
    const consider = (file) => {
      try {
        const st = fs.statSync(file);
        if (st.isFile() && st.size > 0) found.push({ file, mtime: st.mtimeMs });
      } catch { /* missing or unreadable: skip */ }
    };
    try {
      for (const f of fs.readdirSync(BACKUP_DIR)) if (/^sufragreen-.*\.db$/.test(f)) consider(path.join(BACKUP_DIR, f));
    } catch { /* no automatic backups yet */ }
    try {
      for (const d of fs.readdirSync(MANUAL_BACKUP_DIR)) {
        if (/^sufragreen-/.test(d)) consider(path.join(MANUAL_BACKUP_DIR, d, 'sufragreen.db'));
      }
    } catch { /* no manual backups yet */ }
    found.sort((a, b) => a.mtime - b.mtime);
    const newest = found.length ? found[found.length - 1].file : null;
    need(!!newest, 'No backup yet. One is made automatically within a minute of starting.', 404);
    const buf = fs.readFileSync(newest);
    res.writeHead(200, {
      'Content-Type': 'application/x-sqlite3',
      'Content-Disposition': 'attachment; filename="' + path.basename(newest) + '"',
      'Content-Length': buf.length,
      'Cache-Control': 'no-store'
    });
    audit(session.role + ':' + session.ref_id, 'backup.downloaded', 'file', path.basename(newest));
    return res.end(buf);
  }

  // ---------- صورة إثبات التسليم ----------
  if (method === 'GET' && parts[0] === 'donations' && parts[2] === 'proof') {
    const row = db.prepare('SELECT * FROM donations WHERE id = ?').get(parts[1]);
    need(!!row && !!row.proof_path, 'No photo for this shipment.', 404);
    const mine = session && (session.role === 'admin'
      || (session.role === 'fighter' && row.fighter_id === session.ref_id)
      || (session.role === 'leader' && row.leader_id === session.ref_id));
    need(!!mine, 'Only the kitchen and the partner can open this photo.', 403);
    const ext = path.extname(row.proof_path).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'private, no-store' });
    return res.end(fs.readFileSync(row.proof_path));
  }

  // ---------- الجدول الدائم ----------
  if (method === 'POST' && p === 'schedules') {
    need(!!session && session.role === 'fighter', 'Sign in with your kitchen code first.', 403);
    const body = await readBody(req);
    const desc = str(body.itemsDesc, 300);
    need(desc, 'Say what you usually have. A few words is enough.');
    const weight = Number(body.weightKg);
    need(Number.isFinite(weight) && weight > 0 && weight <= 100000, 'Enter a weight above zero.');
    const hour = Number(body.atHour);
    need(Number.isInteger(hour) && hour >= 0 && hour <= 23, 'Pick an hour of the day.');
    const leader = db.prepare("SELECT * FROM leaders WHERE code = ? AND status = 'approved'").get(str(body.leaderCode, 10));
    need(!!leader, 'That partner account no longer exists.');
    const days = ['daily', 'weekdays', 'weekends'].includes(body.days) ? body.days : 'daily';
    const id = nextId('schedules', 'SCH-', 1, 3);
    db.prepare(`INSERT INTO schedules (id, fighter_id, leader_id, stream, items_desc, weight_kg, at_hour, days, active, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`)
      .run(id, session.ref_id, leader.id, body.stream === 'spoiled' ? 'spoiled' : 'fresh', desc, weight, hour, days, new Date().toISOString());
    audit('fighter:' + session.ref_id, 'schedule.created', 'schedule', id);
    return json(res, 201, { ok: true, schedules: schedulesFor(session.ref_id) });
  }

  if (method === 'POST' && parts[0] === 'schedules' && parts[2] === 'toggle') {
    need(!!session && session.role === 'fighter', 'Sign in with your kitchen code first.', 403);
    const row = db.prepare('SELECT * FROM schedules WHERE id = ? AND fighter_id = ?').get(parts[1], session.ref_id);
    need(!!row, 'That standing pickup was removed.', 404);
    db.prepare('UPDATE schedules SET active = ? WHERE id = ?').run(row.active ? 0 : 1, row.id);
    return json(res, 200, { ok: true, schedules: schedulesFor(session.ref_id) });
  }

  if (method === 'DELETE' && parts[0] === 'schedules' && parts[1]) {
    need(!!session && session.role === 'fighter', 'Sign in with your kitchen code first.', 403);
    const row = db.prepare('SELECT * FROM schedules WHERE id = ? AND fighter_id = ?').get(parts[1], session.ref_id);
    need(!!row, 'That standing pickup was removed.', 404);
    db.prepare('DELETE FROM schedules WHERE id = ?').run(row.id);
    return json(res, 200, { ok: true, schedules: schedulesFor(session.ref_id) });
  }

  // ---------- الإشعارات ----------
  if (method === 'GET' && p === 'notifications') {
    need(!!session, 'Sign in to see your notifications.', 401);
    return json(res, 200, notificationsFor(session));
  }
  if (method === 'POST' && p === 'notifications/read') {
    need(!!session, 'Sign in first, then try again.', 401);
    let where = '', args = [];
    if (session.role === 'fighter') { where = "audience = 'fighter' AND ref_id = ?"; args = [session.ref_id]; }
    else if (session.role === 'leader') { where = "audience = 'leader' AND ref_id = ?"; args = [session.ref_id]; }
    else { where = "audience = 'admin'"; }
    db.prepare(`UPDATE notifications SET read_at = ? WHERE ${where} AND read_at IS NULL`).run(new Date().toISOString(), ...args);
    return json(res, 200, notificationsFor(session));
  }

  // ---------- تغيير كلمة سر الأدمن ----------
  if (method === 'POST' && p === 'admin/password') {
    need(!!session && session.role === 'admin', 'Only an admin can do that.', 403);
    const body = await readBody(req);
    const current = typeof body.current === 'string' ? body.current : '';
    const next = typeof body.next === 'string' ? body.next : '';
    const me = db.prepare('SELECT * FROM leaders WHERE id = ?').get(session.ref_id);
    need(!!me && verifyPassword(current, me.password_hash), 'Current password is wrong.', 401);
    need(next.length >= 10, 'The new password must be at least 10 characters.');
    need(next !== PLACEHOLDER_PASS, 'Pick a real password, not the placeholder.');
    db.prepare('UPDATE leaders SET password_hash = ? WHERE id = ?').run(hashPassword(next), me.id);
    const token = parseCookies(req).sg_sid;
    clearSessionsFor(me.id, token);
    audit('admin:' + me.id, 'admin.password_changed', 'leader', me.id);
    notify('admin', null, 'security', 'Admin password changed', 'All other sessions were signed out.', null);
    return json(res, 200, { ok: true });
  }

  // ---------- إدارة الفريق: الأدمن يضيف أدمن تاني ----------
  if (method === 'POST' && p === 'admin/admins') {
    needOwner(session);
    const body = await readBody(req);
    const name = str(body.name, 120);
    const email = str(body.email, 200).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    need(name, 'Name is required.');
    need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Enter a valid email.');
    need(password.length >= 8, 'Use at least 8 characters for the password.');
    need(!db.prepare('SELECT 1 FROM leaders WHERE lower(email) = ?').get(email), 'That email already has an account. Sign in instead.', 409);
    const id = nextId('leaders', 'L-', 1, 3);
    const code = uniqueCode();
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO leaders (id, code, name, org, specialty, kind, neighborhood, phone, is_master, is_admin, status, email, password_hash, approved_at, created_at)
                VALUES (?, ?, ?, 'SufraGreen HQ', 'charity', 'charity', 'New Cairo', '', 0, 1, 'approved', ?, ?, ?, ?)`)
      .run(id, code, name, email, require('./seed').hashPassword(password), now, now);
    audit('admin:' + session.ref_id, 'admin.created', 'leader', id);
    return json(res, 201, { ok: true, ...bootstrapPayload(session) });
  }

  // ---------- صفحة أثر المتبرع ----------
  if (method === 'GET' && p === 'impact') {
    need(!!session && (session.role === 'fighter' || session.role === 'admin'), 'Sign in to see your impact numbers.', 401);
    if (session.role === 'fighter') return json(res, 200, { impact: impactFor(session.ref_id) });
    const code = str(url.searchParams.get('code'), 10);
    const f = db.prepare('SELECT * FROM fighters WHERE code = ?').get(code);
    need(!!f, 'That kitchen is no longer registered.', 404);
    return json(res, 200, { impact: impactFor(f.id), fighter: fighterOut(f) });
  }

  // ---------- إيصال شهري قابل للطباعة ----------
  if (method === 'GET' && parts[0] === 'fighters' && parts[2] === 'receipt') {
    const f = db.prepare('SELECT * FROM fighters WHERE code = ?').get(parts[1]);
    need(!!f, 'That kitchen is no longer registered.', 404);
    const mine = session && (session.role === 'admin' || (session.role === 'fighter' && session.ref_id === f.id));
    need(mine, 'This receipt belongs to that kitchen only.', 403);
    const month = /^\d{4}-\d{2}$/.test(url.searchParams.get('month') || '')
      ? url.searchParams.get('month') : new Date().toISOString().slice(0, 7);
    const rows = db.prepare(`${DONATION_SELECT} WHERE d.fighter_id = ? AND d.status = 'Completed' AND substr(d.created_at, 1, 7) = ? ORDER BY d.created_at ASC`)
      .all(f.id, month);
    const fresh = rows.filter((r) => r.stream === 'fresh').reduce((a, r) => a + r.weight_kg, 0);
    const comp = rows.filter((r) => r.stream === 'spoiled').reduce((a, r) => a + r.weight_kg, 0);
    const html = receiptHtml(f, month, rows, fresh, comp);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(html);
  }

  // ---------- رسائل الشحنة بين المطبخ والجمعية ----------
  if (parts[0] === 'donations' && parts[2] === 'messages' && (method === 'GET' || method === 'POST')) {
    const row = db.prepare(`${DONATION_SELECT} WHERE d.id = ?`).get(parts[1]);
    need(!!row, 'That shipment is no longer in the system.', 404);
    need(canSeeDonation(session, row), 'This conversation is private to the two sides of the handover.', 403);
    if (method === 'GET') return json(res, 200, { messages: messagesFor(row.id, session) });
    need(!overWriteLimit('message:' + session.role + ':' + session.ref_id), 'Too many messages in the last hour.', 429);
    const body = await readBody(req, 16 * 1024);
    const text = str(body.body, 800);
    need(!!text, 'Write a message first.');
    const table = session.role === 'fighter' ? 'fighters' : 'leaders';
    const who = db.prepare(`SELECT name FROM ${table} WHERE id = ?`).get(session.ref_id);
    db.prepare(`INSERT INTO shipment_messages (donation_id, author_role, author_id, author_name, body, created_at)
                VALUES (?, ?, ?, ?, ?, ?)`)
      .run(row.id, session.role, session.ref_id, (who && who.name) || 'SufraGreen', text, new Date().toISOString());
    if (session.role !== 'fighter') {
      notify('fighter', row.fighter_id, 'shipment.message', 'Message from ' + row.leader_name, text.slice(0, 160), row.id);
    }
    if (session.role !== 'leader') {
      notify('leader', row.leader_id, 'shipment.message', 'Message from ' + row.fighter_name, text.slice(0, 160), row.id);
    }
    return json(res, 201, { ok: true, messages: messagesFor(row.id, session) });
  }

  // ---------- سعة الشريك اليومية ----------
  if (p === 'capacity' && (method === 'GET' || method === 'POST')) {
    need(!!session && (session.role === 'leader' || session.role === 'admin'), 'Sign in with your partner code first.', 403);
    if (method === 'GET') return json(res, 200, { capacity: capacityFor(session.ref_id) });
    const body = await readBody(req);
    const kg = Number(body.kg);
    need(Number.isFinite(kg) && kg >= 0 && kg <= 100000, 'Enter a daily capacity between 0 and 100000 kg. 0 means no limit.');
    db.prepare('UPDATE leaders SET capacity_kg_day = ?, capacity_note = ? WHERE id = ?')
      .run(kg, str(body.note, 200), session.ref_id);
    audit(session.role + ':' + session.ref_id, 'partner.capacity', 'leader', session.ref_id);
    return json(res, 200, { ok: true, capacity: capacityFor(session.ref_id) });
  }

  // ---------- ورقة مشوار السواق ----------
  if (method === 'GET' && p === 'leader/run-sheet') {
    need(!!session && (session.role === 'leader' || session.role === 'admin'), 'Sign in with your partner code first.', 403);
    const leader = db.prepare('SELECT * FROM leaders WHERE id = ?').get(session.ref_id);
    need(!!leader, 'That partner account no longer exists.', 404);
    const rows = db.prepare(`${DONATION_SELECT} WHERE d.leader_id = ? AND d.status = 'Accepted' ORDER BY COALESCE(d.use_by, d.created_at) ASC`)
      .all(leader.id);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(runSheetHtml(leader, rows));
  }

  return json(res, 404, { error: 'That action does not exist. Reload the page and try again.' });
}

// ---------- لوحة تحليل الشبكة للأدمن ----------

// صفحة صاحب المنصة: شاشة واحدة فيها كل حاجة يعدّلها — من غير ما يتنقل بين شاشات.
// محمية على السيرفر: صاحب الحساب بس (is_master)، مش أي أدمن.
function ownerPageHtml(session) {
  const me = db.prepare('SELECT * FROM leaders WHERE id = ?').get(session.ref_id) || {};
  const kitchens = db.prepare(`SELECT f.id, f.code, f.name, f.kind, f.category, f.neighborhood, f.address, f.email, f.total_kg
    FROM fighters f ORDER BY f.total_kg DESC`).all();
  const pendingKitchens = db.prepare("SELECT * FROM fighters WHERE COALESCE(status, 'approved') <> 'approved' ORDER BY created_at ASC").all();
  const partners = db.prepare('SELECT * FROM leaders WHERE is_master = 0 AND is_admin = 0 ORDER BY status, created_at DESC').all();
  const users = db.prepare('SELECT * FROM leaders WHERE is_admin = 1 ORDER BY created_at ASC').all();
  const pending = db.prepare("SELECT * FROM leader_requests WHERE status = 'pending' ORDER BY created_at DESC").all();
  const rates = pointsRates();
  const codeRequests = db.prepare("SELECT * FROM code_requests WHERE status = 'open' ORDER BY id DESC LIMIT 30").all().map((r) => {
    const digits = waNumber(r.phone);
    const tail = digits.slice(-9);
    let hit = null;
    if (r.kind === 'leader') {
      hit = db.prepare("SELECT code, name FROM leaders WHERE replace(replace(replace(phone, ' ', ''), '-', ''), '+', '') LIKE ?").get('%' + tail);
    } else {
      hit = db.prepare('SELECT code, name FROM fighters WHERE name LIKE ? LIMIT 1').get('%' + r.name + '%');
    }
    const msg = hit
      ? 'أهلاً ' + hit.name + '، كود الدخول بتاعكم على سفرة خضراء: #' + hit.code + '. ادخل بيه من https://sufragreen.alwaysdata.net'
      : 'أهلاً ' + r.name + '، بخصوص كود الدخول على سفرة خضراء: ';
    return { id: r.id, kind: r.kind, name: r.name, phone: r.phone, note: r.note,
      createdAt: String(r.created_at).slice(0, 10), link: waLink(r.phone, msg),
      matched: hit ? hit.code : null, matchedName: hit ? hit.name : null };
  });
  // الشحنات اللي محتاجة تصرّف: الواقفة الأول، وبعدها آخر اللي اتسجل
  const ownerShipments = db.prepare(`${DONATION_SELECT} ORDER BY
      CASE d.status WHEN 'Pending Pickup' THEN 0 WHEN 'Accepted' THEN 1 ELSE 2 END,
      d.created_at DESC LIMIT 12`).all();
  const rewardsAll = db.prepare('SELECT * FROM rewards ORDER BY is_demo DESC, cost ASC, id ASC').all();
  const vouchersAll = db.prepare(`SELECT v.*, r.brand, r.item, f.name AS fighter_name FROM vouchers v
    LEFT JOIN rewards r ON r.id = v.reward_id LEFT JOIN fighters f ON f.id = v.fighter_id
    ORDER BY v.issued_at DESC LIMIT 50`).all();
  const counts = {
    kitchens: kitchens.length,
    partners: partners.filter((p2) => p2.status === 'approved').length,
    pendingApps: pending.length
  };
  const kindAr = { kitchen: 'مطبخ', bakery: 'مخبز', hotel: 'فندق', charity: 'جمعية خيرية', collector: 'جامع' };
  const partnerRows = partners.map((p2) => {
    const k = partnerKind(p2);
    const suspended = p2.status !== 'approved';
    return `<div class="row"><div><b dir="auto">${escapeHtml(p2.name)}</b><span dir="auto">${escapeHtml(p2.org || '')} · #${p2.code} · ${kindAr[k]}</span></div>` +
      `<span class="acts">` +
      (p2.phone ? `<a class="act ok" style="text-decoration:none" target="_blank" rel="noopener" href="${waLink(p2.phone, 'أهلاً ' + (p2.name || '') + '، كود الدخول بتاعكم على سفرة خضراء: #' + p2.code + '. ادخل بيه من https://sufragreen.alwaysdata.net') || '#'}">ابعت الكود واتساب</a>` : '') +
      `<button class="act" data-act="edit-open">تعديل</button>` +
      `<button class="act ${suspended ? 'ok' : 'warn'}" data-act="toggle" data-code="${p2.code}">${suspended ? 'رجّعه' : 'وقفه'}</button></span></div>` +
      `<div class="edit hidden" id="edit-${p2.code}">` +
        `<input class="ed-name" value="${escapeHtml(p2.name)}" placeholder="الاسم">` +
        `<input class="ed-org" value="${escapeHtml(p2.org || '')}" placeholder="الجهة">` +
        `<select class="ed-kind"><option value="charity"${k === 'charity' ? ' selected' : ''}>جمعية خيرية</option>` +
        `<option value="collector"${k === 'collector' ? ' selected' : ''}>جامع</option></select>` +
        `<button class="act ok" data-act="edit" data-code="${p2.code}">حفظ التعديل</button>` +
      `</div>`;
  }).join('') || '<p class="muted">مفيش جمعيات لسه.</p>';
  const appRows = pending.map((r) => {
    const k = partnerKind(r);
    return `<div class="row"><div><b dir="auto">${escapeHtml(r.name)}</b><span dir="auto">${escapeHtml(r.org || '')} · ${kindAr[k]} · ${escapeHtml(r.neighborhood || '')}${r.email ? ' · ' + escapeHtml(r.email) : ''}</span></div>` +
      `<span class="acts"><button class="act ok" data-act="approve" data-id="${r.id}">اعتمد</button>` +
      `<button class="act warn" data-act="reject" data-id="${r.id}">ارفض</button></span></div>`;
  }).join('') || '<p class="muted">مفيش طلبات مستنية.</p>';
  const rewardRows = rewardsAll.map((r) => `<div class="row"><div><b dir="auto">${escapeHtml(r.brand)}${r.is_demo ? ' <em style="color:#b45309">مثال</em>' : ''}</b>` +
    `<span dir="auto">${escapeHtml(r.item)} · ${r.cost} نقطة${r.active ? '' : ' · موقوف'}</span></div>` +
    `<span class="acts"><button class="act" data-act="rw-edit-open" data-id="${r.id}">تعديل</button>` +
    `<button class="act warn" data-act="rw-delete" data-id="${r.id}">امسح</button></span></div>` +
    `<div class="edit hidden" id="rw-${r.id}">` +
      `<input class="rw-brand" value="${escapeHtml(r.brand)}" placeholder="اسم الشريك">` +
      `<input class="rw-item" value="${escapeHtml(r.item)}" placeholder="المكافأة">` +
      `<input class="rw-cost" type="number" min="1" value="${r.cost}" placeholder="النقاط">` +
      `<button class="act ok" data-act="rw-save" data-id="${r.id}">احفظ</button></div>`).join('') || '<p class="muted">مفيش مكافآت لسه.</p>';
  const voucherRows = vouchersAll.map((v) => `<div class="row"><div><b dir="auto" style="font-family:ui-monospace,monospace">${escapeHtml(v.code)}</b>` +
    `<span dir="auto">${escapeHtml(v.brand || '')} · ${escapeHtml(v.item || '')} · ${escapeHtml(v.fighter_name || '')} · ينتهي ${escapeHtml(String(v.expires_at).slice(0, 10))}</span></div>` +
    (v.status === 'void' ? '<em style="color:#991b1b">ملغي</em>' : `<button class="act warn" data-act="vc-void" data-id="${escapeHtml(v.id)}">الغِ</button>`) +
    `</div>`).join('') || '<p class="muted">مفيش قسايم صادرة.</p>';
  const userRows = users.map((u) => `<div class="row"><div><b dir="auto">${escapeHtml(u.name)}</b><span dir="auto">${escapeHtml(u.email || '')}${u.is_master ? ' · صاحب المنصة' : ''}</span></div><em>${u.is_master ? '—' : 'أدمن'}</em></div>`).join('') || '<p class="muted">مفيش مستخدمين تانيين.</p>';
  const kitchenRows = kitchens.map((k) => {
    const kind = fighterKind(k);
    return `<div class="row"><div><b dir="auto">${escapeHtml(k.name)}</b><span dir="auto">#${k.code} · ${kindAr[kind]} · ${escapeHtml(k.neighborhood || '')}${k.address ? ' · ' + escapeHtml(k.address) : ''}${k.email ? ' · ' + escapeHtml(k.email) : ''}</span></div>` +
      `<span class="acts"><em>${Math.round(k.total_kg)} كجم</em>` +
      `<button class="act" data-act="k-edit-open" data-id="${escapeHtml(k.id)}">تعديل</button>` +
      `<button class="act warn" data-act="k-del-open" data-id="${escapeHtml(k.id)}">امسح</button></span></div>` +
      `<div class="edit hidden" id="k-${escapeHtml(k.id)}">` +
        `<input class="k-name" dir="auto" value="${escapeHtml(k.name)}" placeholder="اسم المطبخ">` +
        `<select class="k-kind">${FIGHTER_KINDS.map((x) => `<option value="${x}"${x === kind ? ' selected' : ''}>${FIGHTER_KIND_AR[x]}</option>`).join('')}</select>` +
        `<input class="k-area" dir="auto" value="${escapeHtml(k.neighborhood || '')}" placeholder="المنطقة">` +
        `<input class="k-address" dir="auto" value="${escapeHtml(k.address || '')}" placeholder="العنوان">` +
        `<input class="k-email" dir="auto" type="email" inputmode="email" value="${escapeHtml(k.email || '')}" placeholder="الإيميل (اختياري)">` +
        `<button class="act ok" data-act="k-save" data-id="${escapeHtml(k.id)}">احفظ التعديل</button></div>` +
      `<div class="edit hidden" id="kd-${escapeHtml(k.id)}">` +
        `<div class="note">المسح بيشيل حساب المطبخ وكوده من النظام. مفيش شحنة ولا نقطة بتتمسح: لو المطبخ له شحنات أو قسايم أو نقاط مسجلة، المسح بيترفض وبيقولك السبب.</div>` +
        `<input class="k-confirm" dir="ltr" inputmode="numeric" placeholder="اكتب كود المطبخ #${escapeHtml(k.code)} للتأكيد">` +
        `<button class="act warn" data-act="k-del" data-id="${escapeHtml(k.id)}">امسح المطبخ خلاص</button></div>`;
  }).join('') || '<p class="muted">مفيش مطابخ لسه.</p>';

  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>لوحة صاحب المنصة — SufraGreen</title>
<style>
 :root{--ink:#1c1917;--green:#064e3b;--paper:#fdfbf7;--line:#e7e5e4}
 *{box-sizing:border-box}
 body{margin:0;font-family:"Segoe UI",Tahoma,system-ui,sans-serif;background:var(--paper);color:var(--ink);padding-bottom:40px}
 .hero{background:var(--green);color:#fff;padding:20px 16px}
 .hero h1{margin:0;font-size:20px}
 .hero p{margin:6px 0 0;font-size:12px;opacity:.85}
 .hero a{color:#a7f3d0;font-size:12px;font-weight:700}
 .wrap{max-width:720px;margin:0 auto;padding:0 12px}
 .nums{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:14px 0}
 .num{background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px}
 .num b{display:block;font-size:20px;color:var(--green)}
 .num span{font-size:10px;color:#78716c;font-weight:700}
 h2{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#78716c;margin:18px 0 8px}
 .card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:4px 12px}
 .row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid #f5f5f4;flex-wrap:wrap}
 .row:last-child{border-bottom:0}
 .row b{display:block;font-size:13px}
 .row span{display:block;font-size:11px;color:#78716c;margin-top:1px}
 .row em{font-style:normal;font-size:12px;font-weight:700;color:var(--green);font-family:ui-monospace,monospace}
 .act{border:1px solid var(--line);background:#fff;border-radius:9px;padding:6px 10px;font-size:11px;font-weight:800;cursor:pointer;color:#44403c}
 .act.ok{background:#ecfdf5;border-color:#a7f3d0;color:#065f46}
 .act.warn{background:#fffbeb;border-color:#fcd34d;color:#92400e}
 .acts{display:flex;gap:6px}
 .muted{color:#a8a29e;font-size:12px;padding:10px 0}
 form{display:grid;gap:8px;padding:12px 0}
 input{width:100%;padding:10px;border:1px solid #d6d3d1;border-radius:10px;font-size:14px;background:#fdfbf7}
 button.submit{background:var(--green);color:#fff;border:0;border-radius:10px;padding:11px;font-size:13px;font-weight:800;cursor:pointer}
 .note{font-size:11px;color:#78716c;line-height:1.7;padding:8px 0}
 select{width:100%;padding:10px;border:1px solid #d6d3d1;border-radius:10px;font-size:14px;background:#fdfbf7}
 .edit{display:grid;gap:6px;padding:0 0 12px}
 .edit.hidden{display:none}
 .toast{position:fixed;inset-inline:12px;bottom:12px;background:#1c1917;color:#fff;padding:11px 14px;border-radius:12px;font-size:13px;opacity:0;transition:opacity .2s;pointer-events:none;z-index:50}
 .toast.show{opacity:1}
</style></head><body>
<div class="hero"><div class="wrap">
 <h1>لوحة صاحب المنصة</h1>
 <p>${escapeHtml(me.name || '')} · ${escapeHtml(me.email || '')} · كل حاجة في النظام من شاشة واحدة</p>
 <p><a href="/">افتح الموقع</a> · <a href="/status">حالة النظام</a> · <a href="/admin/analytics">التحليلات</a></p>
</div></div>
<div class="wrap">
 <div class="nums">
  <div class="num"><b>${counts.kitchens}</b><span>مطابخ</span></div>
  <div class="num"><b>${counts.partners}</b><span>جمعيات</span></div>
  <div class="num"><b>${counts.pendingApps}</b><span>طلبات مستنية</span></div>
 </div>
 ${counts.kitchens === 0 && counts.partners === 0 ? `<div class="card" style="padding:14px;margin:0 0 6px">
  <h2 style="margin:0 0 8px">ابدأ من هنا</h2>
  <div class="note" style="padding:0 0 8px">النظام فاضي لسه. أول مطبخ وأول جمعية هما اللي بيفتحوا الدورة كلها، والخطوات دي بالترتيب:</div>
  <div class="note" style="padding:0 0 6px"><b>١.</b> ابعت لينك الموقع لمطبخ تعرفه: <span dir="ltr" style="font-family:ui-monospace,monospace">sufragreen.alwaysdata.net</span> — يسجّل نفسه من «سجّل مطبخك من هنا» وياخد كود ٥ أرقام.</div>
  <div class="note" style="padding:0 0 6px"><b>٢.</b> وافق عليه من «مطابخ مستنية الموافقة» تحت. أول ما توافق، يقدر يبعت أول شحنة.</div>
  <div class="note" style="padding:0 0 6px"><b>٣.</b> جمعية أو جامع يتقدم من نفس الصفحة الرئيسية (أنا أدمن جمعية)، وتوافق عليه من «طلبات الانضمام المستنية».</div>
  <div class="note" style="padding:0">المطبخ بيدخل بكوده، بيدوّر على كود الجمعية ويأكده، وبعدها بيبعت الشحنة. كل ده من الموبايل.</div>
 </div>` : ''}

 <h2>فحص النظام</h2>
 <div class="card">${(() => {
   const h = lastHealthCheck();
   const devices = ownerPushDevices();
   const state = !h
     ? '<b>لسه مفيش فحص</b><span>الفحص بيلفّ لوحده كل ساعة، وكامل كل يوم ٢ بالليل.</span>'
     : (h.ok
       ? `<b style="color:#065f46">كله تمام</b><span>آخر فحص: ${escapeHtml(healthWhen(h.at))}</span>`
       : `<b style="color:#991b1b">محتاج انتباه</b><span>آخر فحص: ${escapeHtml(healthWhen(h.at))}</span>` +
         h.problems.map((p) => `<span>• ${escapeHtml(p.text)}</span>`).join(''));
   const backups = backupInfo();
   const backupLine = !backups.count
     ? '<b style="color:#991b1b">مفيش نسخة احتياطية</b><span>النسخة التلقائية بتتعمل بعد دقيقة من التشغيل.</span>'
     : (() => {
       const ageH = Math.round((Date.now() - new Date(backups.newest).getTime()) / 36e5);
       const late = ageH > 30;
       return `<b style="${late ? 'color:#991b1b' : 'color:#065f46'}">${late ? 'نسخة قديمة' : 'نسخة حديثة'}</b>` +
         `<span>آخر نسخة احتياطية: ${escapeHtml(healthWhen(backups.newest))} · بقالها ${ageH} ساعة${late ? ' — المفروض تبقى أقل من ٣٠ ساعة. اتأكد من الاستضافة.' : ''}</span>`;
     })();
   const devicesLine = devices
     ? `<b>${devices}</b><span>جهاز موصول بالإشعارات</span>`
     : '<b>مفيش جهاز</b><span>افتح الموقع من الموبايل وفعّل الإشعارات، عشان تنبيه الفحص يوصلك.</span>';
   return `<div class="row"><div>${state}</div><span class="acts"><button class="act" data-act="health-check">افحص دلوقتي</button></span></div>` +
     `<div class="row"><div>${devicesLine}</div></div>` +
     `<div class="row"><div>${backupLine}</div></div>` +
     `<div class="note">الفحص بيشوف: قاعدة البيانات، مجلد البيانات، آخر نسخة احتياطية، المساحة، وكلمة سر صاحب المنصة. لو فيه مشكلة بتوصلك رسالة على الموبايل وعلى الموقع، ولو كله تمام مفيش إزعاج.</div>`;
 })()}</div>

 <h2>الشحنات</h2>
 <div class="card">${ownerShipments.length ? ownerShipments.map((d) => {
   const st = { 'Pending Pickup': 'مستنية استلام', 'Accepted': 'مقبول', 'Completed': 'مكتمل', 'Declined': 'مرفوض', 'Expired': 'منتهية', 'Cancelled': 'ملغية' }[d.status] || d.status;
   return `<div class="row"><div><b dir="auto">${escapeHtml(d.items_desc)}</b>` +
     `<span dir="auto">#${escapeHtml(d.id)} · ${escapeHtml(d.fighter_name || '')} ← ${escapeHtml(d.leader_name || '')} · <span dir="ltr">${escapeHtml(String(d.weight_kg))} kg</span> · ${escapeHtml(st)} · ${escapeHtml(String(d.created_at).slice(0, 10))}</span></div>` +
     `<span class="acts">${d.status === 'Cancelled' || d.status === 'Declined' ? '' : `<button class="act warn" data-act="ship-cancel" data-id="${escapeHtml(d.id)}">إلغاء</button>`}</span></div>`;
 }).join('') : '<p class="muted">مفيش شحنات لسه.</p>'}
  <div class="note">إلغاء شحنة بيقفلها وبيبعت رسالة للمطبخ والشريك. لو الشحنة كانت مكتملة، الوزن بيرجع من الأرقام والنقاط اللي اتاخدت عليها بتتشال.</div>
 </div>

 <h2>طلبات الانضمام المستنية</h2>
 <div class="card">${appRows}</div>

 <h2>الجمعيات والجامعين</h2>
 <div class="card">${partnerRows}
  <form id="addPartner">
   <input name="name" placeholder="اسم الجمعية أو الجامع" required>
   <input name="org" placeholder="الجهة" required>
   <input name="neighborhood" placeholder="المنطقة (اختياري)">
   <select name="kind"><option value="charity">جمعية خيرية (فايض طازج)</option><option value="collector">جامع (بواقي للكمبوست)</option></select>
   <button class="submit" type="submit">ضيف جمعية</button>
  </form>
 </div>

 ${pendingKitchens.length ? `<h2>مطابخ مستنية الموافقة</h2>
 <div class="card">${pendingKitchens.map((k) => `<div class="row"><div><b dir="auto">${escapeHtml(k.name)}</b>` +
   `<span dir="auto">#${escapeHtml(k.code)} · ${escapeHtml(k.neighborhood || 'من غير منطقة')}${k.email ? ' · ' + escapeHtml(k.email) : ''} · ${escapeHtml(String(k.created_at).slice(0, 10))}</span></div>` +
   `<span class="acts"><button class="act ok" data-act="kitchen-approve" data-id="${escapeHtml(k.id)}">وافق</button></span></div>`).join('')}
  <div class="note">المطبخ بيسجّل بنفسه وياخد كود، لكن ميقدرش يبعت أول طلب استلام غير لما توافق من هنا. وافق بس على اللي عارفه أو اتأكدت منه.</div>
 </div>` : ''}

 <h2>المطابخ</h2>
 <div class="card">
  <form id="addKitchen" style="padding:12px 0 6px">
   <div class="note" style="padding:0 0 4px">مطبخ كلّمك ومش هيسجل لوحده؟ ضيفه من هنا وهيدخل معتمد على طول، والكود بيظهرلك عشان تبعتهوله.</div>
   <input name="name" required placeholder="اسم المطبخ" dir="auto">
   <select name="kind">${FIGHTER_KINDS.map((x) => `<option value="${x}">${FIGHTER_KIND_AR[x]}</option>`).join('')}</select>
   <input name="neighborhood" placeholder="المنطقة" dir="auto">
   <input name="address" placeholder="العنوان" dir="auto">
   <input name="email" type="email" inputmode="email" placeholder="الإيميل (اختياري)" dir="auto">
   <button type="submit" class="submit">ضيف المطبخ</button>
  </form>
 </div>
 <div class="card">${kitchenRows}</div>

 <h2>المستخدمين</h2>
 <div class="card">${userRows}
  <form id="addUser">
   <input name="name" placeholder="الاسم" required>
   <input name="email" type="email" placeholder="الإيميل" required>
   <input name="password" type="password" placeholder="باسورد مبدئي (8 حروف على الأقل)" required>
   <button class="submit" type="submit">ضيف مستخدم</button>
  </form>
 </div>

 ${databaseRecreated() ? `<div style="background:#991b1b;color:#fff;border-radius:12px;padding:12px 14px;margin:12px 0;font-size:12px;line-height:1.7">
  <b>تنبيه: قاعدة البيانات اتفتحت من جديد.</b> الملف كان مش موجود، فالنظام فتح قاعدة فاضية.
  فيه نسخ احتياطية في <span style="font-family:monospace">data/backups</span> على السيرفر — رجّع أحدث نسخة قبل ما تكمل.
  <button data-act="mark-clear" style="margin-top:8px;background:#fff;color:#991b1b;border:0;border-radius:8px;padding:6px 10px;font-weight:800;font-size:11px;cursor:pointer">فهمت، شيل التنبيه</button>
 </div>` : ''}

 <h2>طلبات استرجاع الكود</h2>
 <div class="card">${codeRequests.length ? codeRequests.map((r) => `<div class="row"><div><b dir="auto">${escapeHtml(r.name)}</b>` +
    `<span dir="auto">${r.kind === 'leader' ? 'جمعية/جامع' : 'مطبخ'} · ${escapeHtml(r.phone)}${r.note ? ' · ' + escapeHtml(r.note) : ''} · ${escapeHtml(r.createdAt)}</span>` +
    (r.matched
      ? `<span dir="auto" style="color:#065f46">✓ لقيناه: ${escapeHtml(r.matchedName || '')} · كود #${escapeHtml(r.matched)}</span>`
      : `<span dir="auto" style="color:#92400e">مفيش مطابقة بالاسم أو الرقم — ارد عليه واسأله عن اسم المطبخ زي ما سجله ورقم الواتساب اللي سجل بيه.</span>`) +
    `</div>` +
    `<span class="acts">` + (r.link ? `<a class="act ${r.matched ? 'ok' : 'warn'}" style="text-decoration:none" target="_blank" rel="noopener" href="${r.link}">${r.matched ? 'ابعت الكود #' + escapeHtml(r.matched) : 'رد واسأل'}</a>` : '') +
    `<button class="act" data-act="cr-done" data-id="${r.id}">تم</button></span></div>`).join('') : '<p class="muted">مفيش طلبات مفتوحة.</p>'}
 </div>

 <h2>نقاط المكافآت</h2>
 <div class="card">
  <div class="note">المطبخ بيكسب نقاط لحظة ما الشريك يأكّد الاستلام. النقاط بتتصرف على مكافآت من الشركاء.</div>
  <form id="pointsRates">
   <input name="fresh" type="number" min="0" max="1000" value="${rates.fresh}" placeholder="نقاط لكل كجم — فايض طازج">
   <input name="scraps" type="number" min="0" max="1000" value="${rates.scraps}" placeholder="نقاط لكل كجم — بواقي">
   <button class="submit" type="submit">احفظ المعدل</button>
  </form>
 </div>

 <h2>المكافآت</h2>
 <div class="card">${rewardRows}
  <form id="addReward">
   <input name="brand" placeholder="اسم الشريك" required>
   <input name="item" placeholder="المكافأة" required>
   <input name="cost" type="number" min="1" placeholder="النقاط" required>
   <button class="submit" type="submit">ضيف مكافأة</button>
  </form>
  <div class="note">اللي مكتوب جنبه «مثال» أمثلة تجريبية مش شركاء حقيقيين، ومش بتتصرف لحد ما تحوّلها لشريك حقيقي.</div>
 </div>

 <h2>القسايم الصادرة</h2>
 <div class="card">${voucherRows}</div>

 <h2>باسوردي</h2>
 <div class="card">
  <form id="pwForm">
   <input name="current" type="password" placeholder="الباسورد الحالي" required>
   <input name="next" type="password" placeholder="الباسورد الجديد (10 حروف على الأقل)" required>
   <input name="confirm" type="password" placeholder="تأكيد الباسورد الجديد" required>
   <button class="submit" type="submit">غيّر الباسورد</button>
  </form>
  <div class="note">بعد التغيير هتفضل داخل على الجهاز ده، وأي جهاز تاني هيتقفل.</div>
 </div>

 <h2>تصفير النظام</h2>
 <div class="card">
  <div class="note">بيمسح كل المطابخ والجمعيات والشحنات والرسايل نهائيًا. بيطلب باسوردك للتأكيد.</div>
  <form id="resetForm">
   <input name="password" type="password" placeholder="باسوردك للتأكيد" required>
   <button class="submit" type="submit" style="background:#991b1b">امسح كل حاجة</button>
  </form>
 </div>
</div>
<div class="toast" id="toast"></div>
<script>
(function () {
  var toastEl = document.getElementById('toast');
  function toast(msg) { toastEl.textContent = msg; toastEl.className = 'toast show'; setTimeout(function () { toastEl.className = 'toast'; }, 3200); }
  function post(path, body) {
    return fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); });
  }
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    var path = null;
    if (act === 'edit-open') {
      var box = document.getElementById('edit-' + btn.closest('.row').querySelector('[data-act="toggle"]').getAttribute('data-code'));
      if (box) box.classList.toggle('hidden');
      return;
    }
    if (act === 'edit') {
      var code = btn.getAttribute('data-code');
      var box2 = document.getElementById('edit-' + code);
      post('/api/admin/partners/' + encodeURIComponent(code) + '/edit', {
        name: box2.querySelector('.ed-name').value.trim(),
        org: box2.querySelector('.ed-org').value.trim(),
        kind: box2.querySelector('.ed-kind').value
      }).then(function (r) {
        if (r.status === 200) { toast('اتحفظ'); setTimeout(function () { location.reload(); }, 500); }
        else toast((r.body && r.body.error) || 'مش عارف أحفظ.');
      }).catch(function () { toast('مش قادر أوصل للسيرفر.'); });
      return;
    }
    if (act === 'toggle') path = '/api/admin/partners/' + encodeURIComponent(btn.getAttribute('data-code')) + '/toggle';
    if (act === 'approve') path = '/api/admin/requests/' + encodeURIComponent(btn.getAttribute('data-id')) + '/approve';
    if (act === 'reject') path = '/api/admin/requests/' + encodeURIComponent(btn.getAttribute('data-id')) + '/reject';
    if (!path) return;
    btn.disabled = true;
    post(path, {}).then(function (r) {
      if (r.status >= 200 && r.status < 300) { toast('تم'); setTimeout(function () { location.reload(); }, 500); }
      else { btn.disabled = false; toast((r.body && r.body.error) || 'مش عارف أعمل كده دلوقتي.'); }
    }).catch(function () { btn.disabled = false; toast('مش قادر أوصل للسيرفر.'); });
  });
  var addK = document.getElementById('addKitchen');
  if (addK) addK.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    post('/api/admin/fighters', { name: f.name.value.trim(), kind: f.kind.value, neighborhood: f.neighborhood.value.trim(),
      address: f.address.value.trim(), email: f.email.value.trim() })
      .then(function (r) {
        if (r.status === 201) { toast('اتضاف · كوده #' + r.body.code); setTimeout(function () { location.reload(); }, 900); }
        else toast((r.body && r.body.error) || 'مش عارف أضيف المطبخ');
      });
  });
  document.getElementById('addPartner').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    post('/api/admin/partners', { name: f.name.value.trim(), org: f.org.value.trim(), neighborhood: f.neighborhood.value.trim(), kind: f.kind.value })
      .then(function (r) {
        if (r.status === 201) { toast('اتضافت'); setTimeout(function () { location.reload(); }, 500); }
        else toast((r.body && r.body.error) || 'مش عارف أضيفها.');
      }).catch(function () { toast('مش قادر أوصل للسيرفر.'); });
  });
  document.getElementById('addUser').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    post('/api/admin/admins', { name: f.name.value.trim(), email: f.email.value.trim(), password: f.password.value })
      .then(function (r) {
        if (r.status === 201) { toast('اتضاف'); setTimeout(function () { location.reload(); }, 500); }
        else toast((r.body && r.body.error) || 'مش عارف أضيفه.');
      }).catch(function () { toast('مش قادر أوصل للسيرفر.'); });
  });
  document.getElementById('pwForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    if (f.next.value !== f.confirm.value) { toast('التأكيد مش مطابق.'); return; }
    post('/api/admin/password', { current: f.current.value, next: f.next.value })
      .then(function (r) {
        if (r.status === 200) { f.reset(); toast('اتغيّر. الأجهزة التانية اتقفلت.'); }
        else toast((r.body && r.body.error) || 'مش عارف أغيّره.');
      }).catch(function () { toast('مش قادر أوصل للسيرفر.'); });
  });
  document.getElementById('resetForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    if (!confirm('ده هيمسح كل حاجة نهائيًا. متأكد؟')) return;
    post('/api/admin/reset', { password: f.password.value })
      .then(function (r) {
        if (r.status === 200) { f.reset(); toast('اتصفّر'); setTimeout(function () { location.reload(); }, 700); }
        else toast((r.body && r.body.error) || 'مش عارف أصفّره.');
      }).catch(function () { toast('مش قادر أوصل للسيرفر.'); });
  });
})();
</script>
<script>
(function () {
  var toastEl = document.getElementById('toast');
  function toast(msg) { toastEl.textContent = msg; toastEl.className = 'toast show'; setTimeout(function () { toastEl.className = 'toast'; }, 3200); }
  function post(path, body) {
    return fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); });
  }
  var rates = document.getElementById('pointsRates');
  if (rates) rates.onsubmit = function (e) {
    e.preventDefault();
    post('/api/admin/points-config', { fresh_rate: Number(rates.fresh.value), scraps_rate: Number(rates.scraps.value) })
      .then(function (r) { toast(r.status === 200 ? 'اتحفظ' : ((r.body && r.body.error) || 'مش عارف أحفظ')); });
  };
  var addR = document.getElementById('addReward');
  if (addR) addR.onsubmit = function (e) {
    e.preventDefault();
    post('/api/admin/rewards', { brand: addR.brand.value.trim(), item: addR.item.value.trim(), cost: Number(addR.cost.value) })
      .then(function (r) {
        if (r.status === 200) { toast('اتضافت'); setTimeout(function () { location.reload(); }, 500); }
        else toast((r.body && r.body.error) || 'مش عارف أضيف');
      });
  };
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    var id = btn.getAttribute('data-id');
    if (act === 'k-del-open') { var dbx = document.getElementById('kd-' + id); if (dbx) dbx.classList.toggle('hidden'); return; }
    if (act === 'k-del') {
      var dbox = document.getElementById('kd-' + id);
      post('/api/admin/fighters/' + encodeURIComponent(id) + '/delete', { confirm: dbox.querySelector('.k-confirm').value.trim() })
        .then(function (r) {
          toast(r.status === 200 ? 'اتمسح' : ((r.body && r.body.error) || 'مش عارف أمسح'));
          if (r.status === 200) setTimeout(function () { location.reload(); }, 700);
        });
      return;
    }
    if (act === 'k-edit-open') { var kb = document.getElementById('k-' + id); if (kb) kb.classList.toggle('hidden'); return; }
    if (act === 'k-save') {
      var kbox = document.getElementById('k-' + id);
      post('/api/admin/fighters/' + encodeURIComponent(id) + '/update', {
        name: kbox.querySelector('.k-name').value.trim(),
        kind: kbox.querySelector('.k-kind').value,
        neighborhood: kbox.querySelector('.k-area').value.trim(),
        address: kbox.querySelector('.k-address').value.trim(),
        email: kbox.querySelector('.k-email').value.trim()
      }).then(function (r) {
        toast(r.status === 200 ? 'اتحفظ' : ((r.body && r.body.error) || 'مش عارف أحفظ'));
        if (r.status === 200) setTimeout(function () { location.reload(); }, 500);
      });
      return;
    }
    if (act === 'rw-edit-open') { var b = document.getElementById('rw-' + id); if (b) b.classList.toggle('hidden'); return; }
    if (act === 'rw-save') {
      var box = document.getElementById('rw-' + id);
      post('/api/admin/rewards', { id: Number(id), brand: box.querySelector('.rw-brand').value.trim(),
        item: box.querySelector('.rw-item').value.trim(), cost: Number(box.querySelector('.rw-cost').value) })
        .then(function (r) { toast(r.status === 200 ? 'اتحفظ' : ((r.body && r.body.error) || 'مش عارف أحفظ')); if (r.status === 200) setTimeout(function () { location.reload(); }, 500); });
      return;
    }
    if (act === 'rw-delete') {
      post('/api/admin/rewards/' + encodeURIComponent(id) + '/delete', {})
        .then(function (r) { toast(r.status === 200 ? 'اتمسحت' : ((r.body && r.body.error) || 'مش عارف')); if (r.status === 200) setTimeout(function () { location.reload(); }, 500); });
      return;
    }
    if (act === 'kitchen-approve') {
      post('/api/admin/fighters/' + encodeURIComponent(id) + '/approve', {})
        .then(function (r) {
          toast(r.status === 200 ? 'اتوافق عليه' : ((r.body && r.body.error) || 'مش عارف'));
          if (r.status === 200) setTimeout(function () { location.reload(); }, 600);
        });
      return;
    }
    if (act === 'ship-cancel') {
      var why = prompt('سبب الإلغاء (اختياري):', '');
      if (why === null) return;
      post('/api/admin/shipments/' + encodeURIComponent(id) + '/cancel', { reason: why })
        .then(function (r) {
          if (r.status === 200) { toast('اتلغت' + (r.body.pointsReversed ? ' ورجعت ' + r.body.pointsReversed + ' نقطة' : '')); setTimeout(function () { location.reload(); }, 800); return; }
          if (r.status === 400 && r.body && r.body.error && r.body.error.indexOf('completed') > -1) {
            if (!confirm('الشحنة دي مكتملة. إلغاؤها هيشيل الوزن من الأرقام وهتشيل النقاط. متأكد؟')) return;
            post('/api/admin/shipments/' + encodeURIComponent(id) + '/cancel', { reason: why, confirm_completed: true })
              .then(function (r2) { toast(r2.status === 200 ? 'اتلغت' : ((r2.body && r2.body.error) || 'مش عارف')); if (r2.status === 200) setTimeout(function () { location.reload(); }, 800); });
            return;
          }
          toast((r.body && r.body.error) || 'مش عارف ألغي');
        });
      return;
    }
    if (act === 'health-check') {
      post('/api/admin/health/check', {})
        .then(function (r) {
          if (r.status !== 200) { toast('مش عارف أفحص'); return; }
          toast(r.body.ok ? 'كله تمام' : 'فيه ' + r.body.problems.length + ' مشكلة — التفاصيل تحت');
          setTimeout(function () { location.reload(); }, 900);
        });
      return;
    }
    if (act === 'mark-clear') {
      post('/api/admin/dismiss-recreated', {})
        .then(function (r) { toast(r.status === 200 ? 'اتشال التنبيه' : 'مش عارف'); if (r.status === 200) setTimeout(function () { location.reload(); }, 400); });
      return;
    }
    if (act === 'cr-done') {
      post('/api/admin/code-requests/' + encodeURIComponent(id) + '/done', {})
        .then(function (r) { toast(r.status === 200 ? 'اتقفل الطلب' : ((r.body && r.body.error) || 'مش عارف')); if (r.status === 200) setTimeout(function () { location.reload(); }, 500); });
      return;
    }
    if (act === 'vc-void') {
      post('/api/admin/vouchers/' + encodeURIComponent(id) + '/void', {})
        .then(function (r) { toast(r.status === 200 ? 'اتلغت ورجعت النقاط' : ((r.body && r.body.error) || 'مش عارف')); if (r.status === 200) setTimeout(function () { location.reload(); }, 500); });
    }
  });
})();
</script>
</body></html>`;
}

function adminAnalyticsHtml() {
  const completed = db.prepare(`${DONATION_SELECT} WHERE d.status = 'Completed' ORDER BY d.completed_at DESC`).all();
  const freshKg = completed.filter((r) => r.stream === 'fresh').reduce((a, r) => a + r.weight_kg, 0);
  const scrapKg = completed.filter((r) => r.stream === 'spoiled').reduce((a, r) => a + r.weight_kg, 0);
  const totalKg = freshKg + scrapKg;
  const meals = Math.round(freshKg * 2.5);
  const co2 = Math.round(totalKg * 2.4);

  // متوسط زمن الرد (من الإرسال للقبول/الرفض) واخر 6 شهور
  const answered = db.prepare(`SELECT (julianday(COALESCE(accepted_at, created_at)) - julianday(created_at)) * 1440 mins
                               FROM donations WHERE accepted_at IS NOT NULL`).all();
  const avgMin = answered.length ? Math.round(answered.reduce((a, r) => a + r.mins, 0) / answered.length) : 0;
  const all = db.prepare('SELECT status FROM donations').all();
  const answeredCount = all.filter((r) => ['Accepted', 'Completed', 'Declined'].includes(r.status)).length;
  const declinedCount = all.filter((r) => r.status === 'Declined').length;
  const answerRate = answeredCount ? Math.round(((answeredCount - declinedCount) / answeredCount) * 100) : null;

  const byMonth = new Map();
  for (const r of completed) {
    const m = String(r.completed_at || r.created_at).slice(0, 7);
    byMonth.set(m, (byMonth.get(m) || 0) + r.weight_kg);
  }
  const months = [...byMonth.entries()].sort().slice(-6);
  const maxMonth = Math.max(1, ...months.map((m) => m[1]));

  const kitchens = db.prepare(`
    SELECT f.id, f.name, f.code, f.category, f.neighborhood,
      COALESCE(SUM(CASE WHEN d.status = 'Completed' THEN d.weight_kg END), 0) kg,
      COUNT(CASE WHEN d.status = 'Completed' THEN 1 END) done,
      MAX(CASE WHEN d.status = 'Completed' THEN d.completed_at END) last_done
    FROM fighters f LEFT JOIN donations d ON d.fighter_id = f.id
    GROUP BY f.id ORDER BY kg DESC`).all();

  const partners = db.prepare(`
    SELECT l.id, l.code, l.name, l.org, l.status, l.capacity_kg_day,
      COALESCE(SUM(CASE WHEN d.status IN ('Accepted','Completed') THEN 1 ELSE 0 END), 0) accepted,
      COALESCE(SUM(CASE WHEN d.status = 'Declined' THEN 1 ELSE 0 END), 0) declined,
      COALESCE(SUM(CASE WHEN d.status = 'Completed' THEN d.weight_kg END), 0) kg
    FROM leaders l LEFT JOIN donations d ON d.leader_id = l.id
    WHERE l.is_admin = 0 GROUP BY l.id ORDER BY kg DESC`).all();

  const hood = new Map();
  for (const k of kitchens) {
    const key = k.neighborhood || 'Cairo';
    const cur = hood.get(key) || { kg: 0, kitchens: 0 };
    cur.kg += k.kg; cur.kitchens += 1;
    hood.set(key, cur);
  }
  const hoods = [...hood.entries()].sort((a, b) => b[1].kg - a[1].kg);
  const maxHood = Math.max(1, ...hoods.map((h) => h[1].kg));

  // محتاج انتباه: عروض معلقة بقالها 3 ساعات، شركاء بيقبلوا قليل، مطابخ سايبة
  const staleCut = new Date(Date.now() - 3 * 36e5).toISOString();
  const stale = db.prepare(`${DONATION_SELECT} WHERE d.status = 'Pending Pickup' AND d.created_at < ? ORDER BY d.created_at ASC`).all(staleCut);
  const coldPartners = partners.filter((p) => p.accepted + p.declined >= 3 && p.accepted / (p.accepted + p.declined) < 0.5);
  const cutoff14 = new Date(Date.now() - 14 * 864e5).toISOString();
  const quietKitchens = kitchens.filter((k) => k.done > 0 && (!k.last_done || k.last_done < cutoff14));

  const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const monthBars = months.map(([m, kg]) => {
    const h = Math.max(8, Math.round((kg / maxMonth) * 120));
    const mi = Number(m.slice(5, 7)) - 1;
    const yr = m.slice(2, 4);
    const label = MONTHS_EN[mi] + ' ' + yr;
    const labelAr = MONTHS_AR[mi];
    return `<div class="bar"><b>${Math.round(kg)}</b><div style="height:${h}px"></div><span data-ar="${labelAr}">${label}</span></div>`;
  }).join('') || '<p class="muted" data-ar="لسه مفيش تسليمات كاملة.">No completed handovers yet.</p>';

  const CAT_AR = { restaurant: 'مطعم', bakery: 'مخبز', hotel: 'فندق', catering: 'كاترينج', home: 'بيت' };
  const kitchenRows = kitchens.slice(0, 8).map((k) => `<div class="row"><div><b dir="auto">${escapeHtml(k.name)}</b><span dir="auto">#${k.code} · ` +
    `<span class="cat" data-ar="${CAT_AR[k.category] || 'مطبخ'}">${escapeHtml(k.category)}</span> · ${escapeHtml(k.neighborhood || 'Cairo')}</span></div>` +
    `<em>${Math.round(k.kg)} kg</em></div>`).join('');
  const partnerRows = partners.map((p) => {
    const rate = p.accepted + p.declined ? Math.round((p.accepted / (p.accepted + p.declined)) * 100) : null;
    const cap = p.capacity_kg_day > 0
      ? ' · <span class="cat" data-ar="سعة ' + Math.round(p.capacity_kg_day) + ' كجم/يوم">cap ' + Math.round(p.capacity_kg_day) + ' kg/day</span>'
      : '';
    const status = p.status !== 'approved'
      ? ' · <span class="cat" data-ar="' + (p.status === 'suspended' ? 'موقوف' : escapeHtml(p.status)) + '">' + escapeHtml(p.status) + '</span>'
      : '';
    return `<div class="row"><div><b dir="auto">${escapeHtml(p.name)}</b><span dir="auto">${escapeHtml(p.org || '')} · #${p.code}${cap}${status}</span></div><em>${Math.round(p.kg)} kg · ${rate === null ? '—' : rate + '%'}</em></div>`;
  }).join('');
  const hoodRows = hoods.map(([name, v]) => `<div class="row"><div><b dir="auto">${escapeHtml(name)}</b><span>${v.kitchens} <span class="cat" data-ar="مطبخ">kitchen${v.kitchens === 1 ? '' : 's'}</span></span></div><em>${Math.round(v.kg)} kg</em><div class="track"><i style="width:${Math.round((v.kg / maxHood) * 100)}%"></i></div></div>`).join('');

  const attention = [];
  for (const s of stale.slice(0, 5)) {
    attention.push(`<li><b>${escapeHtml(s.items_desc)}</b> · #${s.id} · <span class="cat" data-ar="من">from</span> ${escapeHtml(s.fighter_name)} <span class="cat" data-ar="إلى">to</span> ${escapeHtml(s.leader_name)} · <span class="cat" data-ar="مستنية من">waiting since</span> ${displayDate(s.created_at)}</li>`);
  }
  for (const p of coldPartners) attention.push(`<li><b>${escapeHtml(p.name)}</b> <span class="cat" data-ar="بيردّ على">answers only</span> ${Math.round((p.accepted / (p.accepted + p.declined)) * 100)}% <span class="cat" data-ar="من العروض بس — يستاهل مكالمة.">of offers — worth a call.</span></li>`);
  for (const k of quietKitchens) attention.push(`<li><b>${escapeHtml(k.name)}</b> <span class="cat" data-ar="مكمّلش أي تسليم من أكتر من ١٤ يوم.">has not completed a pickup in over 14 days.</span></li>`);

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SufraGreen — network analytics</title>
<style>
 :root{--ink:#1c1917;--green:#064e3b;--amber:#d97706;--paper:#fdfbf7}
 *{box-sizing:border-box}
 body{margin:0;font-family:Inter,system-ui,sans-serif;background:var(--paper);color:var(--ink)}
 .hero{background:var(--green);color:#fff;padding:26px 22px}
 .wrap{max-width:960px;margin:0 auto}
 .hero h1{margin:0;font-size:23px;letter-spacing:-.4px}
 .hero p{margin:6px 0 0;font-size:12px;opacity:.85}
 .pill{display:inline-block;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:3px 10px;font-size:10px;font-weight:800;letter-spacing:.06em;margin-bottom:10px}
 main{padding:20px 22px 40px}
 .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:20px}
 @media (max-width:720px){.grid{grid-template-columns:repeat(2,1fr)}}
 .card{background:#fff;border:1px solid #e7e5e4;border-radius:14px;padding:13px}
 .card b{display:block;font-size:21px;color:var(--green);letter-spacing:-.5px}
 .card span{display:block;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.07em;color:#78716c;margin-top:2px}
 .card i{display:block;font-size:11px;color:#a8a29e;font-style:normal;margin-top:3px}
 .card i span{display:inline;font-size:inherit;color:inherit;font-weight:inherit;margin:0;text-transform:none;letter-spacing:0}
 h2{font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#78716c;margin:22px 0 9px}
 .panel{background:#fff;border:1px solid #e7e5e4;border-radius:14px;padding:14px}
 .row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid #f5f5f4;position:relative;flex-wrap:wrap}
 .row:last-child{border-bottom:0}
 .row b{display:block;font-size:13px}
 .row span{display:block;font-size:11px;color:#78716c;margin-top:1px}
 .row em{font-style:normal;font-family:ui-monospace,monospace;font-weight:700;font-size:12px;color:var(--green)}
 .row span.cat,.row b.cat{display:inline;font-size:inherit;color:inherit;font-weight:inherit;margin:0}
 .track{width:100%;height:5px;border-radius:99px;background:#f5f5f4;overflow:hidden}
 .track i{display:block;height:100%;background:#064e3b;border-radius:99px}
 .bars{display:flex;align-items:flex-end;gap:14px;height:160px;padding-top:6px}
 .bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px}
 .bar b{font-size:10px;color:#78716c}
 .bar div{width:100%;background:rgba(6,78,59,.85);border-radius:6px 6px 0 0}
 .bar span{font-size:10px;color:#a8a29e}
 .muted{color:#a8a29e;font-size:12px}
 ul{margin:0;padding-left:18px;font-size:12px;line-height:1.7}
 li{margin-bottom:4px}
 .split{display:grid;grid-template-columns:1fr 1fr;gap:14px}
 @media (max-width:720px){.split{grid-template-columns:1fr}}
 footer{padding:0 22px 30px;color:#a8a29e;font-size:11px}
 @media print{.hero{background:#064e3b !important;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{background:#fff}}
</style></head><body>
<div class="hero"><div class="wrap">
 <span class="pill" data-ar="للأدمن بس · صحة الشبكة">ADMIN ONLY · NETWORK HEALTH</span>
 <h1 data-ar="تحليلات سفرة خضراء">SufraGreen analytics</h1>
 <p><span data-ar="كل اللي تحت محسوب لحظيًا من الشحنات المسجّلة. اتولّد في">Everything below is computed live from recorded shipments. Generated</span> ${new Date().toLocaleString('en-GB')}.</p>
</div></div>
<main class="wrap">
 <div class="grid">
  <div class="card"><b>${Math.round(totalKg).toLocaleString()} kg</b><span data-ar="اتحوّل">Diverted</span><i><span data-ar="طازج">fresh</span> ${Math.round(freshKg)} · <span data-ar="بواقي">scraps</span> ${Math.round(scrapKg)}</i></div>
  <div class="card"><b>${meals.toLocaleString()}</b><span data-ar="وجبات">Meals</span><i data-ar="من الفائض الطازج">from fresh surplus</i></div>
  <div class="card"><b>${co2.toLocaleString()} kg</b><span data-ar="انبعاثات CO₂e اتجنّبت">CO₂e avoided</span><i data-ar="٢٫٤ كجم لكل كجم">2.4 kg per kg</i></div>
  <div class="card"><b>${completed.length}</b><span data-ar="تسليمات اكتملت">Completed handovers</span><i>${answerRate === null
      ? '<span data-ar="لسه مفيش ردود">no answers yet</span>'
      : '<span data-ar="' + answerRate + '% ردّوا">' + answerRate + '% answered</span>'} · <span data-ar="متوسط ${avgMin} دقيقة للرد">avg ${avgMin} min to answer</span></i></div>
 </div>

 <h2 data-ar="حجم الإنقاذ في آخر ست شهور">Rescued volume, last six months</h2>
 <div class="panel">${months.length ? '<div class="bars">' + monthBars + '</div>' : monthBars}</div>

 <div class="split">
  <div>
   <h2 data-ar="أكتر المطابخ">Top kitchens</h2>
   <div class="panel">${kitchenRows || '<p class="muted" data-ar="لسه مفيش مطابخ.">No kitchens yet.</p>'}</div>
  </div>
  <div>
   <h2 data-ar="الجمعيات والشركاء">Partners</h2>
   <div class="panel">${partnerRows || '<p class="muted" data-ar="لسه مفيش جمعيات.">No partners yet.</p>'}</div>
  </div>
 </div>

 <h2 data-ar="التوريد حسب المنطقة">Supply by neighbourhood</h2>
 <div class="panel">${hoodRows || '<p class="muted" data-ar="لسه مفيش داتا.">No data yet.</p>'}</div>

 <h2 data-ar="محتاج انتباه">Needs attention</h2>
 <div class="panel">${attention.length ? '<ul>' + attention.join('') + '</ul>' : '<p class="muted" data-ar="مفيش حاجة محتاجة انتباه دلوقتي.">Nothing needs attention right now.</p>'}</div>
</main>
<footer class="wrap" data-ar="إنت داخل كأدمن في سفرة خضراء. الصفحة دي مش عامة ومش متوصّلة من صفحة الأثر العامة.">Signed in as an admin of SufraGreen. This page is not public and is not linked from the public impact page.</footer>
<script>(function(){var lang='ar';try{lang=localStorage.getItem('sg_lang')==='en'?'en':'ar';}catch(e){}
var q=location.search;if(q.indexOf('lang=ar')>-1)lang='ar';else if(q.indexOf('lang=en')>-1)lang='en';
if(lang!=='ar')return;var h=document.documentElement;h.lang='ar';h.dir='rtl';
var els=document.querySelectorAll('[data-ar]');for(var i=0;i<els.length;i++){els[i].textContent=els[i].getAttribute('data-ar');}
var tw=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),tn;
while((tn=tw.nextNode())){if(tn.nodeValue.indexOf(' kg')>-1)tn.nodeValue=tn.nodeValue.replace(/ kg/g,' كجم');}
document.title='SufraGreen — تحليلات الشبكة';})();</script>
</body></html>`;
}

// ---------- ورقة مشوار السواق: كل الاستلامات المقبولة النهاردة في صفحة واحدة ----------
function runSheetHtml(leader, rows) {
  const totalKg = rows.reduce((a, r) => a + r.weight_kg, 0);
  const card = rows.map((r, i) => `
    <div class="stop">
      <div class="num">${i + 1}</div>
      <div class="body">
        <div class="title">${escapeHtml(r.items_desc)} <span>${r.weight_kg} kg</span></div>
        <div class="meta"><span data-ar="من">From</span> <b dir="auto">${escapeHtml(r.fighter_name)}</b> · #${r.fighter_code} · <span data-ar="${FIGHTER_KIND_AR[fighterKind({ category: r.fighter_category })] || 'مطبخ'}">${escapeHtml(FIGHTER_KIND_LABELS[fighterKind({ category: r.fighter_category })])}</span></div>
        <div class="meta">📍 ${escapeHtml(r.pickup_location || 'Cairo')}</div>
        <div class="meta"><span data-ar="معاد الاستلام:">Window:</span> <b>${escapeHtml(r.eta || '—')}</b> · <span data-ar="يُستهلك قبل:">Use by:</span> <b>${r.use_by ? displayDate(r.use_by) : '—'}</b> · <span data-ar="كود التسليم">PIN</span> <span class="pin">${escapeHtml(r.pin)}</span></div>
        ${r.notes ? `<div class="meta dim"><span data-ar="ملحوظة:">Note:</span> ${escapeHtml(r.notes)}</div>` : ''}
        ${r.map_url ? `<div class="meta dim"><span data-ar="الخريطة:">Map:</span> ${escapeHtml(r.map_url)}</div>` : ''}
      </div>
      <div class="tick"><span data-ar="اتلم">collected</span><br><span class="box"></span></div>
    </div>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Run sheet — ${escapeHtml(leader.name)} — ${new Date().toLocaleDateString('en-GB')}</title>
<style>
 body{font-family:Inter,system-ui,sans-serif;margin:0;background:#fdfbf7;color:#1c1917}
 .sheet{max-width:760px;margin:20px auto;background:#fff;border:1px solid #e7e5e4;border-radius:16px;overflow:hidden}
 .top{background:#064e3b;color:#fff;padding:20px 24px}
 .top h1{margin:0;font-size:18px}
 .top p{margin:4px 0 0;font-size:12px;opacity:.85}
 .body{padding:18px 24px}
 .stop{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-bottom:1px dashed #d6d3d1}
 .stop:last-child{border-bottom:0}
 .num{width:26px;height:26px;border-radius:8px;background:#064e3b;color:#fff;font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
 .body2,.body{flex:1}
 .title{font-size:14px;font-weight:800}
 .title span{font-family:ui-monospace,monospace;font-size:12px;color:#78716c;font-weight:600}
 .meta{font-size:11px;color:#57534e;margin-top:2px}
 .dim{color:#a8a29e}
 .pin{font-family:ui-monospace,monospace;font-weight:800;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:6px;padding:1px 6px;color:#065f46}
 .tick{font-size:9px;text-transform:uppercase;letter-spacing:.08em;color:#a8a29e;text-align:center;flex:0 0 auto}
 .tick span{display:block;width:18px;height:18px;border:1.5px solid #d6d3d1;border-radius:4px;margin:4px auto 0}
 .foot{padding:14px 24px 20px;font-size:11px;color:#78716c;border-top:1px solid #f5f5f4}
 .empty{padding:30px 0;text-align:center;color:#a8a29e;font-size:12px}
 @media print{body{background:#fff}.sheet{border:0;margin:0}.top{background:#064e3b !important;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>
<div class="sheet">
  <div class="top">
    <h1><span data-ar="ورقة مشوار الاستلام —">Pickup run sheet —</span> ${escapeHtml(leader.org || leader.name)}</h1>
    <p dir="auto">${escapeHtml(leader.name)} · <span data-ar="شريك">partner</span> #${leader.code} · <span data-ar="${new Date().toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' })}">${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</span> · ${rows.length} <span data-ar="محطة">stop${rows.length === 1 ? '' : 's'}</span> · ${Math.round(totalKg)} kg</p>
  </div>
  <div class="body">${card || '<div class="empty" data-ar="مفيش استلامات مقبولة مستنية. اقبل طلب من التطبيق وهتلاقيه هنا.">No accepted pickups waiting. Accept a request in the app and it appears here.</div>'}</div>
  <div class="foot" data-ar="علّم على كل محطة لما الأكل يبقى في العربية، وبعدين أكّد التسليم في التطبيق بصورة. المطبخ بيشوف نفس التأكيد.">Tick each stop when the food is in the van, then confirm the handover in the app with a photo. The kitchen sees the same confirmation.</div>
</div>${PAGE_LANG_SCRIPT}</body></html>`;
}

function publicImpactHtml() {
  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN stream = 'fresh'   AND status = 'Completed' THEN weight_kg END), 0) AS fresh,
      COALESCE(SUM(CASE WHEN stream = 'spoiled' AND status = 'Completed' THEN weight_kg END), 0) AS compost,
      COUNT(CASE WHEN status = 'Completed' THEN 1 END) AS completed,
      COUNT(CASE WHEN status = 'Pending Pickup' THEN 1 END) AS pending
    FROM donations`).get();
  const kitchens = db.prepare("SELECT COUNT(*) c FROM fighters").get().c;
  const partners = db.prepare("SELECT COUNT(*) c FROM leaders WHERE status = 'approved' AND is_master = 0").get().c;
  const top = db.prepare(`${DONATION_SELECT} WHERE d.status = 'Completed' GROUP BY d.fighter_id ORDER BY SUM(d.weight_kg) DESC LIMIT 5`).all();
  const recent = db.prepare(`${DONATION_SELECT} WHERE d.status = 'Completed' ORDER BY d.completed_at DESC LIMIT 8`).all();
  const meals = Math.round(totals.fresh * 2.5);
  const co2 = Math.round((totals.fresh + totals.compost) * 2.4);
  // الصفحة دي بتتفتح بره التطبيق (مفيش i18n.js معاها)، فكل نص ثابت بياخد
  // نسخته العربية في data-ar والسكريبت اللي تحت بيبدّلها لو لغة الموقع عربي.
  const card = (big, label, labelAr, sub, subAr) => `<div class="card"><b>${big}</b>` +
    `<span data-ar="${labelAr}">${label}</span><i data-ar="${subAr}">${sub}</i></div>`;
  const rows = recent.map((r) => `<div class="row"><div><b>${escapeHtml(r.items_desc)}</b><span>${escapeHtml(r.fighter_name)} · ${escapeHtml(r.leader_name)} · ${displayDate(r.completed_at || r.created_at)}</span></div><em>${r.weight_kg} kg</em></div>`).join('');
  // الرقم والشرطة في span لوحده باتجاه LTR، وإلا العربي بيقلبهم ويطلعوا ".1"
  const impactKind = (cat) => {
    const k = fighterKind({ category: cat });
    return { en: FIGHTER_KIND_LABELS[k] || 'Kitchen', ar: FIGHTER_KIND_AR[k] || 'مطبخ' };
  };
  const topRows = top.map((r, i) => {
    const kk = impactKind(r.fighter_category);
    return `<div class="row"><div><b><span dir="ltr">${i + 1}.</span> ${escapeHtml(r.fighter_name)}</b>` +
      `<span><span data-ar="${kk.ar}">${kk.en}</span> · ${escapeHtml(String(r.pickup_location || 'Cairo').split(',').slice(-2).join(',').trim())}</span></div>` +
      `<em>${Math.round(r.weight_kg)} kg</em></div>`;
  }).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="60">
<title>SufraGreen — live impact</title>
<style>
 :root{--ink:#1c1917;--green:#064e3b;--amber:#d97706;--paper:#fdfbf7}
 *{box-sizing:border-box}
 body{margin:0;font-family:Inter,system-ui,-apple-system,sans-serif;background:var(--paper);color:var(--ink)}
 .hero{background:var(--green);color:#fff;padding:34px 22px 30px}
 .wrap{max-width:860px;margin:0 auto}
 .hero h1{margin:0;font-size:26px;letter-spacing:-.4px}
 .hero p{margin:8px 0 0;font-size:13px;opacity:.85;max-width:560px;line-height:1.6}
 .live{display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.22);
   border-radius:999px;padding:3px 10px;font-size:11px;font-weight:700;margin-bottom:14px}
 .dot{width:7px;height:7px;border-radius:50%;background:#34d399;box-shadow:0 0 0 3px rgba(52,211,153,.25)}
 main{padding:22px}
 .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:22px}
 @media (max-width:640px){.grid{grid-template-columns:repeat(2,1fr)}}
 .card{background:#fff;border:1px solid #e7e5e4;border-radius:14px;padding:14px;min-height:106px}
 .card b{display:block;font-size:22px;color:var(--green);letter-spacing:-.5px;white-space:nowrap}
 .card span{display:block;font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#78716c;margin-top:2px}
 .card i{display:block;font-size:11px;color:#a8a29e;font-style:normal;margin-top:4px}
 h2{font-size:12px;text-transform:uppercase;letter-spacing:.1em;color:#78716c;margin:0 0 10px}
 .panel{background:#fff;border:1px solid #e7e5e4;border-radius:14px;padding:6px 14px;margin-bottom:22px}
 .row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 0;border-bottom:1px solid #f5f5f4}
 .row:last-child{border-bottom:0}
 .row b{display:block;font-size:13px}
 .row span{display:block;font-size:11px;color:#78716c;margin-top:2px}
 .row em{font-style:normal;font-family:ui-monospace,monospace;font-weight:700;font-size:13px;color:var(--green)}
 footer{padding:0 22px 34px;color:#a8a29e;font-size:11px;line-height:1.7}
 a{color:var(--green)}
</style></head><body>
<div class="hero"><div class="wrap">
  <span class="live"><span class="dot"></span><span data-ar="أرقام الشبكة مباشرة">LIVE NETWORK NUMBERS</span></span>
  <h1 data-ar="أكل اتنقذ من مطابخ ومحلات تجارية">Food rescued from commercial kitchens</h1>
  <p data-ar="سفرة خضراء بتوصّل المطاعم والفنادق والمخابز والكاترينج بالجمعيات الخيرية والجامعين، فالفايض الصالح للأكل يروح لناس محتاجاه والبواقي تتحوّل سماد. الصفحة دي بتحدّث نفسها.">SufraGreen connects restaurants, hotels, bakeries and caterers with charities and collectors, so edible surplus feeds people and scraps become soil. This page updates itself.</p>
</div></div>
<main class="wrap">
  <div class="grid">
    ${card(Math.round(totals.fresh + totals.compost).toLocaleString() + ' kg', 'Surplus diverted', 'فائض اتحوّل', 'fresh ' + Math.round(totals.fresh) + ' kg · scraps ' + Math.round(totals.compost) + ' kg', 'طازج ' + Math.round(totals.fresh) + ' كجم · بواقي ' + Math.round(totals.compost) + ' كجم')}
    ${card(meals.toLocaleString(), 'Meals provided', 'وجبات اتوفّرت', 'from fresh surplus', 'من الفائض الطازج')}
    ${card(co2.toLocaleString() + ' kg', 'CO₂e avoided', 'انبعاثات CO₂e اتجنّبت', 'per kg diverted', 'لكل كجم اتحوّل')}
    ${card(String(totals.completed), 'Completed handovers', 'تسليمات اكتملت', totals.pending + ' in progress', totals.pending + ' قيد التنفيذ')}
    ${card(String(kitchens), 'Commercial kitchens', 'مطابخ ومحلات تجارية', 'restaurants · hotels · bakeries', 'مطاعم · فنادق · مخابز')}
    ${card(String(partners), 'Charities & collectors', 'جمعيات وجامعين', 'approved by the network', 'معتمدين من الشبكة')}
  </div>
  <h2 data-ar="أكتر المطابخ اللي أنقذت">Top rescuing kitchens</h2>
  <div class="panel">${topRows || '<div class="row"><span data-ar="لسه مفيش تسليمات كاملة.">No completed pickups yet.</span></div>'}</div>
  <h2 data-ar="آخر اللي اتنقذ">Latest rescues</h2>
  <div class="panel">${rows || '<div class="row"><span data-ar="لسه مفيش حاجة اكتملت.">Nothing completed yet.</span></div>'}</div>
</main>
<footer class="wrap"><a href="/terms" data-ar="شروط الاستخدام">Terms</a> · <a href="/privacy" data-ar="الخصوصية">Privacy</a> · <a href="/" data-ar="الصفحة الرئيسية">Home</a></footer>
<footer class="wrap" data-ar="الأرقام دي محسوبة لحظيًا من التسليمات اللي اكتملت في سفرة خضراء. الوجبة بتتحسب ٢٫٥ كجم فائض طازج، وCO₂e ٢٫٤ كجم انبعاثات اتجنّبت لكل كجم اتحوّل.">Figures are computed live from completed handovers recorded in SufraGreen. A meal is counted as 2.5 kg of fresh surplus, and CO₂e as 2.4 kg avoided per kg diverted.</footer>
<script>(function(){var lang='ar';try{lang=localStorage.getItem('sg_lang')==='en'?'en':'ar';}catch(e){}
var q=location.search;if(q.indexOf('lang=ar')>-1)lang='ar';else if(q.indexOf('lang=en')>-1)lang='en';
if(lang!=='ar')return;var h=document.documentElement;h.lang='ar';h.dir='rtl';
var els=document.querySelectorAll('[data-ar]');for(var i=0;i<els.length;i++){els[i].textContent=els[i].getAttribute('data-ar');}
var tw=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),tn;
while((tn=tw.nextNode())){if(tn.nodeValue.indexOf(' kg')>-1)tn.nodeValue=tn.nodeValue.replace(/ kg/g,' كجم');}
document.title='SufraGreen — الأثر المباشر';})();</script>
</body></html>`;
}

function receiptHtml(f, month, rows, freshKg, compKg) {
  const meals = Math.round(freshKg * 2.5);
  // نقاط الشهر: اللي اكسبها من الاستلامات، واللي صرفها على مكافآت، والرصيد الحالي
  const ptsEarned = db.prepare("SELECT COALESCE(SUM(delta), 0) n FROM points_ledger WHERE fighter_id = ? AND delta > 0 AND substr(created_at, 1, 7) = ?").get(f.id, month).n;
  const ptsSpent = db.prepare("SELECT COALESCE(SUM(-delta), 0) n FROM points_ledger WHERE fighter_id = ? AND delta < 0 AND substr(created_at, 1, 7) = ?").get(f.id, month).n;
  const ptsBalance = pointsBalance(f.id);
  const co2 = Math.round((freshKg + compKg) * 2.4);
  const label = new Date(month + '-01T00:00:00').toLocaleString('en-GB', { month: 'long', year: 'numeric' });
  const labelAr = new Date(month + '-01T00:00:00').toLocaleString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' });
  const ref = 'SG-' + f.code + '-' + month.replace('-', '');
  const line = (r) => `<tr><td>${r.id}</td><td>${displayDate(r.created_at)}</td><td>${r.stream === 'fresh'
    ? '<span data-ar="فائض طازج">Fresh surplus</span>'
    : '<span data-ar="بواقي عضوية">Organic scraps</span>'}</td><td>${escapeHtml(r.items_desc)}</td><td class="r">${r.weight_kg} kg</td></tr>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SufraGreen — ${escapeHtml(f.name)} — ${label}</title>
<style>
 body{font-family:Inter,system-ui,sans-serif;margin:0;background:#fdfbf7;color:#1c1917}
 .sheet{max-width:760px;margin:24px auto;background:#fff;border:1px solid #e7e5e4;border-radius:16px;overflow:hidden}
 .top{background:#064e3b;color:#fff;padding:22px 26px}
 .top h1{margin:0;font-size:19px;letter-spacing:.2px}
 .top p{margin:4px 0 0;font-size:12px;opacity:.85}
 .body{padding:22px 26px}
 h2{font-size:14px;margin:0 0 12px;color:#065f46;text-transform:uppercase;letter-spacing:.08em}
 .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:18px}
 .card{border:1px solid #e7e5e4;border-radius:12px;padding:12px}
 .card b{display:block;font-size:20px}
 .card span{font-size:11px;color:#78716c;text-transform:uppercase;letter-spacing:.06em}
 table{width:100%;border-collapse:collapse;font-size:12px}
 th,td{text-align:left;padding:7px 6px;border-bottom:1px solid #f5f5f4}
 th{font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:#78716c}
 td.r,th.r{text-align:right}
 .foot{padding:16px 26px 24px;font-size:11px;color:#78716c;border-top:1px solid #f5f5f4}
 .pill{display:inline-block;background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;border-radius:999px;padding:2px 9px;font-size:10px;font-weight:700}
 @media print{body{background:#fff}.sheet{border:0;margin:0}.top{background:#064e3b !important;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>
<div class="sheet">
  <div class="top"><h1><span data-ar="سفرة خضراء — إيصال الإنقاذ الشهري">SufraGreen — Monthly Food Rescue Receipt</span></h1><p dir="auto">${escapeHtml(f.name)} · ${escapeHtml(f.neighborhood || 'Cairo')} · <span data-ar="كود المطبخ">Kitchen code</span> #${f.code}</p></div>
  <div class="body">
    <h2 data-ar="${labelAr}">${label}</h2>
    <div class="grid">
      <div class="card"><b>${Math.round(freshKg + compKg)} kg</b><span data-ar="فائض اتحوّل">Surplus diverted</span></div>
      <div class="card"><b>${meals}</b><span data-ar="وجبات اتوفّرت">Meals provided</span></div>
      <div class="card"><b>${co2} kg</b><span data-ar="انبعاثات CO₂e اتجنّبت">CO₂e avoided</span></div>
    </div>
    <p style="font-size:12px;margin:0 0 14px;color:#1c1917" data-ar="نقاطك الشهر ده: اتكسبت ${ptsEarned} · اتصرف ${ptsSpent} · الرصيد الحالي ${ptsBalance} نقطة">Your points this month: +${ptsEarned} · spent ${ptsSpent} · current balance ${ptsBalance}</p>
    <table><thead><tr><th data-ar="الشحنة">Shipment</th><th data-ar="التاريخ">Date</th><th data-ar="النوع">Stream</th><th data-ar="الأكل">Items</th><th class="r" data-ar="الوزن">Weight</th></tr></thead><tbody>
      ${rows.length ? rows.map(line).join('') : '<tr><td colspan="5" style="color:#a8a29e" data-ar="مفيش استلامات كاملة الشهر ده.">No completed pickups in this month.</td></tr>'}
    </tbody></table>
  </div>
  <div class="foot">
    <span class="pill" data-ar="موثّق">Verified</span> &nbsp; <span data-ar="مرجع">Reference</span> ${ref} · ${rows.length} <span data-ar="استلام">pickup${rows.length === 1 ? '' : 's'}</span> ·
    <span data-ar="اتولّد من سفرة خضراء في">Generated by SufraGreen on</span> ${new Date().toLocaleDateString('en-GB')}.<br>
    <span data-ar="الأرقام دي محسوبة من التسليمات اللي اكتملت في منصة سفرة خضراء (الوجبة = ٢٫٥ كجم فائض طازج، وCO₂e = ٢٫٤ كجم لكل كجم اتحوّل).">Figures are computed from completed handovers recorded in the SufraGreen platform (meal = 2.5 kg fresh surplus, CO₂e = 2.4 kg per kg diverted).</span>
  </div>
</div>${PAGE_LANG_SCRIPT}</body></html>`;
}

function escapeHtml(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- static ----------
// ملفات الواجهة النصية بتتضغط مرة واحدة وتتخزن في الذاكرة (index.html/التيلويند/الأيقونات)
const GZIP_TYPES = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest', '.map']);
const gzipCache = new Map();

function sendFile(req, res, file, buf, ext, cacheControl) {
  const head = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cacheControl, 'Vary': 'Accept-Encoding' };
  const ae = (req.headers && req.headers['accept-encoding']) || '';
  if (GZIP_TYPES.has(ext) && buf.length > 1024 && /\bgzip\b/.test(ae)) {
    let hit = gzipCache.get(file);
    if (!hit || hit.size !== buf.length) {
      hit = { size: buf.length, buf: zlib.gzipSync(buf, { level: 6 }) };
      gzipCache.set(file, hit);
      if (gzipCache.size > 80) gzipCache.delete(gzipCache.keys().next().value);
    }
    head['Content-Encoding'] = 'gzip';
    head['Content-Length'] = hit.buf.length;
    res.writeHead(200, head);
    return res.end(req.method === 'HEAD' ? undefined : hit.buf);
  }
  head['Content-Length'] = buf.length;
  res.writeHead(200, head);
  res.end(req.method === 'HEAD' ? undefined : buf);
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.join(PUBLIC_DIR, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(PUBLIC_DIR)) return json(res, 403, { error: 'Forbidden' });
  fs.readFile(file, (err, buf) => {
    if (err) {
      // مسار مش موجود: 404 حقيقي. زمان كان بيرجّع الواجهة بحالة 200،
      // فأي لينك غلط كان بيبان شغال والزوار كانوا بيقعدوا على صفحة فاضية.
      const ext = path.extname(file).toLowerCase();
      if (ext && ext !== '.html') return json(res, 404, { error: 'Not found' });
      return notFoundPage(req, res);
    }
    const ext = path.extname(file).toLowerCase();
    sendFile(req, res, file, buf, ext, ext === '.html' ? 'no-store' : 'public, max-age=3600');
  });
}

// الشروط والخصوصية — صفحتين عاديتين على السيرفر، بالعربي، من غير أي تتبّع.
// النصوص دي صياغة مبسطة لحالة المنصة دلوقتي، ومش بديل عن مراجعة قانونية.
const LEGAL_PAGES = {
  terms: {
    title: 'شروط الاستخدام',
    intro: 'قواعد بسيطة للسفرة: مين بيعمل إيه، وإيه المسؤولية على مين.',
    sections: [
      ['المنصة إيه', 'سفرة خضراء بتوصّل فائض الطعام من المطابخ التجارية بالجمعيات والجامعين اللي بيستلموه. المنصة مجانية للمطابخ وللجمعيات، ومفيش أي فلوس بتتحوّل بينهم من خلالها.'],
      ['مسؤولية المطبخ', 'المطبخ مسؤول عن صحة البيانات اللي بيكتبها: الكمية، النوع، معاد الاستهلاك، وإن الأكل سليم وآمن للتسليم وقت ما الشريك يوصله.'],
      ['مسؤولية الشريك', 'الشريك مسؤول عن الاستلام في المعاد المتفق عليه، وعن تسجيل الاستلام من الموقع بعد ما يستلم فعليًا.'],
      ['النقاط والمكافآت', 'النقاط بتتضاف للمطبخ لما الشريك يأكّد الاستلام. النقاط مكافآت رمزية، ملهاش قيمة نقدية، ومش قابلة للتحويل. لو حصل سوء استخدام، المنصة تقدر توقف الصرف أو تلغي نقاط اتحصلت بطريقة غلط.'],
      ['مرحلة تجريبية', 'المنصة في مرحلة تجريبية. ممكن تتغيّر المميزات أو تتوقف مؤقتًا، وأي تغيير مهم في الشروط بيظهر على الصفحة دي.'],
      ['تواصل', 'لو عندك سؤال أو اعتراض، ابعت من صفحة «محتاج الكود؟» في الموقع، وبتوصل لصاحب المنصة.']
    ]
  },
  privacy: {
    title: 'الخصوصية',
    intro: 'إيه اللي بنجمعه، مين بيشوفه، وقد إيه بنحفظه.',
    sections: [
      ['اللي بنجمعه', 'اسم المطبخ أو الجمعية، رقم التليفون، المنطقة أو العنوان اللي بيكتبه المستخدم بنفسه، تفاصيل الاستلام (الكمية والنوع ومعاد الاستهلاك)، وسجل التسليمات والنقاط. مفيش تتبّع إعلاني ولا بيع بيانات.'],
      ['مين بيشوف إيه', 'المطبخ بيشوف طلباته هو بس. الشريك بيشوف اسم المطبخ والكمية والعنوان وقت الاستلام. صاحب المنصة بيشوف كل حاجة لأنه بيدير التشغيل. أي زائر تاني مش بيشوف أرقام التليفون ولا العناوين.'],
      ['التخزين والنسخ', 'البيانات محفوظة على سيرفر الاستضافة، وفيه نسخة احتياطية يومية بتتعمل تلقائيًا على نفس الاستضافة.'],
      ['الأمان', 'كلمات السر متخزنة مشفّرة (هاش) ومش بتظهر لأي حد. الجلسات بتنتهي بعد فترة خمول.'],
      ['حقوقك', 'تقدر تطلب تعديل أو مسح بيانات مطبخك أو جمعيتك، عن طريق صاحب المنصة من صفحة «محتاج الكود؟».'],
      ['الإشعارات', 'لو فعّلت إشعارات الموبايل، بنستخدمها بس لتنبيهات الاستلام والحالة. تقدر توقفها من نفس الجهاز في أي وقت.']
    ]
  }
};

function legalPageHtml(kind) {
  const page = LEGAL_PAGES[kind];
  if (!page) return null;
  const body = page.sections.map(([h, t]) => `<h2>${escapeHtml(h)}</h2><p>${escapeHtml(t)}</p>`).join('\n');
  return `<!doctype html><html lang="ar" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(page.title)} · SufraGreen</title>
<style>
:root{--green:#065f46;--ink:#1c1917;--paper:#fdfbf7;--line:#e7e5e4}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;line-height:1.9}
.hero{background:var(--green);color:#fff;padding:26px 20px}
.wrap{max-width:620px;margin:0 auto}
h1{margin:0 0 4px;font-size:20px}
h2{margin:18px 0 4px;font-size:15px;color:var(--green)}
p{margin:0 0 10px;font-size:14px}
.hero p{margin:0;font-size:13px;opacity:.92}
.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px 18px;margin:16px 0}
a{color:var(--green)}
.links{padding:6px 0 26px;font-size:13px}
</style></head><body>
<div class="hero"><div class="wrap"><h1>${escapeHtml(page.title)}</h1><p>${escapeHtml(page.intro)}</p></div></div>
<div class="wrap"><div class="card">${body}</div>
<div class="links"><a href="/">الصفحة الرئيسية</a> · <a href="/terms">شروط الاستخدام</a> · <a href="/privacy">الخصوصية</a></div>
</div></body></html>`;
}

// صفحة ٤٠٤ بالعربي — نفس شكل الموقع، وفيها طريق راجع للصفحة الرئيسية
function notFoundPage(req, res) {
  const html = `<!doctype html><html lang="ar" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>الصفحة مش موجودة · SufraGreen</title>
<style>
:root{--green:#065f46;--ink:#1c1917;--paper:#fdfbf7;--line:#e7e5e4}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;line-height:1.8}
.hero{background:var(--green);color:#fff;padding:28px 20px}
.wrap{max-width:560px;margin:0 auto}
h1{margin:0 0 6px;font-size:20px}
p{margin:0 0 10px;font-size:14px}
.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:18px;margin:18px 0}
a.btn{display:inline-block;background:var(--green);color:#fff;text-decoration:none;border-radius:10px;padding:11px 16px;font-weight:800;font-size:14px}
.muted{color:#78716c;font-size:12px}
</style></head><body>
<div class="hero"><div class="wrap"><h1>الصفحة مش موجودة</h1>
<p>اللينك اللي فتحته مش موجود على الموقع. يمكن اتغيّر أو اتكتب غلط.</p></div></div>
<div class="wrap"><div class="card">
<p>الرابط اللي جربته: <span dir="ltr" style="font-family:monospace">${escapeHtml(String(req.url || '').slice(0, 120))}</span></p>
<p><a class="btn" href="/">افتح الصفحة الرئيسية</a></p>
<p class="muted">This page does not exist. <a href="/">Go to the home page</a>.</p>
<p class="muted"><a href="/terms">شروط الاستخدام</a> · <a href="/privacy">الخصوصية</a></p>
</div></div></body></html>`;
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(req.method === 'HEAD' ? undefined : html);
}

// ---------- نسخ احتياطي تلقائي ----------
// نسخة يومية جوه data/backups بتشيل آخر 7 نسخ. النسخة اليدوية (npm run backup)
// لسه مهمة عشان تتحفظ بره السيرفر — النسخة التلقائية على نفس القرص.
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
// النسخ اليدوية (npm run backup) بتتحفظ في مجلد backups/ جوه المشروع،
// مش في data/backups. زرار التنزيل لازم يشوف الاتنين.
const MANUAL_BACKUP_DIR = path.join(__dirname, '..', 'backups');
const BACKUP_HOURS = Math.max(1, Number(process.env.SG_BACKUP_HOURS || 24));
const BACKUP_KEEP = Math.max(1, Number(process.env.SG_BACKUP_KEEP || 7));

function runAutoBackup() {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().slice(0, 19).replace('T', '-').replace(/:/g, '');
    let dest = path.join(BACKUP_DIR, 'sufragreen-' + stamp + '.db');
    for (let n = 2; fs.existsSync(dest) && n < 100; n++) dest = path.join(BACKUP_DIR, 'sufragreen-' + stamp + '-' + n + '.db');
    db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
    const files = fs.readdirSync(BACKUP_DIR).filter((f) => /^sufragreen-.*\.db$/.test(f)).sort();
    for (const f of files.slice(0, Math.max(0, files.length - BACKUP_KEEP))) {
      fs.rmSync(path.join(BACKUP_DIR, f), { force: true });
    }
    const size = fs.statSync(dest).size;
    console.log(`[backup] ${dest} (${(size / 1048576).toFixed(1)} MB, keeping ${Math.min(files.length, BACKUP_KEEP)})`);
    audit('system', 'backup.created', 'file', path.basename(dest));
    return dest;
  } catch (e) {
    console.error('[backup] failed: ' + e.message);
    audit('system', 'backup.failed', 'file', null);
    return null;
  }
}

function autoBackupDue() {
  try {
    if (!fs.existsSync(BACKUP_DIR)) return true;
    const newest = fs.readdirSync(BACKUP_DIR).filter((f) => /^sufragreen-.*\.db$/.test(f)).sort().pop();
    if (!newest) return true;
    const ageMs = Date.now() - fs.statSync(path.join(BACKUP_DIR, newest)).mtimeMs;
    return ageMs > BACKUP_HOURS * 36e5;
  } catch { return true; }
}

function startAutoBackups() {
  const tick = () => { if (autoBackupDue()) runAutoBackup(); };
  setTimeout(tick, 60e3).unref();
  setInterval(tick, 36e5).unref();
}

// ---------- بريد صاحب المنصة ----------
// قناة تانية غير الـ push: لما مطبخ يسجّل أو جمعية تتقدّم، البريد بيوصل لصاحب
// المنصة على إيميله. البريد بيتبعت من سيرفر الاستضافة نفسه (sendmail/msmtp).
// لو مفيش sendmail على الجهاز، أو الإرسال فشل، الطلب نفسه بيكمّل عادي.
const SENDMAIL = process.env.SG_SENDMAIL || '/usr/sbin/sendmail';
const MAIL_FROM = process.env.SG_MAIL_FROM || 'sufragreen@alwaysdata.net';

function ownerEmailAddress() {
  try {
    const row = db.prepare('SELECT email FROM leaders WHERE is_master = 1').get();
    return (row && row.email) ? String(row.email).trim() : (process.env.SG_OWNER_EMAIL || '');
  } catch (e) { return process.env.SG_OWNER_EMAIL || ''; }
}

function mailOwner(subject, body) {
  if (process.env.SG_MAIL_DISABLED === '1') return false;
  const to = ownerEmailAddress();
  if (!to || !fs.existsSync(SENDMAIL)) return false;
  const message = [
    'Subject: ' + String(subject).replace(/[\r\n]+/g, ' '),
    'To: ' + to,
    'From: ' + MAIL_FROM,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    String(body || '')
  ].join('\n') + '\n';
  try {
    const child = require('node:child_process').spawn(SENDMAIL, ['-t'], { stdio: ['pipe', 'ignore', 'ignore'] });
    child.on('error', (e) => console.error('[mail] ' + e.message));
    child.stdin.on('error', () => {});
    child.stdin.end(message);
    return true;
  } catch (e) {
    console.error('[mail] ' + e.message);
    return false;
  }
}

// ---------- فحص صحي ذاتي ----------
// فحص كل ساعة، وفحص كامل كل يوم الساعة ٢ بالليل بتوقيت القاهرة. لو فيه مشكلة،
// الإشعار بيروح للموبايل (Web Push) وفي صندوق صاحب المنصة كمان — والنص بيقول
// المشكلة بالعربي وإيه اللي يتعمل. لو كله تمام، مفيش إشعار خالص (مفيش إزعاج).
const HEALTH_TZ = process.env.SG_HEALTH_TZ || 'Africa/Cairo';
const HEALTH_DAILY_HOUR = Math.min(23, Math.max(0, Number(process.env.SG_HEALTH_HOUR || 2)));

function clockInHealthTz(d) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: HEALTH_TZ, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  }).formatToParts(d || new Date());
  const get = (t) => { const p = parts.find((x) => x.type === t); return p ? p.value : '00'; };
  const h = Number(get('hour')) % 24; // بعض إصدارات ICU بترجّع 24 عند منتصف الليل
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: h, minute: Number(get('minute')) };
}

function healthWhen(iso) {
  try {
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      timeZone: HEALTH_TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true
    }).format(new Date(iso));
  } catch (e) { return String(iso || ''); }
}

function healthProblems() {
  const out = [];
  let dbOk = true, dbError = null;
  try { db.prepare('SELECT 1').get(); } catch (e) { dbOk = false; dbError = e.message; }
  if (!dbOk) out.push({ code: 'db', text: 'قاعدة البيانات مش بترد: ' + String(dbError || '').slice(0, 140) });
  try { fs.accessSync(DATA_DIR, fs.constants.W_OK); } catch (e) {
    out.push({ code: 'datadir', text: 'مجلد البيانات مش قابل للكتابة — أي حفظ جديد هيضيع.' });
  }
  if (databaseRecreated()) {
    out.push({ code: 'recreated', text: 'قاعدة البيانات اتفتحت فاضية من جديد — ارجع لأحدث نسخة احتياطية.' });
  }
  const b = backupInfo();
  // أول نسخة بتتعمل بعد دقيقة من التشغيل — فمش عيب إن مفيش نسخة في أول عشر دقايق
  const upMinutes = (Date.now() - startedAt) / 60000;
  if (!b.count && upMinutes > 10) out.push({ code: 'nobackup', text: 'مفيش أي نسخة احتياطية لسه.' });
  else if (b.count && b.newest) {
    const ageH = Math.round((Date.now() - new Date(b.newest).getTime()) / 36e5);
    if (ageH > 36) out.push({ code: 'oldbackup', text: `آخر نسخة احتياطية بقالها ${ageH} ساعة.` });
  }
  const bytes = dataDirBytes();
  if (bytes > 700 * 1024 * 1024) {
    out.push({ code: 'disk', text: `المساحة المستخدمة ${Math.round(bytes / 1048576)} ميجا من الجيجا المتاحة.` });
  }
  if (isPlaceholderPassword()) {
    out.push({ code: 'password', text: 'كلمة سر صاحب المنصة لسه الباسورد المؤقت.' });
  }
  return out;
}

function ownerPushDevices() {
  try { return db.prepare("SELECT COUNT(*) c FROM push_subscriptions WHERE owner_kind = 'owner'").get().c; } catch (e) { return 0; }
}

function runHealthCheck() {
  const problems = healthProblems();
  const result = { at: new Date().toISOString(), ok: problems.length === 0, problems };
  try { setSetting('health_last_check', JSON.stringify(result)); } catch (e) { /* الفحص نفسه أهم */ }
  if (problems.length) {
    try { audit('system', 'health.problems', 'system', problems.map((p) => p.code).join(',')); } catch (e) {}
  }
  return result;
}

function lastHealthCheck() {
  try { return JSON.parse(setting('health_last_check', '') || 'null'); } catch (e) { return null; }
}

// بينبّه مرة واحدة لكل مجموعة مشاكل، وبيسكت ٦ ساعات قبل ما يكرر نفس التنبيه
function announceHealth(result) {
  if (!result || result.ok) return false;
  const key = result.problems.map((p) => p.code).sort().join(',');
  let last = null;
  try { last = JSON.parse(setting('health_last_alert', '') || 'null'); } catch (e) { last = null; }
  if (last && last.key === key && Date.now() - new Date(last.at).getTime() < 6 * 36e5) return false;
  try { setSetting('health_last_alert', JSON.stringify({ key, at: result.at })); } catch (e) {}
  const body = result.problems.map((p) => '• ' + p.text).join('\n');
  try {
    notify('admin', null, 'system.health', 'فحص النظام: محتاج انتباه', body, null);
  } catch (e) { console.error('[health] could not notify: ' + e.message); }
  try { audit('system', 'health.alert', 'system', key); } catch (e) {}
  return true;
}

let lastHealthRunAt = 0;
function startHealthWatch() {
  const tick = () => {
    try {
      const parts = clockInHealthTz();
      // فحص يومي كامل: أول مرة بعد الساعة ٢ بالليل كل يوم، ولو السيرفر كان واقف وقتها بيلحقها بعد كده
      const dailyDue = setting('health_last_day', '') !== parts.day && parts.hour >= HEALTH_DAILY_HOUR;
      const hourlyDue = Date.now() - lastHealthRunAt > 36e5;
      if (!dailyDue && !hourlyDue) return;
      lastHealthRunAt = Date.now();
      const result = runHealthCheck();
      if (dailyDue) {
        try { setSetting('health_last_day', parts.day); } catch (e) {}
        console.log('[health] daily check ' + (result.ok ? 'ok' : 'found ' + result.problems.map((p) => p.code).join(',')));
      }
      announceHealth(result);
    } catch (e) {
      console.error('[health] check crashed: ' + e.message);
    }
  };
  setTimeout(tick, 90e3).unref();
  setInterval(tick, 10 * 60e3).unref();
}

const startedAt = Date.now();

function healthPayload() {
  let dbOk = true, dbError = null;
  try { db.prepare('SELECT 1').get(); } catch (e) { dbOk = false; dbError = e.message; }
  let writable = true;
  try { fs.accessSync(DATA_DIR, fs.constants.W_OK); } catch (e) { writable = false; }
  return {
    ok: dbOk && writable,
    version: VERSION,
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    database: dbOk ? 'ok' : 'error',
    databaseError: dbError,
    dataDirWritable: writable,
    adminPasswordIsPlaceholder: isPlaceholderPassword(),
    databaseRecreated: databaseRecreated(),
    backups: (() => {
      try { return fs.readdirSync(BACKUP_DIR).filter((f) => /^sufragreen-.*\.db$/.test(f)).length; } catch { return 0; }
    })(),
    now: new Date().toISOString()
  };
}

// حجم مجلد البيانات — بيتحسب مرة كل 5 دقايق مش مع كل طلب
let dataBytesCache = { at: 0, bytes: 0 };
function dataDirBytes() {
  if (Date.now() - dataBytesCache.at < 5 * 60e3) return dataBytesCache.bytes;
  let total = 0;
  const walk = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      try {
        if (e.isDirectory()) walk(full);
        else total += fs.statSync(full).size;
      } catch (_) {}
    }
  };
  walk(DATA_DIR);
  dataBytesCache = { at: Date.now(), bytes: total };
  return total;
}

function backupInfo() {
  try {
    const files = fs.readdirSync(BACKUP_DIR).filter((f) => /^sufragreen-.*\.db$/.test(f)).sort();
    const newest = files[files.length - 1];
    return {
      count: files.length,
      newest: newest ? fs.statSync(path.join(BACKUP_DIR, newest)).mtime.toISOString() : null
    };
  } catch { return { count: 0, newest: null }; }
}

// صفحة الحالة: العام بيشوف إن النظام شغال بس، والأدمن بيشوف الأعداد والنسخ والمساحة
function statusPayload(session) {
  const h = healthPayload();
  const out = { ok: h.ok, version: h.version, uptimeSeconds: h.uptimeSeconds, database: h.database, databaseError: h.databaseError, dataDirWritable: h.dataDirWritable, databaseRecreated: databaseRecreated() };
  const isAdmin = !!session && session.role === 'admin';
  if (!isAdmin) return out;
  const backups = backupInfo();
  const bytes = dataDirBytes();
  const warnings = [];
  if (!backups.count) warnings.push('مفيش نسخة احتياطية لسه — أول نسخة بتتعمل بعد دقيقة من التشغيل.');
  else if (Date.now() - new Date(backups.newest).getTime() > 48 * 36e5) warnings.push('آخر نسخة احتياطية بقالها أكتر من يومين.');
  if (bytes > 700 * 1024 * 1024) warnings.push('المساحة المستخدمة عدّت 700 ميجا من الجيجا المتاحة.');
  if (isPlaceholderPassword()) warnings.push('باسورد الأدمن لسه الباسورد المؤقت — غيّره من داخل الموقع.');
  out.admin = {
    counts: {
      kitchens: db.prepare('SELECT COUNT(*) c FROM fighters').get().c,
      partners: db.prepare("SELECT COUNT(*) c FROM leaders WHERE status = 'approved'").get().c,
      shipments: db.prepare('SELECT COUNT(*) c FROM donations').get().c,
      pending: db.prepare("SELECT COUNT(*) c FROM donations WHERE status = 'Pending Pickup'").get().c
    },
    backups,
    dataBytes: bytes,
    warnings
  };
  return out;
}

function isPlaceholderPassword() {
  const l = db.prepare('SELECT password_hash FROM leaders WHERE is_master = 1').get();
  if (!l || !l.password_hash) return true;
  return verifyPassword(PLACEHOLDER_PASS, l.password_hash);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const t0 = Date.now();
  for (const [k, v] of Object.entries(securityHeaders(req))) res.setHeader(k, v);
  res.on('finish', () => {
    if (CFG.logLevel === 'silent' || url.pathname.startsWith('/vendor/') || url.pathname.startsWith('/fonts/')) return;
    if (CFG.logLevel === 'debug' || res.statusCode >= 400 || url.pathname.startsWith('/api/')) {
      console.log(`${new Date().toISOString()} ${req.method} ${url.pathname} ${res.statusCode} ${Date.now() - t0}ms`);
    }
  });
  try {
    if (url.pathname === '/api/health') return json(res, 200, healthPayload());
    if (url.pathname === '/api/status') return json(res, 200, statusPayload(getSession(req)));
    if (overRateLimit(req)) {
      res.setHeader('Retry-After', '60');
      return json(res, 429, { error: 'Too many requests. Slow down and try again in a minute.' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD' && url.pathname.startsWith('/api/') && !sameOrigin(req)) {
      return json(res, 403, { error: 'Cross-site request blocked.' });
    }
    if (url.pathname === '/terms' || url.pathname === '/privacy') {
      const html = legalPageHtml(url.pathname.slice(1));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    }
    if (url.pathname === '/impact') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(publicImpactHtml());
    }
    if (url.pathname === '/owner' || url.pathname === '/owner/') {
      const s2 = getSession(req);
      if (!s2 || !ownerOf(s2)) {
        res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end('<!DOCTYPE html><meta charset="utf-8"><title>SufraGreen</title>' +
          '<body style="font-family:system-ui;padding:40px;color:#1c1917;direction:rtl"><h1 style="font-size:20px">الصفحة دي لصاحب المنصة</h1>' +
          '<p style="font-size:13px;color:#78716c">ادخل بحساب صاحب المنصة الأول، وبعدين افتح الصفحة دي تاني.</p>' +
          '<a href="/" style="font-size:13px;color:#064e3b">رجوع لسفرة خضراء</a></body>');
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(ownerPageHtml(s2));
    }
    if (url.pathname === '/admin/analytics') {
      const s = getSession(req);
      if (!s || s.role !== 'admin') {
        res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end('<!DOCTYPE html><meta charset="utf-8"><title>SufraGreen</title>' +
          '<body style="font-family:system-ui;padding:40px;color:#1c1917"><h1 style="font-size:20px">Admins only</h1>' +
          '<p style="font-size:13px;color:#78716c">Sign in as a Master Admin in the app, then open this page again.</p>' +
          '<a href="/" style="font-size:13px;color:#064e3b">Back to SufraGreen</a></body>');
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(adminAnalyticsHtml());
    }
    if (url.pathname === '/status' || url.pathname === '/status/') return serveStatic(req, res, { pathname: '/status.html' });
    if (url.pathname.startsWith('/api/')) {
      // أي خطأ مش متوقع لازم يرجّع 500 فورًا، مش يسيب الطلب معلّق
      try {
        return await api(req, res, url);
      } catch (e) {
        console.error('[api]', req.method, url.pathname, e && e.stack ? e.stack.split('\n')[0] : e);
        if (!res.headersSent) return json(res, e && e.status ? e.status : 500, { error: (e && e.message) || 'Something went wrong on our side.' });
        try { res.end(); } catch (e2) { /* خلاص */ }
        return;
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'That action is not available here. Reload the page and try again.' });
    return serveStatic(req, res, url);
  } catch (err) {
    const status = err && err.status ? err.status : 500;
    if (status >= 500) console.error('[api]', req.method, url.pathname, err);
    if (!res.headersSent) {
      // التفاصيل بتروح للسيرفر لوج بس؛ اللي على الشاشة بيشوف رسالة مفهومة
      const msg = status >= 500
        ? 'Something went wrong on our side. Try again in a moment.'
        : ((err && err.message) || 'That did not work. Try again.');
      json(res, status, { error: msg });
    }
  }
});

ensureMasterAdmin();
const inserted = seedIfEmpty();
const pwState = syncAdminPassword();
sweepSessions();
setInterval(sweepSessions, 36e5).unref();
startAutoBackups();
startHealthWatch();

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n  ${signal} received — closing server…`);
  server.close(() => {
    try { db.close(); } catch (e) {}
    console.log('  Closed. Bye.');
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 8000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
process.on('uncaughtException', (e) => {
  console.error('[uncaughtException]', e);
  shutdown('uncaughtException');
});

// بعض الاستضافات (زي alwaysdata) بتحدد عنوان الاستماع في IP أو HOST. لو مش موجودين، نفس السلوك القديم.
const LISTEN_HOST = process.env.SG_HOST || process.env.IP || process.env.HOST || undefined;
const _listenArgs = LISTEN_HOST ? [PORT, LISTEN_HOST] : [PORT];
server.listen(..._listenArgs, () => {
  const line = '─'.repeat(46);
  console.log(`\n  🌿 SufraGreen — server running`);
  console.log(`  ${line}`);
  console.log(`  Open:      http://localhost:${PORT}`);
  console.log(`  Database:  ${require('./db').DB_FILE}`);
  console.log(`  Admin:     ${MASTER_EMAIL}`);
  if (pwState && pwState.usingPlaceholder) {
    console.log(`  Password:  CHANGE_ME  ← set SG_ADMIN_PASSWORD before the first run!`);
  } else {
    console.log(`  Password:  from SG_ADMIN_PASSWORD`);
  }
  console.log(`  Admin code: ${MASTER_CODE}`);
  console.log(`  ${line}\n`);
  if (inserted) console.log('  Demo data loaded (SG_SEED_DEMO=1).\n');
  else console.log('  Empty system: no demo kitchens or partners. `npm run seed` if you want demo data.\n');
});
