importScripts("https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyA4Pwa60nitljXJfXqOk_Db9Uk_kXJ5GcU",
  authDomain: "ramnagareats-e6c86.firebaseapp.com",
  projectId: "ramnagareats-e6c86",
  messagingSenderId: "1096595635045",
  appId: "1:1096595635045:web:55dcb683962ea236a63f8c",
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  if (!payload.data || payload.data.type !== "NEW_ORDER") return;

  const { title, body, orderId, url, image } = payload.data;

  return self.registration.showNotification(title || "New Order!", {
    body: body || "Tap to accept now!",
    icon: "/icons/icon-192.png",
    badge: "/badge-72.png",
    ...(image ? { image } : {}),
    tag: `order-${orderId}`,
    renotify: true,
    requireInteraction: true,
    vibrate: [500, 200, 500, 200, 500, 200, 500],
    data: { url: url || "/orders", orderId },
  });
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/orders";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(targetUrl) && "focus" in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    }),
  );
});