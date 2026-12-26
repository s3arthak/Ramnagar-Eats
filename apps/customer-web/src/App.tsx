import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
// CSS order matters: shared/ui styles first, then the customer-app Swiggy token
// override LAST so its :root variables win the cascade.
import "./App.css";
import "./App-extra.css";
import "./components/ui/ui.css";
import "./theme.css";
import { loadConfig } from "./lib/config";

// Warm the server config (currency, brand, delivery rules) as early as possible.
void loadConfig();
import { AuthProvider } from "./context/AuthContext";
import { CartProvider } from "./context/CartContext";
import { LocationProvider } from "./context/LocationContext";
import { ToastProvider } from "./context/ToastContext";
import { Layout } from "./components/Layout";
import { AppSplashScreen } from "./components/AppSplashScreen";
import { AppLoader } from "./components/AppLoader";
import { CartDrawer } from "./components/CartDrawer";
import { RequireAuth } from "./components/RequireAuth";
import { InstallPrompt } from "./components/InstallPrompt";
import { OfflineBanner } from "./components/OfflineBanner";
import { PwaUpdatePrompt } from "./components/PwaUpdatePrompt";
import { LandingPage } from "./pages/LandingPage";
import { isStandaloneApp } from "./lib/install";

// Routes are code-split so the initial bundle stays small on mobile connections
// — each chunk loads on first navigation to that page.
const HomePage = lazy(() => import("./pages/HomePage").then((m) => ({ default: m.HomePage })));
const RestaurantsPage = lazy(() => import("./pages/RestaurantsPage").then((m) => ({ default: m.RestaurantsPage })));
const RestaurantPage = lazy(() => import("./pages/RestaurantPage").then((m) => ({ default: m.RestaurantPage })));
const LoginPage = lazy(() => import("./pages/LoginPage").then((m) => ({ default: m.LoginPage })));
const OAuthCallbackPage = lazy(() => import("./pages/OAuthCallbackPage").then((m) => ({ default: m.OAuthCallbackPage })));
const CartPage = lazy(() => import("./pages/CartPage").then((m) => ({ default: m.CartPage })));
const AddressesPage = lazy(() => import("./pages/AddressesPage").then((m) => ({ default: m.AddressesPage })));
const CheckoutPage = lazy(() => import("./pages/CheckoutPage").then((m) => ({ default: m.CheckoutPage })));
const OrderSuccessPage = lazy(() => import("./pages/OrderSuccessPage").then((m) => ({ default: m.OrderSuccessPage })));
const OrdersPage = lazy(() => import("./pages/OrdersPage").then((m) => ({ default: m.OrdersPage })));
const OrderDetailPage = lazy(() => import("./pages/OrderDetailPage").then((m) => ({ default: m.OrderDetailPage })));
const ProfilePage = lazy(() => import("./pages/ProfilePage").then((m) => ({ default: m.ProfilePage })));
const HelpPage = lazy(() => import("./pages/HelpPage").then((m) => ({ default: m.HelpPage })));

function PageFallback() {
  return <AppLoader variant="fullscreen" text="Loading…" />;
}

function ScrollToTop() {
  const location = useLocation();
  useEffect(() => {
    if (typeof window !== "undefined" && "scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname, location.search]);
  return null;
}

function Shell() {
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route
            path="/"
            element={
              <Layout>
                <HomePage />
              </Layout>
            }
          />
          <Route
            path="/restaurants"
            element={
              <Layout>
                <RestaurantsPage />
              </Layout>
            }
          />
          <Route
            path="/restaurant/:id"
            element={
              <Layout>
                <RestaurantPage />
              </Layout>
            }
          />
          <Route
            path="/cart"
            element={
              <Layout>
                <CartPage />
              </Layout>
            }
          />
          <Route
            path="/checkout"
            element={
              <Layout>
                <RequireAuth>
                  <CheckoutPage />
                </RequireAuth>
              </Layout>
            }
          />
          <Route
            path="/addresses"
            element={
              <Layout>
                <RequireAuth>
                  <AddressesPage />
                </RequireAuth>
              </Layout>
            }
          />
          <Route
            path="/order/:id/success"
            element={
              <Layout>
                <RequireAuth>
                  <OrderSuccessPage />
                </RequireAuth>
              </Layout>
            }
          />
          <Route
            path="/orders"
            element={
              <Layout>
                <RequireAuth>
                  <OrdersPage />
                </RequireAuth>
              </Layout>
            }
          />
          <Route
            path="/orders/:id"
            element={
              <Layout>
                <RequireAuth>
                  <OrderDetailPage />
                </RequireAuth>
              </Layout>
            }
          />
          <Route
            path="/profile"
            element={
              <Layout>
                <RequireAuth>
                  <ProfilePage />
                </RequireAuth>
              </Layout>
            }
          />
          <Route
            path="/help"
            element={
              <Layout>
                <RequireAuth>
                  <HelpPage />
                </RequireAuth>
              </Layout>
            }
          />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/oauth/callback" element={<OAuthCallbackPage />} />
        </Routes>
      </Suspense>
      <CartDrawer />
      <InstallPrompt />
      <OfflineBanner />
      <PwaUpdatePrompt />
    </>
  );
}

export default function App() {
  const skipLanding = new URLSearchParams(window.location.search).has("open");
  const showLanding = import.meta.env.PROD && !isStandaloneApp() && !skipLanding;
  return (
    <BrowserRouter>
      {showLanding ? (
        <LandingPage />
      ) : (
        <ToastProvider>
          <AuthProvider>
            <LocationProvider>
              <CartProvider>
                <AppSplashScreen />
                <Shell />
              </CartProvider>
            </LocationProvider>
          </AuthProvider>
        </ToastProvider>
      )}
    </BrowserRouter>
  );
}
