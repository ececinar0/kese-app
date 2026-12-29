// Uygulama dosyalarını önbelleğe alır. Kullanıcı verisi IndexedDB'dedir; burada asla silinmez.
importScripts('js/version.js');
const C = 'kese-' + self.KESE_VERSION;
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'fonts/hanken-latin.woff2', 'fonts/hanken-latin-ext.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-180.png', ...['version', 'util', 'engine', 'store', 'state', 'ui', 'charts', 'io', 'forms', 'views', 'app'].map(f => `js/${f}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('kese-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => { const c = await caches.open(C); return (await c.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' && await c.match('index.html')) || fetch(e.request); })());
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l[0] ? l[0].focus() : self.clients.openWindow('./'))); });
// Arka plan denetimi (yalnız destekleyen Android tarayıcıları). Şifreli veriye erişemez; sadece tarihleri görür.
self.addEventListener('periodicsync', e => { if (e.tag === 'odeme') e.waitUntil(remind()); });
const kv = (mode, fn) => new Promise((ok, no) => { const q = indexedDB.open('kese', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onerror = () => no(q.error); q.onsuccess = () => { const t = q.result.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => { q.result.close(); ok(r.result); }; t.onerror = () => no(t.error); }; });
async function remind() {
  const r = await kv('readonly', s => s.get('reminders')); if (!r) return;
  const d = new Date(), iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`, t = iso(d); if (r.last === t) return; d.setDate(d.getDate() + r.days); const lim = iso(d), n = r.dates.filter(x => x >= t && x <= lim).length; if (!n) return;
  await self.registration.showNotification('Kese', { body: `Yaklaşan ${n} ödemeniz var.`, icon: 'icons/icon-192.png', tag: 'kese' }); await kv('readwrite', s => s.put({ ...r, last: t }, 'reminders'));
}
