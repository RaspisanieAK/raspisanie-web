/* Расписание АК — Service Worker (iOS 27 PWA v8 (1.1.0-beta)). */
const CACHE = "ak-schedule-ios27-v8";
const SHELL = [
  "./",
  "index.html",
  "styles.css?v=2708",
  "app.js?v=2708",
  "manifest.webmanifest",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/emblem-ak.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isIcon = url.pathname.includes("/icons/");
  if (isIcon) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const resp = await fetch(req).catch(() => null);
        if (resp && resp.ok) cache.put(req, resp.clone());
        return resp || new Response("", { status: 404 });
      })
    );
    return;
  }

  // Network-first: любые обновления HTML/CSS/JS/расписания видны сразу, без застревания старого кэша
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      try {
        const resp = await fetch(req, { cache: "no-cache" });
        if (resp && resp.ok) cache.put(req, resp.clone());
        return resp;
      } catch {
        const cached = await cache.match(req) || await cache.match(url.pathname);
        if (cached) return cached;
        if (req.mode === "navigate") {
          const shell = await cache.match("index.html");
          if (shell) return shell;
        }
        return new Response("Нет сети", { status: 503, statusText: "Offline" });
      }
    })
  );
});
