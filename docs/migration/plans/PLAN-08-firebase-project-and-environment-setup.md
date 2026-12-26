# PLAN 08 — Firebase project and environment setup

**Status:** Repository setup complete — Firebase console setup pending owner  
**Owner:** Migration workstream / project owner  
**Depends on:** Plan 07  
**Inputs:** Environment variable inventory, customer and backend config conventions

## 1. Goal

Prepare safe Firebase configuration for Phone Auth and FCM without putting server credentials in the browser or source control.

## 2. Work plan

1. Add public Firebase web configuration variables to the customer app using the Vite `VITE_` prefix.
2. Add server-only Firebase Admin variables to the backend: project ID and service-account JSON. Support local `GOOGLE_APPLICATION_CREDENTIALS` as an alternative.
3. Add safe empty placeholders to `.env.example` and `.env.production.example`. Do not add real values.
4. Add Firebase initialization modules for the frontend and backend. Return a safe "not configured" state when values are missing.
5. Document Firebase project setup, product enablement, authorized domains, Phone Auth test numbers, FCM VAPID key, billing alerts, and access ownership in `docs/migration/firebase-setup.md`.
6. Add deployment configuration notes for Render, Vercel, and Docker without committing secrets.
7. Document that the actual Firebase project creation and console settings need the owner's account and cannot be completed from the repository alone.
8. Confirm no service-account value is exposed with a `VITE_` prefix or in the browser bundle.

## 3. Deliverables

- Frontend Firebase config module
- Backend Firebase Admin config module
- Updated env templates and deployment config where safe
- `docs/migration/firebase-setup.md`
- Firebase setup checklist with owner actions

## 4. Acceptance criteria

- Frontend reads only public Firebase web values from `VITE_` variables.
- Backend reads service-account credentials from server-only variables.
- Missing config produces a clear disabled state instead of a crash.
- No private key is committed or included in the frontend build.
- The Firebase setup guide covers Phone Auth, FCM, authorized domains, quotas, and billing.
- Live project creation and console verification are recorded as owner actions when they cannot be done here.

## 5. Safety rules

- Never put service-account JSON, private keys, or passwords in `VITE_` variables.
- Never print or commit real credentials.
- Do not enable Firebase products outside Authentication and Cloud Messaging.

## 6. Execution result

Completed repository setup on 2026-12-26. Live Firebase project setup is pending the owner.

- Added public Firebase web config through `VITE_FIREBASE_*` variables and created `apps/customer-web/.env.example`.
- Added server-only `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT_JSON` (raw JSON or base64) with optional local `GOOGLE_APPLICATION_CREDENTIALS`.
- Added frontend `lib/firebase.ts` and backend `services/firebase.ts`. Missing config returns a safe disabled state; no crash and no frontend secret.
- Added placeholders to `.env.example`, `.env.production.example`, `apps/customer-web/.env.example`, `render.yaml`, `docker-compose.yml`, and `docker/customer.Dockerfile`.
- Wrote `docs/migration/firebase-setup.md` with owner actions for project creation, Phone provider, authorized domains, test numbers, FCM VAPID key, service account, billing alerts, and access ownership.
- Updated `docs/migration/environment-variables.md`.
- Verified no service-account or private-key value is present in tracked files or the customer build.
- Pending owner: create/select the Firebase project, enable Phone Auth and FCM, configure domains, and set real values in Render/Vercel/Compose.
