# Ramnagar Eats — PWA Migration & Stabilisation Roadmap

**Document type:** Implementation plan  
**Scope:** Existing Ramnagar Eats application → installable Progressive Web App (PWA)  
**Execution model:** 20 small, dependency-ordered plans; each plan is a reviewable task with its own completion criteria  
**Priority:** Preserve working functionality, remove broken functionality, simplify operations

---

## 0. Important project-context note

This roadmap is a migration specification, not a claim that the repository has already been inspected. The existing Ramnagar Eats source repository/project files were not available in the project context retrieved for this document. Therefore, the first plan requires a repository audit and records the actual stack, routes, database, deployment and working features before changes begin.

**Do not blindly replace the current stack.** Keep the existing frontend framework, backend, database, payment integration, order workflow and admin interface wherever they are working. Add Firebase only for the explicitly required authentication and push-notification capabilities unless the audit proves another Firebase service is necessary.

### PWA clarification

A PWA is a web application enhanced with a web app manifest, service worker, HTTPS and installability. It still uses browser-based HTML/CSS/JavaScript. This project should remove obsolete web-only integrations and redundant environments, not remove the web application runtime.

### Non-negotiable product decisions

Keep:
- All verified, working customer and admin flows.
- Existing product/menu/catalogue functionality that works.
- Existing cart, checkout, ordering and payment flows that pass tests.
- Existing order history and order status display if they work.
- Existing backend and database unless there is a demonstrated reason to change them.
- Responsive mobile-first experience and desktop compatibility.

Remove:
- Customer location collection/tracking features that do not work.
- Live map/order tracking and its broken open-source library/integration.
- UI controls, API routes, services, scheduled jobs and dependencies that exist only for the removed tracking features.
- Dead buttons, placeholder screens, non-functional integrations and unused code discovered during audit.
- Redundant native-app, mobile-web, staging or deployment environments only after confirming they are not used by the current production workflow.

Add:
- Firebase Phone Number OTP authentication.
- PWA installation support.
- Firebase Cloud Messaging (FCM) web push notifications.
- A small, permission-based notification preference screen.
- Minimal admin controls for sending useful notifications, if the existing admin system supports safe role-based access.

Avoid:
- A native Android/iOS rewrite.
- Redis, Kafka, microservices or a new event platform unless the current system demonstrably requires them.
- A new database solely for this migration.
- Complex customer scoring, AI recommendations, location-based campaigns or a large marketing automation platform.
- Collecting location or other personal data that is not needed.

---

## 1. Target architecture

Use the existing architecture as the base. The intended logical design is:

```text
Customer phone / desktop
        |
        v
Ramnagar Eats PWA
  - Existing customer UI
  - Web app manifest
  - Service worker
  - Install experience
  - Notification preferences
        |
        +------------------------+
        |                        |
        v                        v
Existing application API    Firebase services
  - Existing business logic   - Phone Auth
  - Existing database         - FCM
  - Existing order flow        - Web push
  - Existing admin API
        |
        v
Existing database
```

### Responsibility boundaries

| Component | Responsibility |
|---|---|
| PWA frontend | Screens, navigation, cart, checkout, account, install prompt and notification preferences |
| Existing backend | Authoritative business rules, orders, pricing, payment verification and admin permissions |
| Existing database | Existing users/customers, products, orders and other established records |
| Firebase Phone Auth | Phone number verification and sign-in |
| Firebase Cloud Messaging | Push delivery to subscribed browser/PWA installations |
| Service worker | Receive/display push notifications and handle notification clicks |
| Existing hosting | Continue if it supports HTTPS, service-worker scope and the required deployment behaviour |

**Important:** Firebase Authentication does not automatically make the existing backend trust a user. The backend must verify Firebase ID tokens and map the verified identity to the application's customer record.

---

## 2. Definition of done

The migration is complete only when all of the following are true:

