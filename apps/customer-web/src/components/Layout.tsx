import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Bell, Check, ClipboardList, House, LogOut, MapPin, ReceiptText, Search, ShoppingBag, UserRound } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useLocation as useDeliveryLocation } from "../context/LocationContext";
import { useToast } from "../context/ToastContext";
import { api } from "../lib/api";
import { getSocket } from "../lib/socket";
import { AppLogo } from "./AppLogo";

interface InboxNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  deepLinkUrl: string;
  readAt: string | null;
  createdAt: string;
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { itemCount, setDrawerOpen } = useCart();
  const { place, hasSavedAddress } = useDeliveryLocation();
  const { push } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<InboxNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [bellOpen, setBellOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement | null>(null);
  const bellRef = useRef<HTMLDivElement | null>(null);

  // Close menus on navigation and outside clicks.
  useEffect(() => {
    setMenuOpen(false);
    setBellOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen && !bellOpen) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuOpen && accountRef.current && !accountRef.current.contains(target)) setMenuOpen(false);
      if (bellOpen && bellRef.current && !bellRef.current.contains(target)) setBellOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [menuOpen, bellOpen]);

  const loadInbox = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnread(0);
      return;
    }
    try {
      const data = await api.get<{ notifications: InboxNotification[]; unreadCount: number }>("/inbox?limit=20");
      setNotifications(data.notifications);
      setUnread(data.unreadCount);
    } catch {
      /* inbox is best-effort */
    }
  }, [user]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    if (!user) return;
    const socket = getSocket();
    const onNotification = (notification: InboxNotification) => {
      setNotifications((current) => [notification, ...current.filter((item) => item.id !== notification.id)].slice(0, 25));
      setUnread((count) => count + 1);
      push(notification.title, { body: notification.body, tone: notification.type.includes("CANCEL") ? "danger" : "info" });
    };
    socket.on("notification:new", onNotification);
    return () => {
      socket.off("notification:new", onNotification);
    };
  }, [user, push]);

  async function openNotification(notification: InboxNotification) {
    if (!notification.readAt) {
      setNotifications((current) => current.map((item) => (item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item)));
      setUnread((count) => Math.max(0, count - 1));
      api.patch(`/inbox/${notification.id}/read`).catch(() => undefined);
    }
    setBellOpen(false);
    if (notification.deepLinkUrl && notification.deepLinkUrl.startsWith("/")) navigate(notification.deepLinkUrl);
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

  return (
    <div className="app">
      <header className="topbar sticky-top">
        <Link className="brand" to="/" aria-label="Ramnagar Eats home">
          <AppLogo size="sm" />
          <span className="brand-name">Ramnagar <b>Eats</b></span>
        </Link>
        <Link className="location-button" to="/addresses" aria-label={`Delivery address: ${place.label}`}>
          <MapPin size={17} />
          <span>
            <small>{hasSavedAddress ? "Delivering to" : "Delivering in"}</small>
            {place.label}
          </span>
        </Link>
        <div className="header-actions">
          <button className="search-icon mobile-search" onClick={() => navigate("/restaurants")} aria-label="Search restaurants">
            <Search size={19} />
          </button>
          {user && (
            <div className="bell-wrap" ref={bellRef}>
              <button
                className="bell-button"
                onClick={() => setBellOpen((open) => !open)}
                aria-label={`Notifications, ${unread} unread`}
                aria-expanded={bellOpen}
              >
                <Bell size={18} />
                {unread > 0 && <span className="bell-count">{unread > 99 ? "99+" : unread}</span>}
              </button>
              {bellOpen && (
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
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          <div className="account-wrap" ref={accountRef}>
            {user ? (
              <>
                <button className="account account--user" onClick={() => setMenuOpen((open) => !open)} aria-haspopup="menu" aria-expanded={menuOpen}>
                  <UserRound size={15} /> {user.name.split(" ")[0]}
                </button>
                {menuOpen && (
                  <div className="account-menu" role="menu">
                    <p className="account-menu-name">{user.name}</p>
                    <p className="account-menu-email">{user.phone ?? user.email}</p>
                    <Link to="/profile" role="menuitem">My profile</Link>
                    <Link to="/orders" role="menuitem">My orders</Link>
                    <Link to="/addresses" role="menuitem">My addresses</Link>
                    <button
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        void logout().then(() => navigate("/"));
                      }}
                    >
                      <LogOut size={14} /> Sign out
                    </button>
                  </div>
                )}
              </>
            ) : (
              <Link className="account" to="/login">
                <UserRound size={14} /> Sign in
              </Link>
            )}
          </div>
          <button className="bag" onClick={() => setDrawerOpen(true)} aria-label={`Open cart, ${itemCount} items`}>
            <ShoppingBag size={18} />
            {itemCount > 0 && <b>{itemCount}</b>}
          </button>
        </div>
      </header>
      <main>
        {children}
      </main>
      <footer className="footer footer--compact">
        <div className="footer-brand">
          <AppLogo size="sm" />
          <strong>Ramnagar <b>Eats</b></strong>
        </div>
        <p className="footer-bottom">© {new Date().getFullYear()} Ramnagar Eats</p>
      </footer>
      <BottomNav cartCount={itemCount} onOpenCart={() => setDrawerOpen(true)} />
    </div>
  );
}

/** Mobile bottom navigation — Swiggy-style tab bar. */
function BottomNav({ cartCount, onOpenCart }: { cartCount: number; onOpenCart: () => void }) {
  return (
    <nav className="bottom-nav" aria-label="Primary">
      <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}>
        <House size={21} /> Food
      </NavLink>
      <NavLink to="/orders" className={({ isActive }) => (isActive ? "active" : "")}>
        <ClipboardList size={21} /> Orders
      </NavLink>
      <button onClick={onOpenCart} aria-label={`Open cart, ${cartCount} items`}>
        <ShoppingBag size={21} />
        Cart
        {cartCount > 0 && <span className="bn-count">{cartCount}</span>}
      </button>
      <NavLink to="/profile" className={({ isActive }) => (isActive ? "active" : "")}>
        <ReceiptText size={21} /> Account
      </NavLink>
    </nav>
  );
}
