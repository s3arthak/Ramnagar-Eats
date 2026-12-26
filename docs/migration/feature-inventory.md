# Feature inventory

**Plan:** 01  
**Classification key:** `WORKING` = verified by build plus applicable automated API checks; UI rendering not browser-tested unless stated. `PARTIALLY_WORKING` = some paths verified or preview-only. `BROKEN` = cannot complete intended function. `UNUSED` = no active caller. `UNKNOWN` = not testable in this environment.

> `WORKING (API)` below means the server flow passes its automated check. No browser E2E was run in this environment (Edge/Chrome and local MongoDB are not installed). Frontend pages compile and build, but their rendered behaviour is not claimed as browser-verified.

## Customer features

| Feature | Classification | Evidence / reference |
| --- | --- | --- |
| Home page, categories, banners, restaurant rails | `WORKING (API)` | `apps/customer-web/src/pages/HomePage.tsx`; `/categories`, `/banners`, `/restaurants` tests |
| Restaurant listing, search, filters, sort, pagination | `WORKING (API)` | `RestaurantsPage.tsx`; service-area/list tests |
| Restaurant detail, menu, search/filter, item customizations, reviews | `WORKING (API)` | `RestaurantPage.tsx`; menu, reviews, customisation tests |
| Cart drawer/page, single-restaurant rule, quantity, fees | `WORKING (API)` | `components/CartDrawer.tsx`, `pages/CartPage.tsx`, `context/CartContext.tsx`; server totals tests |
| Saved delivery addresses (list/add/edit/delete/default) | `WORKING (API)` | `pages/AddressesPage.tsx`; address tests. GPS helper is removed in Plan 04 |
| Delivery location sheet with GPS + map + serviceability check | `PARTIALLY_WORKING` / to remove map and GPS | `components/LocationSheet.tsx`, `LocationMap.tsx`; serviceability API tests pass; no browser GPS test possible |
| Restaurant-page location map and directions | `WORKING` / map to remove | `RestaurantPage.tsx`, `components/RestaurantMap.tsx`; external directions link remains |
| Email OTP sign-up/sign-in | `WORKING (API)` | `LoginPage.tsx`, `/auth/send-otp`, `/verify-otp`, `/register`; OTP security matrix tests |
| Google OAuth sign-in / registration callback | `UNKNOWN` (code/build present, live provider flow not run) | `LoginPage.tsx`, `OAuthCallbackPage.tsx`, `auth/otp-routes.ts` |
| Checkout, coupon rack, COD and mock payment | `WORKING (API)` | `CheckoutPage.tsx`; order creation, coupon, payment tests |
| Order success page | `WORKING` (build only) | `OrderSuccessPage.tsx`; order creation API verified |
| Order history, reorder | `WORKING (API)` | `OrdersPage.tsx`; order list tests |
| Order detail, status timeline, cancellation, delivery OTP, feedback, rider contact | `WORKING (API)` | `OrderDetailPage.tsx`; order detail/cancel/feedback tests |
| Live delivery route map, dynamic route ETA, rider GPS marker | `BROKEN` for migration decision / to remove | `OrderDetailPage.tsx` route fetch + socket listener, `RouteMap.tsx`, `/orders/:orderId/route`; no real-time location guarantee and map stack is to be removed |
| Profile + avatar upload | `WORKING` (upload API tested for restaurant; profile rendering not browser-tested) | `ProfilePage.tsx`, upload tests |
| Existing VAPID web-push prompt/bell | `PARTIALLY_WORKING` | `NotificationPrompt.tsx`, `PushBell.tsx`, `lib/push.ts`, `public/sw.js`, backend push routes; no browser push test, later plans replace/augment with Firebase |
| Footer/help claims about live tracking | `BROKEN` (misleading if tracking is removed) | `Layout.tsx`, `CheckoutPage.tsx`, `LoginPage.tsx`; corrected in Plan 04 |

## Restaurant and admin features

| Feature | Classification | Evidence / reference |
| --- | --- | --- |
| Restaurant email OTP / Google sign-in | `WORKING (API)` for OTP; OAuth `UNKNOWN` | `apps/restaurant-web/src/pages/LoginPage.tsx`, OAuth callback |
| Dashboard stats and order queue | `WORKING (API)` | `DashboardPage.tsx`, owner dashboard/queue tests |
| Order status actions and real-time updates | `WORKING (API + socket tests)` | `OrdersPage.tsx`, `backend/src/services/order-status.ts` |
| Open/close and accepting-orders toggles | `WORKING (API)` | `OrdersPage.tsx`, `restaurant/status` tests |
| Menu category/item CRUD, availability, images | `WORKING (API)` | `MenuPage.tsx`, owner menu tests |
| Restaurant profile, hours, images | `WORKING (API)` | `RestaurantPage.tsx`, profile tests |
| Kitchen location map + GPS picker | `PARTIALLY_WORKING` / to replace without map/GPS | `LocationPicker.tsx`, `LocationPickerMap.tsx`, `RestaurantPage.tsx` |
| Admin metrics, restaurant approve/disable, users, orders | `WORKING (API)` | `AdminPage.tsx`, admin tests |
| Admin service area | `WORKING (API)` | `AdminPage.tsx`; service-area tests |
| Admin coupons and banners | `WORKING (API)` | `AdminPage.tsx`; coupon/banner tests |
| Admin rider approval/suspension and list | `WORKING (API)` | `AdminPage.tsx`, `admin/riders` tests |
| Existing push notification prompt | `PARTIALLY_WORKING` | `NotificationPrompt.tsx`; not browser-tested |

