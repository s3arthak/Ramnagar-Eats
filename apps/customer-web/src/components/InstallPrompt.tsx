import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISSED_KEY = "pwa-install-dismissed";

function isStandalone() {
  if (typeof window === "undefined") return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return window.matchMedia("(display-mode: standalone)").matches || iosStandalone;
}

function isIosSafari() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return ios && /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
}

/** Small install affordance. It never asks for notification or location permission. */
export function InstallPrompt() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosHint, setIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED_KEY) === "1");
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (isStandalone() || dismissed) return;

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setPromptEvent(null);
      setIosHint(false);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    let iosTimer: ReturnType<typeof setTimeout> | undefined;
    if (isIosSafari()) {
      iosTimer = setTimeout(() => setIosHint(true), 4000);
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      if (iosTimer) clearTimeout(iosTimer);
    };
  }, [dismissed]);

  if (dismissed || (!promptEvent && !iosHint)) return null;

  function dismiss() {
    setDismissed(true);
    localStorage.setItem(DISMISSED_KEY, "1");
  }

  async function install() {
    if (!promptEvent) return;
    setInstalling(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        setPromptEvent(null);
        setIosHint(false);
        dismiss();
      } else {
        setPromptEvent(null);
      }
    } catch {
      setPromptEvent(null);
    } finally {
      setInstalling(false);
    }
  }

  return (
    <div className="pwa-install" role="region" aria-label="Install Ramnagar Eats app">
      <div className="pwa-install-icon" aria-hidden="true">
        <img src="/icons/icon-192.png" alt="" width="40" height="40" />
      </div>
      <div className="pwa-install-copy">
        <strong>Install Ramnagar Eats</strong>
        {promptEvent ? (
          <p>Add the app to your home screen for quick ordering.</p>
        ) : (
          <p>
            <Share size={13} aria-hidden="true" /> Tap Share, then Add to Home Screen.
          </p>
        )}
      </div>
      <div className="pwa-install-actions">
        {promptEvent && (
          <button type="button" className="pwa-install-btn" onClick={() => void install()} disabled={installing}>
            <Download size={14} /> {installing ? "Installing…" : "Install"}
          </button>
        )}
        <button type="button" className="pwa-install-close" onClick={dismiss} aria-label="Dismiss install prompt">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
