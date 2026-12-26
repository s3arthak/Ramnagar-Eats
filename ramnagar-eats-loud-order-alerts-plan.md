# Ramnagar Eats — Loud Order Notification System (Agent Implementation Plan)

## 1. Objective & Scope
Implement a **zero-cost, high-volume order alert system** for **Ramnagar Eats** restaurant partner dashboards so kitchen staff immediately notice incoming orders even in noisy environments.

### Stack & Constraints
- **Backend:** Node.js (existing API server) + `firebase-admin` SDK
- **Messaging & PWA:** Firebase Cloud Messaging (FCM) — **used strictly for PWA push notifications** (do not migrate database/auth to Firebase)
- **Cost:** Free tier only (no paid SMS, WhatsApp API, or third-party push SaaS)
- **UX Constraint:** Keep all user-facing labels clean and non-technical (e.g., use *"Turn On Order Alarm"*, *"Active Alerts"*, *"Accept Order"* — never show terms like *"FCM"*, *"VAPID"*, *"Service Worker"*, or *"Payload"* in the UI).

---

## 2. How the Dual-Mode Alert Works
Because browsers restrict background Service Workers from playing custom looping MP3 files when a PWA is closed or the phone is locked, implement **two coordinated modes**:

| App State | Trigger Mechanism | Sound / Alert Behavior |
| :--- | :--- | :--- |
| **Foreground (Tab/PWA open)** | FCM `onMessage` listener | Loops loud `/assets/new-order.mp3` at `volume = 1.0` continuously until staff clicks **Accept** or **Reject**. |
| **Background / Locked Screen** | Service Worker `onBackgroundMessage` | Sends high-priority **data-only** push with `requireInteraction: true`, `renotify: true`, and long vibration pattern. Uses the device's configured notification sound. |

---

## 3. Prerequisites & Environment Variables

### Assets
- Add a sharp, high-volume alert sound file at `public/assets/new-order.mp3` (bell/siren/chime, 3–10 seconds loopable).
- Ensure app icons exist at `/icon-192.png` and `/badge-72.png` (referenced by the Service Worker notification).

### Environment Variables (Backend `.env`)
- `FIREBASE_PROJECT_ID`
- `FIREBASE_CLIENT_EMAIL`
- `FIREBASE_PRIVATE_KEY` (handle escaped `\n` newlines safely in Node.js)
- *(Alternative)* `GOOGLE_APPLICATION_CREDENTIALS` pointing to `serviceAccountKey.json` (ensure the file is in `.gitignore`).

