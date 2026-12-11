'use strict';
// بيانات البداية — نفس بيانات التصميم الأصلي + تاريخ شحنات عشان الأثر يبان حقيقي
const crypto = require('node:crypto');
const { db, audit } = require('./db');

// كلمة سر الأدمن بتتقرأ من متغير بيئة — مفيش كلمة سر حقيقية في الكود
const MASTER_EMAIL = process.env.SG_ADMIN_EMAIL || 'momenahmedkassem@gmail.com';
const MASTER_CODE = String(process.env.SG_ADMIN_CODE || '11111');
const MASTER_PASS = process.env.SG_ADMIN_PASSWORD || 'CHANGE_ME';
const PLACEHOLDER_PASS = 'CHANGE_ME';
const DAY = 864e5;

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function displayDate(iso) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const yest = new Date(now.getTime() - DAY).toDateString() === d.toDateString();
  let h = d.getHours();
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  const time = `${String(h).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${ap}`;
  if (sameDay) return `Today • ${time}`;
  if (yest) return `Yesterday • ${time}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} • ${time}`;
}

// مطابخ تجارية فقط: مطاعم وفنادق ومخابز وكترينج
const FIGHTERS = [
  { id: 'F-101', code: '48291', category: 'bakery', name: 'El-Maadi Artisan Bakery', neighborhood: 'Maadi', address: '14 Road 231, Degla, Maadi', mapUrl: 'https://www.google.com/maps?q=29.9602,31.2569', totalKg: 145 },
  { id: 'F-102', code: '73915', category: 'hotel', name: 'Nile Banks Hotel Zamalek', neighborhood: 'Zamalek', address: '18 Brazil St, Zamalek, Cairo', mapUrl: 'https://www.google.com/maps?q=30.0609,31.2197', totalKg: 380 },
  { id: 'F-103', code: '91044', category: 'restaurant', name: 'Al-Tahrir Grill — Dokki', neighborhood: 'Dokki', address: '45 Tahrir St, Dokki, Giza', mapUrl: 'https://www.google.com/maps?q=30.0385,31.2118', totalKg: 210 },
  { id: 'F-104', code: '55218', category: 'catering', name: 'Korba Catering Co.', neighborhood: 'Heliopolis', address: '22 Baghdad St, Korba, Heliopolis', mapUrl: 'https://www.google.com/maps?q=30.0875,31.3242', totalKg: 96 },
  { id: 'F-105', code: '66342', category: 'hotel', name: 'New Cairo Grand Hotel', neighborhood: 'New Cairo', address: '90th St, Fifth Settlement, New Cairo', mapUrl: 'https://www.google.com/maps?q=30.0086,31.4913', totalKg: 265 },
  { id: 'F-106', code: '58701', category: 'bakery', name: 'Sheikh Zayed Bakery House', neighborhood: 'Sheikh Zayed', address: 'Beverly Hills Gate 3, Sheikh Zayed', mapUrl: 'https://www.google.com/maps?q=30.0150,30.9720', totalKg: 58 }
];

const LEADERS = [
  { id: 'L-001', code: '10001', name: 'Momen Ahmed Kassem', org: 'SufraGreen HQ', specialty: 'both', neighborhood: 'New Cairo', isMaster: 1, isAdmin: 1, email: MASTER_EMAIL, pass: MASTER_PASS },
  { id: 'L-002', code: '20455', name: 'Mahmoud Abdelrahman', org: 'Maadi Food Bank', specialty: 'charity', neighborhood: 'Maadi', isMaster: 0 },
  { id: 'L-003', code: '30912', name: 'Eng. Tarek El-Shenawy', org: 'Nile Green Compost', specialty: 'compost', neighborhood: 'New Cairo', isMaster: 0 }
];

const REQUESTS = [
  { id: 'REQ-501', name: 'Dr. Nourhan Ibrahim', org: 'Dokki Food Relief', specialty: 'charity', neighborhood: 'Dokki', phone: '01098765432' }
];

