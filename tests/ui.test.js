'use strict';
// Browser checks: the kitchen sign-in gate, no sideways scrolling at phone
// widths, and no English left on screen when the site is in Arabic.
const fs = require('node:fs');
const path = require('node:path');
const { suite, ok, eq, client } = require('./lib');

const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const WIDTHS = [320, 360, 390];
const SHOTS = process.env.SG_SHOT_DIR || '';

// Symbols and language labels that are legitimately not translated.
const DATA_WORDS = ['SufraGreen', 'QR', 'CSV', 'PIN', 'CO₂', 'EN', 'ع', 'Cairo'];

// بعد ما بقى عندنا نوعين شركاء بس — جمعية خيرية وجامع — مفيش شاشة تعرض
// "Organic Compost" كأنه نوع، ولا تقول "شركاء كمبوست".
const OLD_COMPOST = /Organic Compost|Organic compost|كمبوست عضوي|Compost Leader|Compost \(Scraps\)|Compost Facility|شركاء الكمبوست|شركاء كمبوست/;
function noOldCompost(body, where) {
  const hit = body.match(OLD_COMPOST);
  ok(!hit, 'old compost wording on ' + where + ': ' + JSON.stringify(hit ? hit[0] : ''));
}

async function collectDataStrings(base, adminEmail, adminPassword) {
  const c = client(base);
  await c.post('/api/auth/admin', { email: adminEmail, password: adminPassword });
  const b = await c.get('/api/bootstrap');
  const out = [];
  // أسماء الشركاء في كتالوج المكافآت أسماء علم، مش واجهة — مش بنطالب بترجمتها
  const rw = await c.get('/api/admin/rewards');
  if (rw.status === 200 && rw.json && rw.json.rewards) rw.json.rewards.forEach((x) => { if (x.brand) out.push(x.brand); if (x.item) out.push(x.item); });
  (function walk(v) {
    if (v == null) return;
    if (typeof v === 'string') { if (v.trim()) out.push(v.trim()); return; }
    if (Array.isArray(v)) return v.forEach(walk);
    if (typeof v === 'object') return Object.values(v).forEach(walk);
  })(b.json);
  return out;
}

function isData(text, dataStrings) {
  const t = text.trim();
  if (DATA_WORDS.includes(t)) return true;
  // "📍 Cairo" أو "· Cairo": الرمز جنب الاسم مش كلام
  if (DATA_WORDS.includes(t.replace(/[^\p{L}\p{N} .\-]/gu, '').trim())) return true;
  // CO2 and CO2e are written the same way inside an Arabic sentence
  if (!/[A-Za-z]/.test(t.split('CO₂e').join('').split('CO₂').join(''))) return true;
  // كود قسيمة المكافأة حروف وأرقام لاتينية، وده بيانات مش واجهة
  if (/^[A-Z0-9]{8}$/.test(t)) return true;
  // an email address or a link is somebody's data, not interface text
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(t)) return true;
  if (/https?:\/\//.test(t)) return true;
  return dataStrings.some((d) => d.length > 2 && (t.indexOf(d) !== -1 || d.indexOf(t) !== -1));
}

const LATIN_SWEEP = () => {
  const skip = /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|INPUT|SELECT|OPTION|CODE|PRE)$/;
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const el = n.parentElement;
    if (!el || skip.test(el.tagName)) continue;
    const text = (n.nodeValue || '').replace(/\s+/g, ' ').trim();
    if (!text || !/[A-Za-z]/.test(text)) continue;
    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') continue;
    if (!el.getClientRects().length) continue;
    out.push(text);
  }
  return out;
};

const MEASURE = () => ({
  scrollWidth: Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0),
  innerWidth: window.innerWidth,
  scrollHeight: document.documentElement.scrollHeight
});

