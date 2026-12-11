'use strict';
// قاعدة البيانات: SQLite مدمجة في Node — ملف واحد في data/
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.SG_DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'sufragreen.db');
fs.mkdirSync(DATA_DIR, { recursive: true });

// حماية من الكارثة الصامتة: لو ملف قاعدة البيانات اختفى وفيه نسخ احتياطية قديمة،
// السيرفر ما بيفتحش نظام فاضي ويقول إن كل حاجة تمام — بيسجّل علامة واضحة،
// والموقع بيوري تنبيه أحمر لصاحب المنصة.
const MARK_FILE = path.join(DATA_DIR, '.db-recreated');
function backupsPresent() {
  try {
    const dir = path.join(DATA_DIR, 'backups');
    return fs.existsSync(dir) && fs.readdirSync(dir).length > 0;
  } catch { return false; }
}
const dbExisted = fs.existsSync(DB_FILE);

let db;
try {
  db = new DatabaseSync(DB_FILE);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
} catch (e) {
  console.error('\n  قاعدة البيانات مش مقروءة: ' + DB_FILE);
  console.error('  ' + (e && e.message ? e.message : e));
  console.error('\n  الملف تالف أو مش ملف قاعدة بيانات. الحل:');
  console.error('    1) شوف النسخ الاحتياطية:  npm run backup -- --list');
  console.error('    2) رجّع أحدث نسخة:        npm run restore ./backups/<اسم النسخة>');
  console.error('\n  مفيش حاجة اتمسحت — السيرفر وقف قبل أي كتابة.\n');
  process.exit(1);
}

if (!dbExisted && backupsPresent()) {
  try {
    fs.writeFileSync(MARK_FILE, new Date().toISOString() + '\n');
    console.error('\n  تنبيه: ملف قاعدة البيانات كان مش موجود، والنظام فتح قاعدة جديدة فاضية.');
    console.error('  فيه نسخ احتياطية في data/backups — راجعها قبل ما تكمل شغل.\n');
  } catch { /* مش مشكلة لو العلامة مش اتكتبت */ }
}

function databaseRecreated() {
  try { return fs.existsSync(MARK_FILE); } catch { return false; }
}

function clearRecreatedMark() {
  try { fs.unlinkSync(MARK_FILE); return true; } catch { return false; }
}

