const prefix = 'larpie-offline-';
const cacheName = prefix + '3';
const shell = ['/offline', '/offline.css', '/offline.js', '/brand/larpie-white.svg', '/brand/favicon.svg', '/dm-sans-latin-wght-normal.woff2', '/bricolage-grotesque-latin.woff2'];
const pages = new Set(['/', '/movies', '/tv', '/anime', '/live-tv', '/sports', '/following', '/offline', '/offline.html']);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET') return;
  if (request.mode === 'navigate' && pages.has(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match('/offline')) || Response.error();
    }));
  } else if (shell.slice(1).includes(url.pathname) && !url.search) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(request)) || Response.error();
    }));
  }
});
