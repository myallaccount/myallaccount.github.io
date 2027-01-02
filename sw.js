// App shell: precache core static files for offline launch;
// network-first for those files so updates arrive quickly, cache
// fallback when offline.
//
// Cache policy (strict allowlist): ONLY the static app files below are
// ever cached, and only same-origin. API paths (/v1/..., or any other
// same-origin path) are never intercepted for caching — they always go
// straight to the network, so a stale OTP/session/API response can
// never be replayed from cache. The one cross-origin exception is the
// versioned Firebase JS library on gstatic (immutable static code).
const SHELL = 'am-shell-v8', LIB = 'am-lib-v1';
const PRECACHE = ['./', './index.html', './config.js', './firebase-config.js', './manifest.json', './icon-192.png', './icon-512.png'];
// Exact pathnames (relative to the SW scope, so subpath hosting such
// as GitHub Pages /repo/app/ works) that may be cached, with the
// content types accepted for each. Anything else: network only.
const STATIC_FILES = {
  '': ['text/html'],
  'index.html': ['text/html'],
  'config.js': ['javascript', 'ecmascript', 'text/plain'],
  'firebase-config.js': ['javascript', 'ecmascript', 'text/plain'],
  'manifest.json': ['json'],
  'icon-192.png': ['image/png'],
  'icon-512.png': ['image/png'],
};
function staticRelPath(url) {
  const scopePath = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scopePath)) return null;
  const rel = url.pathname.slice(scopePath.length);
  return Object.prototype.hasOwnProperty.call(STATIC_FILES, rel) ? rel : null;
}
function cacheableStatic(rel, res) {
  if (!res || !res.ok) return false;
  const type = (res.headers.get('content-type') || '').toLowerCase();
  if (!type) return false;
  // Reject e.g. an HTML error/SPA-fallback page served for config.js,
  // or a JSON API body: only the expected static type is cached.
  return STATIC_FILES[rel].some(t => type.includes(t));
}
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await Promise.allSettled(PRECACHE.map(u => c.add(u)));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) { if (k !== SHELL && k !== LIB) await caches.delete(k); }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin === 'https://www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith((async () => {
      const c = await caches.open(LIB); const hit = await c.match(req); if (hit) return hit;
      const res = await fetch(req);
      if (res && (res.ok || res.type === 'opaque')) {
        c.put(req, res.clone()).catch(err => console.warn('[AM] sw: library cache put failed:', String((err && err.message) || err)));
      }
      return res;
    })());
    return;
  }
  if (url.origin !== location.origin) return;
  const rel = staticRelPath(url);
  if (rel === null) return; // API (/v1/...), data, anything not allowlisted: network only, never cached
  // Cache under the clean URL (no query string) so ?v=... variants
  // cannot pollute or fragment the shell cache.
  const cacheKey = new URL(url.pathname, url.origin).href;
  e.respondWith((async () => {
    const c = await caches.open(SHELL);
    try {
      const res = await fetch(req);
      if (cacheableStatic(rel, res)) {
        c.put(cacheKey, res.clone()).catch(err => console.warn('[AM] sw: shell cache put failed:', String((err && err.message) || err)));
      }
      return res;
    } catch (err) {
      const hit = await c.match(cacheKey);
      if (hit) return hit;
      // SPA fallback only for page navigations: serving index.html for
      // config.js / firebase-config.js would break module loading with
      // a confusing syntax error instead of a clean network failure.
      if (req.mode === 'navigate') {
        const shell = await c.match(new URL('index.html', self.registration.scope).href);
        if (shell) return shell;
      }
      throw err;
    }
  })());
});
