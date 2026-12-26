# Push notifications (Plans 12–15)

## Provider and credentials

- Delivery uses **Firebase Cloud Messaging (FCM)** through the Firebase Admin SDK.
- Browser config uses public `VITE_FIREBASE_*` variables and `VITE_FIREBASE_VAPID_KEY`.
- Server config uses `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT_JSON` (or `GOOGLE_APPLICATION_CREDENTIALS` locally). Never put server credentials in the browser.
- Legacy VAPID web-push keys and `web-push` were removed in Plan 13. Old `PushSubscription` records are ignored.

## Token lifecycle

1. The customer opens Profile → Notifications and taps **Enable notifications**.
2. The browser permission prompt opens only after that action.
3. The client obtains an FCM token using the existing `/sw.js` registration and posts it to `POST /api/v1/push/tokens` with the app session.
4. The backend upserts one `PushToken` row per token and links it to the signed-in user. Multiple devices per user are allowed.
5. On signed-in app start with permission already granted, the client refreshes/registers the token again (no prompt).
6. **Turn off on this device** or **Sign out** removes the backend token and deletes the local FCM token. Invalid/unregistered tokens returned by FCM are deleted during sends.
7. If a device signs in with another customer account, re-registering the same token moves it to that signed-in customer.

## Preferences

- `User.notificationPrefs.promotions` defaults to `false` (opt-in).
- `ORDER_UPDATE` notifications are always sent for the customer's orders.
- `PROMOTION` sends skip customers whose promotional preference is off.
- Browser-level permission blocks cannot be overridden in the app; the UI explains how to re-enable notifications in browser settings.

## Payload schema

Backend and service worker share the same small payload contract:

```json
{
  "type": "ORDER_UPDATE | ANNOUNCEMENT | PROMOTION",
  "title": "Short title (max 80 chars)",
  "body": "Short body (max 200 chars)",
  "url": "/orders/<id>",
  "tag": "order-<id>"
}
```

- Title/body are plain text only.
- `tag` collapses repeated updates for the same order.
- FCM data messages carry these values as strings. The client also accepts FCM-wrapped `data`/`notification` shapes.
- Malformed or incomplete payloads show a safe generic notification with the home destination.

## Destination allowlist

Allowed same-origin paths: `/`, `/restaurants`, `/restaurant/:id`, `/orders`, `/orders/:id`, `/addresses`, `/cart`, `/checkout`, `/delivery`, `/delivery/:id`, `/profile`, and `/profile#notifications`. Query strings, other hashes, external URLs, protocol-relative URLs, and `/admin` are rejected. The backend rejects bad admin destinations; the service worker and client fall back to `/`.

## Click handling

- `sw.js` shows background notifications and opens/focuses the PWA at the safe destination.
- Foreground messages are shown through the same service worker registration with the same `tag`; hidden pages let the service worker handle the push.
- Protected destinations (for example `/orders/:id`) use the route guard. A signed-out customer is sent to sign-in and then returned to the intended route.

## Admin send endpoint

`POST /api/v1/admin/notifications/send` (ADMIN only)

```json
{ "title": "Hello", "body": "Message", "type": "ANNOUNCEMENT", "url": "/restaurants", "test": false }
```

- `test: true` sends only to the admin's own registered tokens.
- `test: false` sends to eligible `CUSTOMER` tokens; `PROMOTION` also requires the opt-in preference.
- Request validation, rate limit (20 sends per 10 minutes per client outside tests), and `NotificationAudit` record are included.
- When Firebase Admin is not configured the endpoint returns `503 PUSH_NOT_CONFIGURED`; ordering is unaffected.

## Verification status

Code, typecheck, build, and API tests cover token ownership, preferences, validation, URL allowlisting, and non-admin rejection. Live SMS/token/FCM delivery, real device push display, click routing, and duplicate suppression are pending a configured Firebase project and HTTPS devices.
