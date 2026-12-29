// Pages come from the network first, so a new release shows at once. Hashed files come from the cache first. Weather requests are never cached here.
const C = 'app-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const save = (r) => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then((c) => c.put(e.request, k))); } return r; };
  if (u.pathname.includes('/assets/')) e.respondWith(caches.match(e.request).then((h) => h || fetch(e.request).then(save)));
  else e.respondWith(fetch(e.request).then(save).catch(() => caches.match(e.request).then((h) => h || caches.match('./'))));
});
