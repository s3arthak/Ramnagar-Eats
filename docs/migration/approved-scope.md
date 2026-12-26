# Approved migration scope for Plans 03–05

**Plan:** 02  
**Decision owner:** Migration workstream  
**Approved on:** 2026-12-26  
**Basis:** `current-state.md`, `feature-inventory.md`, `dependency-inventory.md`

## 1. Scope decisions

### Keep (must not regress)

- Customer browse: home, category/banner feed, listing filters/search/sort/pagination, restaurant detail/menu/reviews, cart, coupon rack, checkout, COD/mock payment, order success, order history, order detail, cancellation, delivery OTP, feedback, profile, saved addresses, email OTP/Google auth.
- Restaurant: login/auth, dashboard, order queue/status transitions, open/close toggle, menu CRUD, restaurant profile edit, image uploads, push prompt.
- Admin: metrics, restaurants, riders, users, orders, service area, coupons, banners, role-protected actions.
- Rider: login/setup, online/offline, active delivery, accept/reject/arrived/pickup/start/deliver OTP, history, profile, earnings.
- Backend: email OTP security, role authorization, service-area validation, server-authoritative pricing/coupons, idempotent orders, Socket.IO order updates, email notifications, existing VAPID push code, health checks, deployment config for active services.

### Keep without maps or GPS

- Customer delivery browsing uses the server-configured service area (centre, radius, address, pincode) instead of a per-visit GPS/map sheet. The header/footer show the current delivery area.
- Customer saved addresses stay manual text fields. Their coordinates default to the configured service-area centre when no coordinates are entered, matching the current fallback. `/locations/serviceability` and out-of-area blocking remain.
- Restaurant kitchen coordinates remain editable as plain numeric latitude/longitude fields in the profile. They still power delivery calculations and rider assignment.
- Restaurant page keeps address, phone, and external “Get directions” link; only the embedded map goes.
- Rider keeps external “Open in Maps” link for the delivery address; only continuous GPS, live route API, and auto route geometry go.
- Rider auto-assignment selects any eligible approved online rider without needing stored GPS. Existing rider lifecycle is unchanged.

### Remove (Plan 04)

| Removal | Exact reference(s) | Reason |
| --- | --- | --- |
| Customer live route map + route fetch + route ETA | `apps/customer-web/src/components/RouteMap.tsx`; `OrderDetailPage.tsx` `RouteMap`, `OrderRoute`, `/orders/${id}/route`, `rider:location` listener; `lib/types.ts` `OrderRoute`; `lib/order.ts` tracking copy | Live tracking removed; timeline and order ETA remain |
| Customer GPS/location map sheet | `components/LocationSheet.tsx`, `LocationMap.tsx`, `App.tsx` sheet open logic; `LocationContext.tsx` local place storage if no longer used | No GPS prompts/maps |
| Customer GPS address helper | `pages/AddressesPage.tsx` `useCurrent`, `LocateFixed` | No GPS prompts |
| Customer restaurant map | `components/RestaurantMap.tsx`; `pages/RestaurantPage.tsx` lazy import/map section | Maps removed; external directions retained |
| Customer map helpers/assets/styles | `lib/leafletMarkers.ts`, `lib/mapTiles.ts`; map/tracking CSS blocks in `App.css` / `App-extra.css` after caller check | Dead after maps removed |
| Restaurant kitchen map/GPS picker | `components/LocationPicker.tsx`, `LocationPickerMap.tsx`; `pages/RestaurantPage.tsx`; `lib/mapTiles.ts` | Replaced by manual lat/lng inputs; no GPS/map |
| Rider GPS watch/upload | `apps/rider-web/src/pages/DashboardPage.tsx` `watchPosition`/`/riders/location`; `locationError` state; `lib/types.ts` `RouteResult`/route field | No continuous tracking |
| Rider tracking API + service | `backend/src/modules/riders/routes.ts` `POST /location`, `GET /delivery/route`, `GET /nearby`; route parts in `/delivery/active`; `services/routing.ts`; imports in orders/riders | Tracking-only backend |
| Customer route API | `backend/src/modules/orders/routes.ts` `GET /:orderId/route` + `getRoute` import | Tracking-only; UI removed |
| Rider position broadcast | `/riders/location` emit of `rider:location`; customer listener | Tracking-only |
| Geospatial rider assignment dependency | `backend/src/services/rider-assignment.ts` `$near` query on `riderLocation` | Rider assignment would stop working without GPS; use eligibility query instead |
| Tracking env/config | `MAPBOX_ACCESS_TOKEN` in `.env.example`, `.env.production.example`, `render.yaml`; routing comments mentioning live tracking | No active caller after Plan 04 |
| Tracking claims | `components/Layout.tsx` footer help, `pages/CheckoutPage.tsx` “Live tracking” badge, `pages/LoginPage.tsx` perk, `pages/OrderDetailPage.tsx` map section/copy, backend email “Track it live” copy | Remove misleading claims |
| Tracking tests/fixtures | API route/ETA/riders-nearby/route-endpoint checks in `backend/scripts/api-test.ts`; browser-walk map/route/location assertions in `scripts/browser-walk.mjs` | Replace with assertions that removed APIs/UI are absent and retained flows pass |

