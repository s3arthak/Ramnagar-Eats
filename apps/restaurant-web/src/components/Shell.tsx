import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  BellRing,
  Bike,
  Check,
  ClipboardList,
  History,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  Power,
  Store,
  Ticket,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { FoodSpinner } from "./FoodSpinner";
import { AppLogo } from "./AppLogo";
import { getSocket } from "../lib/socket";
import type { InboxNotification, Order, RestaurantProfile } from "../lib/types";
import { api } from "../lib/api";
import { inr, timeAgo } from "../lib/format";
import {
  enableRestaurantAlerts,
  attachForegroundListener,
  startAlarm,
  stopAlarm,
  playTestAlarm,
  playAlertTone,
  showBrowserNotification,
  syncRestaurantPushToken,
} from "../utils/orderAlerts";

const NAV = [
  { path: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { path: "/orders", label: "Orders", icon: ClipboardList },
  { path: "/menu", label: "Menu", icon: UtensilsCrossed },
  { path: "/notifications", label: "Promotions", icon: Megaphone },
  { path: "/help", label: "Help", icon: LifeBuoy },
  { path: "/restaurant", label: "Restaurant", icon: Store },
];

const ADMIN_NAV = [
  { path: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
  { path: "/admin/restaurants", label: "Restaurants", icon: Store },
  { path: "/admin/riders", label: "Riders", icon: Bike },
  { path: "/admin/users", label: "Users", icon: Users },
  { path: "/admin/orders", label: "Orders", icon: ClipboardList },
  { path: "/admin/menu", label: "Menu approval", icon: UtensilsCrossed },
  { path: "/admin/service", label: "Service area", icon: MapPin },
  { path: "/admin/coupons", label: "Coupons", icon: Ticket },
  { path: "/admin/banners", label: "Promotions", icon: Megaphone },
  { path: "/admin/help", label: "Help", icon: LifeBuoy },
  { path: "/admin/activity", label: "Activity", icon: History },
];

export function Shell({
  children,
  restaurant,
  onRestaurantChange,
  isAdmin,
}: {
  children: React.ReactNode;
  restaurant: RestaurantProfile | null;
  onRestaurantChange: (restaurant: RestaurantProfile) => void;
  isAdmin: boolean;
}) {
  const { user, logout } = useAuth();
  const { push } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [newOrders, setNewOrders] = useState(0);
  const [alarmOn, setAlarmOn] = useState(false);
  const [alarmBlocked, setAlarmBlocked] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem("re-order-sound") !== "off");
  const [notifications, setNotifications] = useState<InboxNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const knownPlaced = useRef<Set<string>>(new Set());

  // Close the mobile sidebar / notification panel on navigation.
  useEffect(() => {
    setSidebarOpen(false);
    setPanelOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (alarmOn && typeof Notification !== "undefined" && Notification.permission === "granted") {
      localStorage.setItem("re-order-sound", "on");
      setSoundOn(true);
    }
  }, [alarmOn]);

  // If the browser already allows notifications, make sure this device has a push token.
  useEffect(() => {
    if (isAdmin) return;
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      void syncRestaurantPushToken();
    }
  }, [isAdmin]);

  const soundEnabled = useCallback(() => localStorage.getItem("re-order-sound") !== "off", []);

  const loadInbox = useCallback(async () => {
    try {
      const data = await api.get<{ notifications: InboxNotification[]; unreadCount: number }>("/inbox?limit=25");
      setNotifications(data.notifications);
      setUnread(data.unreadCount);
    } catch {
      /* inbox is best-effort */
    }
  }, []);

  useEffect(() => {
    void loadInbox();
    const timer = window.setInterval(() => void loadInbox(), 60_000);
    return () => window.clearInterval(timer);
  }, [loadInbox]);

  useEffect(() => {
    const socket = getSocket();

    const refreshOrders = async () => {
      if (isAdmin) return;
      try {
        const data = await api.get<{ orders: Order[] }>("/restaurant/orders");
        const placed = data.orders.filter((order) => order.status === "PLACED");
        setNewOrders(placed.length);
        const placedIds = new Set(placed.map((order) => order.id));
        // Only stop alarms for orders that were known to be new and are now handled.
        for (const id of knownPlaced.current) {
          if (!placedIds.has(id)) stopAlarm(id);
        }
        knownPlaced.current = placedIds;
      } catch {
        /* keep current count */
      }
    };

    const onNotification = (notification: InboxNotification) => {
      setNotifications((current) => [notification, ...current.filter((item) => item.id !== notification.id)].slice(0, 30));
      setUnread((count) => count + 1);
      if (notification.type === "NEW_ORDER") {
        // The order:new socket event already plays the loud alarm, toast, and browser notification.
        return;
      }
      push(notification.title, { body: notification.body, tone: notification.type.includes("CANCEL") || notification.type.includes("REJECT") ? "danger" : "info" });
      if (soundEnabled()) playAlertTone();
      showBrowserNotification(notification.title, notification.body, notification.deepLinkUrl || undefined);
    };

    const onNewOrder = (payload: { order: Order }) => {
      const order = payload.order;
      if (isAdmin) {
        push("New order received", { body: `${order.orderNumber} · ${inr(order.total)} · ${order.restaurantName}`, tone: "success" });
        if (soundEnabled()) playAlertTone();
        showBrowserNotification("New order received", `${order.orderNumber} · ${inr(order.total)}`, "/admin/orders");
        void loadInbox();
        return;
      }
      if (order) {
        startAlarm(order.id);
        push("New order received", { body: `${order.orderNumber} · ${order.customerName ?? "Customer"} · ${inr(order.total)}`, tone: "success" });
        showBrowserNotification(`New order ${order.orderNumber}`, `${inr(order.total)} · Tap to accept now`, "/orders");
      } else {
        if (soundEnabled()) playAlertTone();
        push("New order received", { tone: "success" });
      }
      void refreshOrders();
      void loadInbox();
    };

    const onOrderUpdated = (payload?: { order?: Order }) => {
      void refreshOrders();
      if (isAdmin) return;
      const status = payload?.order?.status;
      if (status && ["DELIVERED", "CANCELLED", "DELIVERY_FAILED"].includes(status)) {
        const label = status === "DELIVERED" ? "delivered" : status === "CANCELLED" ? "cancelled" : "failed";
        push(`Order ${payload?.order?.orderNumber ?? ""} ${label}`, { tone: status === "DELIVERED" ? "success" : "danger" });
      }
    };

    const onNewNotification = (notification: InboxNotification) => onNotification(notification);

    socket.on("order:new", onNewOrder);
    socket.on("order:updated", onOrderUpdated);
    socket.on("notification:new", onNewNotification);

    // Polling fallback (only when the page is visible) so alerts keep flowing
    // even if a proxy pauses the WebSocket connection.
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshOrders();
    }, 20_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshOrders();
        void loadInbox();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    void refreshOrders();

    const detachForeground = attachForegroundListener((orderId) => {
      startAlarm(orderId);
      void refreshOrders();
      void loadInbox();
    });

    return () => {
      socket.off("order:new", onNewOrder);
      socket.off("order:updated", onOrderUpdated);
      socket.off("notification:new", onNewNotification);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      detachForeground();
    };
  }, [isAdmin, loadInbox, push, soundEnabled]);

  async function toggleOpen() {
    if (!restaurant || togglingStatus) return;
    const next = !(restaurant.isOpen && restaurant.isAcceptingOrders);
    setTogglingStatus(true);
    try {
      const data = await api.patch<{ restaurant: { isOpen: boolean; isAcceptingOrders: boolean } }>("/restaurant/status", {
        isOpen: next,
        isAcceptingOrders: next,
      });
      onRestaurantChange({ ...restaurant, ...data.restaurant });
      push(next ? "Restaurant is open" : "Restaurant is closed", { body: next ? "Customers can order again." : "New orders are paused.", tone: next ? "success" : "info" });
    } catch (caught) {
      push(caught instanceof Error ? caught.message : "Could not update status", { tone: "danger" });
    } finally {
      setTogglingStatus(false);
    }
  }

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    localStorage.setItem("re-order-sound", next ? "on" : "off");
    if (next) playTestAlarm();
  }

  async function turnOnAlarm() {
    const status = await enableRestaurantAlerts();
    setAlarmOn(status === "granted");
    setAlarmBlocked(status === "denied");
    if (status === "granted") {
      push("Order alarm is on", { body: "Loud alerts will ring for every new order.", tone: "success" });
      playTestAlarm();
    }
  }

  async function openNotification(notification: InboxNotification) {
    if (!notification.readAt) {
      setNotifications((current) => current.map((item) => (item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item)));
      setUnread((count) => Math.max(0, count - 1));
      api.patch(`/inbox/${notification.id}/read`).catch(() => undefined);
    }
    setPanelOpen(false);
    if (notification.deepLinkUrl) navigate(notification.deepLinkUrl);
  }

  async function markAllRead() {
    setNotifications((current) => current.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })));
    setUnread(0);
    try {
      await api.post("/inbox/read-all");
    } catch {
      /* keep optimistic state */
    }
  }

  const isOpen = Boolean(restaurant?.isOpen && restaurant?.isAcceptingOrders);

  return (
    <div className={`app-shell${isAdmin ? " admin-shell" : ""}`}>
      <button className="mobile-hamburger" onClick={() => setSidebarOpen(true)} aria-label="Open navigation menu">
        <Menu size={22} />
      </button>

      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}

      <aside className={sidebarOpen ? "open" : ""}>
        <button className="sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close navigation">
          <X size={22} />
        </button>
        <a className="brand" href="/" aria-label="Ramnagar Eats home">
          <AppLogo size="sm" />
          <span className="brand-name">RAMNAGAR <b>EATS</b></span>
        </a>
        {isAdmin ? (
          <>
            <p className="restaurant-name">Platform Admin</p>
            <nav>
              {ADMIN_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink key={item.path} to={item.path} end={item.end} className={({ isActive }) => (isActive ? "active" : "")}>
                    <Icon size={16} /> <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </>
        ) : (
          <>
            <p className="restaurant-name" title={restaurant?.name ?? undefined}>
              {restaurant?.name ?? "Set up your restaurant"}
            </p>
            <nav>
              {NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink key={item.path} to={item.path} className={({ isActive }) => (isActive ? "active" : "")}>
                    <Icon size={16} /> <span>{item.label}</span>
                    {item.path === "/orders" && newOrders > 0 && <em>{newOrders}</em>}
                  </NavLink>
                );
              })}
            </nav>
          </>
        )}
        <div className="sidebar-footer">
          {!isAdmin && (
            <>
              <small>ORDER ALERTS</small>
              <button
                className={`sidebar-action${alarmOn ? " is-on" : ""}`}
                onClick={() => void turnOnAlarm()}
              >
                <BellRing size={14} /> {alarmOn ? "Order alarm on" : "Turn on order alarm"}
              </button>
              {alarmOn && (
                <button className="sidebar-action" onClick={() => playTestAlarm()}>
                  <Volume2 size={14} /> Test sound
                </button>
              )}
              {alarmBlocked && (
                <small className="sidebar-warning">Notifications are blocked. Enable them in browser settings.</small>
              )}
              <button className="sidebar-action" onClick={toggleSound} aria-pressed={soundOn}>
                {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />} {soundOn ? "Sound on" : "Sound off"}
              </button>
            </>
          )}
          <button className="sidebar-action logout" onClick={() => void logout().then(() => navigate("/login"))}>
            <LogOut size={14} /> Sign out{user?.name ? ` (${user.name.split(" ")[0]})` : ""}
          </button>
        </div>
      </aside>

      <main>
        <div className="app-topbar">
          <div className="app-topbar-title">
            <p className="eyebrow">{isAdmin ? "PLATFORM ADMIN" : "RESTAURANT"}</p>
            <strong>{isAdmin ? "Admin console" : restaurant?.name ?? "Your restaurant"}</strong>
          </div>
          <div className="app-topbar-actions">
            {!isAdmin && restaurant && (
              <button
                className={`status-toggle ${isOpen ? "is-open" : "is-closed"}`}
                onClick={() => void toggleOpen()}
                disabled={togglingStatus}
                aria-label={isOpen ? "Close restaurant" : "Open restaurant"}
                title={isOpen ? "Accepting orders — tap to close" : "Closed — tap to open"}
              >
                <Power size={14} />
                <span>{togglingStatus ? "Saving…" : isOpen ? "Open" : "Closed"}</span>
                <i />
              </button>
            )}
            <div className="bell-wrap">
              <button
                className="bell-button"
                onClick={() => setPanelOpen((open) => !open)}
                aria-label={`Notifications, ${unread} unread`}
                aria-expanded={panelOpen}
              >
                <Bell size={18} />
                {unread > 0 && <span className="bell-count">{unread > 99 ? "99+" : unread}</span>}
              </button>
              {panelOpen && (
                <>
                  <div className="bell-backdrop" onClick={() => setPanelOpen(false)} />
                  <div className="bell-panel" role="menu">
                    <div className="bell-panel-head">
                      <strong>Notifications</strong>
                      {unread > 0 && (
                        <button onClick={() => void markAllRead()}>
                          <Check size={13} /> Mark all read
                        </button>
                      )}
                    </div>
                    <div className="bell-list">
                      {notifications.length === 0 && <p className="bell-empty">No notifications yet.</p>}
                      {notifications.map((notification) => (
                        <button
                          key={notification.id}
                          className={`bell-item${notification.readAt ? "" : " unread"}`}
                          onClick={() => void openNotification(notification)}
                        >
                          <span className="bell-dot" />
                          <span className="bell-item-copy">
                            <strong>{notification.title}</strong>
                            <small>{notification.body}</small>
                            <time>{timeAgo(notification.createdAt)}</time>
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        <Suspense fallback={<FoodSpinner />}>{children}</Suspense>
      </main>
    </div>
  );
}
