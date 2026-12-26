# PLAN-16 — Security review

Status: implemented.

- Removed insecure admin login endpoint.
- Admin login uses email OTP; restaurant login accepts ADMIN fallback.
- Rate limited push token routes.
- Validated notification URLs.
