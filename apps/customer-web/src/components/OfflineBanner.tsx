import { useEffect, useState } from "react";

/** Small status banner for iOS/offline limitations: no Background Sync is available. */
export function OfflineBanner() {
  const [offline, setOffline] = useState(typeof navigator !== "undefined" && !navigator.onLine);
  const [justOnline, setJustOnline] = useState(false);

  useEffect(() => {
    function handleOffline() {
      setOffline(true);
      setJustOnline(false);
    }
    function handleOnline() {
      setOffline(false);
      setJustOnline(true);
      window.setTimeout(() => setJustOnline(false), 2500);
    }
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  if (!offline && !justOnline) return null;

  return (
    <div
      className="offline-banner"
      role="status"
      aria-live="polite"
      style={{
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 9998,
        padding: "10px 14px",
        textAlign: "center",
        fontSize: 13,
        fontWeight: 600,
        color: "#fff",
        background: offline ? "#b42318" : "#157347",
      }}
    >
      {offline ? "You are offline. Reopen the app when you are back online." : "Back online."}
    </div>
  );
}
