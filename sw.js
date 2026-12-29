const CACHE_NAME = "cashflow-ecosystem-v43";
const APP_FILES = [
  "./",
  "./index.html",
  "./stable-flow.html",
  "./fast-flow.html",
  "./growing-flow.html",
  "./year-flow.html",
  "./cumulative-flow.html",
  "./manifest.webmanifest",
  "./assets/potok-cash-logo.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/christmas-tree-2027.png",
  "./assets/contact-live-chat.webp",
  "./assets/contact-info.webp",
  "./assets/contact-besedka.webp",
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith("cashflow-ecosystem-") && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const requestUrl = new URL(request.url);

  // Never cache API responses: the shared chat must always read fresh data
  // from Railway PostgreSQL for every visitor.
  if (request.method !== "GET" || requestUrl.origin !== self.location.origin) return;
  if (requestUrl.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }).catch(() => caches.match(request).then(hit => hit || caches.match("./index.html")))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(hit => hit || fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    }))
  );
});