async function uiSuite({ base, adminEmail, adminPassword, shotDir }) {
  const s = suite('ui (browser: Arabic, English, phone widths)');
  const puppeteer = require('puppeteer-core');
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--hide-scrollbars']
  });

  const dataStrings = await collectDataStrings(base, adminEmail, adminPassword);

  const sessions = {};
  for (const [role, pathName, body] of [
    ['fighter', '/api/auth/fighter', { code: '48291' }],
    ['leader', '/api/auth/leader', { code: '20455' }],
    ['admin', '/api/auth/admin', { email: adminEmail, password: adminPassword }]
  ]) {
    const c = client(base);
    const r = await c.post(pathName, body);
    if (r.status !== 200) throw new Error('could not sign in as ' + role + ' for the UI checks: ' + r.text.slice(0, 120));
    sessions[role] = c.cookie().replace(/^sg_sid=/, '');
  }

  async function open(role, lang) {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.evaluate((l) => { try { localStorage.setItem('sg_lang', l); } catch (e) {} }, lang);
    if (sessions[role]) await page.setCookie({ name: 'sg_sid', value: sessions[role], url: base });
    else await page.deleteCookie({ name: 'sg_sid', url: base });
    await page.reload({ waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 1400));
    return page;
  }

  // ---------- the sign-in gate, driven like a person would ----------
  await s.check('a kitchen signs in through the code gate on screen', async () => {
    const page = await open('anon', 'ar');
    await page.evaluate(() => { if (typeof selectMode === 'function') selectMode('fighter'); });
    await new Promise((r) => setTimeout(r, 600));
    const hasGate = await page.evaluate(() => !!document.getElementById('sgGate'));
    ok(hasGate, 'gate is shown when signed out');
    await page.type('#sgGateForm input[name="code"]', '48291');
    await Promise.all([
      page.waitForFunction(() => !document.getElementById('sgGate'), { timeout: 8000 }).catch(() => {}),
      page.evaluate(() => document.getElementById('sgGateForm').requestSubmit())
    ]);
    await new Promise((r) => setTimeout(r, 1200));
    const gateGone = await page.evaluate(() => !document.getElementById('sgGate'));
    ok(gateGone, 'gate disappears after a valid code');
    const body = await page.evaluate(() => document.body.innerText);
    ok(/El-Maadi Artisan Bakery/.test(body), 'the kitchen dashboard is on screen after signing in');
    await page.close();
  });

  // ---------- العربي هو الافتراضي ----------
  await s.check('a first-time visitor lands on the Arabic site', async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.goto(base + '/', { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 1200));
    const out = await page.evaluate(() => ({ dir: document.documentElement.dir, lang: document.documentElement.lang,
      text: document.body.innerText.slice(0, 200) }));
    eq(out.lang, 'ar', 'page language');
    eq(out.dir, 'rtl', 'direction');
    ok(/أنقذ الأكل الطازج/.test(out.text), 'the Arabic headline is on screen');
    await page.close();
  });

  // ---------- a visitor must not land on a kitchen dashboard ----------
  await s.check('a logged-out visitor sees the sign-in gate, not a kitchen workspace', async () => {
    const page = await open('anon', 'ar');
    const state = await page.evaluate(() => ({
      gate: !!document.getElementById('sgGate'),
      text: document.body.innerText,
      gated: !!document.querySelector('#mainWorkspace.sg-gate-only')
    }));
    ok(state.gate, 'the gate is on screen for a visitor');
    ok(state.gated, 'the rest of the kitchen workspace is hidden behind the gate');
    ok(!/استلام ثابت يومي|اكتب كود الجمعية|شحناتك/.test(state.text), 'kitchen workspace blocks are visible to a visitor');
    const lost = await page.evaluate(() => !!document.getElementById('sgLostCode'));
    ok(lost, 'a kitchen that lost its code has a way to ask for it');
    await page.close();
  });

  // ---------- width and language sweeps ----------
  for (const role of ['anon', 'fighter', 'leader', 'admin']) {
    for (const lang of ['ar', 'en']) {
      const label = (lang === 'ar' ? 'Arabic' : 'English') + ' ' + (role === 'anon' ? 'visitor' : role);
      let page = null;
      await s.check(label + ': no sideways scrolling at 320, 360 and 390 px', async () => {
        page = await open(role, lang);
        for (const w of WIDTHS) {
          await page.setViewport({ width: w, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
          await new Promise((r) => setTimeout(r, 500));
          const m = await page.evaluate(MEASURE);
          ok(m.scrollWidth <= m.innerWidth + 1, w + 'px: page is ' + m.scrollWidth + ' wide but the screen is ' + m.innerWidth);
        }
        // no screen may offer or show a "master" or "super" role
        const screenText = await page.evaluate(() => document.body.innerText);
        ok(!/Master Admin|Master Leader|Super Admin|MASTER|أدمن رئيسي|أدمن المنصة/.test(screenText),
          'a master/super role label is on screen: ' + JSON.stringify((screenText.match(/Master Admin|Master Leader|Super Admin|MASTER|أدمن رئيسي|أدمن المنصة/) || [''])[0]));
        noOldCompost(screenText, 'the ' + label + ' screen');
      });
      if (role === 'fighter' && lang === 'ar') {
        await s.check('a redeemed voucher shows a code the kitchen can tap to copy', async () => {
          // القسيمة دي سابها فحص الـ API اللي بيشتغل قبل المتصفح
          const page = await open('fighter', 'ar');
          const info = await page.evaluate(() => {
            const b = document.querySelector('.sg-copy-voucher');
            if (!b) return { button: false };
            const code = b.getAttribute('data-code');
            b.click();
            return { button: true, code };
          });
          ok(info.button, 'the voucher code is a tappable button');
          if (info.button) {
            ok(/^[A-Z0-9]{8}$/.test(info.code), 'the code on the button looks like a voucher: ' + info.code);
            await new Promise((r) => setTimeout(r, 400));
            const body = await page.evaluate(() => document.body.innerText);
            ok(body.indexOf(info.code) > -1, 'the code is readable on the kitchen page');
          }
          await page.close();
        });
      }
      if (role === 'fighter') {
        await s.check(label + ': the kitchen sees its points card with example rewards locked', async () => {
          if (!page) { page = await open(role, lang); await page.setViewport({ width: 390, height: 844, isMobile: true }); }
          const info = await page.evaluate(() => {
            const el = document.getElementById('sgPoints');
            if (!el) return { card: false };
            const rows = Array.from(el.querySelectorAll('div.border'));
            const demoRows = rows.filter((r) => /مثال|Example/.test(r.innerText));
            return { card: true, text: el.innerText, demoRows: demoRows.length,
                     demoWithButton: demoRows.filter((r) => r.querySelector('.sg-redeem')).length };
          });
          ok(info.card, 'the points card is on the kitchen page');
          ok(/مثال|Example/.test(info.text), 'the example rewards are labelled as examples');
          ok(info.demoRows > 0, 'the example rewards are listed');
          eq(info.demoWithButton, 0, 'no example reward offers a redeem button');
        });
      }
      if (lang === 'ar') {
        await s.check(label + ': no English left in the interface', async () => {
          if (!page) { page = await open(role, lang); await page.setViewport({ width: 390, height: 844, isMobile: true }); }
          const found = await page.evaluate(LATIN_SWEEP);
          const leaks = found.filter((t) => !isData(t, dataStrings));
          ok(leaks.length === 0, 'untranslated text: ' + JSON.stringify(leaks.slice(0, 12)));
        });
      }
      if (page) {
        if (shotDir && lang === 'ar' && (role === 'admin' || role === 'anon')) {
          fs.mkdirSync(shotDir, { recursive: true });
          await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
          await new Promise((r) => setTimeout(r, 400));
          await page.screenshot({ path: path.join(shotDir, 'ar-' + role + '-390.png'), fullPage: false });
        }
        await page.close();
      }
    }
  }

  // ---------- the admin analytics page ----------
  for (const lang of ['ar', 'en']) {
    await s.check('the admin analytics page in ' + (lang === 'ar' ? 'Arabic' : 'English') + ' follows the site language and fits a phone', async () => {
      const page = await browser.newPage();
      await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      await page.evaluate((l) => { try { localStorage.setItem('sg_lang', l); } catch (e) {} }, lang);
      await page.setCookie({ name: 'sg_sid', value: sessions.admin, url: base });
      await page.goto(base + '/admin/analytics', { waitUntil: 'networkidle2' });
      await new Promise((r) => setTimeout(r, 900));
      for (const w of WIDTHS) {
        await page.setViewport({ width: w, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
        await new Promise((r) => setTimeout(r, 350));
        const m = await page.evaluate(MEASURE);
        ok(m.scrollWidth <= m.innerWidth + 1, w + 'px: page is ' + m.scrollWidth + ' wide but the screen is ' + m.innerWidth);
      }
      const body = await page.evaluate(() => document.body.innerText);
      const dir = await page.evaluate(() => document.documentElement.dir);
      if (lang === 'ar') {
        eq(dir, 'rtl', 'direction');
        ok(/تحليلات سفرة خضراء/.test(body), 'Arabic heading is on screen');
        const found = await page.evaluate(LATIN_SWEEP);
        const leaks = found.filter((t) => !isData(t, dataStrings));
        ok(leaks.length === 0, 'untranslated text: ' + JSON.stringify(leaks.slice(0, 10)));
      } else {
        ok(/SufraGreen analytics/.test(body), 'English heading is on screen');
      }
      await page.close();
    });
  }

  // ---------- the status page is its own document too ----------
  for (const lang of ['ar', 'en']) {
    await s.check('the status page in ' + (lang === 'ar' ? 'Arabic' : 'English') + ' follows the site language and fits a phone', async () => {
      const page = await browser.newPage();
      await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      await page.evaluate((l) => { try { localStorage.setItem('sg_lang', l); } catch (e) {} }, lang);
      await page.goto(base + '/status', { waitUntil: 'networkidle2' });
      await new Promise((r) => setTimeout(r, 900));
      for (const w of WIDTHS) {
        await page.setViewport({ width: w, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
        await new Promise((r) => setTimeout(r, 350));
        const m = await page.evaluate(MEASURE);
        ok(m.scrollWidth <= m.innerWidth + 1, w + 'px: page is ' + m.scrollWidth + ' wide but the screen is ' + m.innerWidth);
      }
      const body = await page.evaluate(() => document.body.innerText);
      const dir = await page.evaluate(() => document.documentElement.dir);
      if (lang === 'ar') {
        eq(dir, 'rtl', 'direction');
        ok(/حالة نظام SufraGreen/.test(body), 'Arabic heading is on screen');
        const found = await page.evaluate(LATIN_SWEEP);
        const leaks = found.filter((t) => !isData(t, dataStrings));
        ok(leaks.length === 0, 'untranslated text: ' + JSON.stringify(leaks.slice(0, 10)));
      } else {
        eq(dir, 'ltr', 'direction');
        ok(/SufraGreen system status/.test(body), 'English heading is on screen');
        ok(/Version/.test(body), 'English row labels are on screen');
      }
      noOldCompost(body, 'the status page in ' + lang);
      await page.close();
    });
  }

  // ---------- the public impact page is its own document, so it is checked separately ----------
  for (const lang of ['ar', 'en']) {
    await s.check('the public impact page in ' + (lang === 'ar' ? 'Arabic' : 'English') + ' fits a phone and follows the site language', async () => {
      const page = await browser.newPage();
      await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      await page.evaluate((l) => { try { localStorage.setItem('sg_lang', l); } catch (e) {} }, lang);
      await page.goto(base + '/impact', { waitUntil: 'networkidle2' });
      await new Promise((r) => setTimeout(r, 500));
      for (const w of WIDTHS) {
        await page.setViewport({ width: w, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
        await new Promise((r) => setTimeout(r, 350));
        const m = await page.evaluate(MEASURE);
        ok(m.scrollWidth <= m.innerWidth + 1, w + 'px: page is ' + m.scrollWidth + ' wide but the screen is ' + m.innerWidth);
      }
      const body = await page.evaluate(() => document.body.innerText);
      if (lang === 'ar') {
        ok(/أكل اتنقذ/.test(body), 'Arabic heading is on screen');
        ok(!/Food rescued/.test(body), 'English heading is gone');
        const found = await page.evaluate(LATIN_SWEEP);
        const leaks = found.filter((t) => !isData(t, dataStrings));
        ok(leaks.length === 0, 'untranslated text: ' + JSON.stringify(leaks.slice(0, 10)));
      } else {
        ok(/Food rescued from commercial kitchens/.test(body), 'English heading is on screen');
      }
      noOldCompost(body, 'the impact page in ' + lang);
      if (shotDir && lang === 'ar') {
        fs.mkdirSync(shotDir, { recursive: true });
        await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
        await new Promise((r) => setTimeout(r, 300));
        await page.screenshot({ path: path.join(shotDir, 'ar-impact-390.png'), fullPage: false });
      }
      await page.close();
    });
  }

  // ---------- the driver run sheet, as a phone page ----------
  await s.check('the driver run sheet follows the site language and fits a phone', async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => { try { localStorage.setItem('sg_lang', 'ar'); } catch (e) {} });
    await page.setCookie({ name: 'sg_sid', value: sessions.leader, url: base });
    await page.goto(base + '/api/leader/run-sheet', { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 500));
    const dir = await page.evaluate(() => document.documentElement.dir);
    const body = await page.evaluate(() => document.body.innerText);
    eq(dir, 'rtl', 'direction');
    ok(/ورقة مشوار الاستلام/.test(body), 'Arabic heading is on screen');
    const latin = body.replace(/#\d+/g, '')
      .split(/\s+/).filter((w) => /[A-Za-z]/.test(w) && !isData(w.replace(/[.,·—]/g, ''), dataStrings));
    ok(latin.length === 0, 'untranslated words on the run sheet: ' + JSON.stringify(latin.slice(0, 8)));
    for (const w of [320, 390]) {
      await page.setViewport({ width: w, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
      await new Promise((r) => setTimeout(r, 300));
      const m = await page.evaluate(MEASURE);
      ok(m.scrollWidth <= m.innerWidth + 1, w + 'px: page is ' + m.scrollWidth + ' wide but the screen is ' + m.innerWidth);
    }
    await page.close();
  });

  await s.check('desktop 1280 px layout is intact', async () => {
    const page = await open('admin', 'ar');
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
    await new Promise((r) => setTimeout(r, 600));
    const m = await page.evaluate(MEASURE);
    ok(m.scrollWidth <= m.innerWidth + 1, 'page is ' + m.scrollWidth + ' wide on a ' + m.innerWidth + ' screen');
    await page.close();
  });

  // مطبخ بيسجّل بنفسه بالنوع الافتراضي (kitchen): الشاشة كانت بتكسر لأن الكاتالوج
  // ما كانش فيه 'kitchen'، والشريط الأصفر بيقول له إنه مستني موافقة
  await s.check('a kitchen that registers itself gets a working screen and a waiting banner', async () => {
    const c = client(base);
    const made = await c.post('/api/fighters', { name: 'مطبخ مستني الموافقة', kind: 'kitchen', neighborhood: 'الدقي' });
    eq(made.status, 201, 'register');
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.setCookie({ name: 'sg_sid', value: c.cookie().replace(/^sg_sid=/, ''), url: base });
    await page.reload({ waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 1600));
    const bad = errors.filter((m) => /singular|Cannot read/.test(m));
    eq(bad.length, 0, 'the screen renders without a script error: ' + JSON.stringify(bad.slice(0, 2)));
    const strip = await page.evaluate(() => {
      const el = document.getElementById('sgPendingKitchen');
      return el ? el.innerText : '';
    });
    ok(/مستني موافقة/.test(strip), 'the waiting banner is on screen: ' + JSON.stringify(strip.slice(0, 60)));
    await page.close();
  });

  await browser.close();
  return s;
}

module.exports = { uiSuite };
