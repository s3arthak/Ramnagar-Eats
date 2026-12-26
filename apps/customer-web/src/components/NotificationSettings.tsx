import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff, Megaphone } from "lucide-react";
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushStatus,
  getPushSupport,
  updateNotificationPreferences,
  type PushStatus,
  type PushSupport,
} from "../lib/push";
import { Button } from "./ui/Button";
import { useToast } from "../context/ToastContext";

/**
 * Account notification controls (Plans 12–14).
 * Browser permission is requested only after the user taps Enable.
 */
export function NotificationSettings() {
  const { push: toast } = useToast();
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [promotions, setPromotions] = useState(true);
  const [busy, setBusy] = useState<"" | "enable" | "disable" | "pref">("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    const [nextSupport, nextStatus] = await Promise.all([getPushSupport(), getPushStatus()]);
    setSupport(nextSupport);
    setStatus(nextStatus);
    if (nextStatus) setPromotions(nextStatus.preferences.promotions);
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
        toast("Notifications are on for this device", { tone: "success" });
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
      toast("Notifications are off for this device", { tone: "info" });
      await refresh();
    } catch {
      setError("Could not turn off notifications. Try again.");
    } finally {
      setBusy("");
    }
  }

  async function togglePromotions() {
    if (busy || !status) return;
    const next = !promotions;
    setBusy("pref");
    setError("");
    setPromotions(next);
    try {
      const saved = await updateNotificationPreferences(next);
      setPromotions(saved.promotions);
      toast(saved.promotions ? "Promotional notifications on" : "Promotional notifications off", { tone: "info" });
    } catch (caught) {
      setPromotions(!next);
      setError(caught instanceof Error ? caught.message : "Could not save notification preferences.");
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

      {!support ? (
        <p className="notification-copy">Checking notification settings…</p>
      ) : unsupportedReason ? (
        <p className="notice notice--info" role="status">{unsupportedReason}</p>
      ) : blocked ? (
        <p className="notice notice--info" role="status">
          Notifications are blocked in your browser. To re-enable them, open your browser site settings for this site, then return here.
        </p>
      ) : enabled ? (
        <div className="notification-device-row">
          <p className="notification-copy">
            <Bell size={15} aria-hidden="true" /> Notifications are on for this device. We send order status updates and anything you choose below.
          </p>
          <Button type="button" variant="secondary" loading={busy === "disable"} disabled={busy !== ""} onClick={() => void disable()}>
            <BellOff size={15} /> Turn off on this device
          </Button>
        </div>
      ) : (
        <div className="notification-device-row">
          <p className="notification-copy">
            Notifications turn on automatically on your first tap. If your browser shows a permission prompt, choose Allow — or tap below.
          </p>
          <Button type="button" loading={busy === "enable"} disabled={busy !== ""} onClick={() => void enable()}>
            <Bell size={15} /> Enable notifications
          </Button>
        </div>
      )}

      <label className="notification-pref">
        <input
          type="checkbox"
          checked={promotions}
          disabled={!status || busy !== ""}
          onChange={() => void togglePromotions()}
        />
        <span>
          <strong><Megaphone size={14} aria-hidden="true" /> Offers and promotions</strong>
          <small>On by default. You can turn offers off anytime. Order updates are separate.</small>
        </span>
      </label>

      {error && <p className="notice notice--error" role="alert">{error}</p>}
    </section>
  );
}
