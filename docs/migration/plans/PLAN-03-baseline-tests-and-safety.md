# PLAN 03 — Baseline tests and migration safety

**Status:** Complete  
**Owner:** Migration workstream  
**Depends on:** Plans 01–02  
**Inputs:** Approved scope, dependency inventory, test scripts

## 1. Goal

Create a repeatable safety net for the retained flows before removing tracking code.

## 2. Work plan

1. Confirm the test commands and their isolation from production data.
2. Run backend typecheck, all workspace builds, the API acceptance suite, and any runnable syntax or source checks.
3. Record actual pass/fail counts and environment limitations.
4. Confirm API tests cover customer registration/sign-in, browse, menu, cart totals on the server, checkout, order creation, invalid/expired coupon, payment modes, order history/cancellation, restaurant status transitions, admin authorization, rider assignment, and rider delivery lifecycle.
5. Update tests that assert removed tracking endpoints so they instead assert that tracking is unavailable while retained order/rider flows still pass.
6. Record browser-level checks that need a full local stack, and keep the Playwright walk aligned with the retained UI where possible without claiming it ran if Chrome/Edge or services are unavailable.
7. Document database backup and restore commands. Do not connect to production.
8. Record source rollback instructions using Git revisions and existing deployment targets.
9. Write `test-baseline.md` with commands, results, limitations, backup steps, and rollback steps.

## 3. Deliverables

- `docs/migration/test-baseline.md`
- Executable baseline check results
- Updated API regression coverage for retained order and rider flows
- Backup and rollback instructions

## 4. Acceptance criteria

- Critical retained flows have repeatable automated checks.
- A baseline run result is recorded before schema or identity changes.
- The plan states clearly what was not run and why.
- No test runs against production.

## 5. Safety rules

- Use the in-memory MongoDB test harness only.
- Do not seed or test against Atlas.
- Do not weaken assertions to make a failing check pass.

## 6. Execution result

Completed on 2026-12-26. Full commands, results, backup steps, rollback steps, and environment limits are in `test-baseline.md`.

- Baseline before implementation: `npm ci`, backend TypeScript check, all-workspace build, and API tests passed. The baseline API result was 239 passed and 0 failed.
- Tests use the in-memory MongoDB harness only. No production data was used.
- Updated API checks replace removed tracking endpoint assertions with 404 checks while keeping the retained order and rider lifecycle checks. The final updated API suite passes 237 checks with 0 failures.
- Browser walkthrough scripts were updated for the no-map/no-GPS UI. They were not run because Edge/Chrome and a full local stack are unavailable in this environment.
- Docker smoke testing was not run because Docker is unavailable.
