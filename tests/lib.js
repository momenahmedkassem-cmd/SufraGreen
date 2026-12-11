'use strict';
// Shared helpers for the SufraGreen test suite: starting throwaway servers,
// an HTTP client with a cookie jar, and a tiny check runner.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function suite(label) {
  const s = { label, pass: 0, fail: 0, failures: [] };
  s.check = async (name, fn) => {
    try {
      await fn();
      s.pass++;
      console.log('  PASS  ' + name);
    } catch (e) {
      s.fail++;
      const msg = (e && e.message) || String(e);
      s.failures.push(name + ' -- ' + msg);
      console.log('  FAIL  ' + name + '\n        ' + msg);
    }
  };
  return s;
}

function ok(value, what) {
  if (!value) throw new Error('expected ' + what);
}
function eq(actual, expected, what) {
  if (actual !== expected) throw new Error(what + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}
function includes(haystack, needle, what) {
  if (String(haystack).indexOf(needle) === -1) {
    throw new Error(what + ': expected to find ' + JSON.stringify(needle) + ' in ' + JSON.stringify(String(haystack).slice(0, 200)));
  }
}
function notIncludes(haystack, needle, what) {
  if (String(haystack).indexOf(needle) !== -1) throw new Error(what + ': did not expect ' + JSON.stringify(needle));
}

async function startServer({ port, dataDir, env = {}, label = 'server' }) {
  fs.mkdirSync(dataDir, { recursive: true });
  const child = spawn(process.execPath, ['--no-warnings', 'server/index.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(port),
      SG_DATA_DIR: dataDir,
      SG_LOG_LEVEL: 'silent',
      SG_TRUST_PROXY: '0',
      SG_COOKIE_SECURE: '0',
      SG_TIMEZONE: 'Africa/Cairo'
    }, env),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d.toString(); });
  child.stderr.on('data', (d) => { log += d.toString(); });
  const base = 'http://127.0.0.1:' + port;
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(label + ' exited before it was healthy:\n' + log);
    try {
      const r = await fetch(base + '/api/health');
      if (r.ok) return { base, child, log: () => log, stop: () => stopServer(child) };
    } catch (e) { /* not up yet */ }
    await sleep(150);
  }
  await stopServer(child);
  throw new Error(label + ' never became healthy:\n' + log);
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null) return resolve();
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    child.once('exit', finish);
    child.kill('SIGTERM');
    setTimeout(() => { try { child.kill('SIGKILL'); } catch (e) {} finish(); }, 4000);
  });
}

// One HTTP client = one browser-like cookie jar.
function client(base, opts = {}) {
  let jar = opts.cookie || '';
  async function req(method, p, body, extra = {}) {
    const headers = Object.assign({}, extra.headers || {});
    if (jar && extra.cookie !== null) headers.cookie = jar;
    if (body !== undefined && body !== null && typeof body !== 'string') headers['content-type'] = 'application/json';
    if (typeof extra.origin === 'string') headers.origin = extra.origin;
    else if (extra.origin !== false) headers.origin = base;
    const r = await fetch(base + p, {
      method,
      headers,
      body: body === undefined || body === null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
      redirect: 'manual'
    });
    const setCookies = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [];
    for (const c of setCookies) {
      const m = /^sg_sid=([^;]*)/.exec(c);
      if (m) jar = m[1] ? 'sg_sid=' + m[1] : '';
    }
    const buf = Buffer.from(await r.arrayBuffer());
    const text = buf.toString('utf8');
    let json = null;
    try { json = JSON.parse(text); } catch (e) {}
    return { status: r.status, headers: r.headers, text, json, buf, setCookies };
  }
  return {
    base,
    req,
    get: (p) => req('GET', p),
    post: (p, b) => req('POST', p, b),
    cookie: () => jar,
    setCookie: (v) => { jar = v; }
  };
}

// Make a backup now instead of waiting for the automatic one.
async function makeBackup(dataDir) {
  await new Promise((resolve) => {
    const child = spawn(process.execPath, ['--no-warnings', 'server/backup.js'], {
      cwd: ROOT,
      env: Object.assign({}, process.env, { SG_DATA_DIR: dataDir, SG_LOG_LEVEL: 'silent' }),
      stdio: ['ignore', 'pipe', 'pipe']
    });
    child.once('exit', () => resolve());
    setTimeout(() => { try { child.kill('SIGKILL'); } catch (e) {} resolve(); }, 15000);
  });
}

// A real PNG of the given size, built with zlib so the suite needs no image library.
// Pixel values vary so the file is comfortably over the server's 512-byte floor.
function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function makePng(size = 64) {
  const zlib = require('node:zlib');
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const i = row + 1 + x * 3;
      raw[i] = (x * 7 + y * 13) % 256;
      raw[i + 1] = (x * 29 + y * 3) % 256;
      raw[i + 2] = (x * 11 + y * 47) % 256;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolour
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

module.exports = { ROOT, sleep, suite, ok, eq, includes, notIncludes, startServer, stopServer, client, makeBackup, makePng };
