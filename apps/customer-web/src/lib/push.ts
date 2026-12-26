/**
 * FCM push notification manager (Plans 12–15).
 *
 * - Never requests browser permission unless called from a user action.
 * - Uses the existing single service worker registration.
 * - Stores the FCM token only against the signed-in user.
 * - Validates every notification destination against the internal allowlist.
 */

import { deleteToken, getToken, onMessage } from "firebase/messaging";
import { api } from "./api";
import {
  firebaseVapidKey,
  getFirebaseMessaging,
  isFirebaseConfigured,
  isFirebaseMessagingSupported,
} from "./firebase";
import { safeNotificationUrl } from "./notification-url";

const TOKEN_KEY = "fcm-device-token";

export type PushPermission = NotificationPermission | "unsupported";

export interface PushSupport {
  supported: boolean;
  reason: string;
  permission: PushPermission;
}

export interface PushStatus {
  enabled: boolean;
  tokenCount: number;
  registered: boolean;
  preferences: { promotions: boolean };
}

let swRegistration: ServiceWorkerRegistration | null = null;

/** Register (production) or reuse the single service worker. */
export async function getSWRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  if (swRegistration) return swRegistration;
  try {
    if (!import.meta.env.PROD) {
      swRegistration = (await navigator.serviceWorker.getRegistration("/")) ?? null;
      return swRegistration;
    }
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    swRegistration =
      (await navigator.serviceWorker.ready.catch(async () => (await navigator.serviceWorker.getRegistration("/")) ?? null)) ?? null;
    return swRegistration;
  } catch (error) {
    console.warn("[push] Service worker registration failed:", error);
    return null;
  }
}

function currentPermission(): PushPermission {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

/** Check browser, config, service worker, and server support without prompting. */
export async function getPushSupport(): Promise<PushSupport> {
  const permission = currentPermission();
  if (!isFirebaseConfigured || !firebaseVapidKey) {
    return { supported: false, reason: "Notifications are not set up on this site yet.", permission };
  }
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isIos = /iphone|ipad|ipod/i.test(ua) || (ua.includes("Macintosh") && (navigator.maxTouchPoints ?? 0) > 1);
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (isIos && !iosStandalone && typeof window !== "undefined" && !window.matchMedia("(display-mode: standalone)").matches) {
    return {
      supported: false,
      reason: "On iPhone and iPad, notifications work only in the installed app. Tap Share → Add to Home Screen, then open Ramnagar Eats from the home screen.",
      permission,
    };
  }
  if (permission === "unsupported" || !(await isFirebaseMessagingSupported())) {
    return { supported: false, reason: "This browser does not support push notifications.", permission };
  }
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    return { supported: false, reason: "This browser does not support push notifications.", permission };
  }
  try {
    const config = await api.get<{ provider: string; enabled: boolean }>("/push/config");
    if (!config.enabled) {
      return { supported: false, reason: "Notifications are not available right now.", permission };
    }
  } catch {
    return { supported: false, reason: "Could not check notification availability.", permission };
  }
  const registration = await getSWRegistration();
  if (!registration) {
    return {
      supported: false,
      reason: import.meta.env.PROD
        ? "Open the installed app over HTTPS to enable notifications."
        : "Notifications work in the installed production app. This local preview does not register the service worker.",
      permission,
    };
  }
  return { supported: true, reason: "", permission };
}

export async function getPushStatus(): Promise<PushStatus | null> {
  try {
    return await api.get<PushStatus>("/push/status");
  } catch {
    return null;
  }
}

export async function updateNotificationPreferences(promotions: boolean): Promise<{ promotions: boolean }> {
  const data = await api.patch<{ preferences: { promotions: boolean } }>("/push/preferences", { promotions });
  return data.preferences;
}

async function registerToken(token: string) {
  await api.post("/push/tokens", {
    token,
    platform: "web",
    userAgent: navigator.userAgent.slice(0, 300),
  });
  localStorage.setItem(TOKEN_KEY, token);
  if (typeof window !== "undefined") window.dispatchEvent(new Event("push-status-changed"));
}

/**
 * Ask permission and register this device. Call directly from a tap/click so the
 * browser permission prompt runs while the user gesture is still active.
 */
export async function enablePushNotifications(): Promise<{ ok: boolean; reason?: string }> {
  if (!isFirebaseConfigured || !firebaseVapidKey) {
    return { ok: false, reason: "Notifications are not set up on this site yet." };
  }
  if (typeof Notification === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    const support = await getPushSupport();
    return { ok: false, reason: support.reason || "This browser does not support push notifications." };
  }

  // Request permission BEFORE any network await so the prompt stays tied to the tap.
  let permission = currentPermission();
  if (permission === "default") permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return {
      ok: false,
      reason:
        permission === "denied"
          ? "Notifications are blocked by your browser. To turn them on, open your browser site settings for this site."
          : "Notification permission was not granted. Tap Enable notifications and choose Allow.",
    };
  }

  const support = await getPushSupport();
  if (!support.supported) return { ok: false, reason: support.reason };

  const registration = await getSWRegistration();
  const messaging = await getFirebaseMessaging();
  if (!registration || !messaging) {
    return { ok: false, reason: "Could not start push notifications in this browser." };
  }

  try {
    const token = await getToken(messaging, {
      vapidKey: firebaseVapidKey,
      serviceWorkerRegistration: registration,
    });
    if (!token) return { ok: false, reason: "Could not create a device token. Try again." };
    await registerToken(token);
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "Could not enable notifications." };
  }
}

