import { Suspense, useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { FoodSpinner } from "./FoodSpinner";
import { AppLogo } from "./AppLogo";
import { getSocket } from "../lib/socket";
import type { Order, RestaurantProfile } from "../lib/types";
import { api } from "../lib/api";
import { enableRestaurantAlerts, attachForegroundListener, startAlarm, stopAlarm } from "../utils/orderAlerts";

export function Shell({ children, restaurant, onRestaurantChange, isAdmin }: { children: React.ReactNode; restaurant: RestaurantProfile | null; onRestaurantChange: (restaurant: RestaurantProfile) => void; isAdmin: boolean }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [newOrders, setNewOrders] = useState(0);
  const [alarmOn, setAlarmOn] = useState(false);
  const [alarmBlocked, setAlarmBlocked] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem("re-order-sound") !== "off");

  useEffect(() => {
    if (isAdmin) return;
    const refresh = async () => {
      try {
        const data = await api.get<{ orders: Order[] }>("/restaurant/orders");
        const placed = data.orders.filter((order) => order.status === "PLACED").length;
        setNewOrders(placed);
        if (placed === 0) stopAlarm();
      } catch {
        /* keep current count */
      }
    };
    const playNewOrderSound = () => {
      if (localStorage.getItem("re-order-sound") === "off") return;
      try {
        const AudioContextCtor = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (!AudioContextCtor) return;
        const context = new AudioContextCtor();
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = 880;
        gain.gain.setValueAtTime(0.12, context.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.4);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start();
        oscillator.stop(context.currentTime + 0.4);
        oscillator.onended = () => void context.close();
      } catch {
        /* sound is best-effort */
      }
    };
    void refresh();
    const onNewOrder = () => {
      playNewOrderSound();
      void refresh();
    };
    const onOrderUpdated = () => void refresh();
    getSocket().on("order:new", onNewOrder);
    getSocket().on("order:updated", onOrderUpdated);

    const detachForeground = attachForegroundListener((orderId) => {
      startAlarm(orderId);
      void refresh();
    });

    return () => {
      getSocket().off("order:new", onNewOrder);
      getSocket().off("order:updated", onOrderUpdated);
      detachForeground();
    };
  }, [isAdmin]);

  async function toggleOpen() {
    if (!restaurant) return;
    try {
      const data = await api.put<{ restaurant: RestaurantProfile }>("/restaurants/me", { isOpen: !restaurant.isOpen });
      onRestaurantChange(data.restaurant);
    } catch {
      /* keep current state */
    }
  }

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    localStorage.setItem("re-order-sound", next ? "on" : "off");
  }

  const links: [string, string, string][] = [
    ["/dashboard", "▦", "Dashboard"],
    ["/orders", "▤", "Orders"],
    ["/menu", "☷", "Menu"],
    ["/notifications", "🔔", "Notifications"],
    ["/help", "❓", "Help"],
    ["/restaurant", "⌖", "Restaurant"],
  ];
  if (isAdmin) links.push(["/admin", "⚙", "Admin"]);

  return (
    <div className="app-shell">
      {/* Mobile hamburger */}
      <button className="mobile-hamburger" onClick={() => setSidebarOpen(true)} aria-label="Open navigation menu">
        <Menu size={22} />
      </button>

      {/* Mobile overlay */}
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}

      <aside className={sidebarOpen ? "open" : ""}>
        <button className="sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close navigation">
          <X size={22} />
        </button>
        <a className="brand" href="/" aria-label="Ramnagar Eats home">
          <AppLogo size="sm" />
          <span className="brand-name">RAMNAGAR <b>EATS</b></span>
        </a>
        <p className="restaurant-name">{restaurant?.name ?? "Set up your restaurant"}</p>
        <nav>
          {links.map(([path, icon, label]) => (
            <NavLink key={path} to={path} className={({ isActive }) => (isActive ? "active" : "")} onClick={() => setSidebarOpen(false)}>
              {icon} {label}
              {path === "/orders" && newOrders > 0 && <em>{newOrders}</em>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <small>RESTAURANT STATUS</small>
          <button onClick={() => void toggleOpen()} disabled={!restaurant}>
            <i className={restaurant?.isOpen && restaurant?.isAcceptingOrders ? "open-dot" : ""} />
            {restaurant ? (restaurant.isOpen && restaurant.isAcceptingOrders ? "Accepting orders" : restaurant.isOpen ? "Paused, not accepting" : "Temporarily closed") : "Set up profile"}
          </button>
          <button className="logout" onClick={() => void logout().then(() => navigate("/login"))}>
            Sign out ({user?.name.split(" ")[0]})
          </button>
          <button onClick={toggleSound} aria-pressed={soundOn}>
            {soundOn ? "Order sound on" : "Order sound off"}
          </button>
          <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
            <button
              className="action accept"
              onClick={async () => {
                const status = await enableRestaurantAlerts();
                setAlarmOn(status === "granted");
                setAlarmBlocked(status === "denied");
              }}
            >
              {alarmOn ? "Order alarm on" : "Turn on order alarm"}
            </button>
            {alarmOn && (
              <button className="action" onClick={() => { const a = new Audio("/assets/new-order.wav"); a.volume = 1; void a.play(); }}>
                Test sound
              </button>
            )}
            {alarmBlocked && (
              <small style={{ color: "#ffb4a8" }}>
                Notifications are blocked. Enable them in browser settings to receive order alerts.
              </small>
            )}
          </div>
        </div>
      </aside>
      <main>
        <Suspense fallback={<FoodSpinner />}>{children}</Suspense>
      </main>
    </div>
  );
}
