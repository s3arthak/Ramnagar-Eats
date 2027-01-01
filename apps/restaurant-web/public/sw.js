/*
 * Ramnagar Eats restaurant PWA service worker.
 *
 * - Caches only same-origin static assets.
 * - Never caches API, auth, admin pages, or authenticated requests.
 * - Uses network-first navigation with an offline fallback page.
 * - Handles FCM/web push notifications (new orders and order updates such as delivered).
 */

const CACHE_PREFIX = "ramnagar-restaurant-static-";
const CACHE_VERSION = "v3";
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

/* ---------------- Notifications ---------------- */

const ALLOWED_PATHS = [
  /^\/$/,
  /^\/login$/,
  /^\/dashboard$/,
  /^\/orders$/,
  /^\/menu$/,
  /^\/notifications$/,
  /^\/help$/,
  /^\/restaurant$/,
  /^\/admin(\/[A-Za-z0-9_-]+)?$/,
];

function safeNotificationUrl(raw) {
  if (typeof raw !== "string") return "/orders";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "/orders";
  try {
    const url = new URL(trimmed, self.location.origin);
    if (url.origin !== self.location.origin) return "/orders";
    if (url.search || url.hash) return "/orders";
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : "/";
    return ALLOWED_PATHS.some((pattern) => pattern.test(path)) ? path : "/orders";
  } catch (error) {
    return "/orders";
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

function notificationFor(payload) {
  const type = typeof payload.type === "string" ? payload.type : "ORDER_UPDATE";
  const orderId = typeof payload.orderId === "string" ? payload.orderId : "";
  const title = readText(payload.title, 80, type === "NEW_ORDER" ? "New order!" : "Ramnagar Eats");
  const body = readText(payload.body, 200, type === "NEW_ORDER" ? "Tap to accept now!" : "Open the app for details.");
  const url = safeNotificationUrl(payload.url);
  const tag = readText(payload.tag, 120, orderId ? `order-${orderId}` : `ramnagar-${type.toLowerCase()}`);
  const image = typeof payload.image === "string" && /^https?:\/\//i.test(payload.image) ? payload.image : "";

  if (type === "NEW_ORDER") {
    return {
      title,
      options: {
        body,
        icon: "/icons/icon-192.png",
        badge: "/badge-72.png",
        ...(image ? { image } : {}),
        tag,
        renotify: true,
        requireInteraction: true,
        vibrate: [500, 200, 500, 200, 500, 200, 500],
        data: { url, orderId, type },
      },
    };
  }

  return {
    title,
    options: {
      body,
      icon: "/icons/icon-192.png",
      badge: "/badge-72.png",
      ...(image ? { image } : {}),
      tag,
      renotify: false,
      data: { url, orderId, type },
    },
  };
}

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let parsed = {};
  try {
    parsed = parsePushPayload(event.data);
  } catch (error) {
    parsed = {};
  }
  const { title, options } = notificationFor(parsed);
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
          if (clientUrl.origin === targetUrl.origin && clientUrl.pathname === targetUrl.pathname) {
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
