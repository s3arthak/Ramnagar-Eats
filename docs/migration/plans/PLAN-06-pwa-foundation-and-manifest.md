# PLAN 06 — PWA foundation and manifest

**Status:** Code complete — live browser install not verified  
**Owner:** Migration workstream  
**Depends on:** Plan 05  
**Inputs:** Customer app shell, existing brand assets, hosting assumptions

## 1. Goal

Make the customer web app installable as a PWA without changing the product layout or breaking desktop use.

## 2. Work plan

1. Add `apps/customer-web/public/manifest.webmanifest` with name, short name, description, theme colour, background colour, `display: standalone`, `start_url`, and `scope`.
2. Create PNG icons at 192×192 and 512×512 from the existing brand mark. Add maskable variants with a safe content area.
3. Add an Apple touch icon and update `index.html` metadata: manifest link, theme colour, Apple web-app tags, and a viewport that supports notched devices.
4. Add install affordance that appears only when the browser fires `beforeinstallprompt`. Add short iOS install instructions without triggering a permission prompt.
5. Add safe-area padding rules for the header, bottom navigation, and floating cart controls.
6. Verify the manifest is valid JSON and the build copies it with the icons.
7. Record what was checked and what needs a real browser or HTTPS host.

## 3. Deliverables

- `apps/customer-web/public/manifest.webmanifest`
- PWA icon files in `apps/customer-web/public/icons/`
- Updated `apps/customer-web/index.html`
- Install affordance component and safe-area CSS

## 4. Acceptance criteria

- The manifest has no missing required fields and references only existing icons.
- All icon files are valid PNGs with the declared sizes.
- The built customer app includes the manifest and icons.
- Install UI only appears when installation is supported.
- Desktop browsing and existing routes stay unchanged.
- Real-device install is verified on a supported browser over HTTPS, or the gap is recorded.

## 5. Safety rules

- Do not redesign the app or change existing routes.
- Do not request notification or location permission from the install affordance.
- Do not add a new hosting platform.

## 6. Execution result

Completed on 2026-12-26 as part of Plans 06–10.

- Added `apps/customer-web/public/manifest.webmanifest` with name, short name, description, theme colour, background colour, standalone display, start URL, scope, and shortcuts.
- Added `scripts/generate-pwa-icons.py` and generated 192/512 any icons, 192/512 maskable icons, and a 180 Apple touch icon in `apps/customer-web/public/icons/`. The generated icons were visually checked against the brand mark.
- Updated `apps/customer-web/index.html` with manifest, theme colour, mobile/Apple web-app tags, Apple touch icon, and a viewport that supports notched screens.
- Added `InstallPrompt` for `beforeinstallprompt` and a short iOS Add to Home Screen hint. It does not request notification or location permission.
- Added safe-area rules for the top bar and floating controls; existing bottom navigation safe-area rules remain.
- Verified `npm run build --workspace=customer-web` passes and copied manifest/icons into `dist`.
- Not verified: real browser install on Android/iOS, standalone launch, or installed safe-area rendering. Needs an HTTPS browser environment.
