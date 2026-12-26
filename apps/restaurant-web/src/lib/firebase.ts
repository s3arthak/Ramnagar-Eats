import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getMessaging, isSupported, type Messaging } from "firebase/messaging";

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

let appInstance: FirebaseApp | null = null;
let messagingInstance: Messaging | null = null;
let messagingSupported: Promise<boolean> | null = null;

export function getFirebaseApp(): FirebaseApp | null {
  if (!isFirebaseConfigured) return null;
  if (!appInstance) {
    appInstance = getApps()[0] ?? initializeApp(firebaseConfig);
  }
  return appInstance;
}

export async function isFirebaseMessagingSupported(): Promise<boolean> {
  if (!isFirebaseConfigured || !firebaseVapidKey) return false;
  if (!messagingSupported) {
    messagingSupported = isSupported().catch(() => false);
  }
  return messagingSupported;
}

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