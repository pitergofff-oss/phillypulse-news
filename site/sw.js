// Philly Pulse service worker: makes the site installable and opens it even with a weak connection.
// Pages always try the network first, so a new upload to Netlify shows up right away.
// v2: never hands Safari a redirected response (iPhone home-screen apps refuse those),
//     and always answers something, even offline with nothing saved.
const CACHE = 'pp-v2';
const SHELL = ['/', '/manifest.webmanifest', '/pics/icon-192.png', '/pics/icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// A response that came through a redirect is rebuilt as a plain one.
function clean(res) {
  if (!res || !res.redirected) return Promise.resolve(res);
  return res.blob().then(b => new Response(b, { status: res.status, statusText: res.statusText, headers: res.headers }));
}
const OFFLINE = '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>Philly Pulse</title><body style="font-family:system-ui,sans-serif;text-align:center;padding:60px 24px;color:#0f1b3d">' +
  '<h1 style="font-size:22px">Нет соединения</h1><p>Проверьте интернет и попробуйте ещё раз.</p>' +
  '<button onclick="location.reload()" style="font-size:17px;padding:12px 22px;border:0;border-radius:12px;background:#1E5BD8;color:#fff">Обновить</button></body></html>';
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;            // Firebase, news, fonts: straight to the network
  if (r.mode === 'navigate') {                          // the page itself: network first, saved copy if offline
    e.respondWith(
      fetch(r).then(clean).then(res => {
        if (res.ok && !res.redirected) { const c = res.clone(); caches.open(CACHE).then(x => x.put('/', c)); }
        return res;
      }).catch(() => caches.match('/').then(hit => hit ? clean(hit) : new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })))
    );
    return;
  }
  if (u.pathname.startsWith('/pics/')) {                // pictures: saved copy first, refreshed in the background
    e.respondWith(caches.match(r).then(hit => {
      const net = fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(r, c)); } return res; }).catch(() => hit || Response.error());
      return hit || net;
    }));
  }
});
