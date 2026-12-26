const CACHE_PREFIX = "ramnagar-restaurant-static-";
const CACHE_VERSION = "v2";
const STATIC_CACHE = `${CACHE_PREFIX}${CACHE_VERSION}`;
const OFFLINE_URL = "/offline.html";
const PRECACHE_URLS = [OFFLINE_URL, "/manifest.webmanifest", "/favicon.ico", "/logo.png"];

const STATIC_DESTINATIONS = new Set(["style", "script", "font", "image", "manifest"]);

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_URLS)).catch((e) => console.warn("[sw]", e)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== STATIC_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

function isPrivatePath(pathname) {
  return (
    pathname === "/api" || pathname.startsWith("/api/") ||
    pathname.startsWith("/admin") || pathname.startsWith("/auth") ||
    pathname.startsWith("/login") || pathname.startsWith("/oauth") ||
    pathname.startsWith("/dashboard") || pathname.startsWith("/orders") ||
    pathname.startsWith("/menu") || pathname.startsWith("/restaurant") ||
    pathname.startsWith("/profile")
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.headers.has("authorization")) return;
  if (isPrivatePath(url.pathname)) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => {
      const fallback = await caches.match(OFFLINE_URL);
      return fallback || new Response("You are offline. Please reconnect.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }));
    return;
  }

  const isStaticAsset =
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/icons/") ||
    PRECACHE_URLS.includes(url.pathname) ||
    STATIC_DESTINATIONS.has(request.destination);
  if (!isStaticAsset) return;

  event.respondWith(caches.open(STATIC_CACHE).then(async (cache) => {
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") cache.put(request, response.clone()).catch(() => undefined);
      return response;
    } catch (error) {
      return cached || Promise.reject(error);
    }
  }));
});