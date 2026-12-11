'use strict';
// Run the whole SufraGreen suite against throwaway databases:
//   npm test            server + browser checks
//   npm test -- --no-ui server checks only (no Chrome needed)
// Nothing here touches the live site or its data.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startServer } = require('./lib');
const { seededSuite, emptySuite } = require('./api.test');

const ADMIN_EMAIL = process.env.SG_TEST_ADMIN_EMAIL || 'tests@example.com';
const ADMIN_PASSWORD = process.env.SG_TEST_ADMIN_PASSWORD || 'TestPass12345';
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';

async function main() {
  const skipUi = process.argv.includes('--no-ui');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sufra-test-'));
  const port = Number(process.env.SG_TEST_PORT || 3171);
  const results = [];
  let seeded = null;
  let empty = null;

  try {
    seeded = await startServer({
      port,
      dataDir: path.join(tmp, 'seeded'),
      label: 'seeded server',
      env: {
        SG_SEED_DEMO: '1',
        SG_ADMIN_EMAIL: ADMIN_EMAIL,
        SG_ADMIN_PASSWORD: ADMIN_PASSWORD,
        SG_SESSION_SECRET: 'test-secret-not-used-in-production'
      }
    });

    // الـ API الأول، وبعده المتصفح: فحوصات المتصفح بتقرأ الحالة اللي الـ API بيسيبها
    // (زي قسيمة صادرة) من غير ما تكتب أي حاجة بنفسها.
    results.push(await seededSuite({ base: seeded.base, dataDir: path.join(tmp, 'seeded'), adminEmail: ADMIN_EMAIL, adminPassword: ADMIN_PASSWORD }));

    if (!skipUi) {
      let uiReady = true;
      try { require.resolve('puppeteer-core'); } catch (e) { uiReady = false; }
      if (!fs.existsSync(CHROME)) uiReady = false;
      if (uiReady) {
        const { uiSuite } = require('./ui.test');
        results.push(await uiSuite({
          base: seeded.base,
          adminEmail: ADMIN_EMAIL,
          adminPassword: ADMIN_PASSWORD,
          shotDir: process.env.SG_SHOT_DIR || ''
        }));
      } else {
        console.log('\n  SKIP  browser checks: puppeteer-core or Chrome not installed here');
        console.log('        (run npm install in this folder, or set CHROME_PATH)');
      }
    }
  } finally {
    if (seeded) await seeded.stop();
  }

  try {
    empty = await startServer({
      port: port + 1,
      dataDir: path.join(tmp, 'empty'),
      label: 'empty server',
      env: { SG_ADMIN_EMAIL: ADMIN_EMAIL, SG_ADMIN_PASSWORD: ADMIN_PASSWORD }
    });
    results.push(await emptySuite({ base: empty.base, adminEmail: ADMIN_EMAIL, adminPassword: ADMIN_PASSWORD }));
  } finally {
    if (empty) await empty.stop();
  }

  if (!process.env.SG_KEEP_TMP) fs.rmSync(tmp, { recursive: true, force: true });

  let pass = 0;
  let fail = 0;
  console.log('');
  for (const r of results) {
    console.log('  ' + r.label.padEnd(34) + r.pass + ' passed, ' + r.fail + ' failed');
    pass += r.pass;
    fail += r.fail;
  }
  const total = pass + fail;
  console.log('  ' + '-'.repeat(50));
  console.log('  ' + pass + '/' + total + ' checks passed' + (fail ? '  (' + fail + ' FAILED)' : ''));
  if (fail) {
    console.log('');
    for (const r of results) for (const f of r.failures) console.log('  FAILED: ' + f);
  }
  process.exit(fail ? 1 : 0);
}

main().catch((err) => {
  console.error('\nSuite crashed: ' + (err && err.stack || err));
  process.exit(1);
});
