# PLAN 12 — FCM web push registration

**Status:** Code complete — live FCM token registration not verified  
**Owner:** Migration workstream  
**Depends on:** Plan 08, Plan 11  
**Inputs:** Customer PWA, service worker, push API, Firebase web config

## 1. Goal

Register supported customer installations for Firebase Cloud Messaging (FCM) push notifications without asking for permission unexpectedly.

## 2. Work plan

1. Request notification permission only after the user taps an explicit enable button in account settings.
2. Explain the value of order updates before triggering the browser permission prompt.
3. Check browser support, Firebase public config, VAPID public key, and server push configuration.
4. Use the existing single service worker registration and obtain an FCM web token with the configured Web Push certificate key.
5. Send the token to an authenticated backend endpoint.
6. Store one record per FCM token, linked to the signed-in user, with basic platform metadata and created/updated timestamps.
7. Support multiple devices per user. Repeated registration updates the existing token record.
8. Refresh the token on signed-in app start when permission is already granted.
9. Remove the device token from the backend and delete the local FCM token when the user disables notifications or signs out.
10. Show a clear explanation for unsupported browsers and blocked permission.
11. Do not request location permission or add a second service worker.

## 3. Deliverables

- FCM client helper and token registration API
- `PushToken` model
- Notification enable/disable UI
- Updated push status and unregister flows

## 4. Acceptance criteria

- Page load never opens the browser notification permission prompt.
- A supported browser with HTTPS, Firebase config, and VAPID key can register a token.
- Token records are tied to the signed-in user and do not duplicate on repeat registration.
- Disabling notifications removes the local token and the backend record.
- Unsupported browsers see a clear message instead of a broken toggle.

## 5. Safety rules

- Never store FCM server credentials in the browser.
- Never expose another user's token.
- Do not auto-subscribe users in the background before permission is granted.

## 6. Execution result

Completed code on 2026-12-26. Live FCM token registration is pending owner Firebase setup and HTTPS browser testing.

- Added `PushToken` model with unique FCM token, user link, platform, user agent, and timestamps.
- Replaced web-push client logic with Firebase Messaging token helpers in `apps/customer-web/src/lib/push.ts`.
- Added `POST /push/tokens`, `DELETE /push/tokens`, `GET /push/config`, and `GET /push/status`.
- Added account notification settings UI with an explicit enable button, disabled/unsupported messages, and disable action.
- Token sync runs only when permission is already granted and the user is signed in. Sign-out and disable remove the device token.
- Removed the automatic notification prompt from the customer app.
- Final checks passed: root build, backend typecheck, and API tests (273/273). Live token delivery and iOS/Android browser behavior were not tested.
