# Firebase project setup and environment guide

**Plan:** 08  
**Status:** Repository code and templates are ready. Firebase console setup needs the project owner's Google account.

## 1. What this project needs from Firebase

Only two Firebase products are in scope:

1. **Authentication** with the **Phone** provider.
2. **Firebase Cloud Messaging (FCM)** for web push (Plans 12–15).

Do not enable Firestore, Realtime Database, Storage, Analytics, or other Firebase products for this migration. No new database is added.

## 2. Owner actions in the Firebase console

These steps cannot be done from the repository alone:

- [ ] Create or select a Firebase project owned by the Ramnagar Eats business account.
- [ ] Add a web app to the project and copy the public web config.
- [ ] Enable **Authentication → Sign-in method → Phone**.
- [ ] Add authorized domains: the production customer domain (for example `customer.yourdomain.com`) and `localhost` for local testing.
- [ ] Enable the **Phone Auth** reCAPTCHA settings required by the web SDK. Firebase handles the reCAPTCHA flow in the browser.
- [ ] Add test phone numbers under **Authentication → Sign-in method → Phone → Test phone numbers** for local development.
- [ ] Generate an FCM **Web Push certificate** key pair under **Project settings → Cloud Messaging**. Store the public key as `VITE_FIREBASE_VAPID_KEY`. Never put the private key in a Vite variable.
- [ ] Generate a service-account key under **Project settings → Service accounts → Generate new private key** for the backend Admin SDK. Store it as a server-only Render/Compose secret.
- [ ] Set budget alerts and review Firebase Authentication SMS quotas and country pricing before production launch.
- [ ] Confirm project ownership, billing access, and who can manage Firebase access.

Firebase Phone Auth uses SMS and has quotas/abuse controls. Do not promise unlimited free OTP.

## 3. Public frontend configuration

Set these in the customer web deployment (Vercel project environment) or in `apps/customer-web/.env.local` for local work. They are safe public identifiers, not server secrets.

```dotenv
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_VAPID_KEY=
```

`apps/customer-web/.env.example` lists the same names with empty placeholders. When any required value is missing, the customer app shows phone sign-in as disabled and keeps Google/email sign-in available. The app does not crash.

## 4. Server-only backend configuration

Set these only in the API service environment (Render, Docker Compose, or local `.env`):

```dotenv
FIREBASE_PROJECT_ID=
FIREBASE_SERVICE_ACCOUNT_JSON=
```

`FIREBASE_SERVICE_ACCOUNT_JSON` accepts raw JSON or base64-encoded JSON. Local development may use `GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/service-account.json` instead. The backend reads the credential only on the server. Never put it in a `VITE_` variable or commit it.

`POST /api/v1/auth/firebase` returns `503 FIREBASE_NOT_CONFIGURED` when these values are absent. Other API features continue to work.

### Render

Add `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT_JSON` in the Render dashboard (both are listed as `sync: false` in `render.yaml`). Render has a 20-variable limit; the existing service is at that limit after adding these two. Do not add extra unused variables. Set Vercel `VITE_FIREBASE_*` values in the customer project dashboard.

### Docker Compose

Pass `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT_JSON` in `.env.production`. Pass the public `VITE_FIREBASE_*` values as build arguments or in the environment; `docker-compose.yml` and `docker/customer.Dockerfile` forward them.

## 5. Local test without Firebase

- The API suite never calls Firebase. It tests identity mapping directly and checks the disabled state.
- Email OTP and Google sign-in remain available as fallback until Plan 11.
- To test the live phone flow, create a Firebase test phone number and set a code in the console. That code works without sending an SMS.

## 6. Security checklist

- [ ] No service-account JSON, private key, or password is in a `VITE_*` variable.
- [ ] No Firebase secret is in tracked files.
- [ ] Allowed production and local domains are authorized in Firebase.
- [ ] Only Authentication and Cloud Messaging are enabled.
- [ ] The frontend build output contains no `private_key` / service-account values.
- [ ] The owner rotates any key that was ever shared outside the Firebase console.
