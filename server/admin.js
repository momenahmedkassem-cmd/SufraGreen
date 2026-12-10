'use strict';
// أداة إدارة الأدمن من الـ terminal:
//   npm run admin:create  -- --email you@x.com --password '...' --name 'اسمك'
//   npm run admin:pass    -- --password '...'          (يغيّر كلمة سر الأدمن الرئيسي)
//   npm run admin:list
//   npm run wipe                          (مسح كل الداتا وإبقاء حساب المالك بس)
//   npm run admin:pass -- --password-file /path   (الباسورد من ملف، مش من الـ command line)
// ملاحظة: كلمة السر ممكن تتحط في SG_ADMIN_PASSWORD بدل ما تكتبها في الـ command line.
const fs = require('node:fs');
const { db, audit } = require('./db');
const { hashPassword, ensureMasterAdmin, MASTER_EMAIL, MASTER_CODE } = require('./seed');

const args = process.argv.slice(2);
const cmd = (args[0] || '').replace(/^--/, '');
function flag(name, fallback) {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

function checkPassword(pw) {
  if (!pw || pw.length < 10) fail('Password must be at least 10 characters.');
  if (pw === 'CHANGE_ME') fail('Pick a real password, not the placeholder.');
  return pw;
}
function fail(msg) { console.error('\n  ✗ ' + msg + '\n'); process.exit(1); }

const email = String(flag('email', MASTER_EMAIL)).toLowerCase();
const name = flag('name', 'Master Admin');

// كلمة السر: من --password أو من ملف (--password-file) أو من SG_ADMIN_PASSWORD.
// الملف بيتقرأ وبيتمسح بعدها، فمفيش كلمة سر بتفضل على القرص.
function readPassword() {
  const file = flag('password-file', null);
  if (file && file !== true) {
    const pw = fs.readFileSync(String(file), 'utf8').split('\n')[0].trim();
    if (!args.includes('--keep-file')) { try { fs.rmSync(String(file)); } catch {} }
    return pw;
  }
  return flag('password', process.env.SG_ADMIN_PASSWORD || '');
}
const password = readPassword();

if (cmd === 'list') {
  const rows = db.prepare('SELECT id, name, email, is_master, is_admin, status FROM leaders WHERE is_admin = 1 OR is_master = 1').all();
  if (!rows.length) console.log('\n  No admin accounts yet. Create one with: npm run admin:create\n');
  for (const r of rows) console.log(`  ${r.is_master ? '★' : ' '} ${r.email || '(no email)'}  —  ${r.name}  [${r.status}]`);
  console.log('');
  process.exit(0);
}

if (cmd === 'wipe') {
  if (!args.includes('--yes')) {
    console.log('\n  This deletes every kitchen, partner, shipment, message, schedule, notification and session,\n  and keeps only the owner admin account. Re-run with --yes to confirm:\n\n    npm run wipe -- --yes\n');
    process.exit(1);
  }
  const counts = {};
  const tables = ['shipment_messages', 'schedules', 'notifications', 'donations', 'leader_requests', 'auth_attempts', 'sessions', 'audit_log'];
  for (const t of tables) {
    try { counts[t] = db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c; } catch { counts[t] = 0; }
    try { db.prepare(`DELETE FROM ${t}`).run(); } catch {}
  }
  counts.fighters = db.prepare('SELECT COUNT(*) c FROM fighters').get().c;
  db.prepare('DELETE FROM fighters').run();
  counts.leaders = db.prepare('SELECT COUNT(*) c FROM leaders WHERE is_master = 0').get().c;
  db.prepare('DELETE FROM leaders WHERE is_master = 0').run();
  const admin = ensureMasterAdmin();
  db.prepare("UPDATE leaders SET is_admin = 1, status = 'approved' WHERE id = ?").run(admin.id);
  audit('cli', 'database.wiped', 'system', null);
  console.log('\n  ✓ Wiped: ' + Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(', '));
  console.log(`    Kept one account: ${admin.email} · code #${admin.code}\n`);
  process.exit(0);
}

if (cmd === 'create' || cmd === 'pass') {
  checkPassword(password);
  const existing = db.prepare('SELECT * FROM leaders WHERE lower(email) = ?').get(email)
    || (cmd === 'pass' ? db.prepare('SELECT * FROM leaders WHERE is_master = 1').get() : null);
  const now = new Date().toISOString();
  if (cmd === 'pass' || existing) {
    if (!existing) fail(`No admin with email ${email}. Use npm run admin:create.`);
    db.prepare('UPDATE leaders SET password_hash = ?, is_admin = 1, is_master = 1, status = \'approved\' WHERE id = ?')
      .run(hashPassword(password), existing.id);
    db.prepare('DELETE FROM sessions WHERE ref_id = ?').run(existing.id);
    audit('cli', 'admin.password_reset', 'leader', existing.id);
    console.log(`\n  ✓ Password updated for ${email}. All their sessions were signed out.\n`);
    process.exit(0);
  }
  const id = 'LDR-CLI-' + Date.now().toString(36).toUpperCase();
  db.prepare(`INSERT INTO leaders (id, code, name, org, specialty, neighborhood, phone, is_master, is_admin, status, email, password_hash, approved_at, created_at)
              VALUES (?, NULL, ?, 'SufraGreen', 'charity', NULL, NULL, 1, 1, 'approved', ?, ?, ?, ?)`)
    .run(id, name, email, hashPassword(password), now, now);
  audit('cli', 'admin.created', 'leader', id);
  console.log(`\n  ✓ Admin created: ${email}\n    Sign in at /  →  Admin tab.\n`);
  process.exit(0);
}

console.log(`
  SufraGreen admin tool

    npm run admin:create -- --email you@x.com --password 'a-real-password'
    npm run admin:pass   -- --password 'a-real-password'
    npm run admin:list

  Password rules: 10+ characters, not the placeholder CHANGE_ME.
`);
process.exit(cmd ? 1 : 0);