1. The application opens correctly on supported mobile and desktop browsers.
2. Users can install it as a PWA where the browser/platform supports installation.
3. Existing verified working customer flows still work.
4. Phone OTP sign-in and sign-out work end to end.
5. Backend-protected routes verify Firebase ID tokens.
6. Existing customer accounts are not duplicated or silently lost during identity migration.
7. Users can explicitly enable and disable notifications.
8. FCM push notifications work on supported browsers over HTTPS.
9. Notification clicks open the correct in-app screen.
10. No location-tracking or live-map UI/API remains in the active product.
11. The broken open-source tracking dependency is removed after references are cleared.
12. No dead buttons or misleading feature claims remain.
13. Production and local development environments are documented and reproducible.
14. The app has a tested rollback path.
15. No secrets or service-account credentials are committed to source control.

---

# 20 implementation plans

## PLAN 01 — Repository audit and working-feature inventory

**Goal:** Understand the actual application before modifying it.

### Tasks
- Inspect the repository structure and identify frontend, backend, database and deployment directories.
- Record framework and runtime versions from package/build files.
- Identify the current production entry point and local development commands.
- List all customer routes, admin routes, API endpoints and background jobs.
- Trace the complete existing customer journey: browse → product → cart → checkout → order → order history.
- Trace authentication, authorization and payment flows.
- Identify all external services and open-source packages.
- Classify every feature as:
  - `WORKING` — verified end to end.
  - `PARTIALLY_WORKING` — some paths work, some fail.
  - `BROKEN` — cannot complete its intended function.
  - `UNUSED` — no active caller or product purpose.
  - `UNKNOWN` — not yet tested.
- Record screenshots or short test notes for existing working screens.
- Record database tables and relationships before any schema change.

### Deliverables
- `docs/migration/current-state.md`
- `docs/migration/feature-inventory.md`
- `docs/migration/dependency-inventory.md`
- Baseline test results.

### Acceptance criteria
- Every existing user-facing feature has a classification.
- The current production build can be run or its failure is documented.
- No feature is deleted based only on its name or assumptions.
- A baseline of working behaviour exists for regression testing.

### Do not
- Refactor the application.
- Upgrade major dependencies.
- Delete code.
- Change authentication or database structure.

---

## PLAN 02 — Final scope and feature-removal specification

**Goal:** Convert the audit into a precise keep/remove list.

### Tasks
- Review Plan 01 and approve the final keep/remove inventory.
- Keep all verified working features, even if their implementation is not ideal.
- Decide whether partially working features can be fixed with a small, reliable change; otherwise remove them from the user experience.
- Mark location permission prompts, location collection, maps, live rider position and live route tracking for removal.
- Identify the exact open-source tracking package(s), API(s), SDK(s), environment variables and database fields involved.
- Identify unused native-app or duplicate web deployment configurations.
- Identify dead buttons, links, routes, mock data and placeholder messages.
- Write down any feature whose removal could affect checkout, order status or customer support.

### Deliverables
- `docs/migration/approved-scope.md`
- A removal checklist with exact file/package/API references.

### Acceptance criteria
- Every removal has a named code reference and reason.
- Every retained feature has a test or a verification method.
- No working ordering, payment or admin capability is accidentally classified for deletion.

### Do not
- Remove the general order status feature just because live map tracking is being removed. A simple status such as received, accepted, preparing, dispatched or completed may remain if it currently works.

---

## PLAN 03 — Baseline tests and migration safety

**Goal:** Protect working functionality before migration.

### Tasks
- Add or repair smoke tests for the existing app startup and key routes.
- Add regression tests for product listing/details, cart calculations, checkout and order creation where those flows exist.
- Test payment success/failure paths if online payment is currently supported.
- Test order history and existing order-status display.
- Test admin login and critical admin actions.
- Capture representative mobile viewport screenshots.
- Create a database backup and verify that it can be restored in a non-production environment.
- Record the current production build/deployment revision.
- Document how to roll back frontend and backend deployments.

