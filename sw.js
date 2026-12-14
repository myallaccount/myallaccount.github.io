// Fast start: Firebase files are kept on the phone; the site itself loads from the network
// (waits at most 1.2 s, then uses the saved copy while the new one downloads in the background).
const SHELL = 'am-shell-v3', LIB = 'am-lib-v1';
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) { if (k !== SHELL && k !== LIB) await caches.delete(k); }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === 'https://www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith((async () => {
      const c = await caches.open(LIB); const hit = await c.match(req); if (hit) return hit;
      const res = await fetch(req); if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone()).catch(() => {}); return res;
    })());
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(SHELL); const hit = await c.match(req);
    const net = fetch(req).then(res => { if (res && res.ok) c.put(req, res.clone()).catch(() => {}); return res; });
    if (!hit) return net.catch(() => Response.error());
    return Promise.race([net.catch(() => hit), new Promise(r => setTimeout(() => r(hit), 1200))]);
  })());
});
