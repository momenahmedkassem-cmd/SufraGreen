'use strict';
// إشعارات الويب (Web Push) من غير أي مكتبة خارجية:
// مفتاح VAPID من نوع P-256، وتوقيع JWT بـ ES256، وإرسال للـ endpoint.
// الإشعار نفسه بيتبعت من غير محتوى (payload-less)، والـ service worker بيسأل
// السيرفر عن آخر حاجة تحصل ويوريها — كده مش محتاجين تشفير payload.
const crypto = require('node:crypto');

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s) {
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
  return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

// مفتاح VAPID جديد: بيرجع نصين base64url (عام وخاص)
function generateVapidKeys() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    publicKey: b64url(ecdh.getPublicKey()),
    privateKey: b64url(ecdh.getPrivateKey())
  };
}

// JWT موقّع بالمفتاح الخاص، صالح للساعة الجاية
function vapidToken(endpoint, keys, subject, nowMs) {
  const aud = new URL(endpoint).origin;
  const header = { typ: 'JWT', alg: 'ES256' };
  const payload = {
    aud: aud,
    exp: Math.floor((nowMs || Date.now()) / 1000) + 12 * 3600,
    sub: subject || 'mailto:owner@sufragreen.alwaysdata.net'
  };
  const signingInput = b64url(JSON.stringify(header)) + '.' + b64url(JSON.stringify(payload));
  const key = crypto.createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', d: keys.privateKey, x: fromB64url(keys.publicKey).slice(1, 33).toString('base64url'), y: fromB64url(keys.publicKey).slice(33, 65).toString('base64url') },
    format: 'jwk'
  });
  const sig = crypto.sign('sha256', Buffer.from(signingInput), { key, dsaEncoding: 'ieee-p1363' });
  return signingInput + '.' + b64url(sig);
}

function verifyVapidToken(token, publicKeyB64url) {
  const [h, p, s] = String(token).split('.');
  if (!h || !p || !s) return false;
  const raw = fromB64url(publicKeyB64url);
  const jwk = { kty: 'EC', crv: 'P-256', x: raw.slice(1, 33).toString('base64url'), y: raw.slice(33, 65).toString('base64url') };
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  return crypto.verify('sha256', Buffer.from(h + '.' + p), { key, dsaEncoding: 'ieee-p1363' }, fromB64url(s));
}

// إرسال إشعار فاضي المحتوى لجهاز مشترك
async function sendPush(subscription, keys, opts) {
  const endpoint = subscription.endpoint;
  const token = vapidToken(endpoint, keys, (opts && opts.subject) || 'mailto:owner@sufragreen.alwaysdata.net');
  const headers = {
    TTL: String((opts && opts.ttl) || 3600),
    Authorization: 'vapid t=' + token + ', k=' + keys.publicKey,
    'Content-Length': '0'
  };
  if (opts && opts.topic) headers.Topic = String(opts.topic).slice(0, 32);
  const res = await fetch(endpoint, { method: 'POST', headers });
  return { ok: res.ok, status: res.status };
}

module.exports = { generateVapidKeys, vapidToken, verifyVapidToken, sendPush, b64url, fromB64url };
