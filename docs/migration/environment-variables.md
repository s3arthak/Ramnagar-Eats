# Environment variables after Plans 04–10

**Created:** 2026-12-26  
**Scope:** Variables read by the current backend, customer PWA build, Docker Compose, and Render configuration. Tracking-only variables were removed. Firebase web auth and Admin SDK variables were added in Plans 06–10.

## 1. Rules

- `.env`, `.env.production`, and other real environment files are gitignored and must not be committed.
- Tracked templates contain placeholders only. Existing local `.env` values were not read, copied, or changed by this migration.
- Server secrets are never exposed through `VITE_*` variables.
- `VITE_*` variables are build-time values for the three frontend apps. Set them in each frontend deployment (Vercel project or Docker build arguments). Do not put them in the backend service environment.
- Docker Compose does not currently build or serve `rider-web`; the rider app is deployed separately or run with `npm run dev:rider`.

## 2. Backend variables

| Variable | Required | Default when unset | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | Recommended | `development` | Runtime mode. In production, `JWT_SECRET` is mandatory and dev-only OTP endpoints are disabled. |
| `PORT` | Optional | `5000` | HTTP port for the API and Socket.IO server. |
| `MONGODB_URI` | Production required | none at server boot; seed/tests use local MongoDB | MongoDB connection string. Use the bundled Compose database locally or a non-production database for smoke work. Never point tests or seeds at production Atlas. |
| `JWT_SECRET` | Production required | local development fallback | Signs session tokens and socket handshakes. Production startup fails without it. Generate a long random value. |
| `SERVICE_CENTER_LAT` | Optional | `32.80674` | Fallback service-area centre latitude before an admin saves the service area in MongoDB. |
| `SERVICE_CENTER_LNG` | Optional | `75.314854` | Fallback service-area centre longitude. |
| `SERVICE_RADIUS_KM` | Optional | `15` | Fallback delivery radius. |
| `BRAND_NAME` | Optional | `Ramnagar Eats` | Display brand name in API config and email copy. |
| `CURRENCY_SYMBOL` | Optional | `₹` | Display currency symbol. |
| `ORDER_PREFIX` | Optional | `RE-` | Prefix for order numbers. |
| `PHONE_COUNTRY_CODE` | Optional | `91` | Country code added to bare 10-digit phone numbers. |
| `BASE_DELIVERY_FEE` | Optional | `20` | Base delivery fee used by server-side pricing when the service-area fee is not overridden. |
| `DELIVERY_FEE_FREE_ABOVE` | Optional | `499` | Order subtotal that qualifies for free delivery. |
| `CORS_ORIGINS` | Production required | localhost ports `3000`, `3001`, `3002` | Comma-separated allowed browser origins for customer, restaurant/admin, and rider apps. |
| `RATE_LIMIT_WINDOW_MS` | Optional | `60000` | General API rate-limit window. |
| `RATE_LIMIT_MAX` | Optional | `300` | General API requests per window. |
| `AUTH_RATE_LIMIT_WINDOW_MS` | Optional | `60000` | Auth rate-limit window. |
| `AUTH_RATE_LIMIT_MAX` | Optional | `10` | Auth requests per window. |
| `BREVO_API_KEY` | Optional | empty | Brevo REST API key for transactional email. Enables the Brevo provider when set. |
| `SMTP_HOST` | Optional | empty in Compose; template suggests Brevo relay | SMTP relay host. Required when `OTP_DELIVERY=smtp`. |
| `SMTP_PORT` | Optional | `587` | SMTP relay port. |
| `SMTP_USER` | Optional | empty | SMTP relay user name. |
| `SMTP_PASS` | Optional | empty | SMTP relay password or key. Keep server-side only. |
| `EMAIL_FROM` | Production recommended | `Ramnagar Eats <noreply@ramnagareats.test>` | Sender address. Use a verified sender for real delivery. |
| `OTP_DELIVERY` | Optional | inferred | `console`, `smtp`, or `brevo`. If unset, SMTP is used when SMTP credentials exist, then Brevo when its key exists, otherwise console. |
| `OTP_TTL_MS` | Optional | `300000` | OTP lifetime in milliseconds. |
| `OTP_MAX_ATTEMPTS` | Optional | `5` | Wrong-OTP attempts before lockout. |
| `OTP_RESEND_COOLDOWN_MS` | Optional | `60000` | Minimum wait before another OTP send. |
| `GOOGLE_CLIENT_ID` | Optional | empty | Google OAuth client ID. Both OAuth variables are required to enable Google sign-in. |
| `GOOGLE_CLIENT_SECRET` | Optional | empty | Google OAuth client secret. Keep server-side only. |
| `GOOGLE_REDIRECT_URI` | Optional | `${PUBLIC_API_URL}/api/v1/auth/google/callback` | Override for the Google OAuth callback URL. Keep the callback in each Google console client aligned with the public API URL. |
| `PUBLIC_API_URL` | Production required | `http://localhost:5000` in code | Public API base used for OAuth callback and links. |
| `CUSTOMER_WEB_URL` | Production recommended | `http://localhost:3000` in OAuth flow | Customer app origin used for OAuth return and email links. |
| `RESTAURANT_WEB_URL` | Production recommended | `http://localhost:3001` in OAuth flow | Restaurant/admin app origin used for OAuth return. |
| `RIDER_WEB_URL` | Production recommended | `http://localhost:3002` | Rider app origin used for rider OAuth return. Added to templates, Compose, and Render in Plan 05. |
| `IMAGEKIT_PUBLIC_KEY` | Optional | empty | ImageKit public key. All three ImageKit values are required to use the CDN; otherwise uploads use local `/uploads`. |
| `IMAGEKIT_PRIVATE_KEY` | Optional | empty | ImageKit private key. Keep server-side only. |
| `IMAGEKIT_URL_ENDPOINT` | Optional | empty | ImageKit CDN endpoint URL. |
| `FIREBASE_PROJECT_ID` | Optional until Plan 09 live sign-in | empty | Firebase project ID for Admin SDK token verification. Server-only. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Optional until Plan 09 live sign-in | empty | Firebase service-account JSON, raw or base64. Server-only; never use `VITE_`. |
| `GOOGLE_APPLICATION_CREDENTIALS` | Optional local alternative | unset | Path to a service-account JSON file. Supported by Admin SDK; do not commit the file. |