### Do not remove

- `Order.status`, `Order.statusHistory`, `estimatedDeliveryAt`, delivery coordinates, `Order.status` timeline.
- `Restaurant.location` and `Address.latitude/longitude` — retained for delivery/assignment/serviceability.
- Existing historical `Order.route` values and `User.riderLocation` values. They become legacy inert fields; no destructive schema migration in Plan 04. A later reviewed cleanup may drop them after backup, but not needed for acceptance.
- `Order.riderId`, `deliveryOtp`, `deliveryVerified`, rider delivery endpoints, `currentOrderId`, rider status fields.
- `/locations/serviceability` remains. `/locations/reverse-geocode` was reviewed in Plan 05: its only caller was the removed customer map/GPS sheet, so it was removed with its route and tests replaced by a 404 regression check.
- Admin rider management, rider app, rider role, and rider setup.

### Plan 05 cleanup candidates (after Plan 04)

- Leaflet/react-leaflet/@types packages and lockfile entries in customer and restaurant.
- Unused client dependencies: `@fontsource/dm-sans` (customer, restaurant), `@hookform/resolvers`, `@tanstack/react-query`, `react-hook-form`, `zod` (customer, restaurant); root duplicate fonts.
- Tracking-only CSS, map utilities, dead imports/types, unused comments.
- `MAPBOX_ACCESS_TOKEN`, `VITE_MAP_TILE_URL`, `VITE_MAP_ATTRIBUTION`, `GEOCODER_BASE_URL`, and any stale Google Maps keys in tracked templates/config (local ignored `.env` is not committed and is not edited).
- Invalid `[TEMPLATE]` first line in `.env.example` / `.env.production.example`; stale `GOOGLE_REDIRECT_URI` in docker-compose if unused; missing `RIDER_WEB_URL` in templates/render/docker if needed by OAuth redirects.
- Hard-coded DB URIs in `scripts/assign-owner.mjs`, `scripts/fix-admin.mjs`, `scripts/update-admin-email.mjs`: convert to `MONGODB_URI` env with safe guards, or delete if obsolete. Do not run them.

## 2. Retained-flow verification matrix

| Retained flow | Required check after Plans 04–05 |
| --- | --- |
| Discovery + service area | API list/menu/serviceability tests |
| Customer auth/OTP | API OTP security tests |
| Addresses | API address CRUD + serviceability tests; build customer |
| Cart totals / checkout / coupons | API order creation, coupon, tampering tests |
| COD + MOCK payment | API order payment tests |
| Order history/detail/cancel/feedback | API order read/cancel/feedback tests |
| Restaurant profile (manual coords) | API profile update test + build restaurant |
| Restaurant queue/status/menu | API owner workflow tests |
| Admin actions | API admin authorization/action tests |
| Rider assignment + delivery lifecycle | API rider flow tests (must be updated only for removed tracking endpoints) |
| Removed tracking APIs | API checks expect 404 for `/orders/:id/route`, `/riders/location`, `/riders/delivery/route`, `/riders/nearby` |
| Removed GPS/map UI | Source scan + build; browser walk updated when runnable |
| No secrets in tracked files | Pattern scan + manual inspection of scripts/templates |

## 3. Explicitly deferred

- PWA manifest/service worker caching, Firebase Phone Auth, FCM, notification preferences, admin broadcast UI, production release, and final handover belong to Plans 06–20.
- No database migration is planned in Plans 04–05.
- No changes to payment integration, auth provider design, or pricing logic.

## 4. Scope risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Removing customer location picker reduces exact-location precision | Use admin-configured Ramnagar service area, keep manual address fields and server validation |
| Removing rider GPS breaks auto-assignment | Switch assignment to online/approved/free rider query; keep rider online toggle and lifecycle tests |
| Restaurant profile saves could erase coordinates | Numeric coordinate inputs preserve existing `location`; send existing value when unchanged |
| API tests expect removed endpoints | Update only the tracking assertions; keep all retained assertions intact and passing |
| Existing docs/README claim live tracking | Update active docs to describe order-status only |
| Secret exposure in scripts | Replace with env-driven scripts, document rotation; do not print values |
