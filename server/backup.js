'use strict';
// نسخ احتياطي واسترجاع — من غير أي مكتبات خارجية.
//
//   npm run backup                    نسخة في ./backups/sufragreen-<تاريخ>/
//   npm run backup -- --out /path     نسخة في مكان تاني
//   npm run backup -- --list          اعرض النسخ الموجودة
//   npm run backup -- --prune 14      امسح النسخ الأقدم من 14 يوم
//   npm run backup -- --restore ./backups/sufragreen-2026-01-01-1200
//
// النسخة فيها: قاعدة البيانات (نسخة متسقة)، مجلد صور التسليم، وملف manifest فيه التفاصيل.
// الاسترجاع بياخد نسخة أمان من الحالة الحالية الأول، فمفيش حاجة بتضيع.
const fs = require('node:fs');
const path = require('node:path');
const { db, DB_FILE, DATA_DIR, UPLOAD_DIR } = require('./db');

const ROOT = path.join(__dirname, '..');
const BACKUP_ROOT = path.join(ROOT, 'backups');
const args = process.argv.slice(2);
function flag(name, fallback) {
  const i = args.indexOf('--' + name);
  if (i < 0) return fallback;
  const v = args[i + 1];
  if (v && !v.startsWith('--')) return v;
  return true;
}
function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
// مجلد جديد مضمون: لو اتعملت نسختين في نفس الدقيقة (أو فيه مجلد قديم بنفس الاسم)
// VACUUM INTO بيرفض الكتابة على ملف موجود، فبناخد اسم تاني بدل ما العملية تفشل
function uniqueDir(base) {
  let dir = base, n = 1;
  while (fs.existsSync(dir)) { n++; dir = base + '-' + n; }
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
function copyDir(src, dest) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dest, { recursive: true });
  let n = 0;
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dest, e.name);
    if (e.isDirectory()) n += copyDir(s, d);
    else { fs.copyFileSync(s, d); n++; }
  }
  return n;
}
function human(bytes) {
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0, b = bytes;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return b.toFixed(i ? 1 : 0) + ' ' + u[i];
}
function counts() {
  const t = {};
  for (const [label, table] of [['kitchens', 'fighters'], ['partners', 'leaders'], ['shipments', 'donations'], ['messages', 'shipment_messages'], ['notifications', 'notifications'], ['sessions', 'sessions']]) {
    try { t[label] = db.prepare(`SELECT COUNT(*) c FROM ${table}`).get().c; } catch { t[label] = null; }
  }
  return t;
}

// ---------- backup ----------
function doBackup() {
  const out = flag('out', BACKUP_ROOT);
  const dir = uniqueDir(path.join(String(out), 'sufragreen-' + stamp()));
  const dbDest = path.join(dir, 'sufragreen.db');
  // VACUUM INTO بيكتب ملف قاعدة بيانات سليم ومتسق حتى والسيرفر شغال
  db.exec(`VACUUM INTO '${dbDest.replace(/'/g, "''")}'`);
  const files = copyDir(UPLOAD_DIR, path.join(dir, 'uploads'));
  const manifest = {
    createdAt: new Date().toISOString(),
    sourceDataDir: DATA_DIR,
    database: 'sufragreen.db',
    uploadFiles: files,
    counts: counts(),
    node: process.version,
    version: require('../package.json').version
  };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const size = fs.readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .reduce((s, e) => s + fs.statSync(path.join(dir, e.name)).size, 0)
    + fs.readdirSync(path.join(dir, 'uploads')).reduce((s, f) => s + fs.statSync(path.join(dir, 'uploads', f)).size, 0);
  console.log(`\n  ✓ Backup written to ${dir}`);
  console.log(`    ${JSON.stringify(manifest.counts)}`);
  console.log(`    ${human(size)} · ${files} upload files\n`);
}

