# PLAN 13 — Notification delivery backend

**Status:** Code complete — live FCM delivery not verified  
**Owner:** Migration workstream  
**Depends on:** Plan 10, Plan 12  
**Inputs:** Backend push service, Firebase Admin credentials, admin routes

## 1. Goal

Send push notifications from the backend through FCM, keep credentials server-side, and limit who can send what.

## 2. Work plan

1. Replace legacy VAPID web-push delivery with Firebase Admin Messaging.
2. Keep FCM credentials server-side and reuse the Admin SDK configuration.
3. Provide a narrow authenticated token API for register, refresh, and unregister of the caller's own token.
4. Keep existing order-status notifications working through the new service.
5. Validate notification type, title, body, and destination route.
6. Send only to tokens owned by the intended user, or to eligible customer tokens for an admin send.
7. Handle invalid or unregistered tokens by deleting only those token records without failing the whole batch.
8. Add an admin-only notification send endpoint for test sends and announcements/broadcasts.
9. Add basic rate limiting and an audit record for admin sends.
10. Remove the `web-push` dependency and legacy VAPID configuration guidance.
11. Never log OTPs, access tokens, or sensitive payloads.

## 3. Deliverables

- FCM notification service
- Token management API
- Admin send endpoint with validation, rate limit, and audit model
- Removed legacy `web-push` dependency

## 4. Acceptance criteria

- A registered device can receive a test notification when FCM is configured.
- A customer cannot register, remove, or send to another customer's token.
- Only an admin can call broadcast/send endpoints.
- Invalid tokens are cleaned up without failing the batch.
- Missing Firebase Admin config disables sending cleanly and leaves ordering unaffected.
- No FCM credential appears in the browser bundle.

## 5. Safety rules

- Do not add a public "send to any token" endpoint.
- Do not fail order flows if FCM is down.
- Do not store full notification payloads beyond the minimal admin audit record.

## 6. Execution result

Completed code on 2026-12-26. Live FCM send is pending owner credentials and a registered device.

- Rewrote `backend/src/services/push.ts` to use Firebase Admin Messaging with chunked multicast sends, token cleanup, and no credential exposure.
- Kept `sendPushToUser` for existing order, restaurant, and rider notification calls. Order notifications are typed as `ORDER_UPDATE`.
- Added token ownership checks on register/unregister/status endpoints.
- Added `POST /api/v1/admin/notifications/send` with admin-only access, validation, rate limit, test-send mode to the admin's own tokens, broadcast mode for customers, and `NotificationAudit` records.
- Promotional sends skip customers who have not opted in.
- Removed `web-push` from backend dependencies and legacy VAPID placeholders from environment examples.
- Final checks passed: root build, backend typecheck, and API tests (273/273). Real FCM delivery, invalid-token cleanup from a live FCM response, and admin test delivery were not tested.