db.exec(`
CREATE TABLE IF NOT EXISTS fighters (
  id            TEXT PRIMARY KEY,
  code          TEXT NOT NULL UNIQUE,
  category      TEXT NOT NULL,
  name          TEXT NOT NULL,
  neighborhood  TEXT,
  address       TEXT,
  map_url       TEXT,
  total_kg      REAL NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS leaders (
  id            TEXT PRIMARY KEY,
  code          TEXT UNIQUE,
  name          TEXT NOT NULL,
  org           TEXT,
  specialty     TEXT NOT NULL CHECK (specialty IN ('charity','compost','both')),
  neighborhood  TEXT,
  phone         TEXT,
  is_master     INTEGER NOT NULL DEFAULT 0,
  is_admin      INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved','rejected','suspended')),
  email         TEXT,
  password_hash TEXT,
  approved_at   TEXT,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS leader_requests (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  org           TEXT NOT NULL,
  specialty     TEXT NOT NULL CHECK (specialty IN ('charity','compost','both')),
  neighborhood  TEXT,
  phone         TEXT,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS donations (
  id             TEXT PRIMARY KEY,
  fighter_id     TEXT NOT NULL REFERENCES fighters(id),
  leader_id      TEXT NOT NULL REFERENCES leaders(id),
  stream         TEXT NOT NULL CHECK (stream IN ('fresh','spoiled')),
  items_desc     TEXT NOT NULL,
  weight_kg      REAL NOT NULL CHECK (weight_kg > 0),
  pickup_location TEXT,
  map_url        TEXT,
  notes          TEXT,
  pin            TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'Pending Pickup'
                 CHECK (status IN ('Pending Pickup','Accepted','Completed','Declined','Expired')),
  safety_ok      INTEGER NOT NULL DEFAULT 0,
  eta            TEXT,
  accepted_at    TEXT,
  decline_reason TEXT,
  use_by         TEXT,
  allergens      TEXT,
  dietary        TEXT,
  created_at     TEXT NOT NULL,
  completed_at   TEXT,
  proof_path     TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token        TEXT PRIMARY KEY,
  role         TEXT NOT NULL CHECK (role IN ('fighter','leader','admin')),
  ref_id       TEXT,
  created_at   TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  last_seen_at TEXT
);

CREATE TABLE IF NOT EXISTS schedules (
  id           TEXT PRIMARY KEY,
  fighter_id   TEXT NOT NULL REFERENCES fighters(id),
  leader_id    TEXT NOT NULL REFERENCES leaders(id),
  stream       TEXT NOT NULL CHECK (stream IN ('fresh','spoiled')),
  items_desc   TEXT NOT NULL,
  weight_kg    REAL NOT NULL CHECK (weight_kg > 0),
  at_hour      INTEGER NOT NULL CHECK (at_hour BETWEEN 0 AND 23),
  days         TEXT NOT NULL DEFAULT 'daily' CHECK (days IN ('daily','weekdays','weekends')),
  active       INTEGER NOT NULL DEFAULT 1,
  last_run     TEXT,
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  audience    TEXT NOT NULL CHECK (audience IN ('fighter','leader','admin')),
  ref_id      TEXT,
  kind        TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT,
  donation_id TEXT,
  read_at     TEXT,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notif_audience ON notifications(audience, ref_id, created_at DESC);

CREATE TABLE IF NOT EXISTS auth_attempts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ip         TEXT NOT NULL,
  kind       TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attempts_ip ON auth_attempts(ip, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  actor      TEXT,
  action     TEXT NOT NULL,
  entity     TEXT,
  entity_id  TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_donations_created ON donations(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_leader ON donations(leader_id);
CREATE INDEX IF NOT EXISTS idx_donations_fighter ON donations(fighter_id);
CREATE INDEX IF NOT EXISTS idx_donations_use_by ON donations(use_by);
CREATE INDEX IF NOT EXISTS idx_donations_fighter_created ON donations(fighter_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_leader_created  ON donations(leader_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_status_created  ON donations(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_status_use_by   ON donations(status, use_by);

CREATE TABLE IF NOT EXISTS shipment_messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  donation_id TEXT NOT NULL REFERENCES donations(id),
  author_role TEXT NOT NULL CHECK (author_role IN ('fighter','leader','admin')),
  author_id   TEXT NOT NULL,
  author_name TEXT NOT NULL,
  body        TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_donation ON shipment_messages(donation_id, id);

-- نقاط المكافآت: المطبخ بيكسب نقاط لما الشريك يأكّد الاستلام، ويصرفها على مكافآت
CREATE TABLE IF NOT EXISTS points_config (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  fresh_rate  INTEGER NOT NULL DEFAULT 20,
  scraps_rate INTEGER NOT NULL DEFAULT 5,
  updated_at  TEXT
);
CREATE TABLE IF NOT EXISTS points_ledger (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  fighter_id  TEXT NOT NULL,
  donation_id TEXT,
  delta       INTEGER NOT NULL,
  reason      TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_points_fighter ON points_ledger(fighter_id, id);
CREATE TABLE IF NOT EXISTS rewards (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  brand      TEXT NOT NULL,
  item       TEXT NOT NULL,
  cost       INTEGER NOT NULL CHECK (cost > 0),
  is_demo    INTEGER NOT NULL DEFAULT 1,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS vouchers (
  id         TEXT PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  reward_id  INTEGER NOT NULL,
  fighter_id TEXT NOT NULL,
  cost       INTEGER NOT NULL,
  issued_at  TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','void'))
);
CREATE INDEX IF NOT EXISTS idx_vouchers_fighter ON vouchers(fighter_id, id);

-- طلبات استرجاع الكود: مطبخ أو جمعية ضيّع كوده، الطلب بيوصل لصاحب المنصة
CREATE TABLE IF NOT EXISTS code_requests (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL CHECK (kind IN ('fighter','leader')),
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL,
  note       TEXT,
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  created_at TEXT NOT NULL,
  done_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_code_requests_status ON code_requests(status, id);

-- إشعارات الويب: مفاتيح VAPID بتتولد مرة واحدة، والأجهزة المشتركة بتتسجل هنا
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('fighter','leader','owner')),
  owner_id   TEXT NOT NULL,
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT,
  auth       TEXT,
  created_at TEXT NOT NULL,
  last_ok_at TEXT,
  failures   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_push_owner ON push_subscriptions(owner_kind, owner_id);
CREATE TABLE IF NOT EXISTS push_outbox (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_kind TEXT NOT NULL,
  owner_id   TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT,
  link       TEXT,
  created_at TEXT NOT NULL,
  seen_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_outbox_owner ON push_outbox(owner_kind, owner_id, id);
`);

