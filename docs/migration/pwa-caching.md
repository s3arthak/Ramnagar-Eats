# PWA manifest and service-worker cache policy

**Plans:** 06–07  
**Service worker:** `apps/customer-web/public/sw.js`  
**Offline page:** `apps/customer-web/public/offline.html`

## 1. Install assets

- Manifest: `/manifest.webmanifest`, linked from `index.html`.
- App icons: `/icons/icon-192.png`, `/icons/icon-512.png`.
- Maskable icons: `/icons/icon-maskable-192.png`, `/icons/icon-maskable-512.png`.
- Apple touch icon: `/icons/apple-touch-icon.png`.
- Regenerate icons with: `python3 scripts/generate-pwa-icons.py`.
- Install UI uses `beforeinstallprompt` when the browser supports it. On iOS Safari it shows a short Add to Home Screen hint. It never asks for notification or location permission.

## 2. Cache policy

| Request | Behaviour | Cached? |
| --- | --- | --- |
| `GET` same-origin static assets (`/assets/`, icons, fonts, manifest) | Cache-first, network fills missing entries | Yes, in versioned static cache |
| Page navigation | Network-first | No HTML pages are cached; offline shows `/offline.html` |
| `/api/*` and cross-origin URLs | Browser default (network only) | No |
| Any request with `Authorization` header | Browser default | No |
| Non-`GET` requests | Browser default | No |
| `/admin`, `/auth`, `/login`, `/oauth`, `/checkout`, `/orders`, `/order/*`, `/profile`, `/addresses` | Browser default; offline navigation shows fallback | No |
| Old cache versions | Deleted on service-worker activation | Removed |

The worker copies its cache name from `CACHE_VERSION` in `sw.js`. Change that value for a release that needs a clean static cache. Cache keys start with `ramnagar-static-`.

## 3. Update behaviour

- The worker does **not** call `skipWaiting()` during install. A new version waits until the user accepts the update.
- `PwaUpdatePrompt` registers `/sw.js` in production builds only. When a waiting worker is found, it shows a small **Refresh** notice.
- **Refresh** sends `SKIP_WAITING`; after `controllerchange`, the page reloads once.
- Development mode does not register the worker, so Vite hot-update files are never cached.

## 4. Offline rules

- Checkout, payment, OTP, and order mutations are never cached or replayed.
- The offline page explains that ordering needs a connection and offers a retry button.
- Dynamic customer data is never served from cache.
- Existing web-push and notification-click handlers stay in the same worker until Plans 12–15 replace them with FCM. Notification click URLs are limited to same-origin paths.

## 5. Verification

Checked locally:

- `npm run build --workspace=customer-web` passes.
- The build output includes `manifest.webmanifest`, `sw.js`, `offline.html`, and all icon files.
- `manifest.webmanifest` parses as valid JSON and lists existing icon files.

Not checked in this environment:

- Real browser install before/after prompting.
- Offline navigation and cache behaviour in Chrome/Edge.
- Service-worker update prompt in a live HTTPS deployment.
- Lighthouse PWA audit.
