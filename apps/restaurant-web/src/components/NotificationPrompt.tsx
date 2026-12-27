import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { enableRestaurantAlerts } from "../utils/orderAlerts";

const DISMISSED_KEY = "restaurant-notification-prompt-dismissed";

/**
 * Shows a one-time prompt asking the restaurant owner to enable alerts.
 * Dismissed permanently once the user clicks X or allows/denies.
 */
export function NotificationPrompt() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof Notification === "undefined") return;
    if (Notification.permission !== "default") return;
    if (localStorage.getItem(DISMISSED_KEY)) return;
    const timer = setTimeout(() => setVisible(true), 4000);
    return () => clearTimeout(timer);
  }, []);

  if (!visible) return null;

  function dismiss() {
    setVisible(false);
    localStorage.setItem(DISMISSED_KEY, "1");
  }

  async function allow() {
    try {
      await enableRestaurantAlerts();
    } catch {
      /* ignore */
    }
    dismiss();
  }

  return (
    <div className="notification-prompt" role="alert">
      <div className="notification-prompt-icon">
        <Bell size={20} />
      </div>
      <div className="notification-prompt-text">
        <strong>Turn on order alerts</strong>
        <p>Loud sound and pop-up for every new order.</p>
      </div>
      <div className="notification-prompt-actions">
        <button className="notification-prompt-allow" onClick={() => void allow()}>
          Enable
        </button>
        <button className="notification-prompt-dismiss" onClick={dismiss} aria-label="Dismiss">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
