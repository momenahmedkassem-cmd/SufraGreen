#!/usr/bin/env node
// فحص سريع إن النظام شغال — من غير أي مكتبات.
// الاستخدام:
//   node scripts/smoke.js                        # بيفحص السيرفر المحلي على بورت 3000
//   BASE=https://sufragreen.alwaysdata.net node scripts/smoke.js
//   SG_ADMIN_EMAIL=... SG_ADMIN_PASSWORD=... node scripts/smoke.js   # وبيجرب دخول الأدمن كمان
// بيطلع PASS/FAIL لكل بند، ولو فيه فشل بيخرج بكود 1.
const BASE = (process.env.BASE || 'http://localhost:' + (process.env.PORT || 3000)).replace(/\/+$/, '');
const results = [];
function record(name, ok, note) { results.push({ name, ok, note: note || '' }); }

async function get(path, opts) {
  const r = await fetch(BASE + path, Object.assign({ redirect: 'manual' }, opts || {}));
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch (e) { body = null; }
  return { status: r.status, text, body, headers: r.headers };
}

(async () => {
  let health;
  try {
    health = await get('/api/health');
  } catch (e) {
    console.log('FAIL cannot reach ' + BASE + ' — ' + e.message);
    process.exit(1);
  }
  record('/api/health returns 200 and ok:true', health.status === 200 && health.body && health.body.ok === true, health.body ? 'version ' + health.body.version : '');
  record('database is ok', !!(health.body && health.body.database === 'ok'), health.body && health.body.databaseError ? String(health.body.databaseError) : '');
  record('data folder is writable', !!(health.body && health.body.dataDirWritable === true));
  record('admin password is not the CHANGE_ME placeholder', !!(health.body && health.body.adminPasswordIsPlaceholder === false), health.body && health.body.adminPasswordIsPlaceholder ? 'set SG_ADMIN_PASSWORD' : '');

  const status = await get('/api/status');
  record('/api/status returns 200 and ok:true', status.status === 200 && status.body && status.body.ok === true, status.body ? 'version ' + status.body.version : '');

  const landing = await get('/');
  record('landing page loads with the design', landing.status === 200 && /SufraGreen/.test(landing.text) && /backend-bridge\.js/.test(landing.text));

  const statusPage = await get('/status');
  record('/status page loads', statusPage.status === 200 && /SufraGreen/.test(statusPage.text));

  const anon = await get('/api/bootstrap');
  record('anonymous visitor gets no session', anon.status === 200 && anon.body && anon.body.session === null);

  const badCode = await get('/api/auth/fighter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: '00000' }),
  });
  record('a wrong kitchen code is refused', (badCode.status === 404 || badCode.status === 401 || badCode.status === 429) && !!(badCode.body && badCode.body.error), 'status ' + badCode.status);

  const blockedPath = await get('/data/sufragreen.db');
  const servedDb = /sqlite/i.test(blockedPath.headers.get('content-type') || '') || /^SQLite format 3/.test(blockedPath.text);
  record('the database file is never served over HTTP', !servedDb, servedDb ? 'the database came back as a download!' : 'falls back to the app page, not the file');

  if (process.env.SG_ADMIN_EMAIL && process.env.SG_ADMIN_PASSWORD) {
    const login = await fetch(BASE + '/api/auth/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: process.env.SG_ADMIN_EMAIL, password: process.env.SG_ADMIN_PASSWORD }),
    });
    const body = await login.json().catch(() => null);
    record('admin can sign in', login.status === 200 && !!(body && body.session), 'status ' + login.status);
    if (login.status === 200 && body && body.session) {
      const cookie = (login.headers.getSetCookie ? login.headers.getSetCookie() : []).map((c) => c.split(';')[0]).join('; ');
      const audit = await get('/api/admin/audit', { headers: { cookie } });
      record('admin-only data needs the session', audit.status === 200, 'status ' + audit.status);
      const noCookie = await get('/api/admin/audit');
      record('admin-only data is refused without a session', noCookie.status === 401 || noCookie.status === 403, 'status ' + noCookie.status);
    }
  } else {
    record('admin sign-in check skipped (set SG_ADMIN_EMAIL and SG_ADMIN_PASSWORD to include it)', true, 'skipped');
  }

  let failed = 0;
  for (const r of results) {
    if (!r.ok) failed++;
    console.log((r.ok ? 'PASS  ' : 'FAIL  ') + r.name + (r.note ? '  — ' + r.note : ''));
  }
  console.log('\n' + (results.length - failed) + '/' + results.length + ' checks passed against ' + BASE);
  process.exit(failed ? 1 : 0);
})();
