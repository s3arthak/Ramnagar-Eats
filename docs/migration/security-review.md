# Security review (Plan 16)

- Removed the insecure `/auth/admin-login` endpoint.
- Admin users sign in with the normal email OTP flow; restaurant login accepts an ADMIN account as a fallback.
- Push token registration and removal are rate limited (60 requests per 10 minutes per IP).
- Firebase Admin credentials are read from environment variables only; no secrets are committed.
- Notification destinations are validated against an internal allow-list before use.
- Admin notification sends require an authenticated ADMIN session.
