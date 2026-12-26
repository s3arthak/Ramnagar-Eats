# Customer identity migration — Firebase Phone to existing accounts

**Plan:** 10  
**Schema change:** add nullable `User.firebaseUid` and a unique partial index on `{ firebaseUid, role }`. No destructive migration and no data rewrite.

## 1. Mapping rules

Verified input comes only from a Firebase ID token checked by the Admin SDK. The endpoint accepts only `{ idToken }`; it never accepts uid, phone, or role from the client.

Mapping order:

1. **Same `firebaseUid` + role `CUSTOMER`**: reuse that customer.
   - If the stored phone normalizes to a different number, stop with `409 ACCOUNT_CONFLICT`.
   - If the stored phone is missing, add the verified number unless another customer already uses it.
2. **Same normalized phone + role `CUSTOMER`**: link the existing customer.
   - Accepted stored forms include E.164, digits with country code, and bare local 10 digits.
   - Set `firebaseUid` and store the verified E.164 phone.
   - If the customer already has a different `firebaseUid`, stop with `409 ACCOUNT_CONFLICT`.
   - If more than one matching customer exists, stop with `409 ACCOUNT_CONFLICT`; do not merge.
3. **No match**: create one new `CUSTOMER` with role fixed by the server. Name comes from the Firebase display name or `Customer <last 4 digits>`. Email is copied only if Firebase provides one; it is never used to link accounts.
4. **Concurrent first login**: a duplicate-key error triggers one re-check by UID/phone. A remaining conflict returns `409 ACCOUNT_CONFLICT`.

Existing order history, addresses, and other records stay attached to the same user document ID when a customer is linked. No orders or users are deleted or merged.

## 2. API and token handling

| Endpoint | Purpose |
| --- | --- |
| `POST /api/v1/auth/firebase` | Verify a Firebase ID token, resolve/create one customer, return the normal app session (`token`, `user`, `isNew`). |
| Existing protected routes | Accept an app JWT as before. Also accept a valid Firebase ID token for an existing linked `CUSTOMER`; the server looks up the role from MongoDB. |

- Admin, restaurant, and rider auth remain separate. A phone login can only create or return a `CUSTOMER` session.
- A client-supplied role in a request body cannot grant admin access.
- Missing, invalid, expired, and revoked tokens fail. Firebase ID tokens are checked with `checkRevoked=true`.
- When Admin SDK configuration is missing, `/auth/firebase` returns `503 FIREBASE_NOT_CONFIGURED`; protected routes keep rejecting bad app tokens with `401`.
- Existing app JWTs remain valid; no forced logout from current email/Google sessions.

## 3. Duplicate and conflict policy

The backend never auto-merges two customer records. These cases return a safe conflict message:

- Two `CUSTOMER` records match the same normalized phone in different stored formats.
- A Firebase UID is linked to a customer whose phone differs from the verified phone.
- A phone-matching customer is already linked to a different Firebase UID.

Support must resolve these cases manually after checking account ownership. No order or profile data is moved automatically.

## 4. Rollback

- Code rollback: revert the Plan 09–10 code and stop calling `/auth/firebase`. Existing email/Google auth still works.
- Data rollback: the new field is additive. `firebaseUid` can be cleared for affected customer documents without affecting orders, addresses, or passwords. Keep the index; it is harmless when unused.
- No database backup is required for applying this additive field, but take one before any manual account cleanup.

## 5. Verification

Automated API checks cover:

- Missing token → 400.
- Unconfigured Admin SDK → 503.
- Invalid Firebase-style bearer token on a protected route → 401.
- Missing/expired app tokens → 401.
- New phone identity → one customer.
- Repeated identity → same customer, no duplicate.
- Existing local-format phone → linked, not duplicated.
- Duplicate phone variants → 409 conflict.
- Same UID with different phone → 409 conflict.

Not verified here:

- A live Firebase ID token from a real project (needs owner setup from `firebase-setup.md`).
- A real SMS OTP sign-in on a browser/device.
- Firebase token revocation/expiry with a live project.
