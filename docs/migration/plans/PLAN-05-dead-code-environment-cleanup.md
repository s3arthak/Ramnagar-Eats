# PLAN 05 — Dead-code, dependency and environment cleanup

**Status:** Complete  
**Owner:** Migration workstream  
**Depends on:** Plan 04  
**Inputs:** Tracking removal result, dependency inventory, environment templates

## 1. Goal

Remove code, packages, and configuration that are no longer used after tracking removal, and document the configuration that remains, without changing working business behaviour.

## 2. Work plan

1. Search every workspace for imports of removed components, hooks, utilities, types, packages, and routes.
2. Remove unused map styles and leftover tracking-specific client state.
3. Audit direct dependencies in each workspace against actual imports. Remove only packages proven unused, including tracking packages and their transitive dependencies.
4. Check dead links, placeholder buttons, duplicate API clients, duplicate configuration, and unused assets.
5. Audit every environment variable in source, templates, Render, Docker, and frontend code.
6. Remove the Mapbox variable and any tracking-only variables. Keep frontend-public variables separate from server-only secrets.
7. Write `environment-variables.md` with each remaining variable's scope, required/optional status, default, and purpose.
8. Check tracked files for real credentials; keep only safe placeholders. Do not print local secret values.
9. Keep local and production configuration only. Document any rider environment that exists without confirming it is unused.
10. Run typecheck, build, API tests, and a final residual-reference search.
11. Update setup and project docs where they contradict the retained product.

## 3. Deliverables

- Cleanup code change
- Updated dependency manifests and lockfile
- `docs/migration/environment-variables.md`
- Updated setup/project documentation where needed

## 4. Acceptance criteria

- Typecheck, build, and API tests pass after cleanup.
- No active source imports a removed package or component.
- No real secret is present in tracked files or frontend bundles.
- Every remaining environment variable has a documented purpose and scope.
- No production environment or service is deleted.
- Residual references to removed tracking features are absent from active source except intentional regression checks and explanatory docs.

## 5. Safety rules

- Do not remove dependencies that are imported dynamically, used by scripts, or required by the build/test tooling.
- Do not remove the rider app, rider role, or rider delivery flow merely because its GPS watch was removed.
- Do not rotate, print, or copy local secrets. Report only whether exposure was found.
- Do not edit deployment configuration for services that are not part of this repository.

## 6. Execution result

Completed on 2026-12-26. Final verification is recorded in `test-baseline.md` section 6.

- Removed unused map/tracking CSS and dependencies. `npm install` removed 9 packages from the tree, including Leaflet packages and unused client libraries. `npm ls` confirms no `leaflet`, `react-leaflet`, `@react-leaflet/core`, or `@types/leaflet` package remains.
- Removed the invalid `[TEMPLATE]` first line from both env templates.
- Removed `VITE_MAP_TILE_URL`, `VITE_MAP_ATTRIBUTION`, `MAPBOX_ACCESS_TOKEN`, and `GEOCODER_BASE_URL` from templates, Compose, and Render configuration.
- Added `RIDER_WEB_URL` to both templates, Compose, and Render. Kept `GOOGLE_REDIRECT_URI`, added it to both templates, and added the rider port to the local CORS defaults. Added `PHONE_COUNTRY_CODE` to both templates to match Compose and code.
- Wrote `docs/migration/environment-variables.md` with scope, required/optional status, defaults, and purpose for every remaining backend and frontend variable, plus removed variables and the credential warning.
- Scrub proof: `scripts/assign-owner.mjs`, `scripts/fix-admin.mjs`, and `scripts/update-admin-email.mjs` now require `MONGODB_URI` from the environment. `fix-admin.mjs` also requires `CONFIRM_FIX_ADMIN=1`. No credential value was printed. The old Atlas credentials remain in Git history and the user must rotate them.
- Updated `README.md`, `docs/PROJECT.md`, `docs/migration/approved-scope.md`, and the five plan files to remove stale map/live-tracking claims, old endpoints, and outdated test counts.
- Final checks: backend typecheck passed, all-workspace build passed, API tests passed 237 with 0 failures, package check passed, active-source residual scan clean, and current-tree secret scan clean.
- Not verified: browser walkthrough (no Chrome/Edge or local full stack) and Docker smoke test (Docker unavailable). No production data or deployment was touched. Changes remain uncommitted.
