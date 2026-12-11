/* =============================================================================
 * sw.js — Service Worker cho VisionBox × Lilyzono (Cloudflare Pages)
 *  - Cache tĩnh stale-while-revalidate cho CSS/JS/font/icon để mở trang tức thì
 *  - HTML network-first + fallback cache khi mất mạng
 *  - Tự động kích hoạt phiên bản mới (skipWaiting + clients.claim)
 *  - Periodic Background Sync ('vx-latest') để tự cập nhật chương mới nhất nền
 * ========================================================================== */
const BUILD_VER = 'vx-3fb85ef428';
const CACHE_SHELL = 'vx-shell-' + BUILD_VER;
const CACHE_DATA = 'vx-data';

const PRECACHE = [
  '/',
  '/index.html',
  '/library.html',
  '/studio.html',
  '/batch.html',
  '/merge.html',
  '/styles.css',
  '/vb-extra.css',
  '/assets/vx-theme.css',
  '/assets/vx-shell.js',
  '/assets/vx-library.css',
  '/assets/vx-library.js',
  '/icon.png',
  '/manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_SHELL).then((c) => c.addAll(PRECACHE).catch(() => {}))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith('vx-shell-') && k !== CACHE_SHELL).map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/__vx/')) return;

  const isHTML = req.mode === 'navigate' || /\.html$/i.test(url.pathname) || url.pathname === '/';
  if (isHTML) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          const c = await caches.open(CACHE_SHELL);
          c.put(req, fresh.clone()).catch(() => {});
        }
        return fresh;
      } catch (_) {
        const cached = await caches.match(req);
        return cached || caches.match('/index.html');
      }
    })());
    return;
  }

  // Static assets: stale-while-revalidate
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_SHELL);
    const hit = await cache.match(req);
    const net = fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    }).catch(() => hit);
    return hit || net;
  })());
});

async function runBackgroundLatestCheck() {
  try {
    const dc = await caches.open(CACHE_DATA);
    const fRes = await dc.match('/__vx/follows.json');
    if (!fRes) return;
    const { follows, notify } = await fRes.json();
    if (!Array.isArray(follows) || !follows.length) return;
    const res = await fetch('/api/latest', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        items: follows.slice(0, 40).map((f) => ({
          id: f.id, idMal: f.idMal, titles: f.titles, year: f.year,
          chapters: f.chapters, muId: f.muId, mdId: f.mdId
        }))
      })
    });
    if (!res.ok) return;
    const data = await res.json();
    await dc.put('/__vx/latest.json', new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } }));

    if (notify && self.registration && self.registration.showNotification) {
      const byId = new Map(follows.map((f) => [String(f.id), f]));
      for (const r of data.results || []) {
        const prev = byId.get(String(r.id));
        if (prev && r.latest != null && prev.latest != null && r.latest > prev.latest) {
          await self.registration.showNotification('Chương mới: ' + (prev.name || 'Tủ truyện'), {
            body: `Đã có chương ${r.latest}`,
            icon: prev.cover || '/icon.png',
            tag: 'vx-' + r.id
          }).catch(() => {});
        }
      }
    }

    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((cl) => cl.postMessage({ type: 'vx-latest' }));
  } catch (_) {}
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'vx-latest') event.waitUntil(runBackgroundLatestCheck());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const cl of clients) {
      if ('focus' in cl) { cl.navigate('/library.html').catch(() => {}); return cl.focus(); }
    }
    if (self.clients.openWindow) return self.clients.openWindow('/library.html');
  })());
});
