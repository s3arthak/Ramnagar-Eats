# PLAN 07 — Service worker and safe PWA caching

**Status:** Code complete — live browser offline test not verified  
**Owner:** Migration workstream  
**Depends on:** Plan 06  
**Inputs:** Existing `public/sw.js` push worker, customer routes, API origin

## 1. Goal

Add safe offline resilience and static-asset caching without caching private data, auth responses, or checkout results.

## 2. Work plan

1. Extend the existing single service worker in `apps/customer-web/public/sw.js` instead of adding a second worker.
2. Precache the offline page and install icons during `install`.
3. Cache only same-origin GET static assets such as hashed JS/CSS, fonts, and icons. Use network-first for navigation and fall back to the offline page.
4. Explicitly skip API requests, non-GET requests, requests with `Authorization`, admin paths, auth paths, checkout/order paths, and cross-origin requests.
5. Add cache versioning and delete old cache versions on `activate`.
6. Keep existing web-push and notification-click handlers until the FCM migration replaces them.
7. Register the worker at app startup without asking for notification permission.
8. Add an offline fallback page with a clear message and a retry action.
9. Document the cache policy and update behaviour in `docs/migration/pwa-caching.md`.
10. Run the production build and confirm the worker and offline page are copied to the build output.

## 3. Deliverables

- Updated `apps/customer-web/public/sw.js`
- `apps/customer-web/public/offline.html`
- Worker registration at app startup
- `docs/migration/pwa-caching.md`

## 4. Acceptance criteria

- Static assets load from cache after a first visit.
- Offline navigation shows the fallback page, not stale order or account data.
- Checkout, auth, payment, admin, and private responses are never cached.
- A new cache version replaces old caches on activation.
- Existing push handling remains available until replaced.
- Browser verification is done when a browser and HTTPS local setup are available; otherwise the gap is recorded.

## 5. Safety rules

- Never cache API responses or authenticated requests.
- Never report an offline checkout or payment as successful.
- Keep one service worker at scope `/`.

## 6. Execution result

Completed on 2026-12-26 as part of Plans 06–10.

- Replaced the push-only `apps/customer-web/public/sw.js` with one worker that keeps push handling and adds static caching, offline fallback, cache versioning, and old-cache cleanup.
- Added `apps/customer-web/public/offline.html` with a clear offline message and retry button.
- Static assets use cache-first; navigations use network-first with the offline fallback. API, non-GET, cross-origin, `Authorization`, admin, auth, checkout, order, profile, and address paths are excluded from caching.
- Added `PwaUpdatePrompt`, which registers `/sw.js` only in production, shows a Refresh notice when a new worker waits, and reloads once after `SKIP_WAITING` and `controllerchange`.
- Restricted notification-click URLs to same-origin paths.
- Wrote `docs/migration/pwa-caching.md`.
- Verified the customer build passes and the worker/offline page are present in `dist`.
- Not verified: real browser cache/offline/update behavior (Chrome/Edge unavailable here) and HTTPS deployment update flow.
