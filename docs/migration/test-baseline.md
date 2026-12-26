# Test baseline and migration safety

**Plan:** 03  
**Baseline date:** 2026-12-26  
**Revision:** `d0593f1` (before Plans 04–05 changes)

## 1. Baseline commands and results

| Check | Command | Result | Notes |
| --- | --- | --- | --- |
| Dependency install | `npm ci` | PASS | 272 packages; audit reported 21 findings (not addressed in Plans 01–05) |
| Backend typecheck | `npm run typecheck --workspace=backend` | PASS | `tsc --noEmit` |
| Build all workspaces | `npm run build` | PASS | `rider-web`, `restaurant-web`, `customer-web`, `backend` all built |
| API acceptance suite | `npm run test:api --workspace=backend` | PASS | **239 passed, 0 failed** |
| Tracked secret scan | grep patterns over git-tracked files | FINDINGS | Hard-coded Mongo URIs in three `scripts/*.mjs` maintenance scripts; handled in Plan 05 |
| Browser walk | `node scripts/browser-walk.mjs` | NOT RUN | Edge path hard-coded; Edge/Chrome not installed; local MongoDB/API/web stack not available |
| HTTP E2E | `cd backend && npx tsx scripts/e2e-browser-walk.ts` | NOT RUN | Requires a running local API |
| Docker smoke | `docker compose up --build -d` | NOT RUN | Docker not installed |
| Atlas backup/verify | `backend/scripts/backup-atlas.ts`, `verify-atlas.ts` | NOT RUN | Production data intentionally not touched |

The test suite uses `NODE_ENV=test`, sets `OTP_DELIVERY=console`, `JWT_SECRET`, test fees, and starts an in-memory MongoDB via `mongodb-memory-server`. It does not read `backend/.env` production values for database access. Confirm this isolation before every run; never point `MONGODB_URI` at Atlas.

## 2. What the API suite covers at baseline

- OTP send/verify/register, wrong/expired/reused/attempt-limit codes, resend cooldown, role spoofing, cross-role auth.
- Service area (inside/edge/outside, admin updates), restaurant list/search/filter/menu/reviews, reverse geocoder failure handling.
- Cart/order creation with server-computed prices, coupons, duplicate idempotency, tampering, out-of-stock, closed restaurant, wrong address, cross-restaurant cart, cancellation, feedback.
- COD and MOCK payment paths.
- Restaurant owner order transitions, menu/profile/status, authorization boundaries, admin metrics/lists/actions/riders/service area/coupons/banners.
- Socket.IO order events and authorization.
- Rider register/setup/login, status, delivery accept/reject/arrived/pickup/start/deliver OTP, history, admin approval, cross-role blocks.
- Baseline tracking-specific checks that Plan 04 must update: `GET /orders/:id/route`, `GET /riders/delivery/route` null case, `GET /riders/nearby`, `POST /riders/location` in the browser walk setup (API suite uses route/nearby primarily).

## 3. Plan 04 test changes

When tracking is removed, replace the removed-route assertions with negative checks and keep every retained flow assertion unchanged:

- `GET /api/v1/orders/:id/route` → expect 404 `NOT_FOUND` (still authenticated).
- `GET /api/v1/riders/delivery/route`, `POST /api/v1/riders/location`, `GET /api/v1/riders/nearby` → expect 404 (or verify route absent) while rider active-delivery and lifecycle checks still pass.
- Keep `/riders/delivery/active` order data checks; remove only route-field expectations.
- Update browser walk to wait for the status timeline only, assert `.tracking-map`/Leaflet map/route UI are absent, and stop calling `/riders/location`. Do not claim it ran unless a browser stack exists.

## 4. Backup procedure (production safety)

Do not run these against production without explicit approval. For any future schema/identity change:

1. Create a backup with the existing read-only Atlas script:
   ```bash
   cd backend
   # MONGODB_URI must point at the intended cluster
   npx tsx scripts/backup-atlas.ts
   ```
   The script writes `data/backup-atlas-*` (gitignored). Confirm the output file is non-empty and record its path/size.
2. Restore into a **non-production** database:
   ```bash
   # Example only — use a local/test URI, never the production URI
   mongorestore --uri="mongodb://127.0.0.1:27017" --archive="data/backup-atlas-YYYY-MM-DD.archive" --nsFrom="ramnagar-eats.*" --nsTo="ramnagar-eats-restore-test.*"
   ```
   (Check the exact output format produced by the script; use the matching `mongorestore` flags.)
3. Verify counts for users, restaurants, orders, addresses, coupons, banners, service area in the restored DB.
4. Record the backup timestamp, restore result, and operator.

Plans 04–05 make no schema/drop changes, so no production restore is required. The existing `Order.route` and `User.riderLocation` fields stay inert.

## 5. Rollback procedure

### Source rollback

- Baseline commit: `d0593f1`.
- Before deploy, keep the previous successful deployment active at the host.
- If the tracking-removal release fails, revert the release commit(s) on a branch or redeploy the previous commit/tag using the existing workflow (Render API auto-deploy from `main`; Vercel CLI per project). No database rollback is needed because Plans 04–05 do not drop fields or rewrite orders.
- If a bad frontend build is deployed, redeploy the previous Vercel deployment. If the API is bad, push/redeploy the previous stable API commit and verify `/api/v1/health`.

### Verification after rollback

- `GET /api/v1/health` returns `status: ok` and `database: connected` where DB is reachable.
- Customer browse, checkout, and order detail load.
- Restaurant queue and rider active delivery load.
- Admin panel loads for an ADMIN account.
- Check the host logs for 5xx errors after rollback.

### Not tested here

Production deployment and rollback were not run in this environment (no deployment credentials, no production access). The procedures above are documented, not executed.

## 6. Final Plan 05 verification

Run after tracking removal, dependency cleanup, environment cleanup, and documentation updates:

| Check | Command | Result | Notes |
| --- | --- | --- | --- |
| Backend typecheck | `npm run typecheck --workspace=backend` | PASS | `tsc --noEmit` exited 0 |
| Build all workspaces | `npm run build` | PASS | Rider, restaurant, customer, and backend built |
| API acceptance suite | `npm run test:api --workspace=backend` | PASS | **237 passed, 0 failed**; removed tracking/reverse-geocode endpoints return 404 |
| Tracking package tree | `npm ls leaflet react-leaflet @react-leaflet/core @types/leaflet --all` | PASS | Empty tree; no matching lockfile entries |
| Active source scan | grep for removed map/GPS/route symbols in `apps/*/src` and `backend/src` | PASS | Only the reused CSS class name `location-sheet` and one explanatory comment remain; no removed feature code |
| Tracked secret scan | grep patterns over tracked files, excluding lockfile | PASS | No hard-coded Mongo URI, Google key, or private key in the current tree. History still contains old script credentials and needs rotation |
| Browser walk | `node scripts/browser-walk.mjs` | NOT RUN | No Edge/Chrome, MongoDB, or running local stack |
| Docker smoke | `docker compose up --build -d` | NOT RUN | Docker not installed |

The migration leaves changes uncommitted. No production deployment, seed, or database write was run.
