# Dependency inventory

**Plan:** 01  
**Basis:** manifests, `package-lock.json`, and import scan across `apps/*/src`, `backend/src`, and `backend/scripts`

## 1. Workspace manifests

| Workspace | Runtime dependencies | Dev dependencies |
| --- | --- | --- |
| Root | `@fontsource/nunito`, `@fontsource/poppins` | `playwright-core` |
| `customer-web` | fonts (`dm-sans`, `nunito`, `poppins`), `@hookform/resolvers`, `@tanstack/react-query`, `leaflet`, `lucide-react`, `react`, `react-dom`, `react-hook-form`, `react-leaflet`, `react-router-dom`, `socket.io-client`, `zod` | `@types/leaflet`, `@types/node`, `@types/react`, `@types/react-dom`, `@vitejs/plugin-react`, `oxlint`, `typescript`, `vite` |
| `restaurant-web` | same set as customer-web | same set as customer-web |
| `rider-web` | fonts (`dm-sans`, `nunito`, `poppins`), `@tanstack/react-query`, `lucide-react`, `react`, `react-dom`, `react-router-dom`, `socket.io-client` | `@types/node`, `@types/react`, `@types/react-dom`, `@vitejs/plugin-react`, `oxlint`, `typescript`, `vite` |
| `backend` | `@imagekit/nodejs`, `compression`, `cors`, `dotenv`, `express`, `express-rate-limit`, `helmet`, `jsonwebtoken`, `mongoose`, `multer`, `nodemailer`, `socket.io`, `web-push`, `zod` | `@types/compression`, `@types/cors`, `@types/express`, `@types/jsonwebtoken`, `@types/multer`, `@types/nodemailer`, `@types/web-push`, `cross-env`, `mongodb-memory-server`, `socket.io-client`, `tsx`, `typescript` |

## 2. Tracking packages and exact call sites

| Package / file | Used by | Decision |
| --- | --- | --- |
| `leaflet` (customer, restaurant) | `RouteMap.tsx`, `RestaurantMap.tsx`, `LocationMap.tsx`, `leafletMarkers.ts`; restaurant `LocationPickerMap.tsx` | Remove in Plan 04/05 |
| `react-leaflet` (customer, restaurant) | Same map components | Remove |
| `@types/leaflet` (customer, restaurant) | TypeScript for map components | Remove |
| `overlays` / dependencies (`@react-leaflet/core`) | Transitive from `react-leaflet` | Removed by lockfile regeneration |

Map-only local files to remove after callers are cleared:

- `apps/customer-web/src/components/RouteMap.tsx`
- `apps/customer-web/src/components/RestaurantMap.tsx`
- `apps/customer-web/src/components/LocationMap.tsx`
- `apps/customer-web/src/components/LocationSheet.tsx` (replaced by non-map service-area handling)
- `apps/customer-web/src/lib/leafletMarkers.ts`
- `apps/customer-web/src/lib/mapTiles.ts`
- `apps/restaurant-web/src/components/LocationPickerMap.tsx`
- `apps/restaurant-web/src/lib/mapTiles.ts`

Backend routing dependency is internal (no npm package): `backend/src/services/routing.ts` calls Mapbox REST via `fetch` when `MAPBOX_ACCESS_TOKEN` exists.

## 3. Unused direct dependencies found

| Workspace | Package | Evidence | Planned action |
| --- | --- | --- | --- |
| `customer-web` | `@fontsource/dm-sans` | No import in `src` | Remove in Plan 05 |
| `customer-web` | `@hookform/resolvers`, `react-hook-form` | No import in `src`; forms use local state | Remove |
| `customer-web` | `@tanstack/react-query` | No import in `src` | Remove |
| `customer-web` | `zod` | No import in `src` | Remove |
| `restaurant-web` | `@fontsource/dm-sans` | No import in `src` | Remove |
| `restaurant-web` | `@hookform/resolvers`, `react-hook-form` | No import in `src` | Remove |
| `restaurant-web` | `@tanstack/react-query` | No import in `src` | Remove |
| `restaurant-web` | `zod` | No import in `src` | Remove |
| Root | `@fontsource/nunito`, `@fontsource/poppins` | No root source imports; apps declare their own | Remove from root |

All backend runtime and dev dependencies have at least one direct import in `backend/src` or `backend/scripts`, except tools that are invoked by binary/config and were retained (`typescript`, `tsx`, `cross-env`, `mongodb-memory-server`). `rider-web` uses all its listed direct dependencies.

## 4. Existing services and libraries to keep

| Capability | Package / integration | Reason |
| --- | --- | --- |
| API server | `express`, `helmet`, `cors`, `compression`, `express-rate-limit` | Core API and security |
| Database | `mongoose` | Existing data layer; no new database |
| Auth | `jsonwebtoken`, `dotenv`, crypto OTP logic | Existing email OTP/Google auth; Firebase comes later |
| Realtime | `socket.io`, `socket.io-client` | Order/restaurant/rider updates; remove only `rider:location` |
| Email | `nodemailer`, `@imagekit/nodejs` (etc. as listed) | Existing transactional email/uploads |
| Push | `web-push` | Existing VAPID push; Firebase FCM is a later plan |
| Frontend | React, React Router, lucide-react, fonts (used), rider TanStack Query | Existing UI/runtime |
| Testing/build | Vite, TypeScript, oxlint, tsx, cross-env, mongodb-memory-server, playwright-core | Existing scripts/CI |

## 5. Transitive dependency note

After removing `leaflet`, `react-leaflet`, and `@types/leaflet` from customer and restaurant manifests and running `npm install --package-lock-only` / `npm install`, confirm:

```bash
npm ls leaflet react-leaflet @react-leaflet/core @types/leaflet
```

This should report no installed packages (or only an explicit empty tree). No other active package may depend on Leaflet.