## Rider features

| Feature | Classification | Evidence / reference |
| --- | --- | --- |
| Rider email OTP / Google sign-in and setup | `WORKING (API)` for OTP/setup; OAuth `UNKNOWN` | `LoginPage.tsx`, `SetupPage.tsx`, rider auth tests |
| Online/offline toggle | `WORKING (API)` | `DashboardPage.tsx`, rider status tests |
| Active delivery display and auto-assignment | `WORKING (API)` | `DashboardPage.tsx`, `DeliveryPage.tsx`, rider flow tests |
| Accept/reject/arrived/pickup/start/deliver with OTP | `WORKING (API)` | `DeliveryPage.tsx`, rider delivery tests |
| Delivery history and earnings | `WORKING (API)` | `HistoryPage.tsx`, `/riders/deliveries` tests |
| Rider profile editing | `WORKING (API)` | `ProfilePage.tsx` |
| Continuous GPS watch and location upload | `BROKEN` for migration decision / to remove | `DashboardPage.tsx` lines 44–61; `POST /riders/location` |
| Rider route endpoint and route fields in active delivery | `UNUSED` by rider UI / to remove | `/riders/delivery/route`, `/riders/delivery/active` route property; no active rider UI caller |
| Nearby-riders admin endpoint | `UNUSED` / tracking-only | `/riders/nearby`; no AdminPage caller |

## Backend platform features

| Feature | Classification | Evidence / reference |
| --- | --- | --- |
| Email OTP + Google auth, JWT, role authorization | `WORKING (API)` | OTP/auth/role/admin boundary tests |
| Restaurant discovery, geo serviceability, reverse geocode | `WORKING (API)` | Discovery/service-area/geocoder tests |
| Server-authoritative order creation, snapshots, coupons, idempotency | `WORKING (API)` | `orders/routes.ts`, API suite |
| Payments (COD, MOCK) | `WORKING (API)` | `services/payment.ts`; order tests |
| Socket.IO order updates | `WORKING (socket tests)` | `sockets/index.ts` |
| Email notifications (console/SMTP/Brevo) | `WORKING (console provider tested)`; live SMTP not run | `services/email.ts`; content copy references tracking and must be updated |
| Image uploads (local provider tested; ImageKit not run) | `WORKING (local)` / live CDN `UNKNOWN` | `modules/uploads`, `services/images.ts` |
| Route calculation (Mapbox/geodesic), cached on order | `UNUSED` after live map removal / to remove | `services/routing.ts`, `/orders/:id/route`, `/riders/delivery/route` |
| Rider assignment via geospatial rider location | `BROKEN` once GPS is removed; must become non-GPS eligibility | `services/rider-assignment.ts` `$near` query |
| VAPID web push send | `PARTIALLY_WORKING` | `services/push.ts`; no VAPID keys in tests, browser delivery unverified |
| Health endpoint | `WORKING` | `GET /api/v1/health` |

## Tooling and deployment

| Item | Classification | Notes |
| --- | --- | --- |
| API acceptance suite | `WORKING` | 239 passed, 0 failed at baseline |
| Workspace build and backend typecheck | `WORKING` | Passed at baseline |
| `scripts/browser-walk.mjs` | `UNKNOWN` locally | Requires Edge path, MongoDB, and all local apps; must be updated for removed tracking UI |
| `backend/scripts/e2e-browser-walk.ts` | `UNKNOWN` locally | Needs running local API |
| Docker production stack | `UNKNOWN` locally | Docker unavailable |
| Atlas backup/verify scripts | `UNKNOWN` (not run; production access intentionally avoided) | `backend/scripts/backup-atlas.ts`, `verify-atlas.ts` |
| One-off maintenance scripts with hard-coded DB URI | Unsafe tracked credentials | `scripts/assign-owner.mjs`, `fix-admin.mjs`, `update-admin-email.mjs` |
| PWA installability | Not implemented | No manifest; Plan 06+ |
| Firebase Phone Auth / FCM | Not implemented | Plans 08+ |
