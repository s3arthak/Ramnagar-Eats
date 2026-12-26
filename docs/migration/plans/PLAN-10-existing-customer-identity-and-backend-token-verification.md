# PLAN 10 — Existing customer identity and backend token verification

**Status:** Code and automated checks complete — live Firebase token check pending  
**Owner:** Migration workstream  
**Depends on:** Plan 09  
**Inputs:** `User` model, customer auth middleware, order and address ownership rules

## 1. Goal

Link a verified Firebase Phone identity to one customer record without losing orders, and make the backend reject invalid or forged tokens.

## 2. Work plan

1. Add a nullable `firebaseUid` field and a role-scoped unique index to the existing user model. No destructive migration is required.
2. Add a backend Firebase token verifier using the Firebase Admin SDK. Restrict it to customer tokens and read only verified claims (`uid`, `phone_number`, `name`, `email`).
3. Add `POST /api/v1/auth/firebase` that accepts only an ID token, verifies it, maps the identity to a customer, and returns the existing app session format.
4. Map identity in this order:
   - Existing customer with the same `firebaseUid`.
   - Existing customer with the same normalized phone and no conflicting `firebaseUid`.
   - New customer with role `CUSTOMER` only.
5. Stop with a 409 conflict if more than one customer matches or if the UID/phone pairing conflicts. Never auto-link ambiguous accounts.
6. Preserve existing orders and addresses because the mapped customer keeps the same document ID.
7. Let the auth middleware accept a valid Firebase ID token for customer requests and resolve the customer server-side. Keep app JWTs for admin, restaurant, and rider flows. Never trust a client-supplied role.
8. Keep admin login and role checks separate. A phone login can only produce a `CUSTOMER` session.
9. Add API checks for missing, invalid, and expired app tokens; `/auth/firebase` missing/invalid token rejection; identity resolution and conflict handling; and customer ownership isolation.
10. Write `docs/migration/identity-migration.md` with mapping rules, duplicate handling, rollback, and unresolved live-Firebase verification.

## 3. Deliverables

- Updated `User` model and Firebase identity service
- `POST /api/v1/auth/firebase`
- Async bearer verification that supports app JWTs and Firebase ID tokens
- API tests for rejection paths and identity mapping
- `docs/migration/identity-migration.md`

## 4. Acceptance criteria

- Missing, invalid, and expired tokens are rejected on protected endpoints.
- Clients cannot grant themselves a role or access another customer's records.
- Matching phone customers are linked instead of duplicated.
- Ambiguous duplicates return a safe conflict error.
- Existing order history stays on the same customer document.
- Admin and restaurant/rider authentication still work.
- Full live-token verification with a real Firebase project is recorded when available.

## 5. Safety rules

- Do not auto-merge two existing customer records.
- Do not delete or rewrite existing orders or users.
- Do not accept uid, phone, or role as proof of identity in a request body.

## 6. Execution result

Completed code and automated checks on 2026-12-26.

- Added nullable `User.firebaseUid` and a unique partial index on `{ firebaseUid, role }`. No destructive migration.
- Added Admin SDK token verification in `backend/src/services/firebase.ts` with revoked-token checking and server-only credentials.
- Added `POST /api/v1/auth/firebase` accepting only `{ idToken }`, returning the existing app session format.
- Added `resolveCustomerIdentity` mapping rules: same UID, then same normalized phone, then new CUSTOMER. Ambiguous duplicates and UID/phone conflicts return `409 ACCOUNT_CONFLICT`. Customer document IDs are preserved, so order history stays attached.
- Updated auth middleware to accept a valid Firebase ID token only for an existing linked CUSTOMER; role comes from MongoDB. Admin/restaurant/rider app auth stays separate.
- Added API checks for missing/unconfigured Firebase sign-in, invalid Firebase-style bearer tokens, new/repeat identity, legacy phone linking, duplicate phone conflict, and UID/phone mismatch conflict.
- Wrote `docs/migration/identity-migration.md`.
- Final API suite passed **245/245**; backend typecheck and customer build passed.
- Not verified: a real Firebase ID token, live token expiry/revocation, or an end-to-end SMS sign-in to order history. Needs owner Firebase config and real device/browser.
