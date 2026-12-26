# PLAN 11 — Authentication integration across the app

**Status:** Code complete — live Firebase session checks not verified  
**Owner:** Migration workstream  
**Depends on:** Plan 09, Plan 10  
**Inputs:** Customer auth context, router guards, login page, API client

## 1. Goal

Make the Firebase Phone session consistent across every customer route and remove the old customer sign-in as the primary path.

## 2. Work plan

1. Keep one customer authentication provider for the whole app.
2. Restore the signed-in session on reload from the saved app session and, when no app token is available, from Firebase's persisted user via `POST /auth/firebase`.
3. Do not clear a valid session only because of a temporary network error; clear it on an explicit `401`.
4. Add a global unauthorized handler so an expired or revoked session clears local state and lets the route guard open sign-in.
5. Preserve the full intended destination (`pathname`, `search`, `hash`) in the route guard and redirect there after sign-in. Allow same-origin paths only.
6. Keep public browsing routes public. Protect checkout, addresses, orders, order detail, order success, and profile with the existing guard.
7. Keep sign-out working: clear app token, Firebase session, socket connection, and push token registration.
8. Show the Firebase phone flow as the main sign-in path. Keep Google/email fallback code only while Firebase configuration is absent.
9. Do not change admin, restaurant, or rider login behavior.

## 3. Deliverables

- Updated auth provider with reload restore and global session-expiry handling
- Safe redirect helper and updated `RequireAuth`
- Updated login page using phone sign-in as the primary path

## 4. Acceptance criteria

- Refreshing the app keeps a valid customer signed in.
- An expired or invalid session returns the customer to sign-in and preserves the target route.
- Public routes stay accessible without sign-in.
- Sign-out clears local customer state and Firebase state.
- Admin/restaurant/rider sessions are unchanged.
- Existing app JWT fallback remains available until Firebase is configured.

## 5. Safety rules

- Do not trust a role or user ID from the browser.
- Do not redirect to external URLs after sign-in.
- Do not remove the fallback while no Firebase project is configured, because that would block local and existing users.

## 6. Execution result

Completed code on 2026-12-26. Live Firebase reload/session-expiry checks are pending owner setup.

- Auth hydration now validates the saved app token, does not clear it on network errors, and can exchange a persisted Firebase user through `/auth/firebase` when no app token exists.
- Added a global `401` handler in the API client and wired it in `AuthProvider` to clear the local customer session.
- `RequireAuth` preserves `pathname + search + hash`; `LoginPage` validates and restores same-origin redirect targets.
- Login page now uses phone OTP as the main path. Google/email fallback remains only when public Firebase config is missing.
- Sign-out keeps clearing the app token, Firebase session, socket, and local push token.
- Final checks passed: root build, backend typecheck, and API tests (273/273). Real Firebase session restore, expiry, and revocation were not tested.
