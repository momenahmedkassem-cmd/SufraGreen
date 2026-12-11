/* service worker لإشعارات سفرة خضراء — بيشتغل من غير أي مكتبة */
self.addEventListener('install', function (e) { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

// الإشعار بيوصل من غير محتوى، فبنسأل السيرفر عن آخر حاجة
self.addEventListener('push', function (event) {
  event.waitUntil((async function () {
    let title = 'سفرة خضراء';
    let body = 'فيه تحديث جديد';
    let link = '/';
    try {
      const r = await fetch('/api/push/pending', { credentials: 'same-origin' });
      if (r.ok) {
        const d = await r.json();
        if (d && d.item) { title = d.item.title || title; body = d.item.body || body; link = d.item.link || link; }
      }
    } catch (e) { /* من غير الشبكة بنوري إشعار عام */ }
    await self.registration.showNotification(title, {
      body: body,
      dir: 'rtl',
      lang: 'ar',
      data: { link: link }
    });
  })());
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || '/';
  event.waitUntil((async function () {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if (c.url.indexOf(self.location.origin) === 0) { c.focus(); c.navigate(link); return; } }
    await self.clients.openWindow(link);
  })());
});