// ترقية قاعدة بيانات قديمة: الشحنات بقت ليها دورة حياة (قبول/رفض) وإقرار سلامة غذائية
(function migrate() {
  const cols = db.prepare('PRAGMA table_info(donations)').all().map((c) => c.name);
  if (!cols.includes('eta')) {
    db.exec(`
      CREATE TABLE donations_v2 (
        id             TEXT PRIMARY KEY,
        fighter_id     TEXT NOT NULL REFERENCES fighters(id),
        leader_id      TEXT NOT NULL REFERENCES leaders(id),
        stream         TEXT NOT NULL CHECK (stream IN ('fresh','spoiled')),
        items_desc     TEXT NOT NULL,
        weight_kg      REAL NOT NULL CHECK (weight_kg > 0),
        pickup_location TEXT,
        map_url        TEXT,
        notes          TEXT,
        pin            TEXT NOT NULL,
        status         TEXT NOT NULL DEFAULT 'Pending Pickup'
                       CHECK (status IN ('Pending Pickup','Accepted','Completed','Declined')),
        safety_ok      INTEGER NOT NULL DEFAULT 0,
        eta            TEXT,
        accepted_at    TEXT,
        decline_reason TEXT,
        created_at     TEXT NOT NULL,
        completed_at   TEXT
      );
      INSERT INTO donations_v2 (id, fighter_id, leader_id, stream, items_desc, weight_kg, pickup_location, map_url, notes, pin, status, created_at, completed_at)
        SELECT id, fighter_id, leader_id, stream, items_desc, weight_kg, pickup_location, map_url, notes, pin, status, created_at, completed_at FROM donations;
      DROP TABLE donations;
      ALTER TABLE donations_v2 RENAME TO donations;
      CREATE INDEX IF NOT EXISTS idx_donations_created ON donations(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_donations_leader ON donations(leader_id);
      CREATE INDEX IF NOT EXISTS idx_donations_fighter ON donations(fighter_id);
      CREATE INDEX IF NOT EXISTS idx_donations_fighter_created ON donations(fighter_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_donations_leader_created  ON donations(leader_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_donations_status_created  ON donations(status, created_at DESC);
    `);
  }
  const dcols = db.prepare('PRAGMA table_info(donations)').all().map((c) => c.name);
  if (!dcols.includes('proof_path')) {
    db.exec('ALTER TABLE donations ADD COLUMN proof_path TEXT;');
  }
  const lcols = db.prepare('PRAGMA table_info(leaders)').all().map((c) => c.name);
  if (!lcols.includes('is_admin')) {
    db.exec("ALTER TABLE leaders ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;");
    db.exec("UPDATE leaders SET is_admin = 1 WHERE is_master = 1;");
  }
  // الأدوار بقت أنواع: المستلم يا جمعية خيرية يا جامع، والمطبخ يا مطبخ يا مخبز يا فندق.
  // عمود kind جديد، والقديم (specialty/category) بيفضل زي ما هو عشان مفيش حاجة تتكسر.
  const lcolsKind = db.prepare('PRAGMA table_info(leaders)').all().map((c) => c.name);
  if (!lcolsKind.includes('kind')) {
    db.exec('ALTER TABLE leaders ADD COLUMN kind TEXT;');
    db.exec("UPDATE leaders SET kind = CASE WHEN specialty = 'compost' THEN 'collector' ELSE 'charity' END WHERE kind IS NULL OR kind = '';");
  }
  // حالة المطبخ: مطبخ بيسجّل بنفسه بيبدأ 'pending' لحد ما صاحب المنصة يوافق،
  // والمطابخ اللي موجودة أصلاً 'approved' (مفيش حد بيتقفل عليه الباب بالترقية).
  // إيميل اختياري للمطبخ وللجمعية — قناة تانية للتنبيهات بعدين
  const fcolsEmail = db.prepare('PRAGMA table_info(fighters)').all().map((c) => c.name);
  if (!fcolsEmail.includes('email')) {
    db.exec('ALTER TABLE fighters ADD COLUMN email TEXT;');
  }
  const rcolsEmail = db.prepare('PRAGMA table_info(leader_requests)').all().map((c) => c.name);
  if (!rcolsEmail.includes('email')) {
    db.exec('ALTER TABLE leader_requests ADD COLUMN email TEXT;');
  }
  const fcolsStatus = db.prepare('PRAGMA table_info(fighters)').all().map((c) => c.name);
  if (!fcolsStatus.includes('status')) {
    db.exec("ALTER TABLE fighters ADD COLUMN status TEXT NOT NULL DEFAULT 'approved';");
  }
  const fcolsKind = db.prepare('PRAGMA table_info(fighters)').all().map((c) => c.name);
  if (!fcolsKind.includes('kind')) {
    db.exec('ALTER TABLE fighters ADD COLUMN kind TEXT;');
    db.exec("UPDATE fighters SET kind = CASE WHEN category IN ('bakery','hotel') THEN category ELSE 'kitchen' END WHERE kind IS NULL OR kind = '';");
  }
  // صلاحية الأكل: وقت "يُستهلك قبل" + مسببات الحساسية + التصنيف الغذائي + حالة منتهي
  const dcols3 = db.prepare('PRAGMA table_info(donations)').all().map((c) => c.name);
  if (!dcols3.includes('use_by')) {
    db.exec(`
      CREATE TABLE donations_v3 (
        id             TEXT PRIMARY KEY,
        fighter_id     TEXT NOT NULL REFERENCES fighters(id),
        leader_id      TEXT NOT NULL REFERENCES leaders(id),
        stream         TEXT NOT NULL CHECK (stream IN ('fresh','spoiled')),
        items_desc     TEXT NOT NULL,
        weight_kg      REAL NOT NULL CHECK (weight_kg > 0),
        pickup_location TEXT,
        map_url        TEXT,
        notes          TEXT,
        pin            TEXT NOT NULL,
        status         TEXT NOT NULL DEFAULT 'Pending Pickup'
                       CHECK (status IN ('Pending Pickup','Accepted','Completed','Declined','Expired')),
        safety_ok      INTEGER NOT NULL DEFAULT 0,
        eta            TEXT,
        accepted_at    TEXT,
        decline_reason TEXT,
        use_by         TEXT,
        allergens      TEXT,
        dietary        TEXT,
        created_at     TEXT NOT NULL,
        completed_at   TEXT,
        proof_path     TEXT
      );
      INSERT INTO donations_v3 (id, fighter_id, leader_id, stream, items_desc, weight_kg, pickup_location, map_url, notes, pin, status, safety_ok, eta, accepted_at, decline_reason, created_at, completed_at, proof_path)
        SELECT id, fighter_id, leader_id, stream, items_desc, weight_kg, pickup_location, map_url, notes, pin, status, safety_ok, eta, accepted_at, decline_reason, created_at, completed_at, proof_path FROM donations;
      DROP TABLE donations;
      ALTER TABLE donations_v3 RENAME TO donations;
      CREATE INDEX IF NOT EXISTS idx_donations_created ON donations(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_donations_leader ON donations(leader_id);
      CREATE INDEX IF NOT EXISTS idx_donations_fighter ON donations(fighter_id);
      CREATE INDEX IF NOT EXISTS idx_donations_use_by ON donations(use_by);
CREATE INDEX IF NOT EXISTS idx_donations_fighter_created ON donations(fighter_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_leader_created  ON donations(leader_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_status_created  ON donations(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_status_use_by   ON donations(status, use_by);
    `);
  }
  // الحالة 'Cancelled': صاحب المنصة لازم يقدر يلغي شحنة واقفة (مثلاً مطبخ اختفى).
  // SQLite مش بيعرف يعدّل CHECK، فبنعيد بناء الجدول زي الترقيات اللي فوق.
  const dsql = (db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='donations'").get() || {}).sql || '';
  if (!/Cancelled/.test(dsql)) {
    // الجدول ده أب لرسايل الشحنة، فبنطفي الفحص وقت إعادة البناء ونرجّعه بعده
    db.exec('PRAGMA foreign_keys = OFF');
    try {
    db.exec(`
      CREATE TABLE donations_v4 (
        id             TEXT PRIMARY KEY,
        fighter_id     TEXT NOT NULL REFERENCES fighters(id),
        leader_id      TEXT NOT NULL REFERENCES leaders(id),
        stream         TEXT NOT NULL CHECK (stream IN ('fresh','spoiled')),
        items_desc     TEXT NOT NULL,
        weight_kg      REAL NOT NULL CHECK (weight_kg > 0),
        pickup_location TEXT,
        map_url        TEXT,
        notes          TEXT,
        pin            TEXT NOT NULL,
        status         TEXT NOT NULL DEFAULT 'Pending Pickup'
                       CHECK (status IN ('Pending Pickup','Accepted','Completed','Declined','Expired','Cancelled')),
        safety_ok      INTEGER NOT NULL DEFAULT 0,
        eta            TEXT,
        accepted_at    TEXT,
        decline_reason TEXT,
        use_by         TEXT,
        allergens      TEXT,
        dietary        TEXT,
        created_at     TEXT NOT NULL,
        completed_at   TEXT,
        proof_path     TEXT
      );
      INSERT INTO donations_v4 (id, fighter_id, leader_id, stream, items_desc, weight_kg, pickup_location, map_url, notes, pin, status, safety_ok, eta, accepted_at, decline_reason, use_by, allergens, dietary, created_at, completed_at, proof_path)
        SELECT id, fighter_id, leader_id, stream, items_desc, weight_kg, pickup_location, map_url, notes, pin, status, safety_ok, eta, accepted_at, decline_reason, use_by, allergens, dietary, created_at, completed_at, proof_path FROM donations;
      DROP TABLE donations;
      ALTER TABLE donations_v4 RENAME TO donations;
      CREATE INDEX IF NOT EXISTS idx_donations_created ON donations(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_donations_leader ON donations(leader_id);
      CREATE INDEX IF NOT EXISTS idx_donations_fighter ON donations(fighter_id);
      CREATE INDEX IF NOT EXISTS idx_donations_use_by ON donations(use_by);
      CREATE INDEX IF NOT EXISTS idx_donations_fighter_created ON donations(fighter_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_donations_leader_created  ON donations(leader_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_donations_status_created  ON donations(status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_donations_status_use_by   ON donations(status, use_by);
    `);
    } finally {
      db.exec('PRAGMA foreign_keys = ON');
    }
    const fk = db.prepare('PRAGMA foreign_key_check').all();
    if (fk.length) console.error('[migrate] foreign key problems after donations rebuild: ' + JSON.stringify(fk.slice(0, 3)));
  }
  // سعة الشريك اليومية: قد إيه بيقدر يستقبل في اليوم (0 = مفتوح)
  // جلسات: آخر ظهور (لقفل الجلسة الخاملة) — التوكن بيتخزن كـ hash
  const scols = db.prepare('PRAGMA table_info(sessions)').all().map((c) => c.name);
  if (!scols.includes('last_seen_at')) {
    db.exec('ALTER TABLE sessions ADD COLUMN last_seen_at TEXT;');
    // الجلسات القديمة كانت بتخزن التوكن نفسه — بنلغيها كلها عند الترقية
    db.exec('DELETE FROM sessions;');
  }

  const lcols2 = db.prepare('PRAGMA table_info(leaders)').all().map((c) => c.name);
  if (!lcols2.includes('capacity_kg_day')) {
    db.exec('ALTER TABLE leaders ADD COLUMN capacity_kg_day REAL NOT NULL DEFAULT 0;');
    db.exec('ALTER TABLE leaders ADD COLUMN capacity_note TEXT;');
  }
})();

function audit(actor, action, entity, entityId) {
  db.prepare('INSERT INTO audit_log (actor, action, entity, entity_id, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(actor || null, action, entity || null, entityId || null, new Date().toISOString());
}

// أكواد متتالية بالشكل اللي التصميم بيستخدمه: F-101, L-001, REQ-501, DON-901
// الرقم الجديد بيتحسب جوه قاعدة البيانات — السحب القديم كان بيقرأ كل الأكواد
// في الذاكرة (٣٠ ألف صف = ٣٠ مللي في كل شحنة جديدة)
function nextId(table, prefix, start, pad = 0) {
  const row = db.prepare(`SELECT COALESCE(MAX(CAST(substr(id, ?) AS INTEGER)), ?) AS m
                          FROM ${table} WHERE id LIKE ?`)
    .get(prefix.length + 1, start - 1, prefix + '%');
  return `${prefix}${String(row.m + 1).padStart(pad, '0')}`;
}

// كل الكتابات المرتبطة بعملية واحدة في معاملة واحدة: أسرع بكتير (commit واحد)
// وأمان أكتر (لو حاجة فشلت، مفيش نص عملية متسابة في الداتابيز)
let txDepth = 0;
function tx(fn) {
  if (txDepth > 0) return fn();
  db.exec('BEGIN IMMEDIATE');
  txDepth++;
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    throw e;
  } finally {
    txDepth--;
  }
}

function uniqueCode() {
  for (let i = 0; i < 500; i++) {
    const code = String(10000 + Math.floor(Math.random() * 90000));
    const a = db.prepare('SELECT 1 FROM fighters WHERE code = ?').get(code);
    const b = db.prepare('SELECT 1 FROM leaders WHERE code = ?').get(code);
    if (!a && !b) return code;
  }
  throw new Error('تعذّر توليد كود فريد');
}

const push = require('./push');

function setting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row && row.value != null ? row.value : fallback;
}
function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .run(key, String(value), new Date().toISOString());
}
// مفاتيح VAPID بتتولد مرة واحدة وبتفضل ثابتة بعد كده
function vapidKeys() {
  let pub = setting('vapid_public', null);
  let priv = setting('vapid_private', null);
  if (!pub || !priv) {
    const k = push.generateVapidKeys();
    setSetting('vapid_public', k.publicKey);
    setSetting('vapid_private', k.privateKey);
    pub = k.publicKey; priv = k.privateKey;
  }
  return { publicKey: pub, privateKey: priv };
}

