import { getToken, onMessage, type MessagePayload } from "firebase/messaging";
import { api } from "../lib/api";
import { getFirebaseMessaging, isFirebaseMessagingSupported, firebaseVapidKey } from "../lib/firebase";

const AUDIO_SRC = "/assets/new-order.wav";
let audio: HTMLAudioElement | null = null;
let audioCtx: AudioContext | null = null;
let gainNode: GainNode | null = null;
const ALARM_GAIN = 6; // loud, with a compressor to keep it clear instead of clipping
const pendingOrders = new Set<string>();
let fallbackTimer: number | null = null;
const testTimers: number[] = [];

/** Route the audio element through gain + compressor so the alarm is much louder. */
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
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 12;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.15;
    source.connect(gainNode);
    gainNode.connect(compressor);
    compressor.connect(ctx.destination);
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
    audio.addEventListener("error", () => {
      if (pendingOrders.size > 0) startFallbackSiren();
    });
    boostAudio(audio);
  }
  return audio;
}

function resumeContext(): void {
  if (audioCtx && audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => undefined);
  }
}

function vibrate(pattern: number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* vibration is optional */
  }
}

/** WebAudio siren fallback: used when the audio file cannot be decoded/played. */
function startFallbackSiren(): void {
  if (fallbackTimer !== null) return;
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    resumeContext();
    const ctx = audioCtx!;
    let step = 0;
    const beep = () => {
      if (pendingOrders.size === 0) {
        stopFallbackSiren();
        return;
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = step % 2 === 0 ? 920 : 620;
      gain.gain.setValueAtTime(0.9, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
      step += 1;
    };
    beep();
    fallbackTimer = window.setInterval(beep, 500);
  } catch {
    /* sound is best-effort */
  }
}

function stopFallbackSiren(): void {
  if (fallbackTimer !== null) {
    window.clearInterval(fallbackTimer);
    fallbackTimer = null;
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

function clearTestTimers(): void {
  while (testTimers.length > 0) {
    const timer = testTimers.pop();
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

/** Test sound: rings three loud bursts so staff can check the device volume. */
export function playTestAlarm(): void {
  unlockAudio();
  clearTestTimers();
  const a = getAudio();
  resumeContext();
  vibrate([600, 200, 600, 200, 600, 200, 900]);
  const burst = (startMs: number) => {
    testTimers.push(
      window.setTimeout(() => {
        if (pendingOrders.size > 0) return;
        a.currentTime = 0;
        void a.play().catch(() => startFallbackSiren());
      }, startMs),
    );
    testTimers.push(
      window.setTimeout(() => {
        if (pendingOrders.size === 0 && !a.paused) {
          a.pause();
          a.currentTime = 0;
        }
      }, startMs + 1100),
    );
  };
  burst(0);
  burst(1400);
  burst(2800);
  testTimers.push(window.setTimeout(() => clearTestTimers(), 4600));
}

export function startAlarm(orderId: string): void {
  pendingOrders.add(orderId);
  clearTestTimers();
  vibrate([500, 200, 500, 200, 500, 200, 800]);
  const a = getAudio();
  resumeContext();
  if (a.paused) {
    const playPromise = a.play();
    if (playPromise) {
      playPromise.catch((error) => {
        if (error?.name === "NotAllowedError") {
          console.warn("[order-alarm] autoplay blocked");
          window.dispatchEvent(new CustomEvent("order-alarm-blocked"));
        } else {
          startFallbackSiren();
        }
      });
    }
  }
}

export function stopAlarm(orderId?: string): void {
  if (orderId) pendingOrders.delete(orderId);
  else pendingOrders.clear();
  if (pendingOrders.size === 0) {
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    stopFallbackSiren();
  }
}

export function hasPendingAlarms(): boolean {
  return pendingOrders.size > 0;
}

/** Short attention tone for non-order alerts (menu, help, reviews, admin events). */
export function playAlertTone(): void {
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    resumeContext();
    const ctx = audioCtx!;
    const now = ctx.currentTime;
    [0, 0.18, 0.36].forEach((offset, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = index === 2 ? 1180 : 880;
      gain.gain.setValueAtTime(0.55, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
    });
    vibrate([160, 80, 160]);
  } catch {
    /* sound is best-effort */
  }
}

/** Try to show a browser notification (used when the tab is in the background). */
export function showBrowserNotification(title: string, body: string, url = "/orders"): void {
  try {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    if (document.visibilityState === "visible") return;
    const notice = new Notification(title, { body, icon: "/icons/icon-192.png", tag: "ramnagar-alert" });
    notice.onclick = () => {
      window.focus();
      window.location.assign(url);
    };
  } catch {
    /* browser notifications are optional */
  }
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
      const type = payload.data?.type;
      if (type === "NEW_ORDER") {
        const orderId = payload.data?.orderId || "unknown";
        startAlarm(orderId);
        onNewOrder(orderId, payload);
      } else if (type === "ORDER_UPDATE" || type === "PROMOTION" || type === "ANNOUNCEMENT") {
        playAlertTone();
      }
    });
  })();
  return () => {
    if (unsubscribe) unsubscribe();
  };
}