### Deliverables
- `docs/migration/test-baseline.md`
- Automated smoke/regression tests where feasible.
- Verified backup and rollback instructions.

### Acceptance criteria
- Critical existing flows have repeatable pass/fail tests.
- A restorable backup exists before schema or identity changes.
- Rollback steps are documented and tested where feasible.

---

## PLAN 04 — Remove broken location and live-order tracking

**Goal:** Remove the non-working tracking experience cleanly without damaging order management.

### Tasks
- Remove customer-facing location permission prompts and location collection screens.
- Remove map components, live rider markers, route drawing and live tracking widgets.
- Remove tracking-specific polling, WebSocket subscriptions or repeated API calls.
- Remove tracking-specific frontend state and hooks.
- Remove tracking-only backend controllers, services and scheduled jobs after checking all callers.
- Remove the identified open-source tracking package and its transitive dependencies if no other feature uses them.
- Remove tracking-specific environment variables and secrets from active deployment configuration.
- Remove tracking-only database columns/tables only through a reviewed migration after confirming no retained feature depends on them.
- Replace live tracking with a clear, reliable order-status view if an existing status source is available.
- Show a simple support/contact path for customers who need help with an order.

### Deliverables
- Tracking removal commit.
- Database migration only if required.
- Updated order details/status UI.

### Acceptance criteria
- No location permission is requested by the app.
- No map or live tracking screen is reachable.
- No tracking package remains in the dependency tree.
- Checkout, order creation, order history and existing status display still pass regression tests.
- No API errors are generated by removed tracking calls.

### Safety
Do not delete historical order records. Do not remove a general-purpose order status field if the current order workflow uses it.

---

## PLAN 05 — Dead-code, dependency and environment cleanup

**Goal:** Reduce complexity without changing working business behaviour.

### Tasks
- Remove imports, components, hooks, services and routes that became unused after Plan 04.
- Remove obsolete tracking SDKs and other confirmed unused packages.
- Remove dead buttons, placeholder links and screens that cannot perform an action.
- Remove unused API clients and duplicate configuration files.
- Identify old native-app build files or duplicate mobile environments; remove only if they are confirmed unused.
- Consolidate environment variable names and document each remaining variable.
- Separate public frontend configuration from server-only secrets.
- Remove committed credentials and rotate any exposed secrets.
- Keep one clear local development configuration and the actual production configuration.
- Keep a staging environment only if the project actively uses it for release verification.

### Deliverables
- Dependency cleanup commit.
- `docs/migration/environment-variables.md`
- Updated setup instructions.

### Acceptance criteria
- Build and tests pass after cleanup.
- No active code imports removed packages.
- No secret is exposed in frontend bundles or source control.
- Each remaining environment variable has a documented purpose.
- No production environment is deleted accidentally.

---

## PLAN 06 — PWA foundation and manifest

**Goal:** Make the existing app installable without redesigning the whole product.

### Tasks
- Add a valid web app manifest.
- Set application name, short name, description, theme colour and background colour.
- Add appropriate app icons in required sizes, including maskable icon assets.
- Set a suitable display mode, start URL and scope.
- Ensure the app uses a consistent HTTPS origin in production.
- Add mobile viewport configuration and safe-area handling.
- Verify that the current hosting platform serves the manifest with the correct content type.
- Add install instructions or a small install affordance only where installation is supported.

### Deliverables
- `manifest.webmanifest`
- PWA icon assets.
- Updated app metadata.

### Acceptance criteria
- Browser recognizes the manifest.
- No broken icon or invalid manifest errors appear.
- The app can be installed on supported Android browsers.
- Installed launch opens the correct app route.
- Existing desktop browsing remains functional.

---

## PLAN 07 — Service worker and safe PWA caching

**Goal:** Add offline resilience without serving stale or unsafe order data.