// نصوص الإشعارات كانت إنجليزي — دي ترجمتها للعربي قبل ما تتبعت للموبايل
const NOTIFY_AR = [
  [/^New pickup request from (.+)$/, 'طلب استلام جديد من $1'],
  [/^Pickup accepted by (.+)$/, '$1 قبل الاستلام'],
  [/^Pickup declined by (.+)$/, '$1 رفض الاستلام'],
  [/^Pickup completed · ([\d.]+) kg rescued$/, 'تم الاستلام · $1 كجم اتوفّرت'],
  [/^Pickup cancelled by the operator$/, 'صاحب المنصة لغى الطلب'],
  [/^Your kitchen is approved$/, 'مطبخك اتوافق عليه'],
  [/^You can post your first pickup now\. Post it from the app and a partner will answer\.$/, 'تقدر تبعت أول طلب استلام دلوقتي من التطبيق، وأول شريك يرد هيستلم.'],
  [/^All other sessions were signed out\.$/, 'كل الأجهزة التانية اتقفلت.'],
  [/^Handover confirmed$/, 'تم تأكيد التسليم'],
  [/^Offer expired · (.+)$/, 'العرض انتهت مدته · $1'],
  [/^Standing pickup from (.+)$/, 'استلام ثابت من $1'],
  [/^New kitchen registered · (.+)$/, 'مطبخ جديد سجّل · $1'],
  [/^New partner application · (.+)$/, 'طلب انضمام جديد · $1'],
  [/^Message from (.+)$/, 'رسالة من $1'],
  [/^Your partner access was suspended$/, 'حسابك كشريك اتوقف'],
  [/^Your partner access was restored$/, 'حسابك كشريك رجع شغال'],
  [/^Admin password changed$/, 'كلمة سر الأدمن اتغيرت'],
  [/^Password reset$/, 'كلمة السر اتصفّرت'],
  // أجزاء جوه نص الإشعار: الوزن والنوع ومعاد الاستلام
  [/· window (.+)$/, '· معاد الاستلام $1'],
  [/(\d+(?:\.\d+)?) kg · Fresh surplus · use by (.+)$/, '$1 كجم · فائض طازج · يُستهلك قبل $2'],
  [/(\d+(?:\.\d+)?) kg · Organic scraps · use by (.+)$/, '$1 كجم · بواقي · يُستهلك قبل $2'],
  [/^(.+) was collected by (.+)\.$/, '$1 اتجمعت بواسطة $2.'],
  [/^(.+) from (.+) is now counted in your impact\.$/, '$1 من $2 اتحسبت في أثرك.']
];
function arNotify(text) {
  const t = String(text || '');
  for (const [re, ar] of NOTIFY_AR) if (re.test(t)) return t.replace(re, ar);
  return t;
}

