# PLAN 15 — Notification click handling and message types

**Status:** Code complete — live push click/deep-link behavior not verified  
**Owner:** Migration workstream  
**Depends on:** Plan 12, Plan 13, Plan 14  
**Inputs:** Service worker, push payloads, router guards, login redirect

## 1. Goal

Make notifications safe, clear, and able to open the correct internal app screen.

## 2. Work plan

1. Define an allowlisted notification type set: `ORDER_UPDATE`, `ANNOUNCEMENT`, `PROMOTION`.
2. Define a small payload schema: `type`, `title`, `body`, safe internal `url`, optional `tag`.
3. Validate the destination against an allowlist on the backend and again in the service worker.
4. Show notifications in background through the service worker push handler.
5. Show foreground messages through the Firebase `onMessage` handler without double notifications.
6. Keep title and body concise and use the same tag to collapse duplicate notifications.
7. Close the notification and open/focus the PWA at the intended internal route on click.
8. If the destination is protected and the customer is signed out, the route guard opens sign-in and preserves the destination.
9. Fail safely on malformed payloads: show a generic notification or default to the home route, never crash the worker.
10. Never allow external navigation from a notification payload.

## 3. Deliverables

- Notification payload schema and URL allowlist
- Service worker push and notification-click handlers
- Foreground FCM message handler
- Safe redirect integration from Plan 11

## 4. Acceptance criteria

- A background notification appears with a clear title and body.
- Clicking it opens the correct internal screen.
- Malformed or unknown payloads do not crash the service worker.
- Payload URLs cannot open external sites.
- Foreground and background handlers do not show duplicate notifications.
- Signed-out protected destinations return to sign-in and then the intended route.

## 5. Safety rules

- Do not use payload data as HTML.
- Do not navigate to arbitrary URLs or open external windows from notifications.
- Do not log payload contents that may contain order details.

## 6. Execution result

Completed code on 2026-12-26. Live notification display and click behavior are pending Firebase setup and real devices.

- Added shared notification type/URL rules on the backend and matching allowlist checks in `sw.js`.
- FCM data payloads now include `type`, `title`, `body`, `url`, and `tag`.
- Service worker handles flat and FCM-wrapped payloads, falls back safely on malformed data, and opens only allowlisted same-origin paths.
- Foreground FCM messages use the service worker to show a notification with the same tag; background pushes are not handled twice by the page.
- Protected notification links use the Plan 11 route guard to preserve the intended route through sign-in.
- Final checks passed: root build, backend typecheck, and API tests (273/273); `sw.js` syntax check passed. Real push display, click routing, and duplicate suppression were not tested on devices.