### Environment Variables (Frontend)
- `VITE_FIREBASE_API_KEY` (or framework-equivalent prefix)
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_VAPID_KEY` (Web Push certificate key from Firebase Console → Project Settings → Cloud Messaging)

---

## 4. Step-by-Step Implementation Tasks

### Task 1: Backend — `firebase-admin` Notification Service
1. Install dependency:
   ```bash
   npm install firebase-admin
   ```
2. Create a helper module (e.g., `services/orderAlertService.js`):
   - Initialize `firebase-admin` once (singleton guard).
   - Export `sendOrderAlert(tokens, orderId, amount)`:
     - Accept a single token or an array of tokens (so multiple kitchen devices can ring simultaneously).
     - Send a **data-only** payload (omit the top-level `notification` object so the Service Worker has full control over vibration and persistence):
       ```javascript
       const message = {
         tokens: tokenList,
         data: {
           type: 'NEW_ORDER',
           orderId: String(orderId),
           title: `New Order #${orderId}!`,
           body: `Order value: ₹${amount}. Tap to accept now!`,
           url: '/orders'
         },
         webpush: {
           headers: {
             Urgency: 'high',
             TTL: '300' // 5 minutes
           }
         }
       };
       ```
     - Use `getMessaging().sendEachForMulticast(message)`.
     - Inspect responses for `messaging/registration-token-not-registered` or `messaging/invalid-registration-token` and automatically remove stale tokens from the database.

### Task 2: Backend — Token Registration & Order Hook
1. Add/update database field on the Restaurant model (or a dedicated tokens collection/table) to store an array of active FCM tokens (`fcmTokens: string[]`) with deduplication.
2. Create/update endpoint `POST /api/restaurant/fcm-token`:
   - Authenticate the restaurant user.
   - Validate non-empty `token` string.
   - Add token to the restaurant's `fcmTokens` list if not already present.
3. Optional cleanup endpoint `DELETE /api/restaurant/fcm-token` (called on logout).
4. In the existing **New Order creation handler**:
   - After persisting the order to the DB, call `sendOrderAlert(restaurant.fcmTokens, order.id, order.totalAmount)` asynchronously (wrapped in `try/catch` so a push failure never blocks the customer's order response).

---

### Task 3: PWA Service Worker (`public/firebase-messaging-sw.js`)
1. Place `firebase-messaging-sw.js` in the **root** of the public static directory so it is served at `/firebase-messaging-sw.js`.
2. Implement using Firebase compat scripts matching the project's version:
   ```javascript
   importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
   importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

   firebase.initializeApp({
     apiKey: "YOUR_API_KEY",
     projectId: "YOUR_PROJECT_ID",
     messagingSenderId: "YOUR_SENDER_ID",
     appId: "YOUR_APP_ID"
   });

   const messaging = firebase.messaging();

   messaging.onBackgroundMessage((payload) => {
     if (!payload.data || payload.data.type !== 'NEW_ORDER') return;

     const { title, body, orderId, url } = payload.data;

     return self.registration.showNotification(title, {
       body: body,
       icon: '/icon-192.png',
       badge: '/badge-72.png',
       tag: `order-${orderId}`,
       renotify: true,
       requireInteraction: true,
       vibrate: [500, 200, 500, 200, 500, 200, 500],
       data: { url: url || '/orders', orderId }
     });
   });

   self.addEventListener('notificationclick', (event) => {
     event.notification.close();
     const targetUrl = event.notification.data?.url || '/orders';

     event.waitUntil(
       clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
         for (const client of windowClients) {
           if (client.url.includes(targetUrl) && 'focus' in client) {
             return client.focus();
           }
         }
         if (clients.openWindow) {
           return clients.openWindow(targetUrl);
         }
       })
     );
   });
   ```

---

### Task 4: Frontend — Audio Controller, FCM Listener & Wake Lock
Create a clean utility module (e.g., `src/utils/orderAlerts.js`) with the following responsibilities:

1. **Audio Player (`orderAlarm`):**
   - Single shared `Audio('/assets/new-order.mp3')` instance.
   - `loop = true`, `volume = 1.0`.
   - `unlockAudio()`: plays and immediately pauses (`currentTime = 0`) inside a user click gesture so browsers allow future programmatic playback.
   - `startAlarm()`: tracks active ringing order IDs in a `Set` so if 2 orders arrive together, accepting Order #1 does **not** silence the alarm while Order #2 is still pending.
   - `stopAlarm(orderId)`: removes `orderId` from the pending `Set`; pauses and resets audio only when the `Set` is empty.
2. **Permission & Token Registration (`enableRestaurantAlerts()`):**
   - Calls `unlockAudio()`.
   - Requests `Notification.requestPermission()`.
   - If `'granted'`, registers `/firebase-messaging-sw.js`, calls `getToken(messaging, { vapidKey, serviceWorkerRegistration })`, and posts the token to `POST /api/restaurant/fcm-token`.
   - If `'denied'`, return a clear friendly state so the UI can guide the restaurant owner to allow notifications in browser/app settings.
3. **Foreground Message Listener:**
   - Attach `onMessage(messaging, (payload) => { ... })`.
   - When `payload.data?.type === 'NEW_ORDER'`:
     - Call `startAlarm(payload.data.orderId)`.
     - Trigger the restaurant dashboard's order list refresh and open/update the prominent **New Order Modal** with **Accept** and **Reject** actions.
4. **Screen Wake Lock (Optional Shift Mode):**
   - Use `navigator.wakeLock.request('screen')` when alerts are turned on so the counter phone/tablet does not auto-lock during peak hours.
   - Re-acquire the wake lock automatically on `visibilitychange` when the page returns to `'visible'`.

---

### Task 5: Restaurant Dashboard UI Integration
1. Add a prominent top bar control / banner when the restaurant opens the dashboard:
   - Button: **"Turn On Order Alarm"** (calls `enableRestaurantAlerts()`).
   - Once active, switch to a compact green status pill: **"Order Alarm On"** (plus a **"Test Sound"** button so staff can verify their phone volume).
2. Add a clear **blocked-permission helper** if `Notification.permission === 'denied'` explaining in plain language how to re-enable notifications in Chrome/Android app settings.
3. On the **New Order Modal / Order Card**, wire **Accept** and **Reject** buttons to call `stopAlarm(order.id)`.
4. **Onboarding Tip (Settings / Help Modal):** Add a short one-line note for Android restaurant owners: *"For loud ringtones even when your screen is locked, go to Phone Settings → Apps → Ramnagar Eats → Notifications and choose a loud ringtone."*

---

## 5. Edge Cases to Handle
- **Multiple simultaneous orders:** Alarm must continue ringing until **all** newly arrived unacknowledged orders are accepted or rejected.
- **Browser autoplay block:** If `startAlarm()` rejects with `NotAllowedError`, display an urgent blinking banner with a **"Tap to Play Alarm"** button.
- **HTTPS requirement:** PWAs, Service Workers, and Wake Lock require HTTPS (or `localhost` during local dev).
- **Stale tokens:** Clean up invalid tokens returned by `sendEachForMulticast` to keep delivery fast and avoid wasted calls.

---

## 6. Verification & Testing Checklist
- [ ] Clicking **"Turn On Order Alarm"** unlocks audio, grants notification permission, and saves the token in the backend DB.
- [ ] Clicking **"Test Sound"** plays `/assets/new-order.mp3` at full volume.
- [ ] Placing a test order with the dashboard **open** immediately loops the loud alarm and shows the New Order popup.
- [ ] Clicking **Accept** stops the alarm immediately.
- [ ] Placing a second order while the first is still unaccepted keeps the alarm ringing until **both** are handled.
- [ ] Placing a test order with the PWA **minimized / screen locked** delivers a vibrating, persistent notification that opens `/orders` on tap.
- [ ] Invalid/expired FCM token is automatically removed from the DB without crashing the order creation endpoint.
- [ ] Zero technical jargon (FCM, VAPID, Service Worker, etc.) appears anywhere in the restaurant UI.