function seed({ reset = false } = {}) {
  if (reset) {
    db.exec('DELETE FROM shipment_messages; DELETE FROM sessions; DELETE FROM audit_log; DELETE FROM donations; DELETE FROM leader_requests; DELETE FROM leaders; DELETE FROM fighters;');
  }
  const now = Date.now();

  const insF = db.prepare(`INSERT INTO fighters (id, code, category, name, neighborhood, address, map_url, total_kg, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const f of FIGHTERS) {
    insF.run(f.id, f.code, f.category, f.name, f.neighborhood, f.address, f.mapUrl, f.totalKg, new Date(now - 200 * DAY).toISOString());
  }

  const insL = db.prepare(`INSERT INTO leaders (id, code, name, org, specialty, neighborhood, phone, is_master, is_admin, status, email, password_hash, approved_at, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?)`);
  for (const l of LEADERS) {
    insL.run(l.id, l.code, l.name, l.org, l.specialty, l.neighborhood, '01000000000', l.isMaster, l.isAdmin || 0,
      l.email || null, l.pass ? hashPassword(l.pass) : null, new Date(now - 300 * DAY).toISOString(), new Date(now - 300 * DAY).toISOString());
  }

  // سعة يومية لكل شريك (0 = مفتوح) — بتظهر للمطبخ قبل ما يبعت
  const setCap = db.prepare('UPDATE leaders SET capacity_kg_day = ?, capacity_note = ? WHERE id = ?');
  setCap.run(200, 'Cold storage 2 · van available 6–10 PM', 'L-002');
  setCap.run(600, 'Compost yard open daily 7 AM – 6 PM', 'L-003');

  const insR = db.prepare(`INSERT INTO leader_requests (id, name, org, specialty, neighborhood, phone, status, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`);
  for (const r of REQUESTS) insR.run(r.id, r.name, r.org, r.specialty, r.neighborhood, r.phone, new Date(now - 2 * 3600e3).toISOString());

  const insD = db.prepare(`INSERT INTO donations (id, fighter_id, leader_id, stream, items_desc, weight_kg, pickup_location, map_url, notes, pin, status, created_at, completed_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const H = 3600e3;
  const tag = (arr) => JSON.stringify(arr);
  const setShelf = db.prepare('UPDATE donations SET use_by = ?, allergens = ?, dietary = ? WHERE id = ?');

  // الشحنتان الظاهرتان في التصميم
  insD.run('DON-901', 'F-101', 'L-002', 'fresh', '35 fresh baladi loaves & croissant boxes', 14,
    '14 Road 231, Degla, Maadi', 'https://www.google.com/maps?q=29.9602,31.2569', 'Packed in clean kraft boxes', '4821',
    'Pending Pickup', new Date(now - 40 * 60e3).toISOString(), null);
  db.prepare('UPDATE donations SET safety_ok = 1 WHERE id = ?').run('DON-901');
  setShelf.run(new Date(now + 5 * H).toISOString(), tag(['gluten']), tag(['halal', 'vegetarian']), 'DON-901');
  insD.run('DON-902', 'F-103', 'L-003', 'spoiled', '45 kg spoiled fruits & vegetable peels', 45,
    '18 Brazil St, Zamalek, Cairo', 'https://www.google.com/maps?q=30.0609,31.2197', 'Separated in sealed green bins', '7394',
    'Completed', new Date(now - 26 * 3600e3).toISOString(), new Date(now - 24 * 3600e3).toISOString());
  setShelf.run(new Date(now - 25 * 3600e3).toISOString(), tag([]), tag(['vegan']), 'DON-902');

  // أمثلة على دورة الحياة: واحدة مقبولة بميعاد وواحدة مرفوضة
  insD.run('DON-903', 'F-102', 'L-002', 'fresh', '60 breakfast buffet trays', 60,
    '18 Brazil St, Zamalek, Cairo', 'https://www.google.com/maps?q=30.0609,31.2197', 'Cold room, ask for Chef Hany', '6302',
    'Accepted', new Date(now - 2 * 3600e3).toISOString(), null);
  db.prepare('UPDATE donations SET safety_ok = 1, eta = ?, accepted_at = ? WHERE id = ?')
    .run('Today 8–10 PM', new Date(now - 90 * 60e3).toISOString(), 'DON-903');
  setShelf.run(new Date(now + 9 * H).toISOString(), tag(['dairy', 'gluten', 'eggs']), tag(['halal']), 'DON-903');
  insD.run('DON-904', 'F-106', 'L-003', 'spoiled', 'Vegetable peels & spent coffee grounds', 38,
    'Beverly Hills Gate 3, Sheikh Zayed', 'https://www.google.com/maps?q=30.0150,30.9720', null, '7714',
    'Declined', new Date(now - 5 * 3600e3).toISOString(), null);
  db.prepare('UPDATE donations SET safety_ok = 1, decline_reason = ? WHERE id = ?')
    .run('Bin capacity full today — please retry tomorrow', 'DON-904');
  setShelf.run(new Date(now - 2 * 3600e3).toISOString(), tag([]), tag(['vegan']), 'DON-904');

  // شحنتان لسه محتاجين رد، واحدة منهم قرب ميعادها يخلص (عشان الزناد يبان)
  insD.run('DON-905', 'F-104', 'L-002', 'fresh', '40 sandwich platters from a corporate lunch', 22,
    '22 Baghdad St, Korba, Heliopolis', 'https://www.google.com/maps?q=30.0875,31.3242', 'Reception desk, ask for Mr. Sherif', '5520',
    'Pending Pickup', new Date(now - 15 * 60e3).toISOString(), null);
  db.prepare('UPDATE donations SET safety_ok = 1 WHERE id = ?').run('DON-905');
  setShelf.run(new Date(now + 90 * 60e3).toISOString(), tag(['gluten', 'dairy', 'sesame']), tag(['halal']), 'DON-905');
  insD.run('DON-906', 'F-105', 'L-002', 'fresh', '12 trays of rice, chicken & vegetables', 31,
    '90th St, Fifth Settlement, New Cairo', 'https://www.google.com/maps?q=30.0086,31.4913', 'Staff entrance, cold room 2', '8813',
    'Pending Pickup', new Date(now - 25 * 60e3).toISOString(), null);
  db.prepare('UPDATE donations SET safety_ok = 1 WHERE id = ?').run('DON-906');
  setShelf.run(new Date(now + 4 * H).toISOString(), tag(['nuts']), tag(['halal']), 'DON-906');

  // تاريخ شحنات مكتملة (عشان أرقام الأثر تبقى حقيقية مش أرقام ثابتة)
  const freshItems = [
    'Fresh surplus meals from today\'s buffet', 'Baladi bread & pastry boxes', 'Cooked rice, vegetables & chicken trays',
    'Fruit crates from the breakfast bar', 'Sandwiches & salads from the lunch rush', 'Dairy & bakery surplus'
  ];
  const spoiledItems = [
    'Vegetable peels & coffee grounds', 'Overripe fruit from the juice bar', 'Kitchen prep scraps in paper bags',
    'Eggshells & spent coffee grounds'
  ];
  const combos = [
    ['F-101', 'L-002', 'fresh'], ['F-102', 'L-002', 'fresh'], ['F-104', 'L-002', 'fresh'],
    ['F-103', 'L-003', 'spoiled'], ['F-105', 'L-003', 'spoiled'], ['F-106', 'L-002', 'fresh'],
    ['F-104', 'L-003', 'spoiled'], ['F-105', 'L-001', 'fresh'], ['F-103', 'L-001', 'fresh']
  ];
  let counter = 950;
  let freshKg = 0, spoiledKg = 0;
  for (let i = 0; i < 44; i++) {
    const [fid, lid, stream] = combos[i % combos.length];
    const fresh = stream === 'fresh';
    const kg = fresh ? 60 + ((i * 37) % 240) : 120 + ((i * 53) % 380);
    if (fresh) freshKg += kg; else spoiledKg += kg;
    const created = now - (3 + i * 6) * DAY - (i % 7) * 3600e3;
    const desc = fresh ? freshItems[i % freshItems.length] : spoiledItems[i % spoiledItems.length];
    counter += 1;
    insD.run(`DON-${counter}`, fid, lid, stream, desc, kg,
      FIGHTERS.find((f) => f.id === fid).address, FIGHTERS.find((f) => f.id === fid).mapUrl, null,
      String(1000 + ((i * 137) % 8999)), 'Completed', new Date(created).toISOString(), new Date(created + 3 * 3600e3).toISOString());
    db.prepare('UPDATE donations SET safety_ok = 1, accepted_at = ?, use_by = ?, allergens = ?, dietary = ? WHERE id = ?')
      .run(new Date(created + 40 * 60e3).toISOString(), new Date(created + (fresh ? 8 : 14) * 3600e3).toISOString(),
        tag(fresh ? [['gluten'], ['dairy'], ['eggs', 'gluten'], [], ['nuts'], ['dairy', 'gluten']][i % 6] : []),
        tag(fresh ? [['halal'], ['halal', 'vegetarian'], ['halal'], ['halal', 'vegetarian']][i % 4] : ['vegan']),
        `DON-${counter}`);
  }

  // رسائل جاهزة عشان الشات ميبقاش فاضي أول مرة
  const insM = db.prepare(`INSERT INTO shipment_messages (donation_id, author_role, author_id, author_name, body, created_at)
                           VALUES (?, ?, ?, ?, ?, ?)`);
  insM.run('DON-903', 'leader', 'L-002', 'Mahmoud Abdelrahman', 'Van is on the way, we will be at the cold room entrance around 8:15.', new Date(now - 50 * 60e3).toISOString());
  insM.run('DON-903', 'fighter', 'F-102', 'Nile Banks Hotel Zamalek', 'Perfect. Ask for Chef Hany at the loading dock, gate code 4412.', new Date(now - 40 * 60e3).toISOString());
  insM.run('DON-901', 'leader', 'L-002', 'Mahmoud Abdelrahman', 'Can we pick the bread up a bit earlier today? The shelter kitchen closes at 9.', new Date(now - 20 * 60e3).toISOString());

  audit('seed', 'database.seeded', 'system', null);
  return { fighters: FIGHTERS.length, leaders: LEADERS.length, donations: 4 + 44, freshKg, spoiledKg };
}

// النظام بيقوم فاضي: مفيش مطابخ ولا جمعيات ولا شحنات تجريبية.
// الداتا التجريبية بتتحط بس لما SG_SEED_DEMO=1 (أو npm run seed).
function seedIfEmpty() {
  if (process.env.SG_SEED_DEMO !== '1') return false;
  const n = db.prepare('SELECT COUNT(*) c FROM fighters').get().c;
  if (n > 0) return false;
  const r = seed();
  console.log(`   Demo data: ${r.fighters} kitchens, ${r.leaders} partners, ${r.donations} shipments.`);
  return true;
}

// حساب المالك (Master Admin) لازم يبقى موجود دايمًا، وبكوده وإيميله
function ensureMasterAdmin() {
  const now = new Date().toISOString();
  let l = db.prepare('SELECT * FROM leaders WHERE is_master = 1').get();
  if (!l) {
    const id = 'L-ADMIN-1';
    db.prepare(`INSERT INTO leaders (id, code, name, org, specialty, neighborhood, phone, is_master, is_admin, status, email, password_hash, approved_at, created_at)
                VALUES (?, ?, 'Momen Ahmed Kassem', 'SufraGreen', 'charity', 'Giza', NULL, 1, 1, 'approved', ?, ?, ?, ?)`)
      .run(id, MASTER_CODE, MASTER_EMAIL, hashPassword(MASTER_PASS), now, now);
    l = db.prepare('SELECT * FROM leaders WHERE id = ?').get(id);
    audit('system', 'admin.bootstrapped', 'leader', id);
    console.log('   Created the Master Admin account.');
    return l;
  }
  if (String(l.code || '') !== MASTER_CODE) {
    const clash = db.prepare('SELECT id FROM leaders WHERE code = ? AND id <> ?').get(MASTER_CODE, l.id);
    if (!clash) db.prepare('UPDATE leaders SET code = ? WHERE id = ?').run(MASTER_CODE, l.id);
  }
  return l;
}

// كلمة سر الأدمن: لو SG_ADMIN_PASSWORD متحطّ، هي اللي بتحكم (وتتحدّث عند كل تشغيل).
// لو مش متحطّ، كلمة السر اللي اتغيّرت من الواجهة أو من npm run admin:pass بتفضل زي ما هي.
function hashMatches(pw, stored) {
  if (!stored) return false;
  const [, salt, hash] = String(stored).split('$');
  if (!salt || !hash) return false;
  return require('node:crypto').scryptSync(pw, salt, 64).toString('hex') === hash;
}

function syncAdminPassword() {
  const l = db.prepare('SELECT * FROM leaders WHERE is_master = 1').get();
  if (!l) return null;
  if (l.email !== MASTER_EMAIL) db.prepare('UPDATE leaders SET email = ? WHERE id = ?').run(MASTER_EMAIL, l.id);
  const envSet = !!process.env.SG_ADMIN_PASSWORD && process.env.SG_ADMIN_PASSWORD !== PLACEHOLDER_PASS;
  // المتغير بيحط الباسورد أول مرة بس. لو صاحب الحساب غيّره بنفسه من الموقع،
  // إعادة التشغيل مش بترجّعه للقديم — وإلا اختياره لباسورده بيتمسح مع كل restart.
  const alreadyChosen = !!l.password_hash && !hashMatches(PLACEHOLDER_PASS, l.password_hash) && !hashMatches(MASTER_PASS, l.password_hash);
  if (envSet && !alreadyChosen && !hashMatches(MASTER_PASS, l.password_hash)) {
    db.prepare('UPDATE leaders SET password_hash = ? WHERE id = ?').run(hashPassword(MASTER_PASS), l.id);
    db.prepare('DELETE FROM sessions WHERE ref_id = ?').run(l.id);
  } else if (!l.password_hash) {
    db.prepare('UPDATE leaders SET password_hash = ? WHERE id = ?').run(hashPassword(MASTER_PASS), l.id);
  }
  const stillPlaceholder = hashMatches(PLACEHOLDER_PASS, l.password_hash);
  return { usingPlaceholder: stillPlaceholder, fromEnv: envSet };
}

module.exports = { seed, seedIfEmpty, ensureMasterAdmin, displayDate, hashPassword, syncAdminPassword, MASTER_EMAIL, MASTER_CODE, MASTER_PASS, PLACEHOLDER_PASS };

if (require.main === module) {
  const reset = process.argv.includes('--reset');
  if (!reset && db.prepare('SELECT COUNT(*) c FROM fighters').get().c > 0 && !process.argv.includes('--force')) {
    console.log('Database already has data. Use --force to reseed or --reset to wipe first.');
    process.exit(0);
  }
  console.log(seed({ reset }));
}
