// Offline support: app shell is cached; market data is network-first; Supabase calls are never cached.
const VERSION = "pb-v10";
const SHELL = ["./", "index.html", "css/app.css", "js/app.js", "js/i18n.js", "js/data.js", "js/engine.js", "js/charts.js", "js/store.js", "js/config.js", "js/library.js",
  "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js"];

self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.hostname.endsWith("supabase.co")) return;
  const sameOrigin = url.origin === location.origin;
  if (!sameOrigin && url.hostname !== "cdn.jsdelivr.net") return;
  // network first (fresh code and prices), fall back to cache when offline
  // same-origin files are revalidated with the server every time, so a new version shows up on the next load
  e.respondWith(fetch(e.request, sameOrigin ? { cache: "no-cache" } : {}).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("index.html"))));
});
