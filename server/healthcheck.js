'use strict';
// فحص سريع: النظام بيرد ولا لأ.
//   npm run healthcheck                                  (على نفس الجهاز اللي فيه السيرفر)
//   npm run healthcheck -- https://example.com/api/health (من أي مكان، زي SSH على الاستضافة)
const candidates = [];
if (process.argv[2]) candidates.push(process.argv[2]);
if (process.env.SG_HEALTH_URL) candidates.push(process.env.SG_HEALTH_URL);
candidates.push('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health');
if (process.env.SG_PUBLIC_URL) candidates.push(String(process.env.SG_PUBLIC_URL).replace(/\/+$/, '') + '/api/health');

(async () => {
  for (const url of candidates) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      const j = await r.json();
      console.log(JSON.stringify(j, null, 2));
      process.exit(j.ok ? 0 : 1);
    } catch (e) {
      console.error('  tried ' + url + ' — ' + e.message);
    }
  }
  console.error('\n  مفيش عنوان رد. لو إنت على الاستضافة، جرّب:\n    npm run healthcheck -- https://<your-site>/api/health\n  أو افتح /status في المتصفح.\n');
  process.exit(1);
})();
