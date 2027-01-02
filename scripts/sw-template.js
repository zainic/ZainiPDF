// Generated per production build. Only public app resources are cached.
const VERSION = __CACHE_VERSION__;
const FILES = __PRECACHE_FILES__;
const ROOT = new URL(self.registration.scope);
const PREFIX = "zainipdf:" + ROOT.pathname + ":";
const CACHE = PREFIX + VERSION;
const urls = FILES.map((path) => new URL(path, ROOT).href);
const known = new Set(urls);
const home = new URL("index.html", ROOT).href;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        // Install the complete editor atomically. Avoid the HTTP cache so a new
        // HTML document can never be paired with older hashed JavaScript.
        await cache.addAll(
          urls.map((url) => new Request(url, { cache: "reload" })),
        );
      } catch (error) {
        await caches.delete(CACHE);
        throw error;
      }
    })(),
  );
  // An update waits until the old app closes or the user explicitly applies it.
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Retain the previous build's hashed scripts for already-open tabs.
      // The updated app uses only the current generation for navigation.
      const previous = (await caches.keys()).filter(
        (key) => key.startsWith(PREFIX) && key !== CACHE,
      );
      for (const key of previous.slice(0, -1)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") event.waitUntil(self.skipWaiting());
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== ROOT.origin || !url.pathname.startsWith(ROOT.pathname))
    return;
  if (
    request.mode === "navigate" &&
    (url.pathname === ROOT.pathname || url.pathname === new URL(home).pathname)
  ) {
    event.respondWith(
      caches
        .open(CACHE)
        .then(async (cache) => (await cache.match(home)) || fetch(request)),
    );
    return;
  }
  // No local documents, blobs, external requests or arbitrary URLs are cached.
  if (!known.has(url.href)) {
    if (url.pathname.startsWith(new URL("assets/", ROOT).pathname)) {
      event.respondWith(
        (async () => {
          for (const key of (await caches.keys())
            .filter((k) => k.startsWith(PREFIX) && k !== CACHE)
            .reverse()) {
            const hit = await (await caches.open(key)).match(request);
            if (hit) return hit;
          }
          return fetch(request);
        })(),
      );
    }
    return;
  }
  event.respondWith(
    caches
      .open(CACHE)
      .then(async (cache) => (await cache.match(request)) || fetch(request)),
  );
});