/** Refresh the FCM token without prompting when permission is already granted. */
export async function syncPushToken(): Promise<boolean> {
  if (currentPermission() !== "granted") return false;
  if (!isFirebaseConfigured || !firebaseVapidKey) return false;

  try {
    const registration = await getSWRegistration();
    const messaging = await getFirebaseMessaging();
    if (!registration || !messaging) return false;
    const token = await getToken(messaging, {
      vapidKey: firebaseVapidKey,
      serviceWorkerRegistration: registration,
    });
    if (!token) return false;
    await registerToken(token);
    return true;
  } catch {
    return false;
  }
}

/**
 * Notifications are ON by default: if browser permission has not been decided yet,
 * ask and register on the first tap/keypress after sign-in. Returns a cleanup fn.
 */
export function autoEnablePushOnFirstInteraction(): () => void {
  if (typeof window === "undefined" || currentPermission() !== "default") return () => undefined;
  const trigger = () => {
    cleanup();
    void enablePushNotifications().then((result) => {
      if (!result.ok) console.debug("[push] Auto-enable skipped:", result.reason);
    });
  };
  const cleanup = () => {
    window.removeEventListener("pointerdown", trigger, true);
    window.removeEventListener("keydown", trigger, true);
    window.removeEventListener("touchstart", trigger, true);
  };
  window.addEventListener("pointerdown", trigger, true);
  window.addEventListener("keydown", trigger, true);
  window.addEventListener("touchstart", trigger, true);
  return cleanup;
}

async function removeTokenEverywhere() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    try {
      await api.delete("/push/tokens", { token });
    } catch {
      // Sign-out/disable is best-effort; local cleanup still runs.
    }
  }
  const messaging = await getFirebaseMessaging();
  if (messaging) {
    await deleteToken(messaging).catch(() => undefined);
  }
  localStorage.removeItem(TOKEN_KEY);
}

/** Disable notifications on this device from account settings. */
export async function disablePushNotifications(): Promise<void> {
  await removeTokenEverywhere();
}

/** Remove this device's token when the customer signs out. */
export async function unregisterPushForSignOut(): Promise<void> {
  await removeTokenEverywhere();
}

/** Get the current browser notification permission state. */
export function getPermissionState(): PushPermission {
  return currentPermission();
}

function payloadText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function notificationFromData(data: Record<string, unknown> | undefined) {
  const raw = data ?? {};
  const type = typeof raw.type === "string" && ["ORDER_UPDATE", "ANNOUNCEMENT", "PROMOTION"].includes(raw.type) ? raw.type : "ANNOUNCEMENT";
  const title = payloadText(raw.title, 80) || "Ramnagar Eats";
  const body = payloadText(raw.body, 200) || "Open the app for the latest update.";
  const url = safeNotificationUrl(raw.url);
  const tag = payloadText(raw.tag, 120) || `ramnagar-${type.toLowerCase()}`;
  const image = typeof raw.image === "string" && /^https?:\/\//i.test(raw.image) ? raw.image : "";
  return { type, title, body, url, tag, image };
}

let foregroundListenerStarted = false;

/** Show a foreground FCM message through the service worker with the same tag. */
export function startForegroundPushListener(): void {
  if (foregroundListenerStarted || !isFirebaseConfigured) return;
  foregroundListenerStarted = true;

  void getFirebaseMessaging().then((messaging) => {
    if (!messaging) {
      foregroundListenerStarted = false;
      return;
    }
    onMessage(messaging, (payload) => {
      // Background pushes are handled by sw.js. Only show here when the page is visible.
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      const raw: Record<string, unknown> = { ...(payload.data ?? {}) };
      if (payload.notification) {
        raw.title = raw.title ?? payload.notification.title;
        raw.body = raw.body ?? payload.notification.body;
      }
      const notice = notificationFromData(raw);
      void getSWRegistration().then(async (registration) => {
        const options: NotificationOptions = {
          body: notice.body,
          icon: "/icons/icon-192.png",
          badge: "/icons/icon-192.png",
          ...(notice.image ? { image: notice.image } : {}),
          tag: notice.tag,
          data: { url: notice.url, type: notice.type },
        };
        try {
          if (registration) await registration.showNotification(notice.title, options);
          else if (typeof Notification !== "undefined") new Notification(notice.title, options);
        } catch {
          // Notification display is best-effort; push delivery must not break the page.
        }
      });
    });
  });
}
