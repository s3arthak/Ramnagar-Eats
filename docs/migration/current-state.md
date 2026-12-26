# Current state — migration baseline audit

**Plan:** 01  
**Audit date:** 2026-12-26  
**Git revision:** `d0593f1` (`main`)  
**Working tree at audit:** roadmap document and `docs/migration/` are untracked; no tracked files modified

## 1. Runtime and local tooling

| Item | Observed |
| --- | --- |
| OS | Linux |
| Node.js | `v22.22.1` locally; CI and project docs target Node 24 |
| npm | `9.2.0` |
| Dependencies | installed with `npm ci`; 272 packages |
| Docker | not available in this environment |
| Local MongoDB (`mongod`) | not available in this environment |
| Chrome/Edge | not available in this environment |
| Production DB | not contacted during this audit |

`npm ci` reported 21 dependency audit findings (4 moderate, 12 high, 5 critical). Dependency upgrades are outside Plans 01–05.

## 2. Repository layout

- Root npm workspaces: `apps/*` and `backend`.
- `apps/customer-web` — React 19 + Vite 8 customer storefront.
- `apps/restaurant-web` — React 19 + Vite 8 partner dashboard and admin panel.
- `apps/rider-web` — React 19 + Vite 8 rider dashboard (present in repo and workspace; README/PROJECT overview does not list it).
- `backend` — Node + TypeScript + Express 5 + Mongoose 9 + Socket.IO.
- `shared/` — shared CSS design tokens.
- `scripts/` — browser probes and one-off maintenance scripts.
- `backend/scripts/` — API tests, HTTP browser walk, Atlas backup/verify, seed helpers, rider approval.
- `docker/` — backend and two nginx-served web images (no rider image).
- `.github/workflows/` — CI and Render keep-alive.
- Deployed via `render.yaml` (API), Vercel configs for all three web apps, and Docker Compose for a local production-style stack.

## 3. Commands

| Purpose | Command | Notes |
| --- | --- | --- |
| Install | `npm ci` | Root workspaces |
| Customer dev | `npm run dev:customer` | Vite, port 3000 |
| Restaurant/admin dev | `npm run dev:restaurant` | Vite, port 3001 |
| Rider dev | `npm run dev:rider` | Vite, port 3002 |
| API dev | `npm run dev:backend` | Compiles then runs `dist/server.js`; port 5000 |
| Seed | `npm run seed --workspace=backend` | **Must use a local `MONGODB_URI`**. Do not run against Atlas |
| Backend typecheck | `npm run typecheck --workspace=backend` | |
| Build all | `npm run build` | Rider, restaurant, customer, backend |
| API acceptance | `npm run test:api --workspace=backend` | In-memory MongoDB, `NODE_ENV=test` |
| Browser walk | `node scripts/browser-walk.mjs` | Needs Edge path, local MongoDB/API/web apps |
| HTTP E2E | `cd backend && npx tsx scripts/e2e-browser-walk.ts` | Needs running local API |
| Atlas backup | `cd backend && npx tsx scripts/backup-atlas.ts` | Read-only export; do not run in this task |

The local ignored `.env` points at production Atlas and also contains older Google Maps keys. It was not read into code, edited, printed, or used for tests.

## 4. Architecture and auth

- Three React SPAs call one REST API at `/api/v1` and Socket.IO.
- Roles: `CUSTOMER`, `RESTAURANT`, `ADMIN`, `RIDER`.
- Customer auth: email OTP and Google OAuth. Restaurant/rider use the same email OTP/OAuth endpoints with an app role hint; admin uses the admin login endpoint. Server assigns roles.
- JWTs are signed by the API. The frontends store tokens locally under `customer-token`, `restaurant-token`, and `rider-token`.
- There is no Firebase integration yet.
- Payments: `COD` and a local `MOCK` card/UPI path. No live payment gateway.
- Existing push: VAPID `web-push` backend, `PushSubscription` model, customer `public/sw.js` push-only service worker, and prompt/bell UI. This is not Firebase Cloud Messaging and has no notification-preference model yet.
- PWA status: no web app manifest, no install prompt, no cached offline shell, no FCM. `public/sw.js` only handles push/notification clicks.

## 5. HTTP surface

Base path is `/api/v1`. Public routes are marked; all others use bearer JWT and role checks.

### Public and auth

| Method | Path | Handler |
| --- | --- | --- |
| GET | `/health` | `backend/src/app.ts` |
| GET | `/config` | `backend/src/modules/config/routes.ts` |
| POST | `/auth/send-otp`, `/auth/verify-otp`, `/auth/register` | `backend/src/modules/auth/otp-routes.ts` |
| GET | `/auth/otp-status` | `backend/src/modules/auth/otp-routes.ts` |
| GET | `/auth/google`, `/auth/google/callback` | `backend/src/modules/auth/otp-routes.ts` |
| POST | `/auth/admin-login` | `backend/src/modules/auth/otp-routes.ts` |
| GET | `/auth/dev-otp`, `/auth/google/dev-callback` | Dev/test only |
| POST | `/auth/logout`; GET/PATCH `/auth/me` | `backend/src/modules/auth/routes.ts` |