### Tasks
- Add one service worker using the existing framework's supported PWA integration.
- Define a minimal cache strategy for static assets such as icons, fonts and versioned CSS/JS.
- Use network-first behaviour for dynamic customer and account data.
- Do not cache OTP requests, authentication responses, payment requests, checkout mutations or private customer API responses.
- Do not cache admin pages or sensitive API responses.
- Add an offline fallback page with a clear message and retry action.
- Add versioned cache cleanup on service-worker activation.
- Ensure a new deployment can update the service worker and assets without leaving users on a broken mixed version.
- Test update prompts or controlled reload behaviour.

### Deliverables
- Service worker.
- Cache policy documentation.
- Offline fallback screen.

### Acceptance criteria
- Static shell assets can load from cache after a prior visit.
- Dynamic data is not incorrectly shown as current when offline.
- Checkout and payment are never falsely reported as successful offline.
- New deployments update cleanly.
- No private account or order response is stored in a shared cache.

---

## PLAN 08 — Firebase project and environment setup

**Goal:** Configure Firebase safely for the PWA.

### Tasks
- Create or select the Firebase project dedicated to Ramnagar Eats.
- Register the web application in Firebase.
- Enable only the required Firebase products: Authentication and Cloud Messaging.
- Configure the approved sign-in provider(s), beginning with Phone.
- Configure authorized production and local development domains.
- Generate and configure the Web Push VAPID key for FCM.
- Add Firebase public web configuration through environment variables.
- Keep service-account credentials and admin SDK credentials server-side only.
- Add separate configuration for local development and production where required.
- Document Firebase project ownership, access and billing settings.
- Set budget alerts where billing is enabled.

### Deliverables
- `docs/migration/firebase-setup.md`
- Environment variable template containing names and safe placeholders only.
- Firebase setup checklist.

### Acceptance criteria
- Frontend initializes Firebase from environment configuration.
- No private service-account key is present in frontend code.
- Production domain is authorized.
- FCM web push configuration is recorded.
- Firebase products not required by this scope remain disabled.

### Important
Firebase Phone Auth uses SMS verification and abuse protections. It is not safe to promise unlimited free OTP. Check current Firebase pricing, quotas, country availability and SMS restrictions before production launch.

---

## PLAN 09 — Firebase Phone OTP sign-in UI

**Goal:** Add phone-number authentication with a simple customer experience.

### Tasks
- Design a minimal phone-number entry screen.
- Normalize phone numbers to E.164 format, including India's `+91` country code where appropriate.
- Implement Firebase Phone Auth for the web/PWA.
- Use the supported reCAPTCHA verification flow required by Firebase web Phone Auth.
- Add OTP entry, resend timer and clear validation messages.
- Handle invalid number, invalid OTP, expired OTP, quota limit, network failure and cancelled verification.
- Prevent repeated resend taps and duplicate submissions.
- Add loading and disabled states.
- Add sign-out.
- Keep the flow usable on small mobile screens and desktop browsers.
- Use Firebase test phone numbers in development/testing where supported.

### Deliverables
- Phone OTP sign-in and sign-out screens.
- Authentication state handling.
- Auth error mapping.

### Acceptance criteria
- A valid test flow signs in successfully.
- Invalid and expired OTPs show clear errors.
- Resend behaviour follows provider limits.
- The UI never displays a successful login before Firebase confirms it.
- No OTP is stored in application logs, analytics or the database.

---

## PLAN 10 — Existing customer identity and backend token verification

**Goal:** Connect Firebase identity to the existing customer and backend safely.

### Tasks
- Inspect the current user/customer schema and existing login method.
- Define a stable identity mapping using Firebase UID and normalized phone number.
- Decide how existing customer accounts are linked without creating duplicates.
- Verify Firebase ID tokens on protected backend endpoints using the appropriate Firebase Admin SDK or supported token-verification method.
- Never trust a UID, phone number or role sent only as a plain frontend field.
- Map the verified Firebase identity to the existing customer record.
- Preserve existing orders and customer history.
- Define first-login behaviour for new customers.
- Define account-linking behaviour for existing customers with matching verified phone numbers.
- Add safe handling for duplicate phone numbers and account conflicts.
- Keep admin authentication and authorization separate from customer privileges unless the existing design explicitly supports a secure shared identity model.
- Add token expiry and invalid-token handling.

