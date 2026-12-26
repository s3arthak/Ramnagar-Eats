# PLAN 01 — Repository audit and working-feature inventory

**Status:** Complete  
**Owner:** Migration workstream  
**Depends on:** None  
**Inputs:** Repository at commit `d0593f1` plus the uncommitted roadmap document

## 1. Goal

Record what the repository actually contains before changing it. The audit must separate verified behaviour from assumptions, and it must give Plans 02–05 exact file, package, route, job, and environment-variable references.

## 2. Work plan

1. Record the Git revision, working-tree state, runtime versions, workspaces, and available local tooling.
2. Map the source tree for the API, customer app, restaurant/admin app, rider app, shared code, scripts, Docker, CI, and deployment files.
3. Read the manifests and lockfile to record all dependencies, scripts, and workspace boundaries.
4. List every HTTP route with its method, path, authentication, role, and handler file.
5. List every customer, restaurant, admin, and rider screen and every Socket.IO event.
6. Trace the customer journey from browse through product, cart, checkout, order, and order history.
7. Trace email/Google authentication, role checks, admin checks, payment, refunds if any, and rider assignment.
8. Trace every location, map, GPS, route, live-tracking, and rider-position code path from UI to API to database.
9. Classify each user-facing feature as `WORKING`, `PARTIALLY_WORKING`, `BROKEN`, `UNUSED`, or `UNKNOWN`.
10. Record data models and relationships, including tracking-only fields.
11. Inventory environment variables, deployment targets, external services, and committed secret risk.
12. Run the strongest available baseline checks without using production data.
13. Write `current-state.md`, `feature-inventory.md`, and `dependency-inventory.md`.

## 3. Deliverables

- `docs/migration/current-state.md`
- `docs/migration/feature-inventory.md`
- `docs/migration/dependency-inventory.md`
- Baseline check results recorded in `docs/migration/test-baseline.md` (completed with Plan 03)

## 4. Acceptance criteria

- Every user-facing screen and API group has a classification.
- Every tracking reference is linked to its UI caller, API, service, model field, or package.
- The actual stack, commands, deployment configuration, and runtime limitations are documented.
- The baseline check result is recorded, including anything that could not run locally.
- No feature is deleted or changed in this plan.

## 5. Safety rules

- Read-only for application source, database, and deployment.
- Do not use the production Atlas connection for tests or seeds.
- Do not install or upgrade major dependencies.

## 6. Execution result

Completed on 2026-12-26 against commit `d0593f1` plus the uncommitted roadmap file and local environment.

- Recorded the repository layout, workspaces, runtime versions, local tool limits, all HTTP route groups, Socket.IO events, screens, models, dependencies, environment variables, and tracking code paths in `current-state.md`, `feature-inventory.md`, and `dependency-inventory.md`.
- Classified the full location/tracking path from UI to API, service, model field, and package. Kept ordering, payment, admin, restaurant, and rider delivery flows.
- Identified committed credentials in three one-off scripts without printing the values. Flagged Atlas credential rotation as a user action.
- Recorded the baseline check plan; actual baseline results are in `test-baseline.md` from Plan 03.
- No application source, database, or deployment was changed during this plan.