### Public discovery and location

| Method | Path | Handler |
| --- | --- | --- |
| GET | `/restaurants`, `/restaurants/:restaurantId`, `/restaurants/:restaurantId/menu`, `/restaurants/:restaurantId/reviews` | `backend/src/modules/restaurants/routes.ts` |
| GET | `/categories` | `backend/src/modules/categories/routes.ts` |
| GET | `/banners` | `backend/src/modules/banners/routes.ts` |
| GET | `/locations/serviceability` | `backend/src/modules/locations/routes.ts` |
| POST | `/locations/reverse-geocode` | `backend/src/modules/locations/routes.ts` |
| GET | `/push/vapid-public-key` | `backend/src/modules/push/routes.ts` |
| GET | `/restaurants/me` (owner) | `backend/src/modules/restaurants/routes.ts` |

### Customer routes

| Method | Path | Handler |
| --- | --- | --- |
| POST/GET | `/orders` | `backend/src/modules/orders/routes.ts` |
| GET | `/orders/:orderId` | `backend/src/modules/orders/routes.ts` |
| PATCH | `/orders/:orderId/cancel` | `backend/src/modules/orders/routes.ts` |
| POST | `/orders/:orderId/feedback` | `backend/src/modules/orders/routes.ts` |
| GET | `/orders/:orderId/route` **tracking-only** | `backend/src/modules/orders/routes.ts` |
| GET/POST | `/users/addresses` | `backend/src/modules/users/routes.ts` |
| PATCH/DELETE | `/users/addresses/:id` | `backend/src/modules/users/routes.ts` |
| GET | `/coupons`; POST `/coupons/validate` | `backend/src/modules/coupons/routes.ts` |
| POST | `/push/subscribe`, `/push/unsubscribe`; GET `/push/status` | `backend/src/modules/push/routes.ts` |
| POST | `/uploads`; DELETE `/uploads/:fileId` | `backend/src/modules/uploads/routes.ts` |

### Restaurant owner routes

| Method | Path | Handler |
| --- | --- | --- |
| GET | `/restaurant/orders`, `/restaurant/dashboard` | `backend/src/modules/restaurant/routes.ts` |
| PATCH | `/restaurant/orders/:orderId/status`, `/restaurant/status` | `backend/src/modules/restaurant/routes.ts` |
| PUT | `/restaurants/me` | `backend/src/modules/restaurants/routes.ts` |
| GET/POST/PATCH/DELETE | `/restaurants/me/categories`, `/restaurants/me/menu-items` and `/availability` routes | `backend/src/modules/restaurants/routes.ts` |

### Admin routes (all in `backend/src/modules/admin/routes.ts`)

- GET/POST/PATCH/DELETE `/banners`, `/coupons`.
- GET/PATCH `/service-area`, `/restaurants/:restaurantId`, `/riders/:riderId`.
- GET `/restaurants`, `/users`, `/orders`, `/orders/:orderId`, `/riders`, `/metrics`.

### Rider routes (`backend/src/modules/riders/routes.ts`)

| Method | Path | Tracking-only? |
| --- | --- | --- |
| POST | `/riders/setup` | No |
| GET/PATCH | `/riders/me` | No |
| GET | `/riders/deliveries` | No |
| POST | `/riders/status` | No |
| GET | `/riders/delivery/active` | No (includes route today; route part is tracking-only) |
| POST | `/riders/delivery/:orderId/accept`, `/reject`, `/arrived`, `/pickup`, `/start-delivery`, `/deliver` | No |
| POST | `/riders/location` | **Yes** |
| GET | `/riders/delivery/route` | **Yes** |
| GET | `/riders/nearby` | **Yes** |

## 6. Frontend routes

### Customer (`apps/customer-web/src/App.tsx`)

`/`, `/restaurants`, `/restaurant/:id`, `/cart`, `/checkout` (auth), `/addresses` (auth), `/order/:id/success` (auth), `/orders` (auth), `/orders/:id` (auth), `/profile` (auth), `/login`, `/oauth/callback`.

Global overlays: location sheet, cart drawer, notification prompt. The location sheet is opened on first home visit when no stored place exists.

### Restaurant and admin (`apps/restaurant-web/src/App.tsx`)

`/login`, `/oauth/callback`. Restaurant role: `/dashboard`, `/orders`, `/menu`, `/restaurant`. Admin role: `/admin`; other paths redirect to `/admin` or `/dashboard`.

### Rider (`apps/rider-web/src/App.tsx`)

`/login`, `/oauth/callback`, `/setup`, `/`, `/delivery/:orderId`, `/profile`, `/history`.

## 7. Socket.IO events

| Event | Direction | Emitted in |
| --- | --- | --- |
| `order:new` | API → restaurant room | `backend/src/sockets/index.ts` via order creation |
| `order:updated` | API → customer, restaurant, rider rooms | `backend/src/sockets/index.ts` via status changes |
| `order:assigned` | API → rider room | `backend/src/services/rider-assignment.ts` |
| `rider:location` | API → customer room | `backend/src/modules/riders/routes.ts` — **tracking-only** |