// ---------- restore ----------
function doRestore(dirArg) {
  const target = path.resolve(String(dirArg));
  const stat = fs.existsSync(target) ? fs.statSync(target) : null;
  if (!stat) {
    console.error(`\n  ✗ Nothing at ${target}\n`);
    process.exit(1);
  }
  // النسخة اليومية التلقائية ملف .db لوحده؛ النسخة اليدوية مجلد فيه db + صور
  const singleFile = stat.isFile();
  const dir = singleFile ? path.dirname(target) : target;
  const srcDb = singleFile ? target : path.join(dir, 'sufragreen.db');
  if (!fs.existsSync(srcDb)) {
    console.error(`\n  ✗ No sufragreen.db in ${dir}\n`);
    process.exit(1);
  }
  if (path.resolve(srcDb) === path.resolve(DB_FILE)) {
    console.error(`\n  ✗ That is the live database itself (${DB_FILE}). Point --restore at a backup folder, not at the data folder.\n`);
    process.exit(1);
  }
  // نتأكد إن الملف قاعدة بيانات سليمة قبل ما نلمس الحالية
  const probe = new (require('node:sqlite').DatabaseSync)(srcDb, { readOnly: true });
  try {
    const c = probe.prepare('SELECT COUNT(*) c FROM donations').get().c;
    probe.close();
    console.log(`  Backup looks valid (${c} shipments).`);
  } catch (e) {
    probe.close();
    console.error(`\n  ✗ That file is not a valid SufraGreen database: ${e.message}\n`);
    process.exit(1);
  }
  // نسخة أمان من الحالة الحالية قبل الاسترجاع
  const safety = uniqueDir(path.join(BACKUP_ROOT, 'pre-restore-' + stamp()));
  if (fs.existsSync(DB_FILE)) db.exec(`VACUUM INTO '${path.join(safety, 'sufragreen.db').replace(/'/g, "''")}'`);
  copyDir(UPLOAD_DIR, path.join(safety, 'uploads'));
  console.log(`  Current state saved to ${safety}`);

  db.close();
  for (const f of [DB_FILE, DB_FILE + '-wal', DB_FILE + '-shm']) if (fs.existsSync(f)) fs.rmSync(f);
  fs.copyFileSync(srcDb, DB_FILE);
  if (singleFile) {
    console.log('  Photos: left as they are (a single-file backup holds the database only).');
  } else {
    fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
    copyDir(path.join(dir, 'uploads'), UPLOAD_DIR);
  }
  console.log(`\n  ✓ Restored from ${srcDb}`);
  console.log(`    Uploads: ${fs.existsSync(UPLOAD_DIR) ? fs.readdirSync(UPLOAD_DIR).length : 0} files`);
  console.log(`    Restart the server to pick it up.\n`);
}

// ---------- list / prune ----------
function doList() {
  const dirs = fs.existsSync(BACKUP_ROOT)
    ? fs.readdirSync(BACKUP_ROOT).filter((n) => fs.statSync(path.join(BACKUP_ROOT, n)).isDirectory()).sort()
    : [];
  // النسخ اليومية التلقائية بتتحفظ في data/backups كملفات .db
  const autoDir = path.join(DATA_DIR, 'backups');
  const autos = fs.existsSync(autoDir)
    ? fs.readdirSync(autoDir).filter((f) => /^sufragreen-.*\.db$/.test(f)).sort()
    : [];
  if (!dirs.length && !autos.length) return console.log('\n  No backups yet. Run: npm run backup\n');
  if (dirs.length) {
    console.log('\n  Manual backups (database + photos):');
    for (const r of dirs) {
      const mf = path.join(BACKUP_ROOT, r, 'manifest.json');
      let note = '';
      if (fs.existsSync(mf)) {
        const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
        note = `${m.counts.shipments} shipments · ${m.counts.kitchens} kitchens · ${m.uploadFiles} files`;
      }
      console.log(`  ${r}  ${note}`);
    }
  }
  if (autos.length) {
    console.log('\n  Automatic daily backups (database only), restore with the file path:');
    for (const f of autos) {
      const full = path.join(autoDir, f);
      let note = '';
      try {
        const p = new (require('node:sqlite').DatabaseSync)(full, { readOnly: true });
        const c = p.prepare('SELECT COUNT(*) c FROM donations').get().c;
        const k = p.prepare('SELECT COUNT(*) c FROM fighters').get().c;
        p.close();
        note = `${c} shipments · ${k} kitchens`;
      } catch { note = 'unreadable'; }
      console.log(`  ${f}  ${human(fs.statSync(full).size)}  ${note}`);
    }
  }
  console.log('');
}
function doPrune(days) {
  const cut = Date.now() - Number(days) * 864e5;
  let n = 0;
  for (const r of fs.readdirSync(BACKUP_ROOT)) {
    const p = path.join(BACKUP_ROOT, r);
    if (!fs.statSync(p).isDirectory()) continue;
    if (fs.statSync(p).mtimeMs < cut) { fs.rmSync(p, { recursive: true, force: true }); n++; }
  }
  console.log(`\n  Pruned ${n} backup(s) older than ${days} days.\n`);
}

const restoreArg = flag('restore', null);
if (restoreArg) doRestore(restoreArg);
else if (flag('list', false)) doList();
else if (flag('prune', null)) doPrune(flag('prune'));
else doBackup();
