// Service worker : appli disponible hors ligne, dernières prévisions en cache
const CACHE = 'dzm-v37';
const API_CACHE = 'dzm-api';
const SHELL = ['/', '/index.html', '/icon.svg?v=3', '/manifest.webmanifest'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== API_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.pathname.startsWith('/admin') || url.pathname.endsWith('.apk')) return; // jamais par le service worker
  if (url.pathname.startsWith('/api/push') || url.pathname.startsWith('/api/report') || url.pathname === '/api/version') return; // jamais en cache
  if (url.pathname.startsWith('/api/') || e.request.mode === 'navigate') {
    // réseau d'abord, cache en secours (hors ligne) ; cache des API limité à 30 entrées
    e.respondWith(fetch(e.request).then((r) => {
      if (r.ok) {
        const copy = r.clone();
        caches.open(url.pathname.startsWith('/api/') ? API_CACHE : CACHE).then(async (c) => {
          await c.put(e.request, copy);
          if (url.pathname.startsWith('/api/')) { const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - 30))) c.delete(k); }
        });
      }
      return r;
    }).catch(() => caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
    if (r.ok && url.origin === location.origin) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  })));
});

// Alertes poussées par le serveur
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'DZ Météo', body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'DZ Météo', { body: d.body || '', tag: d.tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { url: d.url || '/', k: d.k } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const k = e.notification.data && e.notification.data.k;
  if (k) fetch('/api/push/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k }) }).catch(() => {});
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => { const c = cs.find((x) => new URL(x.url).pathname.startsWith(url)); return c ? c.focus() : self.clients.openWindow(url); }));
});
