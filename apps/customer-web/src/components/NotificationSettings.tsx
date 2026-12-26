import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushStatus,
  getPushSupport,
  type PushStatus,
  type PushSupport,
} from "../lib/push";
import { Button } from "./ui/Button";
import { useToast } from "../context/ToastContext";

export function NotificationSettings() {
  const { push: toast } = useToast();
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState<"" | "enable" | "disable">("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    const [nextSupport, nextStatus] = await Promise.all([getPushSupport(), getPushStatus()]);
    setSupport(nextSupport);
    setStatus(nextStatus);
  }, []);

  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener("push-status-changed", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("push-status-changed", onFocus);
    };
  }, [refresh]);

  async function enable() {
    if (busy) return;
    setBusy("enable");
    setError("");
    try {
      const result = await enablePushNotifications();
      if (result.ok) {
        toast("Notifications are on", { tone: "success" });
      } else {
        setError(result.reason ?? "Could not enable notifications.");
      }
      await refresh();
    } finally {
      setBusy("");
    }
  }

  async function disable() {
    if (busy) return;
    setBusy("disable");
    setError("");
    try {
      await disablePushNotifications();
      toast("Notifications are off", { tone: "info" });
      await refresh();
    } catch {
      setError("Could not turn off notifications. Try again.");
    } finally {
      setBusy("");
    }
  }

  const permission = support?.permission ?? "unsupported";
  const enabled = permission === "granted" && Boolean(status?.registered);
  const unsupportedReason = support && !support.supported ? support.reason : "";
  const blocked = support?.supported && permission === "denied";

  return (
    <section id="notifications" className="profile-section notification-settings" aria-labelledby="notifications-title">
      <h3 id="notifications-title">Notifications</h3>
      <p className="notification-copy">For better experience keep notifications on.</p>

      {!support ? (
        <p className="notification-copy">Checking…</p>
      ) : unsupportedReason ? (
        <p className="notice notice--info" role="status">{unsupportedReason}</p>
      ) : blocked ? (
        <p className="notice notice--info" role="status">
          Notifications are blocked. Allow them in browser settings.
        </p>
      ) : enabled ? (
        <div className="notification-device-row">
          <Button type="button" variant="secondary" loading={busy === "disable"} disabled={busy !== ""} onClick={() => void disable()}>
            <BellOff size={15} /> Turn off notifications
          </Button>
        </div>
      ) : (
        <div className="notification-device-row">
          <Button type="button" loading={busy === "enable"} disabled={busy !== ""} onClick={() => void enable()}>
            <Bell size={15} /> Turn on notifications
          </Button>
        </div>
      )}

      {error && <p className="notice notice--error" role="alert">{error}</p>}
    </section>
  );
}
