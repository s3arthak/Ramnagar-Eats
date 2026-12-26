import { getToken, onMessage, type MessagePayload } from "firebase/messaging";
import { api } from "../lib/api";
import { getFirebaseMessaging, isFirebaseMessagingSupported, firebaseVapidKey } from "../lib/firebase";

const AUDIO_SRC = "/assets/new-order.wav";
let audio: HTMLAudioElement | null = null;
let audioCtx: AudioContext | null = null;
let gainNode: GainNode | null = null;
const ALARM_GAIN = 4; // louder than the source file
const pendingOrders = new Set<string>();

/** Route the audio element through a gain node so the alarm is much louder. */
function boostAudio(a: HTMLAudioElement): void {
  if (audioCtx) return;
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx: AudioContext = new Ctx();
    audioCtx = ctx;
    const source = ctx.createMediaElementSource(a);
    gainNode = ctx.createGain();
    gainNode.gain.value = ALARM_GAIN;
    source.connect(gainNode);
    gainNode.connect(ctx.destination);
  } catch {
    /* fall back to normal audio volume */
  }
}

function getAudio(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio(AUDIO_SRC);
    audio.loop = true;
    audio.volume = 1.0;
    audio.preload = "auto";
    boostAudio(audio);
  }
  return audio;
}

function resumeContext(): void {
  if (audioCtx && audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => undefined);
  }
}

export function unlockAudio(): void {
  try {
    const a = getAudio();
    resumeContext();
    const playPromise = a.play();
    if (playPromise) {
      playPromise
        .then(() => {
          a.pause();
          a.currentTime = 0;
        })
        .catch(() => {
          /* autoplay blocked; user gesture required */
        });
    }
  } catch {
    /* best effort */
  }
}

export function playTestAlarm(): void {
  unlockAudio();
  const a = getAudio();
  resumeContext();
  a.currentTime = 0;
  void a.play().catch(() => undefined);
  window.setTimeout(() => {
    if (pendingOrders.size === 0) a.pause();
  }, 3000);
}

export function startAlarm(orderId: string): void {
  pendingOrders.add(orderId);
  const a = getAudio();
  resumeContext();
  if (a.paused) {
    const playPromise = a.play();
    if (playPromise) {
      playPromise.catch((error) => {
        if (error?.name === "NotAllowedError") {
          console.warn("[order-alarm] autoplay blocked");
          window.dispatchEvent(new CustomEvent("order-alarm-blocked"));
        }
      });
    }
  }
}

export function stopAlarm(orderId?: string): void {
  if (orderId) pendingOrders.delete(orderId);
  else pendingOrders.clear();
  if (pendingOrders.size === 0 && audio) {
    audio.pause();
    audio.currentTime = 0;
  }
}

export function hasPendingAlarms(): boolean {
  return pendingOrders.size > 0;
}

let wakeLock: any = null;

async function acquireWakeLock(): Promise<void> {
  try {
    if ("wakeLock" in navigator) {
      wakeLock = await (navigator as any).wakeLock.request("screen");
    }
  } catch {
    /* best effort */
  }
}

export async function enableRestaurantAlerts(): Promise<"granted" | "denied" | "unsupported"> {
  unlockAudio();
  if (!("Notification" in window)) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";

  const supported = await isFirebaseMessagingSupported();
  if (!supported) {
    await acquireWakeLock();
    return "granted";
  }

  const messaging = await getFirebaseMessaging();
  if (!messaging) return "granted";

  try {
    const registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
    const token = await getToken(messaging, { vapidKey: firebaseVapidKey, serviceWorkerRegistration: registration });
    if (token) {
      await api.post("/restaurant/fcm-token", { token });
    }
  } catch (error) {
    console.warn("[order-alarm] token registration failed", error);
  }

  await acquireWakeLock();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && wakeLock === null) {
      void acquireWakeLock();
    }
  });

  return "granted";
}

export function attachForegroundListener(onNewOrder: (orderId: string, payload: MessagePayload) => void): () => void {
  let unsubscribe: (() => void) | null = null;
  void (async () => {
    const messaging = await getFirebaseMessaging();
    if (!messaging) return;
    unsubscribe = onMessage(messaging, (payload) => {
      if (payload.data?.type === "NEW_ORDER") {
        const orderId = payload.data.orderId || "unknown";
        startAlarm(orderId);
        onNewOrder(orderId, payload);
      }
    });
  })();
  return () => {
    if (unsubscribe) unsubscribe();
  };
}

export function notifyBlockedAlarm(): void {
  window.dispatchEvent(new CustomEvent("order-alarm-blocked"));
}