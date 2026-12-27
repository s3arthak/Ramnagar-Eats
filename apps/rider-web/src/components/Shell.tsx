import { Suspense, useEffect, useRef, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext";
import { FoodSpinner } from "./FoodSpinner";
import { AppLogo } from "./AppLogo";
import { History, Home, LogOut, Truck } from "lucide-react";
import { connectSocket } from "../lib/socket";

interface RiderAlert {
  id: number;
  title: string;
  body: string;
  orderId?: string;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [alert, setAlert] = useState<RiderAlert | null>(null);
  const alertTimer = useRef<number | null>(null);

  function showAlert(next: Omit<RiderAlert, "id">) {
    setAlert({ ...next, id: Date.now() });
    if (alertTimer.current) window.clearTimeout(alertTimer.current);
    alertTimer.current = window.setTimeout(() => setAlert(null), 9000);
  }

  useEffect(() => {
    if (!user) return;
    const socket = connectSocket();
    const beep = () => {
      try {
        const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (!Ctx) return;
        const ctx = new Ctx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 920;
        gain.gain.setValueAtTime(0.5, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.55);
        osc.onended = () => void ctx.close();
      } catch {
        /* sound is best-effort */
      }
    };
    const onAssigned = (payload: { order?: { id?: string; orderNumber?: string; restaurantName?: string } }) => {
      const order = payload?.order;
      queryClient.invalidateQueries({ queryKey: ["active-delivery"] });
      queryClient.invalidateQueries({ queryKey: ["rider-me"] });
      showAlert({
        title: "New delivery assigned",
        body: order ? `${order.orderNumber ?? ""} · ${order.restaurantName ?? ""}` : "Open Home to accept.",
        orderId: order?.id,
      });
      beep();
      if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState !== "visible") {
        try {
          new Notification("New delivery assigned", { body: order?.orderNumber ?? "Tap to open Ramnagar Eats Rider", icon: "/icons/icon-192.png" });
        } catch {
          /* optional */
        }
      }
    };
    const onNotification = (notification: { title?: string; body?: string; deepLinkUrl?: string }) => {
      if (!notification?.title) return;
      showAlert({ title: notification.title, body: notification.body ?? "" });
      beep();
    };
    const onUpdated = () => {
      queryClient.invalidateQueries({ queryKey: ["active-delivery"] });
    };
    socket.on("order:assigned", onAssigned);
    socket.on("order:updated", onUpdated);
    socket.on("notification:new", onNotification);
    return () => {
      socket.off("order:assigned", onAssigned);
      socket.off("order:updated", onUpdated);
      socket.off("notification:new", onNotification);
    };
  }, [user, queryClient]);

  return (
    <div className="app-shell">
      {/* Top bar */}
      <header className="rider-topbar">
        <a className="brand" href="/" aria-label="Ramnagar Eats rider">
          <AppLogo size="sm" />
          <span className="brand-name">RAMNAGAR <b>EATS</b></span>
          <span className="brand-badge">RIDER</span>
        </a>
        <div className="topbar-right">
          {user && (
            <button className="topbar-user" onClick={() => navigate("/profile")}>
              <span className="topbar-avatar">{user.name.charAt(0)}</span>
              <span className="topbar-name">{user.name.split(" ")[0]}</span>
            </button>
          )}
          <button
            className="topbar-logout"
            onClick={() => void logout().then(() => navigate("/login"))}
            aria-label="Sign out"
          >
            <LogOut size={17} />
          </button>
        </div>
      </header>

      {alert && (
        <button
          className="rider-alert"
          onClick={() => {
            setAlert(null);
            if (alert.orderId) navigate(`/delivery/${alert.orderId}`);
            else navigate("/");
          }}
        >
          <strong>{alert.title}</strong>
          <span>{alert.body}</span>
        </button>
      )}

      {/* Main content */}
      <main className="rider-main">
        <Suspense fallback={<FoodSpinner />}>
          {children}
        </Suspense>
      </main>

      {/* Bottom navigation */}
      <nav className="rider-bottomnav" aria-label="Rider navigation">
        <NavLink to="/" end className={({ isActive }) => `bottomnav-item ${isActive ? "active" : ""}`}>
          <Home size={20} />
          <span>Home</span>
        </NavLink>
        <NavLink to="/history" className={({ isActive }) => `bottomnav-item ${isActive ? "active" : ""}`}>
          <History size={20} />
          <span>History</span>
        </NavLink>
        <NavLink to="/profile" className={({ isActive }) => `bottomnav-item ${isActive ? "active" : ""}`}>
          <Truck size={20} />
          <span>Profile</span>
        </NavLink>
      </nav>
    </div>
  );
}
