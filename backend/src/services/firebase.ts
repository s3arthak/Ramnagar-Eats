import { getApps, initializeApp, applicationDefault, cert, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { ApiError } from "../utils/errors.js";
import { normalizePhone } from "../utils/phone.js";

let firebaseApp: App | null = null;

export interface FirebaseIdentity {
  uid: string;
  phone: string;
  name?: string;
  email?: string;
}

/** Firebase Admin is optional until Plan 08 owner setup is complete. */
export function isFirebaseAdminConfigured(): boolean {
  return Boolean(
    process.env.FIREBASE_PROJECT_ID &&
      (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS),
  );
}

export function getFirebaseApp(): App | null {
  if (!isFirebaseAdminConfigured()) return null;
  if (firebaseApp) return firebaseApp;

  const existing = getApps()[0];
  if (existing) {
    firebaseApp = existing;
    return firebaseApp;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID as string;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();

  try {
    if (raw) {
      // Accept raw JSON or base64-encoded JSON so the secret can be pasted into
      // hosting dashboards that dislike multi-line values.
      const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
      const serviceAccount = JSON.parse(json);
      firebaseApp = initializeApp({ credential: cert(serviceAccount), projectId });
    } else {
      firebaseApp = initializeApp({ credential: applicationDefault(), projectId });
    }
  } catch {
    console.error("[firebase] Admin SDK configuration is invalid. Phone sign-in is disabled.");
    return null;
  }
  return firebaseApp;
}

/** Verify a Firebase ID token and return only the verified identity claims. */
export async function verifyFirebaseIdToken(idToken: string): Promise<FirebaseIdentity> {
  const app = getFirebaseApp();
  if (!app) {
    throw new ApiError(503, "Phone sign-in is not configured on this server", "FIREBASE_NOT_CONFIGURED");
  }

  let decoded;
  try {
    // checkRevoked=true rejects tokens for disabled or signed-out sessions.
    decoded = await getAuth(app).verifyIdToken(idToken, true);
  } catch {
    throw new ApiError(401, "Invalid or expired sign-in token", "INVALID_FIREBASE_TOKEN");
  }

  if (!decoded.uid || !decoded.phone_number) {
    throw new ApiError(401, "Invalid or expired sign-in token", "INVALID_FIREBASE_TOKEN");
  }

  let phone: string;
  try {
    phone = normalizePhone(decoded.phone_number);
  } catch {
    throw new ApiError(401, "Invalid or expired sign-in token", "INVALID_FIREBASE_TOKEN");
  }

  return {
    uid: decoded.uid,
    phone,
    name: decoded.name,
    email: decoded.email,
  };
}