## 3. Frontend build-time variables

| Variable | Required | Default | Scope | Purpose |
| --- | --- | --- | --- | --- |
| `VITE_API_URL` | Optional override | `http://localhost:5000/api/v1` in dev; `https://ramnagar-eats-api.onrender.com/api/v1` in production builds | Customer, restaurant/admin, rider | REST API base URL embedded in the frontend bundle. |
| `VITE_SOCKET_URL` | Production recommended | `http://localhost:5000` | Customer, restaurant/admin | Socket.IO base URL. Rider uses polling/refresh for updates. |
| `VITE_FIREBASE_API_KEY` | Optional until live phone sign-in | empty | Customer | Public Firebase web API key. |
| `VITE_FIREBASE_AUTH_DOMAIN` | Optional until live phone sign-in | empty | Customer | Public Firebase Auth domain. |
| `VITE_FIREBASE_PROJECT_ID` | Optional until live phone sign-in | empty | Customer | Public Firebase project ID. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Optional until live FCM | empty | Customer | Public FCM sender ID. |
| `VITE_FIREBASE_APP_ID` | Optional until live phone sign-in | empty | Customer | Public Firebase web app ID. |
| `VITE_FIREBASE_VAPID_KEY` | Optional until live push | empty | Customer | Public FCM Web Push certificate key. |

Local development examples:

```text
VITE_API_URL=http://localhost:5000/api/v1
VITE_SOCKET_URL=http://localhost:5000
```

Production Vercel builds use the HTTPS API URLs from code when `VITE_API_URL`/`VITE_SOCKET_URL` are unset. Only the customer project sets the six public `VITE_FIREBASE_*` values in Vercel production. Docker Compose forwards `VITE_API_URL`/`VITE_SOCKET_URL` as build arguments for `customer-web` and `restaurant-web`, and forwards the `VITE_FIREBASE_*` values for `customer-web`. `apps/customer-web/.env.example` lists the customer app values for local development. Full Firebase setup steps are in `firebase-setup.md`.

## 4. Configuration file coverage

| File | Backend values | Frontend values |
| --- | --- | --- |
| `.env.example` | Full local development template, including Firebase Admin placeholders | Customer app values in `apps/customer-web/.env.example` |
| `.env.production.example` | Production placeholders, including Firebase Admin | Set in frontend deployment; see `apps/customer-web/.env.example` |
| `docker-compose.yml` | Core backend values, email/OAuth, ImageKit, `RIDER_WEB_URL`, Firebase Admin, and bundled MongoDB default | `VITE_API_URL`, `VITE_SOCKET_URL`, and `VITE_FIREBASE_*` as build arguments |
| `render.yaml` | API deployment values, including `RIDER_WEB_URL` and Firebase Admin; vars with code defaults are omitted to stay within Render's 20-var limit | Not applicable |

## 4b. Variables added in Plans 06–15

| Variable | Scope | Safe default | Purpose |
| --- | --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | Frontend (public) | empty | Firebase web config. |
| `VITE_FIREBASE_AUTH_DOMAIN` | Frontend (public) | empty | Firebase Auth domain. |
| `VITE_FIREBASE_PROJECT_ID` | Frontend (public) | empty | Firebase project ID. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Frontend (public) | empty | FCM sender ID. |
| `VITE_FIREBASE_APP_ID` | Frontend (public) | empty | Firebase web app ID. |
| `VITE_FIREBASE_VAPID_KEY` | Frontend (public) | empty | FCM Web Push certificate key, used by Plans 12–15. |
| `FIREBASE_PROJECT_ID` | Backend (server-only) | empty | Admin SDK project ID for token verification and FCM sending. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Backend (server-only) | empty | Admin SDK service-account JSON (raw or base64) for token verification and FCM sending. |
| `GOOGLE_APPLICATION_CREDENTIALS` | Backend local tooling | unset | Optional path to a service-account JSON file. |

## 5. Variables removed in Plan 05

| Variable | Reason |
| --- | --- |
| `MAPBOX_ACCESS_TOKEN` | Routing service and live-route endpoint removed. |
| `VITE_MAP_TILE_URL` | Leaflet map components removed. |
| `VITE_MAP_ATTRIBUTION` | Leaflet map components removed. |
| `GEOCODER_BASE_URL` | Reverse-geocode endpoint removed after its only map/GPS caller was deleted. |

## 6. Credential exposure note

Three one-off maintenance scripts (`scripts/assign-owner.mjs`, `scripts/fix-admin.mjs`, and `scripts/update-admin-email.mjs`) previously contained hard-coded production MongoDB connection strings with credentials. Plan 05 changed them to require `MONGODB_URI` from the environment and added safety guards. The old values still exist in Git history. The user must rotate the exposed database credentials and review Git history before publishing the repository. The credential values were not printed or copied into any migration document.

## 6. Legacy Web Push removed in Plan 13

`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, and the `web-push` package were removed. FCM uses `VITE_FIREBASE_VAPID_KEY` in the browser and Firebase Admin credentials on the server. Existing old `PushSubscription` records are not used by the FCM delivery code.
