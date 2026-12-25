/*
 * Keeps the app itself (index.html and its hashed assets) so it opens offline, and opens at once
 * while a sleeping host wakes up. Nothing else: boards come from the Apollo snapshot, unsent edits
 * from the outbox, and /graphql is never touched.
 */
const CACHE = 'driftboard-shell';
/** A healthy server answers well within this; past it, the last good copy opens instead. */
const PATIENCE_MS = 1500;

/** Store index.html only after everything it names, so the cached copy can always start. */
async function keep(response) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const assets = [...new Set(html.match(/\/assets\/[^"']+/g) ?? [])];
  await Promise.all(assets.map(async a => (await cache.match(a)) ?? cache.add(a)));
  await cache.put('/', response);
  const current = new Set(['/', ...assets]);
  for (const request of await cache.keys())
    if (!current.has(new URL(request.url).pathname)) await cache.delete(request);
}

async function page(event) {
  const cached = await caches.match('/', { cacheName: CACHE });
  const fresh = fetch(event.request).then(response => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`); // e.g. the host still starting
    event.waitUntil(keep(response.clone()).catch(() => undefined));
    return response;
  });
  if (!cached) return fresh.catch(() => fetch(event.request));
  const patience = new Promise(resolve => setTimeout(resolve, PATIENCE_MS, cached));
  return Promise.race([fresh, patience]).catch(() => cached);
}

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(fetch('/').then(keep));
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && !url.pathname.startsWith('/graph')) {
    event.respondWith(page(event));
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request, { cacheName: CACHE }).then(hit => hit ?? fetch(request))
    );
  }
});
