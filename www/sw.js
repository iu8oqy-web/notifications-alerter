const CACHE_NAME = "backup-monitor-v1";
const ASSETS = ["./", "./index.html", "./style.css", "./app.js", "./manifest.json"];

// Install: cache assets
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

// Activate: cleanup old caches
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Fetch: intercept /share for Share Target, serve cached for offline
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);

  // Share Target: redirect /share?text=... to /?shared=...
  if (url.pathname === "/share" || url.pathname.endsWith("/share")) {
    const text = url.searchParams.get("text") || "";
    const title = url.searchParams.get("title") || "";
    const sharedData = encodeURIComponent(title + "\n" + text);
    e.respondWith(Response.redirect(`./?shared=${sharedData}`, 303));
    return;
  }

  // Normal fetch with cache fallback
  e.respondWith(
    fetch(e.request)
      .then((response) => {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
        return response;
      })
      .catch(() => caches.match(e.request))
  );
});
