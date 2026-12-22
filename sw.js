const CACHE_NAME = "cashflow-ecosystem-v23";
const APP_FILES = [
  "./",
  "./index.html",
  "./fast-flow-super-fast-flow.html",
  "./growing-flow.html",
  "./stable-flow.html",
  "./vip-fast-flow.html",
  "./year-flow.html",
  "./cumulative-flow.html",
  "./manifest.webmanifest",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/contact-live-chat.png",
  "./assets/contact-info.png",
  "./assets/contact-besedka.png",
  "./assets/contact-personal.png",
  "./assets/cashflow-monitor-logo.png",
  "./assets/ecr-donate-logo.png",
  "./assets/litecoin-donate-logo.png",
  "./assets/usdt-donate-logo.png",
  "./assets/usdc-donate-logo.png"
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
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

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
