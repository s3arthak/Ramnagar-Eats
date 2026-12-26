# PLAN 09 — Firebase Phone OTP sign-in UI

**Status:** Code complete — live OTP flow not verified  
**Owner:** Migration workstream  
**Depends on:** Plan 08  
**Inputs:** Customer login page, auth context, Firebase web config

## 1. Goal

Add a simple phone-number OTP sign-in flow for customers while keeping existing login paths available until Plan 11 replaces them.

## 2. Work plan

1. Normalize Indian phone input to E.164 (`+91` plus 10 digits) before sending it to Firebase.
2. Add a phone-number step and an OTP step to the customer login page.
3. Use Firebase Phone Auth with the required invisible or visible reCAPTCHA container.
4. Add resend cooldown, loading states, disabled submit states, and duplicate-submit protection.
5. Map common Firebase errors to clear user messages: invalid number, invalid OTP, expired OTP, quota limit, network failure, cancelled verification, and unsupported browser.
6. Confirm the OTP only after Firebase confirms it, then exchange the Firebase ID token with the backend identity endpoint.
7. Add clear sign-out behavior through the existing auth context. Clear the Firebase session on sign-out when Firebase is the active session.
8. Keep existing email OTP and Google options as a fallback in this plan.
9. Do not log OTPs, ID tokens, or phone numbers in client logs.
10. Document how to test with Firebase test phone numbers when a project is configured.

## 3. Deliverables

- Phone number and OTP login UI
- Firebase client auth module
- Auth error mapping
- Updated auth context sign-in/sign-out integration

## 4. Acceptance criteria

- Invalid number and OTP errors show clear messages.
- Repeated resend taps are blocked during cooldown.
- The UI shows signed-in state only after Firebase and the backend both succeed.
- No OTP or ID token is logged or stored in the database.
- Missing Firebase configuration shows a clear disabled state and keeps old login paths usable.
- Live OTP delivery is verified with a configured Firebase project, or the gap is recorded.

## 5. Safety rules

- Do not request notification or location permission during sign-in.
- Do not store OTP values in app state after verification, logs, or analytics.
- Do not remove existing customer login paths in this plan.

## 6. Execution result

Completed code on 2026-12-26. Live Firebase OTP verification is pending owner setup.

- Added `PhoneOtpLogin` with phone-number and OTP steps, +91 normalization, invisible reCAPTCHA, 60-second resend cooldown, duplicate-submit blocking, loading states, and clear error mapping.
- The UI calls `/auth/firebase` only after Firebase confirms the OTP and returns an ID token. It signs out Firebase again if the backend rejects the identity, so the app never shows a half-signed-in state.
- Added Firebase error mapping for invalid number/code, expired code, quota, network, reCAPTCHA, unauthorized domain, disabled provider, and cancellation.
- Updated `AuthContext` with `signInWithFirebase` and Firebase sign-out on logout.
- Kept Google and email sign-in as fallback inside the same login card. Missing Firebase config shows a clear notice and disables phone submit.
- Added the `phoneCountryCode` value to `GET /config` so the UI shows the configured prefix.
- Verified backend typecheck and customer build pass.
- Not verified: real Firebase test phone number flow, SMS delivery, reCAPTCHA on a real domain, or invalid/expired live OTP responses. Needs owner Firebase config and a browser.
