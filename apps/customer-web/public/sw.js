/*
 * Ramnagar Eats customer PWA service worker.
 *
 * - Caches only same-origin static assets.
 * - Never caches API, auth, admin, checkout, order, or authenticated requests.
 * - Uses network-first navigation with an offline fallback page.
 * - Handles FCM/web push notifications with an allowlisted internal destination.
 */

const CACHE_PREFIX = "ramnagar-static-";
const CACHE_VERSION = "v3";
const STATIC_CACHE = `${CACHE_PREFIX}${CACHE_VERSION}`;
const OFFLINE_URL = "/offline.html";
const PRECACHE_URLS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/favicon.ico",
  "/logo.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-192.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
];

const STATIC_DESTINATIONS = new Set(["style", "script", "font", "image", "manifest"]);

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch((error) => console.warn("[sw] Precache failed:", error)),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function isPrivatePath(pathname) {
  return (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/oauth") ||
    pathname.startsWith("/checkout") ||
    pathname.startsWith("/orders") ||
    pathname.startsWith("/order/") ||
    pathname.startsWith("/profile") ||
    pathname.startsWith("/addresses")
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.headers.has("authorization")) return;
  if (isPrivatePath(url.pathname)) return;

  // Navigations: always try the network first. If offline, show the fallback page.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const fallback = await caches.match(OFFLINE_URL);
        return fallback || new Response("You are offline. Please reconnect and try again.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }),
    );
    return;
  }

  const isStaticAsset =
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/icons/") ||
    PRECACHE_URLS.includes(url.pathname) ||
    STATIC_DESTINATIONS.has(request.destination);
  if (!isStaticAsset) return;

  // Static assets: cache-first, then update the cache from the network.
  event.respondWith(
    caches.open(STATIC_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok && response.type === "basic") {
          cache.put(request, response.clone()).catch(() => undefined);
        }
        return response;
      } catch (error) {
        return cached || Promise.reject(error);
      }
    }),
  );
});

/* ---------------- Notifications (Plans 12–15) ---------------- */

const NOTIFICATION_TYPES = new Set(["ORDER_UPDATE", "ANNOUNCEMENT", "PROMOTION"]);
const ALLOWED_PATHS = [
  /^\/$/,
  /^\/restaurants$/,
  /^\/restaurant\/[A-Za-z0-9_-]+$/,
  /^\/orders$/,
  /^\/orders\/[A-Za-z0-9_-]+$/,
  /^\/addresses$/,
  /^\/cart$/,
  /^\/checkout$/,
  /^\/delivery$/,
  /^\/delivery\/[A-Za-z0-9_-]+$/,
  /^\/profile$/,
];

function safeNotificationUrl(raw) {
  if (typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "/";
  try {
    const url = new URL(trimmed, self.location.origin);
    if (url.origin !== self.location.origin) return "/";
    if (url.search) return "/";
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : "/";
    if (path === "/profile") {
      if (url.hash === "" || url.hash === "#notifications") return `/profile${url.hash}`;
      return "/";
    }
    if (url.hash) return "/";
    return ALLOWED_PATHS.some((pattern) => pattern.test(path)) ? path : "/";
  } catch {
    return "/";
  }
}

function readText(value, maxLength, fallback) {
  if (typeof value !== "string") return fallback;
  const text = value.trim().slice(0, maxLength);
  return text || fallback;
}

function parsePushPayload(data) {
  let root = null;
  try {
    root = data.json();
  } catch (error) {
    root = null;
  }
  if (!root || typeof root !== "object") return {};
  const notification = root.notification && typeof root.notification === "object" ? root.notification : {};
  const inner = root.data && typeof root.data === "object" ? root.data : {};
  return { ...root, ...notification, ...inner };
}

function notificationOptions(payload) {
  const rawType = typeof payload.type === "string" && NOTIFICATION_TYPES.has(payload.type) ? payload.type : "ANNOUNCEMENT";
  const title = readText(payload.title, 80, "Ramnagar Eats");
  const body = readText(payload.body, 200, "Open the app for the latest update.");
  const url = safeNotificationUrl(payload.url);
  const tag = readText(payload.tag, 120, `ramnagar-${rawType.toLowerCase()}`);
  const image = typeof payload.image === "string" && /^https?:\/\//i.test(payload.image) ? payload.image : "";
  return {
    title,
    options: {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      ...(image ? { image } : {}),
      tag,
      renotify: false,
      data: { url, type: rawType },
    },
  };
}

self.addEventListener("push", (event) => {
  if (!event.data) return;
  // Malformed payloads still show a safe generic notification.
  let parsed = {};
  try {
    parsed = parsePushPayload(event.data);
  } catch (error) {
    parsed = {};
  }
  const { title, options } = notificationOptions(parsed);
  event.waitUntil(self.registration.showNotification(title, options).catch(() => undefined));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = event.notification.data && event.notification.data.url;
  const url = safeNotificationUrl(rawUrl);
  const targetUrl = new URL(url, self.location.origin);

  event.waitUntil(
    (async () => {
      const windowClients = await clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windowClients) {
        try {
          const clientUrl = new URL(client.url);
          if (
            clientUrl.origin === targetUrl.origin &&
            clientUrl.pathname === targetUrl.pathname &&
            clientUrl.search === targetUrl.search &&
            clientUrl.hash === targetUrl.hash
          ) {
            return client.focus();
          }
        } catch (error) {
          /* ignore malformed client URL */
        }
      }

      const existing = windowClients.find((client) => {
        try {
          return new URL(client.url).origin === self.location.origin;
        } catch (error) {
          return false;
        }
      });
      if (existing && "navigate" in existing) {
        try {
          const navigated = await existing.navigate(targetUrl.href);
          return (navigated || existing).focus();
        } catch (error) {
          /* fall through to openWindow */
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl.href);
      }
      return undefined;
    })(),
  );
});
