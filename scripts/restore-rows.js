#!/usr/bin/env node
// رجوع صفوف من نسخة احتياطية لقاعدة البيانات الحالية من غير ما نلمس أي حاجة تانية.
// الاستخدام:
//   node --no-warnings scripts/restore-rows.js --from backups/sufragreen-2026-12-11-0210/sufragreen.db --fighter F-101
//   node --no-warnings scripts/restore-rows.js --from <backup.db> --donation DON-901
// بيضيف بس اللي مش موجود، ومش بيمسح ومش بيعدّل أي صف موجود.
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const args = process.argv.slice(2);
const get = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const from = get('from');
const fighterId = get('fighter');
const donationId = get('donation');
const dryRun = args.includes('--dry-run');

if (!from) {
  console.error('Usage: node scripts/restore-rows.js --from <backup.db> [--fighter F-101] [--donation DON-901] [--dry-run]');
  process.exit(1);
}
if (!fs.existsSync(from)) { console.error('Backup not found: ' + from); process.exit(1); }

const DATA_DIR = process.env.SG_DATA_DIR || path.join(__dirname, '..', 'data');
const livePath = path.join(DATA_DIR, 'sufragreen.db');
if (!fs.existsSync(livePath)) { console.error('Live database not found: ' + livePath); process.exit(1); }

const src = new DatabaseSync(from, { readOnly: true });
const dst = new DatabaseSync(livePath);
const report = { fighter: 0, donations: 0, schedules: 0, messages: 0, notifications: 0, skipped: [] };

function insertMissing(table, row) {
  const cols = Object.keys(row);
  const exists = dst.prepare(`SELECT 1 FROM ${table} WHERE ${cols[0]} = ?`).get(row[cols[0]]);
  if (exists) { report.skipped.push(table + ':' + row[cols[0]]); return 0; }
  if (!dryRun) {
    dst.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
      .run(...cols.map((c) => row[c]));
  }
  return 1;
}

if (fighterId) {
  const f = src.prepare('SELECT * FROM fighters WHERE id = ?').get(fighterId);
  if (!f) { console.error('Fighter ' + fighterId + ' not found in backup'); process.exit(1); }
  report.fighter += insertMissing('fighters', f);
  for (const d of src.prepare('SELECT * FROM donations WHERE fighter_id = ?').all(fighterId)) report.donations += insertMissing('donations', d);
  for (const s of src.prepare('SELECT * FROM schedules WHERE fighter_id = ?').all(fighterId)) report.schedules += insertMissing('schedules', s);
  for (const m of src.prepare('SELECT m.* FROM shipment_messages m JOIN donations d ON d.id = m.donation_id WHERE d.fighter_id = ?').all(fighterId)) report.messages += insertMissing('shipment_messages', m);
  for (const n of src.prepare("SELECT * FROM notifications WHERE audience = 'fighter' AND ref_id = ?").all(fighterId)) report.notifications += insertMissing('notifications', n);
}

if (donationId) {
  const d = src.prepare('SELECT * FROM donations WHERE id = ?').get(donationId);
  if (!d) { console.error('Donation ' + donationId + ' not found in backup'); process.exit(1); }
  report.donations += insertMissing('donations', d);
  for (const m of src.prepare('SELECT * FROM shipment_messages WHERE donation_id = ?').all(donationId)) report.messages += insertMissing('shipment_messages', m);
  for (const n of src.prepare('SELECT * FROM notifications WHERE donation_id = ?').all(donationId)) report.notifications += insertMissing('notifications', n);
}

console.log(JSON.stringify({ dryRun, from, restored: report, liveDatabase: livePath }, null, 1));
src.close();
dst.close();