## 8. Live tracking and location call chain (current)

1. Customer home opens `LocationSheet` (`apps/customer-web/src/App.tsx` → `components/LocationSheet.tsx`). It calls browser `getCurrentPosition` and renders lazy `LocationMap` (Leaflet/react-leaflet). It calls `/locations/reverse-geocode` and `/locations/serviceability`.
2. Addresses page has a second `getCurrentPosition` button and defaults missing coordinates to the Ramnagar centre.
3. Restaurant detail lazy-loads `RestaurantMap` (Leaflet). Restaurant profile lazy-loads `LocationPicker` and `LocationPickerMap`, which call `getCurrentPosition` and write kitchen lat/lng.
4. Customer order detail lazy-loads `RouteMap` (Leaflet polyline + restaurant/home/rider markers), calls `GET /orders/:id/route`, listens to `rider:location`, and polls every 8 seconds while active.
5. Rider dashboard runs `navigator.geolocation.watchPosition` while online/busy and posts every fix to `POST /riders/location`.
6. Backend `/riders/location` stores `User.riderLocation`, updates `riderLocationUpdatedAt`, and emits `rider:location`.
7. `/orders/:orderId/route` uses `services/routing.ts` (`getRoute`; Mapbox Directions if `MAPBOX_ACCESS_TOKEN` is set, otherwise a geodesic polyline) and caches it in `Order.route`.
8. `/riders/delivery/active` and `/riders/delivery/route` also compute route geometry. `/riders/nearby` lists online riders by stored geospatial position.
9. `services/rider-assignment.ts` currently finds riders with a `$near` query on `riderLocation`. Without GPS updates, this query returns no rider; it must be changed to a non-GPS eligibility query.
10. Tracking packages: `leaflet`, `react-leaflet`, `@types/leaflet` in customer and restaurant apps. Map helpers: `lib/mapTiles.ts`, customer `lib/leafletMarkers.ts`, `components/LocationMap.tsx`, `RestaurantMap.tsx`, `RouteMap.tsx`, restaurant `LocationPickerMap.tsx`.

## 9. Data model snapshot

| Collection | Key fields | Tracking relevance |
| --- | --- | --- |
| `users` | name, phone, email, role, googleId, avatar, riderStatus, riderApproval, vehicle fields, currentOrderId, daily counters | `riderLocation` Point + `riderLocationUpdatedAt` and 2dsphere index are tracking-only |
| `restaurants` | ownerId, profile, address, `location` Point, hours, images, rating | Location is retained for delivery/assignment; map picker UI is removed |
| `menucategories`, `menuitems` | restaurantId, names, prices, availability, customizations | No tracking link |
| `orders` | customerId, restaurantId, items snapshot, address snapshot with lat/lng, fees, coupon, payment, status, statusHistory, idempotencyKey, estimatedDeliveryAt, riderId, delivery OTP, `route` | `route` is tracking-only cache; status/history and coordinates are retained |
| `addresses` | userId, label, address fields, latitude, longitude, default flag | Retained for serviceability and checkout |
| `coupons` | code, type, values, limits, usage | No tracking link |
| `feedbacks` | orderId, restaurantId, userId, rating, comment | No tracking link |
| `otps` | email, hashed code, attempts, expiry | No tracking link |
| `serviceareas` | singleton lat/lng/radius/address/pincode | Retained |
| `banners` | title, theme, CTA link, image | No tracking link |
| `pushsubscriptions` | user, endpoint, keys | Existing push; future notification plans must extend safely |

Indexes: unique order idempotency key per customer, restaurant/status/date order indexes, menu lookups, restaurant 2dsphere, user role/status index, and user `riderLocation` 2dsphere index (tracking-only).

## 10. External services and configuration

- MongoDB (local or Atlas), Render API, Vercel web apps.
- Google OAuth and Google userinfo/token endpoints.
- Brevo REST/SMTP email; console email in dev.
- ImageKit CDN (optional, local upload fallback).
- OpenStreetMap tiles + Nominatim reverse geocoding.
- Mapbox Directions (optional, current route fallback).
- Web Push via VAPID.
- Unsplash image URLs in seed/category fallback.

Tracked secret scan: real credentials are present in `scripts/assign-owner.mjs`, `scripts/fix-admin.mjs`, and `scripts/update-admin-email.mjs` (hard-coded MongoDB URIs). These files are untracked by any docs reference and must be converted to environment-driven, read-only-safe tools or removed. The exposed credentials must be rotated outside this repository. No real credentials were found in `render.yaml`, env templates, application source, or the frontend bundles inspected.

## 11. Known baseline limitations

- No Docker daemon, local `mongod`, or Edge/Chrome available, so Docker smoke boot and `scripts/browser-walk.mjs` cannot run here.
- The API suite uses an in-memory MongoDB and tests HTTP/socket behavior only, not rendered UI.
- Existing docs disagree in places: README says 211 checks, actual suite passes 239; PROJECT describes map/tracking features and omits rider app from the overview.
- Existing push needs live browser push services and VAPID keys; push delivery was not verified by the API suite.
