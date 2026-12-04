/* Кэш оболочки и данных расписания для работы без интернета (iOS 27 Glass v3). */
const CACHE = "ak-schedule-v3";
const SHELL = [
  "./",
  "index.html",
  "styles.css",
  "app.js",
  "manifest.webmanifest",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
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

  const isStaticIcon = url.pathname.includes("/icons/");

  if (isStaticIcon) {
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

  // Network-first с откатом в кэш при офлайне: обновления на GitHub Pages видны сразу
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      try {
        const resp = await fetch(req);
        if (resp && resp.ok) cache.put(req, resp.clone());
        return resp;
      } catch {
        const cached = await cache.match(req);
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