// بيسجّل الإشعار في صندوق الجهة، وبيبعت Web Push لكل أجهزتها المشتركة
function pushNotify(kind, refId, title, body, link) {
  if (!kind || refId == null) return;
  try {
    db.prepare('INSERT INTO push_outbox (owner_kind, owner_id, title, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(kind, String(refId), arNotify(title), body ? arNotify(body) : null, link || null, new Date().toISOString());
  } catch (e) { return; }
  let subs = [];
  try { subs = db.prepare('SELECT * FROM push_subscriptions WHERE owner_kind = ? AND owner_id = ?').all(kind, String(refId)); } catch (e) { return; }
  if (!subs.length) return;
  let keys;
  try { keys = vapidKeys(); } catch (e) { return; }
  for (const sub of subs) {
    push.sendPush({ endpoint: sub.endpoint }, keys, { ttl: 3600 })
      .then((r) => {
        if (r.ok) db.prepare('UPDATE push_subscriptions SET last_ok_at = ?, failures = 0 WHERE id = ?').run(new Date().toISOString(), sub.id);
        else if (r.status === 404 || r.status === 410) db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(sub.id);
        else db.prepare('UPDATE push_subscriptions SET failures = failures + 1 WHERE id = ?').run(sub.id);
      })
      .catch(() => { try { db.prepare('UPDATE push_subscriptions SET failures = failures + 1 WHERE id = ?').run(sub.id); } catch (e) {} });
  }
}

function notify(audience, refId, kind, title, body, donationId) {
  db.prepare(`INSERT INTO notifications (audience, ref_id, kind, title, body, donation_id, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(audience, refId || null, kind, title, body || null, donationId || null, new Date().toISOString());
  // نفس الإشعار بيطلع على الموبايل كمان لو الجهاز مفعّل الإشعارات
  try {
    if (audience === 'fighter' || audience === 'leader') pushNotify(audience, refId, title, body, null);
    else if (audience === 'admin') pushNotify('owner', 'owner', title, body, null);
  } catch (e) { /* الإشعار الداخلي أهم — منكسرش العملية عشانه */ }
}

// إعدادات النقاط: صف واحد بس. والأمثلة الخمسة اللي بيشوفها صاحب المنصة ويعدّلها.
(function seedPoints() {
  db.prepare('INSERT OR IGNORE INTO points_config (id, fresh_rate, scraps_rate, updated_at) VALUES (1, 20, 5, ?)')
    .run(new Date().toISOString());
  const n = db.prepare('SELECT COUNT(*) c FROM rewards').get().c;
  if (n) return;
  const now = new Date().toISOString();
  const demo = [
    ['Carrefour', 'قسيمة 50 جنيه على مشترياتك', 500],
    ['Carrefour', 'كيس مشتريات أساسي', 900],
    ['KidZania', 'تذكرة دخول لطفل', 1200],
    ['KidZania', 'تذكرة عائلية (4 أفراد)', 4000],
    ['Talabat', 'خصم على أول أوردر', 400],
    ['Metro Market', 'قسيمة 100 جنيه', 1000],
    ['City Stars Cinema', 'تذكرتان سينما', 1500]
  ];
  const ins = db.prepare('INSERT INTO rewards (brand, item, cost, is_demo, active, created_at) VALUES (?, ?, ?, 1, 1, ?)');
  for (const [brand, item, cost] of demo) ins.run(brand, item, cost, now);
})();

const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

module.exports = { db, DB_FILE, DATA_DIR, UPLOAD_DIR, audit, notify, nextId, uniqueCode, tx, databaseRecreated, clearRecreatedMark, setting, setSetting, vapidKeys, pushNotify };