### Deliverables
- Backend token verification.
- Customer identity mapping.
- Reviewed schema migration if needed.
- `docs/migration/identity-migration.md`

### Acceptance criteria
- Protected backend endpoints reject missing, invalid and expired tokens.
- Verified customers can access only their own records.
- Existing order history remains associated with the correct customer.
- Duplicate customer accounts are not silently created.
- Client-supplied role values cannot grant admin access.

---

## PLAN 11 — Authentication integration across the app

**Goal:** Make the new authentication consistent across every customer route.

### Tasks
- Add a single authentication state provider/store appropriate to the current frontend framework.
- Restore signed-in state on app reload using Firebase's supported persistence.
- Protect account, order history and checkout routes according to existing business rules.
- Keep public product browsing available if it is currently public.
- Add a clear sign-out action.
- Handle expired sessions and revoked/invalid tokens.
- Redirect users to the intended destination after successful sign-in.
- Avoid repeated OTP prompts during normal navigation.
- Remove old customer login code only after all required paths use the new flow.
- Keep admin login working and test it independently.

### Deliverables
- Unified customer auth integration.
- Updated route guards.
- Updated account screen.

### Acceptance criteria
- Refreshing the PWA does not unexpectedly log a valid customer out.
- Protected routes require a valid session.
- Public routes remain accessible.
- Sign-out clears local customer session state.
- Existing admin access is not broken.

---

## PLAN 12 — FCM web push registration

**Goal:** Register supported PWA installations for push notifications.

### Tasks
- Request notification permission only after a clear user action, such as tapping “Enable notifications”.
- Explain the value of notifications before triggering the browser permission prompt.
- Check browser support and permission state.
- Register the service worker and obtain an FCM web token using the configured VAPID key.
- Send the FCM token to the existing backend over an authenticated API.
- Associate each token with the authenticated customer and an installation/device record.
- Support multiple devices per customer.
- Store token creation/update timestamps and basic platform metadata only where useful.
- Handle token refresh and invalidation.
- Remove tokens on sign-out or when the user disables notifications, according to the chosen account/device policy.
- Do not request location permission.

### Deliverables
- Notification permission UI.
- FCM token registration endpoint.
- Device-token persistence.

### Acceptance criteria
- Permission is not requested automatically on first page load.
- A supported browser can register a token.
- Token records are linked to the correct customer.
- Repeated registration does not create uncontrolled duplicate records.
- Unsupported browsers receive a graceful explanation.

### Platform note
Web push support differs by browser and operating system. iOS/iPadOS web push requires a supported version and a web app added to the Home Screen. Test on the actual target devices.

---

## PLAN 13 — Notification delivery backend

**Goal:** Send notifications securely from the backend.

### Tasks
- Implement a small notification service in the existing backend.
- Use Firebase Admin SDK or the supported server-side FCM API.
- Keep FCM credentials server-side.
- Create a narrow API for the frontend to register, refresh and unregister its own tokens.
- Add an admin-only notification send operation if manual campaigns are required.
- Validate title, body, payload size and allowed destination route.
- Send only to authorized tokens belonging to the intended recipient.
- Handle invalid/unregistered tokens and clean them up.
- Add basic rate limits and audit logging for admin sends.
- Never expose an unrestricted “send to any token” endpoint to customers.
- Do not log OTPs, access tokens or sensitive notification payloads.

### Deliverables
- Backend notification service.
- Token management API.
- Admin authorization and send audit.

### Acceptance criteria
- A test notification can be sent to a registered test device.
- A customer cannot send a notification to another customer.
- Only authorized admins can use broadcast or campaign functionality.
- Invalid tokens are handled without failing the whole batch.
- Credentials are never exposed to the browser.

---

## PLAN 14 — Notification preferences and user control

