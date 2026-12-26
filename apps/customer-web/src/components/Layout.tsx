import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { ClipboardList, House, LogOut, MapPin, ReceiptText, Search, ShoppingBag, UserRound } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { useLocation } from "../context/LocationContext";
import { AppLogo } from "./AppLogo";

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { itemCount, setDrawerOpen } = useCart();
  const { place, hasSavedAddress } = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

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
          <div className="account-wrap">
            {user ? (
              <>
                <button className="account account--user" onClick={() => setMenuOpen((open) => !open)} aria-haspopup="menu" aria-expanded={menuOpen}>
                  <UserRound size={15} /> {user.name.split(" ")[0]}
                </button>
                {menuOpen && (
                  <div className="account-menu" role="menu" onMouseLeave={() => setMenuOpen(false)}>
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
      <footer className="footer">
        <div className="footer-brand">
          <AppLogo size="sm" />
          <strong>Ramnagar <b>Eats</b></strong>
        </div>
        <p className="footer-bottom">© {new Date().getFullYear()} Ramnagar Eats</p>
        <p className="footer-small">Order food at your doorstep.</p>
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
      <NavLink to="/restaurants" className={({ isActive }) => (isActive ? "active" : "")}>
        <Search size={21} /> Search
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
