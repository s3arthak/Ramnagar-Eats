import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getMessaging, isSupported, type Messaging } from "firebase/messaging";

/**
 * Public Firebase web configuration. Only VITE_ variables are used here;
 * service-account credentials must never appear in the frontend.
 */
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const firebaseVapidKey = (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined) ?? "";

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.messagingSenderId &&
    firebaseConfig.appId,
);

let authInstance: Auth | null = null;
let appInstance: FirebaseApp | null = null;
let messagingInstance: Messaging | null = null;
let messagingSupported: Promise<boolean> | null = null;

/** Get the shared Firebase app, or null when public config is missing. */
export function getFirebaseApp(): FirebaseApp | null {
  if (!isFirebaseConfigured) return null;
  if (!appInstance) {
    appInstance = getApps()[0] ?? initializeApp(firebaseConfig);
  }
  return appInstance;
}

/** Get the Firebase Auth instance, or null when public config is missing. */
export function getFirebaseAuth(): Auth | null {
  const app = getFirebaseApp();
  if (!app) return null;
  if (!authInstance) {
    authInstance = getAuth(app);
  }
  return authInstance;
}

/** Check whether this browser supports FCM web push. */
export async function isFirebaseMessagingSupported(): Promise<boolean> {
  if (!isFirebaseConfigured || !firebaseVapidKey) return false;
  if (!messagingSupported) {
    messagingSupported = isSupported().catch(() => false);
  }
  return messagingSupported;
}

/** Get the Firebase Messaging instance when config and browser support exist. */
export async function getFirebaseMessaging(): Promise<Messaging | null> {
  if (!(await isFirebaseMessagingSupported())) return null;
  const app = getFirebaseApp();
  if (!app) return null;
  if (!messagingInstance) {
    try {
      messagingInstance = getMessaging(app);
    } catch {
      return null;
    }
  }
  return messagingInstance;
}