**Goal:** Give customers control over what they receive.

### Tasks
- Add a small notification preferences section in the account/settings area.
- Include one clear master switch for promotional notifications.
- Keep essential order updates separate from marketing preferences if the business requires them.
- Respect browser-level permission state; application preferences cannot override a browser block.
- Allow users to disable notifications from the app.
- Explain how to re-enable notifications in browser settings if permission was blocked.
- Store preferences on the backend against the authenticated customer.
- Apply preferences before sending promotional notifications.
- Avoid adding many categories until there is a real operational need.

### Deliverables
- Notification preferences screen.
- Preference API and persistence.
- Preference enforcement in notification delivery.

### Acceptance criteria
- A customer can enable or disable promotional notifications.
- Disabled preferences prevent promotional sends.
- Browser permission denial is handled clearly.
- Essential transactional messages follow the documented business policy and applicable consent requirements.

---

## PLAN 15 — Notification click handling and message types

**Goal:** Make notifications useful, safe and navigable.

### Tasks
- Define a small approved set of notification types:
  - Order update.
  - General announcement.
  - Promotion (only for opted-in customers).
- Define a small payload schema with a type and safe internal destination.
- Add service-worker push handling for foreground/background states.
- Display a concise title and body.
- Handle notification click by opening the PWA at the intended internal route.
- Validate the destination against an allowlist; do not navigate to arbitrary URLs supplied by a payload.
- If the user is signed out, open the sign-in flow and preserve the intended destination safely.
- Avoid duplicate notifications when both foreground and background handlers could run.
- Add a fallback when notification data is incomplete.

### Deliverables
- Notification payload specification.
- Service-worker notification handlers.
- Deep-link navigation handling.

### Acceptance criteria
- A test notification appears on supported devices.
- Clicking it opens the correct app screen.
- Malformed payloads do not crash the service worker.
- No arbitrary external navigation is possible through notification payloads.

---

## PLAN 16 — Minimal admin notification controls

**Goal:** Let the business send useful notifications without building a bulky marketing suite.

### Tasks
- Add a simple admin screen only if the existing admin panel supports safe role-based access.
- Allow an authorized admin to send one announcement to all eligible opted-in customers.
- Allow a test send to an admin/test device before a broadcast.
- Add title/body validation and a preview.
- Record who sent the notification and when.
- Add a confirmation step before broadcast.
- Enforce promotional preferences and reasonable rate limits.
- Do not add complex segments, customer scoring, campaign journeys or scheduling in this migration.
- If admin UI changes are risky, expose the operation only through an existing secure admin workflow until a dedicated screen is justified.

### Deliverables
- Minimal admin send screen or documented secure admin operation.
- Audit record for each send.

### Acceptance criteria
- Non-admin users cannot send broadcasts.
- Admin can test before broadcasting.
- Broadcast respects customer notification preferences.
- Duplicate accidental sends are discouraged by confirmation and rate limiting.

---

## PLAN 17 — Customer experience and mobile usability pass

**Goal:** Make the retained app easy to use on phones.

### Tasks
- Review all retained customer screens at common mobile widths.
- Ensure buttons, form fields and navigation are touch-friendly.
- Make OTP entry usable with mobile keyboards and autofill where supported.
- Ensure cart and checkout remain clear and predictable.
- Add loading, empty, offline and error states to retained screens.
- Remove navigation links to deleted tracking features.
- Keep the visual system consistent with the current brand.
- Avoid a complete redesign unless the existing UI prevents core tasks.
- Check accessibility basics: labels, focus order, contrast and screen-reader names.
- Verify that desktop layout remains usable.

### Deliverables
- Mobile usability fixes.
- Updated navigation and empty/error states.

### Acceptance criteria
- A customer can browse, sign in, order and view their order on a mobile device.
- No clipped or inaccessible primary actions.
- Deleted features are absent from navigation and account screens.
- No unrelated visual redesign causes regression.

---

