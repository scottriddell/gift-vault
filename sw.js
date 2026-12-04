const cacheName = 'giftvault-v2';
const shell = [
  './', './index.html', './styles.css', './manifest.webmanifest', './icons/icon.svg',
  './src/app.js', './src/dates.js', './src/model.js', './src/db.js', './src/photos.js',
];
const shellUrls = new Set(shell.map(path => new URL(path, self.location).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('giftvault-') && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const requestUrl = new URL(event.request.url);
  requestUrl.search = '';
  requestUrl.hash = '';
  if (!shellUrls.has(requestUrl.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(requestUrl.href)) ?? fetch(event.request);
  })());
});
