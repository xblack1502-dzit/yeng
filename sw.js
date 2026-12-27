// Ưu tiên bản mới trên mạng; mất mạng thì mở bản đã lưu.
const C = 'yeng-10';
const F = ['./', 'index.html', 'style.css', 'js/app.js', 'js/catalog.js', 'js/gemini.js', 'js/player.js', 'js/practice.js', 'js/recorder.js', 'js/share.js', 'js/store.js', 'js/text.js', 'icons/bird.svg', 'icons/icon.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('yeng-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
