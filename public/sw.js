/*
 * 勉強サーキット service worker: keeps what was loaded once on the device, so the next visit opens fast
 * (and works offline after the first visit).
 *  - /_next/static/* (file names change with every build): cache first, never stale
 *  - models, images, textures, audio, icons: from the cache at once, refreshed in the background
 *  - pages (navigation): network first (new versions show up), the cached page when offline
 * Cross-origin requests (Supabase etc.) are not touched.
 * Push: lap battle notices ("your opponent started studying", cloud/push.ts); a tap opens the battles tab.
 */
const VERSION = "v3"; // v3: models re-encoded with Meshopt (smaller)
const STATIC = `circuit-static-${VERSION}`;
const ASSETS = `circuit-assets-${VERSION}`;
const PAGES = `circuit-pages-${VERSION}`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([STATIC, ASSETS, PAGES]);
      for (const k of await caches.keys()) if (k.startsWith("circuit-") && !keep.has(k)) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

async function cacheFirst(req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req, event) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(req);
  const fresh = fetch(req)
    .then((res) => {
      if (res.ok && res.status === 200) cache.put(req, res.clone());
      return res;
    })
    .catch(() => undefined);
  if (hit) {
    event.waitUntil(fresh);
    return hit;
  }
  return (await fresh) ?? Response.error();
}

async function networkFirst(req) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req)) ?? (await cache.match(req, { ignoreSearch: true })) ?? Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // partial (range) requests, e.g. audio seeking: leave to the browser
  if (req.headers.has("range")) return;
  if (req.mode === "navigate") {
    event.respondWith(networkFirst(req));
    return;
  }
  if (url.pathname.includes("/_next/static/")) {
    event.respondWith(cacheFirst(req));
    return;
  }
  if (/\.(glb|webp|png|jpg|jpeg|svg|ico|m4a|mp3|json|woff2|webmanifest)$/i.test(url.pathname) || url.pathname.includes("/_next/image")) {
    event.respondWith(staleWhileRevalidate(req, event));
    return;
  }
  // RSC payloads (.txt) and the rest: network, cache as a fallback
  event.respondWith(networkFirst(req));
});

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { body: event.data ? event.data.text() : "" };
  }
  const scope = self.registration.scope;
  event.waitUntil(
    self.registration.showNotification(d.title || "勉強サーキット", {
      body: d.body || "",
      tag: d.tag,
      icon: `${scope}icons/icon-192.png`,
      badge: `${scope}icons/icon-192.png`,
      data: { url: new URL(d.url || "", scope).href },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of wins) {
        if (w.url.startsWith(self.registration.scope) && "focus" in w) {
          await w.focus();
          if ("navigate" in w) await w.navigate(url).catch(() => undefined);
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
