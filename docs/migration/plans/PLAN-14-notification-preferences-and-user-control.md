# PLAN 14 — Notification preferences and user control

**Status:** Code complete — live browser preference states not verified  
**Owner:** Migration workstream  
**Depends on:** Plan 12, Plan 13  
**Inputs:** Customer profile/account screen, user model, notification delivery service

## 1. Goal

Let customers control notifications from the app and respect browser permission.

## 2. Work plan

1. Add a small notification preferences section to the customer account/profile screen.
2. Add one clear promotional notification switch. Keep essential order updates separate.
3. Store the preference against the authenticated customer on the backend.
4. Provide `GET` and `PATCH` preference endpoints for the signed-in customer.
5. Apply the promotional preference before sending promotional notifications.
6. Respect browser permission: an app toggle never overrides a browser block.
7. When permission is blocked, explain how to re-enable notifications in browser settings.
8. Allow the customer to disable notifications from the app and remove the device token.
9. Keep the preference model minimal; no extra categories until needed.

## 3. Deliverables

- Notification settings UI with enable/disable and promotional opt-in
- Backend preference fields and API
- Preference enforcement in notification delivery

## 4. Acceptance criteria

- A customer can turn promotional notifications on or off.
- A disabled promotional preference blocks promotional sends.
- Browser permission denial shows a clear message and cannot be bypassed in the app.
- Order updates are not controlled by the promotional switch.
- Preferences are scoped to the authenticated customer.

## 5. Safety rules

- Do not default promotional notifications to opt-in.
- Do not expose another customer's preferences.
- Do not request browser permission without a user action.

## 6. Execution result

Completed code on 2026-12-26. Live browser permission UI states were not tested.

- Added `User.notificationPrefs.promotions` with a safe default of `false`.
- Added `GET /push/preferences` and `PATCH /push/preferences` for the signed-in user.
- Added a notification settings section on the profile page with enable/disable, promotional opt-in, unsupported/blocked messages, and browser re-enable guidance.
- Promotional delivery checks the customer preference before sending. Order updates ignore the promotional switch.
- Final checks passed: root build, backend typecheck, and API tests (273/273). Browser permission denied/granted states were not tested in a browser.