## PLAN 18 — Security, privacy and operational hardening

**Goal:** Ensure the PWA and Firebase integration are safe to operate.

### Tasks
- Verify backend authorization for every customer-specific endpoint.
- Verify Firebase ID tokens server-side.
- Keep admin privileges server-controlled.
- Review CORS, HTTPS, cookie/session behaviour if applicable and allowed origins.
- Ensure sensitive API responses are not cached by the service worker.
- Review notification consent and opt-out behaviour.
- Minimize stored device metadata.
- Add basic rate limiting to OTP-adjacent and token-registration endpoints where appropriate.
- Review Firebase Authentication abuse protections and quotas.
- Ensure secrets are managed outside source control.
- Add minimal operational logs without phone OTPs or tokens.
- Document data retention and token deletion behaviour.
- Test common failure cases: offline, expired session, permission denied, invalid token and FCM failure.

### Deliverables
- `docs/migration/security-review.md`
- Security fixes and failure-mode tests.

### Acceptance criteria
- No critical authorization issue remains open.
- No secret appears in the frontend bundle.
- Notification preferences are enforced.
- Sensitive endpoints and responses are excluded from service-worker caching.
- Failure cases produce safe, understandable UI.

---

## PLAN 19 — Production deployment, monitoring and rollback

**Goal:** Deploy the PWA and Firebase changes with a controlled release.

### Tasks
- Confirm the current hosting provider supports HTTPS, service workers and the required PWA scope.
- Configure production environment variables.
- Configure Firebase authorized domains and production FCM settings.
- Deploy backend changes before frontend changes when API compatibility requires it.
- Apply reviewed database migrations with a backup available.
- Deploy the PWA.
- Verify manifest, service worker, icons and install behaviour in production.
- Test OTP with a real permitted test number and review Firebase quotas/costs.
- Test push delivery on representative Android and iOS/iPadOS devices.
- Test notification click routing.
- Run customer and admin smoke tests.
- Monitor backend errors, authentication failures and FCM send failures.
- Keep the previous stable deployment available for rollback.
- Document how to disable notification sending without taking ordering offline.

### Deliverables
- Production release checklist.
- Deployment and rollback instructions.
- Smoke-test report.

### Acceptance criteria
- Production PWA loads over HTTPS.
- Core ordering flow works in production.
- OTP sign-in works for the intended region and configured provider.
- Push notifications work on the tested supported devices.
- Rollback can restore the previous stable application.
- Failure of FCM does not prevent browsing or ordering.

---

## PLAN 20 — Final cleanup, documentation and handover

**Goal:** Leave the project understandable and maintainable.

### Tasks
- Remove temporary migration flags and test-only UI that should not ship.
- Remove confirmed obsolete tracking code, dependencies, environment variables and deployment configuration.
- Keep historical database records unless a separately approved retention policy says otherwise.
- Update README with setup, run, test and deployment instructions.
- Document Firebase project setup, Phone Auth configuration, VAPID configuration and token lifecycle.
- Document supported browsers and known platform limitations.
- Document how to send a test notification and how to disable push delivery.
- Document the retained feature list and intentionally removed features.
- Add a short troubleshooting section for OTP, installability, service-worker updates and push delivery.
- Verify a fresh developer setup from the documentation.
- Tag the stable migration release.

### Deliverables
- Updated `README.md`.
- `docs/migration/`
- Final feature inventory.
- Release tag and handover checklist.

### Acceptance criteria
- A developer can set up the project from the written instructions.
- All 20 plans are marked complete or have explicitly documented deferred items.
- No broken tracking feature remains exposed.
- The retained application works end to end.
- The final architecture has no unnecessary service or environment added by this migration.

---

# 3. Suggested execution order

The plans are intended to be completed in numerical order. Some can be developed in parallel only after their prerequisites are stable.

