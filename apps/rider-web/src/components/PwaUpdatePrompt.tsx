import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

/**
 * Registers the feature-offline service worker in production and shows a small
 * refresh prompt when a new worker is waiting. It never registers in dev, so
 * Vite's hot-update files are never cached.
 */
export function PwaUpdatePrompt() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    let cancelled = false;

    const markWaiting = (worker: ServiceWorker | null | undefined) => {
      if (!cancelled && worker && navigator.serviceWorker.controller) {
        setWaitingWorker(worker);
      }
    };

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registration) => {
        if (cancelled) return;
        markWaiting(registration.waiting);
        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed") markWaiting(installing);
          });
        });
      })
      .catch((error) => console.warn("[pwa] Service worker registration failed:", error));

    return () => {
      cancelled = true;
    };
  }, []);

  if (!waitingWorker) return null;

  function refresh() {
    if (!waitingWorker || updating) return;
    setUpdating(true);
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    });
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  }

  return (
    <div className="pwa-update" role="status" aria-live="polite">
      <span>New version available.</span>
      <button type="button" onClick={refresh} disabled={updating}>
        <RefreshCw size={14} /> {updating ? "Refreshing…" : "Refresh"}
      </button>
    </div>
  );
}