| Stage | Plans | Result |
|---|---:|---|
| Discover and freeze scope | 01–03 | Known baseline and safe migration scope |
| Remove broken features | 04–05 | Lean existing application |
| PWA foundation | 06–08 | Installable shell and Firebase configured |
| Authentication | 09–11 | Phone OTP and secure backend identity |
| Push notifications | 12–16 | Token registration, delivery and user controls |
| Polish and release | 17–20 | Secure, tested, deployed and documented PWA |

---

# 4. Environment and configuration policy

Keep the number of environments small.

Recommended minimum:
- **Local:** developer machine, Firebase test phone numbers and non-production data.
- **Production:** real customer data, production Firebase configuration and production domain.

Add staging only if the current team already needs it for release verification.

Example environment variable names (adapt to the actual frontend/backend framework):

```dotenv
# Frontend — public Firebase web configuration
PUBLIC_FIREBASE_API_KEY=
PUBLIC_FIREBASE_AUTH_DOMAIN=
PUBLIC_FIREBASE_PROJECT_ID=
PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
PUBLIC_FIREBASE_APP_ID=
PUBLIC_FIREBASE_VAPID_KEY=

# Backend — server-only configuration
FIREBASE_PROJECT_ID=
FIREBASE_SERVICE_ACCOUNT_SECRET_REFERENCE=
```

The exact public prefix depends on the current framework (for example, Vite and Next.js use different conventions). Never put a service-account JSON private key in a `PUBLIC_`, `VITE_` or `NEXT_PUBLIC_` variable.

Do not copy this example blindly. Plan 01 must identify the actual configuration conventions.

---

# 5. Cost and service expectations

| Capability | Expected cost model |
|---|---|
| PWA manifest and service worker | No separate platform fee |
| PWA hosting | Depends on current host and usage |
| Firebase Authentication phone OTP | SMS-based; quotas, country pricing and billing rules apply |
| Firebase Cloud Messaging | FCM delivery has no direct per-message fee under its standard offering; supporting infrastructure may cost money |
| Backend notification endpoint | Uses existing backend hosting/resources |
| Database token records | Uses existing database/storage costs |
| HTTPS/domain | Hosting may include HTTPS; custom domain/renewal may cost money |

**Do not promise a completely free production system.** PWA code and FCM can be used without a per-notification fee, but SMS OTP, hosting, domain, database usage and backend resources can incur costs. Verify current Firebase pricing and country-specific SMS charges before enabling production OTP.

---

# 6. Explicitly out of scope for this migration

To keep the app lightweight, do not add these during the 20 plans:

- Native Android or iOS applications.
- Live rider GPS or map tracking.
- Customer location collection.
- Complex marketing automation or customer scoring.
- AI recommendations.
- Multi-vendor marketplace functionality unless it already exists and works.
- New microservices or message brokers.
- A new database without a demonstrated need.
- Offline checkout or offline payment.
- Unnecessary analytics SDKs.
- Multiple overlapping authentication providers.

These can be considered separately only if a real business requirement emerges.

---

# 7. Final release checklist

- [ ] Current project stack and feature inventory documented.
- [ ] Working flows protected by regression tests.
- [ ] Location and live tracking removed from UI and backend.
- [ ] Broken open-source tracking package removed.
- [ ] Dead code and unused environments cleaned safely.
- [ ] PWA manifest and icons validated.
- [ ] Service worker caching rules reviewed.
- [ ] Offline fallback works without pretending orders succeeded.
- [ ] Firebase Phone OTP works.
- [ ] Backend verifies Firebase ID tokens.
- [ ] Existing customer/order identity is preserved.
- [ ] FCM token registration works.
- [ ] Notification preferences and opt-out work.
- [ ] Push notifications display on supported devices.
- [ ] Notification click opens the intended app screen.
- [ ] Admin broadcast access is restricted and audited.
- [ ] Production deployment and rollback tested.
- [ ] Documentation updated.
- [ ] No secrets committed or exposed.

**Completion rule:** A plan is complete only when its acceptance criteria pass. Do not mark a plan complete merely because code has been written or a screen has been added.
