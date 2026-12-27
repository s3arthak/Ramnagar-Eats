import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { inr, timeAgo } from "../lib/format";
import { ORDER_STATUSES, STATUS_LABELS, statusTone } from "../lib/order";
import { getSocket } from "../lib/socket";
import { useToast } from "../context/ToastContext";

interface Metrics {
  totalOrders: number;
  todayOrders: number;
  activeOrders: number;
  restaurants: number;
  customers: number;
  revenue: number;
  rangeOrders?: number | null;
  rangeRevenue?: number | null;
  pendingRiders?: number;
  onlineRiders?: number;
  openHelpTickets?: number;
  pendingMenuItems?: number;
  todayRevenue?: number;
  avgOrderValue?: number;
  daily?: { date: string; orders: number; revenue: number }[];
  topRestaurants?: { name: string; orders: number; revenue: number }[];
}
interface AdminRestaurant {
  id: string;
  name: string;
  cuisines: string[];
  isOpen: boolean;
  isActive: boolean;
  rating: number;
  owner: { name: string; phone: string } | null;
  riderIds: string[];
  createdAt: string;
}
interface AdminUser {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  role: string;
  riderApproval?: string;
  createdAt: string;
}
interface AdminOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  restaurantName: string;
  riderName?: string;
  total: number;
  status: string;
  createdAt: string;
}
interface ServiceArea {
  lat: number;
  lng: number;
  address: string;
  pincode: string;
  radiusKm: number;
}
interface AdminCoupon {
  id: string;
  code: string;
  description: string;
  discountType: "PERCENT" | "FLAT";
  discountValue: number;
  maxDiscount: number | null;
  minOrderValue: number;
  usageLimit: number;
  perUserLimit: number;
  usedCount: number;
  isActive: boolean;
}
interface AdminRider {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  riderStatus: string;
  riderApproval: string;
  vehicleType?: string;
  vehicleNumber?: string;
  deliveryArea?: string;
  todayDeliveries: number;
  todayEarnings: number;
  totalDeliveries: number;
  totalEarnings: number;
  restaurantNames?: string[];
  createdAt: string;
}
interface AdminBanner {
  id: string;
  restaurantId: string | null;
  restaurantName: string | null;
  createdByRole: string;
  title: string;
  description: string;
  imageUrl: string;
  deepLinkUrl: string;
  isActive: boolean;
  totalPushes: number;
  lastPushedAt: string | null;
  createdAt: string;
}
interface AdminHelpTicket {
  id: string;
  customerName: string;
  restaurantName: string;
  orderNumber: string;
  subject: string;
  message: string;
  status: "OPEN" | "RESOLVED";
  replies: { id: string; authorRole: string; message: string; createdAt: string }[];
  createdAt: string;
}
interface AdminLogRow {
  id: string;
  adminName: string;
  action: string;
  detail: string;
  createdAt: string;
}
interface AdminMenuCategory {
  id: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  sortOrder: number;
  approvalStatus: string;
}
interface AdminMenuItem {
  id: string;
  restaurantId: string;
  restaurantName: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  image?: string;
  isVeg: boolean;
  isAvailable: boolean;
  isPopular: boolean;
  isRecommended: boolean;
  prepTime: number;
  approvalStatus: string;
}

const EMPTY_AREA: ServiceArea = { lat: 32.80674, lng: 75.314854, address: "", pincode: "", radiusKm: 15 };

const TABS: Tab[] = ["metrics", "restaurants", "riders", "users", "orders", "menu", "service", "coupons", "banners", "help", "activity"];
type Tab = "metrics" | "restaurants" | "riders" | "users" | "orders" | "menu" | "service" | "coupons" | "banners" | "help" | "activity";

const TAB_LABELS: Record<Tab, string> = {
  metrics: "Overview",
  restaurants: "Restaurants",
  riders: "Riders",
  users: "Users",
  orders: "Orders",
  menu: "Menu approval",
  service: "Service area",
  coupons: "Coupons",
  banners: "Promotions",
  help: "Help",
  activity: "Activity",
};

function tabFromParam(param?: string): Tab {
  if (param && (TABS as string[]).includes(param)) return param as Tab;
  if (param === "service-area") return "service";
  if (param === "promotions") return "banners";
  if (param === "overview") return "metrics";
  return "metrics";
}

interface CouponForm {
  code: string;
  description: string;
  discountType: "PERCENT" | "FLAT";
  discountValue: string;
  maxDiscount: string;
  minOrderValue: string;
  usageLimit: string;
  isActive: boolean;
}

const EMPTY_COUPON: CouponForm = {
  code: "",
  description: "",
  discountType: "PERCENT",
  discountValue: "",
  maxDiscount: "",
  minOrderValue: "0",
  usageLimit: "0",
  isActive: true,
};

export function AdminPage() {
  const params = useParams<{ tab?: string }>();
  const navigate = useNavigate();
  const [tab, setTabState] = useState<Tab>(() => tabFromParam(params.tab));
  const setTab = (next: Tab) => {
    setTabState(next);
    navigate(next === "metrics" ? "/admin" : `/admin/${next}`, { replace: false });
  };
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [restaurants, setRestaurants] = useState<AdminRestaurant[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [serviceArea, setServiceArea] = useState<ServiceArea>(EMPTY_AREA);
  const [riders, setRiders] = useState<AdminRider[]>([]);
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [couponForm, setCouponForm] = useState<CouponForm>(EMPTY_COUPON);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [logs, setLogs] = useState<AdminLogRow[]>([]);
  const [adminBanners, setAdminBanners] = useState<AdminBanner[]>([]);
  const [bannerSearch, setBannerSearch] = useState("");
  const [bannerStatusFilter, setBannerStatusFilter] = useState<"all" | "active" | "disabled">("all");
  const [bannerLogs, setBannerLogs] = useState<any[]>([]);
  const [newBanner, setNewBanner] = useState({ title: "", description: "", deepLinkUrl: "" });
  const [newBannerFile, setNewBannerFile] = useState<File | null>(null);
  const [savingBanner, setSavingBanner] = useState(false);
  const [notice, setNotice] = useState("");
  const { push } = useToast();
  const [savingArea, setSavingArea] = useState(false);
  const [savingCoupon, setSavingCoupon] = useState(false);
  const [helpTickets, setHelpTickets] = useState<AdminHelpTicket[]>([]);
  const [helpReplyText, setHelpReplyText] = useState<Record<string, string>>({});
  const [riderPanelFor, setRiderPanelFor] = useState<string | null>(null);
  const [riderDraft, setRiderDraft] = useState<string[]>([]);
  const [savingRiders, setSavingRiders] = useState(false);
  const [menuCategories, setMenuCategories] = useState<AdminMenuCategory[]>([]);
  const [menuItems, setMenuItems] = useState<AdminMenuItem[]>([]);
  const [menuStatusFilter, setMenuStatusFilter] = useState<"ALL" | "PENDING" | "APPROVED" | "REJECTED">("PENDING");
  const [editingMenuItem, setEditingMenuItem] = useState<(AdminMenuItem & { priceText: string; prepTimeText: string }) | null>(null);
  const [savingMenuItem, setSavingMenuItem] = useState(false);
  const lastLiveRefresh = useRef(0);

  const dateQuery = useCallback(() => {
    const params = new URLSearchParams();
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    const value = params.toString();
    return value ? `?${value}` : "";
  }, [fromDate, toDate]);

  const load = useCallback(async () => {
    try {
      const dq = dateQuery();
      const [metricsData, restaurantData, riderData, userData, orderData, areaData, couponData] = await Promise.all([
        api.get<{ metrics: Metrics & { rangeOrders?: number | null; rangeRevenue?: number | null } }>(`/admin/metrics${dq}`),
        api.get<{ restaurants: AdminRestaurant[] }>("/admin/restaurants"),
        api.get<{ riders: AdminRider[] }>("/admin/riders"),
        api.get<{ users: AdminUser[] }>("/admin/users"),
        api.get<{ orders: AdminOrder[] }>(`/admin/orders${dq}`),
        api.get<{ serviceArea: ServiceArea }>("/admin/service-area"),
        api.get<{ coupons: AdminCoupon[] }>("/admin/coupons"),
      ]);
      setMetrics(metricsData.metrics as Metrics);
      setRestaurants(restaurantData.restaurants);
      setRiders(riderData.riders);
      setUsers(userData.users);
      setOrders(orderData.orders);
      setServiceArea(areaData.serviceArea);
      setCoupons(couponData.coupons);
      setNotice("");
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not load admin data");
    }
  }, [dateQuery]);

  const loadHelp = useCallback(async () => {
    try {
      const data = await api.get<{ tickets: AdminHelpTicket[] }>(`/admin/help-tickets${dateQuery()}`);
      setHelpTickets(data.tickets);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not load help tickets");
    }
  }, [dateQuery]);

  const loadBanners = useCallback(async () => {
    try {
      const dq = dateQuery();
      const [bData, lData] = await Promise.all([
        api.get<{ banners: AdminBanner[] }>(`/admin/notifications?status=${bannerStatusFilter}&search=${encodeURIComponent(bannerSearch)}`),
        api.get<{ logs: any[] }>(`/admin/notifications/logs${dq}`),
      ]);
      setAdminBanners(bData.banners);
      setBannerLogs(lData.logs);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not load banners");
    }
  }, [bannerStatusFilter, bannerSearch, dateQuery]);

  const loadMenu = useCallback(async () => {
    try {
      const data = await api.get<{ categories: AdminMenuCategory[]; items: AdminMenuItem[] }>(`/admin/menu?status=${menuStatusFilter}`);
      setMenuCategories(data.categories);
      setMenuItems(data.items);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not load menu");
    }
  }, [menuStatusFilter]);

  const loadLogs = useCallback(async () => {
    try {
      const data = await api.get<{ logs: AdminLogRow[] }>(`/admin/logs${dateQuery()}`);
      setLogs(data.logs);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not load activity");
    }
  }, [dateQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const next = tabFromParam(params.tab);
    setTabState((current) => (current === next ? current : next));
  }, [params.tab]);

  useEffect(() => {
    if (tab === "banners") void loadBanners();
    if (tab === "help") void loadHelp();
    if (tab === "activity") void loadLogs();
    if (tab === "menu") void loadMenu();
  }, [tab, loadBanners, loadHelp, loadLogs, loadMenu]);

  // Live refresh: new orders and notifications update the dashboard without a reload.
  useEffect(() => {
    const liveRefresh = () => {
      const now = Date.now();
      if (now - lastLiveRefresh.current < 2000) return;
      lastLiveRefresh.current = now;
      void load();
      if (tab === "help") void loadHelp();
      if (tab === "banners") void loadBanners();
      if (tab === "menu") void loadMenu();
      if (tab === "activity") void loadLogs();
    };
    const socket = getSocket();
    socket.on("order:new", liveRefresh);
    socket.on("order:updated", liveRefresh);
    socket.on("notification:new", liveRefresh);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") liveRefresh();
    }, 30_000);
    return () => {
      socket.off("order:new", liveRefresh);
      socket.off("order:updated", liveRefresh);
      socket.off("notification:new", liveRefresh);
      window.clearInterval(timer);
    };
  }, [tab, load, loadHelp, loadBanners, loadMenu, loadLogs]);

  async function replyHelpTicket(ticketId: string) {
    const text = (helpReplyText[ticketId] ?? "").trim();
    if (!text) return;
    try {
      await api.post(`/admin/help-tickets/${ticketId}/replies`, { message: text });
      setHelpReplyText((prev) => ({ ...prev, [ticketId]: "" }));
      await loadHelp();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not send reply");
    }
  }

  async function setHelpTicketStatus(ticketId: string, status: "OPEN" | "RESOLVED") {
    try {
      await api.patch(`/admin/help-tickets/${ticketId}/status`, { status });
      await loadHelp();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not update ticket");
    }
  }

  async function createBanner(pushNow: boolean) {
    if (!newBannerFile || !newBanner.title.trim() || !newBanner.description.trim()) {
      setNotice("Image, title and description are required.");
      return;
    }
    setSavingBanner(true);
    try {
      const fd = new FormData();
      fd.append("file", newBannerFile);
      fd.append("title", newBanner.title.trim());
      fd.append("description", newBanner.description.trim());
      if (newBanner.deepLinkUrl.trim()) fd.append("deepLinkUrl", newBanner.deepLinkUrl.trim());
      if (pushNow) fd.append("pushNow", "true");
      await api.upload("/admin/notifications", fd);
      setNewBanner({ title: "", description: "", deepLinkUrl: "" });
      setNewBannerFile(null);
      push(pushNow ? "Banner created and pushed" : "Banner created", { tone: "success" });
      await loadBanners();
    } catch (caught) { setNotice(caught instanceof Error ? caught.message : "Could not create banner"); }
    finally { setSavingBanner(false); }
  }

  async function toggleRestaurant(restaurant: AdminRestaurant) {
    try {
      await api.patch(`/admin/restaurants/${restaurant.id}`, { isActive: !restaurant.isActive });
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not update restaurant");
    }
  }

  async function saveServiceArea() {
    setNotice("");
    setSavingArea(true);
    try {
      await api.patch("/admin/service-area", serviceArea);
      setNotice("Delivery area updated. Customers see the new radius immediately.");
      push("📍 Delivery area saved", { body: "Customers in this area are updated.", tone: "success" });
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not update the delivery area");
      push(caught instanceof Error ? caught.message : "Could not update the delivery area", { tone: "danger" });
    } finally {
      setSavingArea(false);
    }
  }

  async function createCoupon() {
    if (!couponForm.code.trim() || !couponForm.discountValue) return;
    setNotice("");
    setSavingCoupon(true);
    try {
      const body: Record<string, unknown> = {
        code: couponForm.code.trim(),
        description: couponForm.description.trim(),
        discountType: couponForm.discountType,
        discountValue: Number(couponForm.discountValue),
        minOrderValue: Number(couponForm.minOrderValue) || 0,
        usageLimit: Number(couponForm.usageLimit) || 0,
        isActive: couponForm.isActive,
      };
      if (couponForm.maxDiscount.trim()) body.maxDiscount = Number(couponForm.maxDiscount);
      await api.post("/admin/coupons", body);
      setCouponForm(EMPTY_COUPON);
      setNotice(`Coupon ${couponForm.code.trim().toUpperCase()} created.`);
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not create the coupon");
    } finally {
      setSavingCoupon(false);
    }
  }

  async function toggleCoupon(coupon: AdminCoupon) {
    try {
      await api.patch(`/admin/coupons/${coupon.id}`, { isActive: !coupon.isActive });
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not update the coupon");
    }
  }

  async function deleteCoupon(coupon: AdminCoupon) {
    if (!window.confirm(`Delete coupon ${coupon.code}? This cannot be undone.`)) return;
    try {
      await api.delete(`/admin/coupons/${coupon.id}`);
      setNotice(`Coupon ${coupon.code} deleted.`);
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not delete the coupon");
    }
  }

  function openRiderPanel(restaurant: AdminRestaurant) {
    if (riderPanelFor === restaurant.id) {
      setRiderPanelFor(null);
      return;
    }
    setRiderPanelFor(restaurant.id);
    setRiderDraft(restaurant.riderIds ?? []);
  }

  function toggleRiderDraft(riderId: string) {
    setRiderDraft((prev) => (prev.includes(riderId) ? prev.filter((id) => id !== riderId) : [...prev, riderId]));
  }

  async function saveRestaurantRiders(restaurant: AdminRestaurant) {
    setSavingRiders(true);
    try {
      await api.patch(`/admin/restaurants/${restaurant.id}`, { riderIds: riderDraft });
      push(
        riderDraft.length > 0 ? `${riderDraft.length} rider(s) enabled for ${restaurant.name}` : `No riders enabled for ${restaurant.name}`,
        { tone: "success" },
      );
      setRiderPanelFor(null);
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not update riders");
    } finally {
      setSavingRiders(false);
    }
  }

  async function updateMenuCategory(categoryId: string, body: Record<string, unknown>) {
    try {
      await api.patch(`/admin/menu/categories/${categoryId}`, body);
      await loadMenu();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not update category");
    }
  }

  async function deleteMenuCategory(category: AdminMenuCategory) {
    if (!window.confirm(`Delete category "${category.name}" and all its items?`)) return;
    try {
      await api.delete(`/admin/menu/categories/${category.id}`);
      push("Category deleted", { tone: "success" });
      await loadMenu();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not delete category");
    }
  }

  async function updateMenuItem(itemId: string, body: Record<string, unknown>) {
    try {
      await api.patch(`/admin/menu/items/${itemId}`, body);
      await loadMenu();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not update item");
    }
  }

  async function deleteMenuItem(item: AdminMenuItem) {
    if (!window.confirm(`Delete menu item "${item.name}"?`)) return;
    try {
      await api.delete(`/admin/menu/items/${item.id}`);
      push("Menu item deleted", { tone: "success" });
      await loadMenu();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not delete item");
    }
  }

  async function saveMenuItemEdit() {
    if (!editingMenuItem) return;
    setSavingMenuItem(true);
    try {
      await api.patch(`/admin/menu/items/${editingMenuItem.id}`, {
        name: editingMenuItem.name.trim(),
        description: editingMenuItem.description.trim(),
        price: Number(editingMenuItem.priceText),
        isVeg: editingMenuItem.isVeg,
        isAvailable: editingMenuItem.isAvailable,
        isPopular: editingMenuItem.isPopular,
        isRecommended: editingMenuItem.isRecommended,
        prepTime: Number(editingMenuItem.prepTimeText) || 15,
        approvalStatus: editingMenuItem.approvalStatus,
      });
      push("Menu item updated", { tone: "success" });
      setEditingMenuItem(null);
      await loadMenu();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not save menu item");
    } finally {
      setSavingMenuItem(false);
    }
  }

  async function deleteOrder(order: AdminOrder) {
    if (!window.confirm(`Delete order ${order.orderNumber}? This cannot be undone.`)) return;
    try {
      await api.delete(`/admin/orders/${order.id}`);
      push("Order deleted", { tone: "success" });
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not delete order");
    }
  }

  async function changeOrderStatus(orderId: string, status: string) {
    try {
      await api.patch(`/admin/orders/${orderId}/status`, { status });
      push("Order status updated", { tone: "success" });
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not update order status");
    }
  }

  async function approveRider(riderId: string, riderName: string, approval: "APPROVED" | "REJECTED") {
    try {
      await api.patch(`/admin/riders/${riderId}`, { riderApproval: approval });
      push(`Rider ${riderName} ${approval.toLowerCase()}`, { tone: approval === "APPROVED" ? "success" : "danger" });
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not update rider");
    }
  }

  const tabBadge: Partial<Record<Tab, number>> = {
    riders: metrics?.pendingRiders ?? 0,
    help: metrics?.openHelpTickets ?? 0,
    menu: metrics?.pendingMenuItems ?? 0,
  };
  const daily = metrics?.daily ?? [];
  const dailyMax = Math.max(1, ...daily.map((day) => day.orders));

  return (
    <>
      <header>
        <div>
          <p className="eyebrow">PLATFORM ADMIN</p>
          <h1>Admin</h1>
        </div>
        <span className={`status ${activeOrdersCount(metrics) > 0 ? "preparing" : "delivered"}`}>{activeOrdersCount(metrics)} active orders</span>
      </header>
      {notice && <p className="notice">{notice}</p>}

      <div className="admin-layout">
        <nav className="admin-tabs" aria-label="Admin sections">
          {TABS.map((name) => (
            <button key={name} className={tab === name ? "active" : ""} onClick={() => setTab(name)}>
              <span>{TAB_LABELS[name]}</span>
              {(tabBadge[name] ?? 0) > 0 && <em>{tabBadge[name]}</em>}
            </button>
          ))}
        </nav>
        <div className="admin-content">
          <div className="admin-filters">
            <label>
              From
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            </label>
            <label>
              To
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
            </label>
            {(fromDate || toDate) && (
              <button className="action" onClick={() => { setFromDate(""); setToDate(""); }}>Clear dates</button>
            )}
          </div>

      {tab === "metrics" && metrics && (
        <div className="admin-overview">
          <section className="stats">
            {[
              ["Today's orders", String(metrics.todayOrders), "Since midnight"],
              ["Today's revenue", inr(metrics.todayRevenue ?? 0), "Delivered today"],
              ["Active orders", String(metrics.activeOrders), "In progress"],
              ["Avg order value", inr(metrics.avgOrderValue ?? 0), "Delivered orders"],
              ["Total orders", String(metrics.totalOrders), "All time"],
              ["Revenue", inr(metrics.revenue), "All delivered"],
              ["Restaurants", String(metrics.restaurants), "Active"],
              ["Customers", String(metrics.customers), "Registered"],
              ...(metrics.rangeOrders != null ? [["Orders in range", String(metrics.rangeOrders), `${fromDate || "start"} to ${toDate || "today"}`]] : []),
              ...(metrics.rangeRevenue != null ? [["Revenue in range", inr(metrics.rangeRevenue), "Delivered in range"]] : []),
            ].map(([label, value, note]) => (
              <article key={label}>
                <p>{label}</p>
                <strong>{value}</strong>
                <small>{note}</small>
              </article>
            ))}
          </section>

          <section className="admin-ops">
            <button className="ops-card" onClick={() => setTab("riders")}>
              <small>Riders</small>
              <strong>{metrics.onlineRiders ?? 0} online</strong>
              <span>{metrics.pendingRiders ?? 0} pending approval</span>
            </button>
            <button className="ops-card" onClick={() => setTab("menu")}>
              <small>Menu approvals</small>
              <strong>{metrics.pendingMenuItems ?? 0} pending</strong>
              <span>Review new items</span>
            </button>
            <button className="ops-card" onClick={() => setTab("help")}>
              <small>Help desk</small>
              <strong>{metrics.openHelpTickets ?? 0} open</strong>
              <span>Customer queries</span>
            </button>
            <button className="ops-card" onClick={() => setTab("orders")}>
              <small>Order control</small>
              <strong>{metrics.totalOrders} total</strong>
              <span>Manage live orders</span>
            </button>
          </section>

          <div className="admin-overview-grid">
            <section className="admin-panel">
              <div className="section-title">
                <div>
                  <p className="eyebrow">LAST 7 DAYS</p>
                  <h2>Order activity</h2>
                </div>
              </div>
              <div className="bar-chart">
                {daily.map((day) => (
                  <div className="bar-col" key={day.date} title={`${day.date}: ${day.orders} orders · ${inr(day.revenue)}`}>
                    <span className="bar-value">{day.orders}</span>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ height: `${Math.max(6, (day.orders / dailyMax) * 100)}%` }} />
                    </div>
                    <small>{new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short" })}</small>
                  </div>
                ))}
              </div>
            </section>

            <section className="admin-panel">
              <div className="section-title">
                <div>
                  <p className="eyebrow">TOP EARNERS</p>
                  <h2>Restaurants</h2>
                </div>
              </div>
              {(metrics.topRestaurants ?? []).length === 0 ? (
                <p className="muted">No delivered orders yet.</p>
              ) : (
                <ol className="top-list">
                  {(metrics.topRestaurants ?? []).map((row, index) => (
                    <li key={row.name}>
                      <span className="top-rank">{index + 1}</span>
                      <strong>{row.name}</strong>
                      <small>{row.orders} orders</small>
                      <b>{inr(row.revenue)}</b>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <section className="admin-panel">
            <div className="section-title">
              <div>
                <p className="eyebrow">LIVE</p>
                <h2>Recent orders</h2>
              </div>
              <button className="link-button" onClick={() => setTab("orders")}>View all →</button>
            </div>
            <div className="table">
              <div className="table-header">
                <span>ORDER</span>
                <span>CUSTOMER</span>
                <span>RESTAURANT</span>
                <span>TOTAL</span>
                <span>STATUS</span>
              </div>
              {orders.slice(0, 6).map((order) => (
                <div className="table-row" key={order.id}>
                  <strong>{order.orderNumber}</strong>
                  <span>{order.customerName}</span>
                  <span>{order.restaurantName}</span>
                  <span>{inr(order.total)}</span>
                  <span className={`status ${statusTone(order.status as any)}`}>{STATUS_LABELS[order.status as keyof typeof STATUS_LABELS]}</span>
                </div>
              ))}
              {orders.length === 0 && <p className="muted" style={{ padding: 16 }}>No orders yet.</p>}
            </div>
          </section>
        </div>
      )}

      {tab === "restaurants" && (
        <section className="table">
          <div className="table-header">
            <span>RESTAURANT</span>
            <span>OWNER</span>
            <span>CUISINES</span>
            <span>STATUS</span>
            <span />
          </div>
          {restaurants.map((restaurant) => (
            <div key={restaurant.id}>
              <div className="table-row">
                <strong>
                  {restaurant.name} <span className="muted">★ {restaurant.rating.toFixed(1)}</span>
                </strong>
                <span>{restaurant.owner?.name ?? "—"}</span>
                <span>{restaurant.cuisines.join(", ")}</span>
                <span>
                  <span className={`status ${restaurant.isOpen ? "delivered" : "cancelled"}`}>{restaurant.isOpen ? "Open" : "Closed"}</span>
                </span>
                <span className="row-actions">
                  <button className="action" onClick={() => openRiderPanel(restaurant)}>
                    Riders ({restaurant.riderIds?.length ?? 0})
                  </button>
                  <button className={`action ${restaurant.isActive ? "" : "reject"}`} onClick={() => void toggleRestaurant(restaurant)}>
                    {restaurant.isActive ? "Disable" : "Approve"}
                  </button>
                </span>
              </div>
              {riderPanelFor === restaurant.id && (
                <div style={{ padding: "12px 20px", borderTop: "1px solid #edf1ed", background: "#fcfaf7" }}>
                  {riders.length === 0 && <p className="muted">No riders registered yet.</p>}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", marginBottom: 10 }}>
                    {riders
                      .filter((rider) => rider.riderApproval === "APPROVED")
                      .map((rider) => (
                        <label key={rider.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                          <input type="checkbox" checked={riderDraft.includes(rider.id)} onChange={() => toggleRiderDraft(rider.id)} />
                          {rider.name} <span className="muted">({rider.riderStatus})</span>
                        </label>
                      ))}
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="action accept" disabled={savingRiders} onClick={() => void saveRestaurantRiders(restaurant)}>
                      {savingRiders ? "Saving…" : "Save riders"}
                    </button>
                    <button className="action" onClick={() => setRiderPanelFor(null)}>Cancel</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {tab === "riders" && (
        <section className="table">
          <div className="table-header">
            <span>NAME</span>
            <span>PHONE</span>
            <span>VEHICLE</span>
            <span>STATUS</span>
            <span>APPROVAL</span>
            <span>TODAY</span>
            <span>TOTAL</span>
            <span>EARNINGS</span>
            <span>RESTAURANTS</span>
            <span>JOINED</span>
            <span />
          </div>
          {riders.length === 0 && <p className="muted">No riders registered yet.</p>}
          {riders.map((rider) => (
            <div className="table-row" key={rider.id}>
              <strong>
                {rider.name}
                {rider.vehicleNumber && <span className="muted"> · {rider.vehicleNumber}</span>}
              </strong>
              <span>{rider.phone ?? "—"}</span>
              <span>{rider.vehicleType ?? "—"}</span>
              <span>
                <span className={`status ${rider.riderStatus === "ONLINE" ? "delivered" : rider.riderStatus === "BUSY" ? "preparing" : rider.riderStatus === "SUSPENDED" ? "cancelled" : "new"}`}>
                  {rider.riderStatus}
                </span>
              </span>
              <span>
                <span className={`status ${rider.riderApproval === "APPROVED" ? "delivered" : rider.riderApproval === "REJECTED" ? "cancelled" : "preparing"}`}>
                  {rider.riderApproval === "APPROVED" ? "Approved" : rider.riderApproval === "REJECTED" ? "Rejected" : "Pending"}
                </span>
              </span>
              <span>{rider.todayDeliveries} / {inr(rider.todayEarnings)}</span>
              <span>{rider.totalDeliveries} / {inr(rider.totalEarnings)}</span>
              <span><strong>{inr(rider.totalEarnings)}</strong></span>
              <span>{rider.restaurantNames && rider.restaurantNames.length > 0 ? rider.restaurantNames.join(", ") : "Not enabled"}</span>
              <span className="muted">{timeAgo(rider.createdAt)}</span>
              <span className="row-actions">
                {rider.riderApproval === "PENDING" && (
                  <>
                    <button className="action accept" onClick={() => void approveRider(rider.id, rider.name, "APPROVED")}>Approve</button>
                    <button className="action reject" onClick={() => void approveRider(rider.id, rider.name, "REJECTED")}>Reject</button>
                  </>
                )}
                {rider.riderApproval === "APPROVED" && (
                  <button className="action reject" onClick={() => void approveRider(rider.id, rider.name, "REJECTED")}>Suspend</button>
                )}
                {rider.riderApproval === "REJECTED" && (
                  <button className="action accept" onClick={() => void approveRider(rider.id, rider.name, "APPROVED")}>Re-approve</button>
                )}
              </span>
            </div>
          ))}
        </section>
      )}

      {tab === "users" && (
        <section className="table">
          <div className="table-header">
            <span>NAME</span>
            <span>PHONE</span>
            <span>EMAIL</span>
            <span>ROLE</span>
            <span>JOINED</span>
          </div>
          {users.filter((u) => u.role !== "RIDER").map((user) => (
            <div className="table-row" key={user.id}>
              <strong>{user.name}</strong>
              <span>{user.phone ?? "—"}</span>
              <span>{user.email ?? "—"}</span>
              <span className={`status ${user.role === "RESTAURANT" ? "preparing" : "new"}`}>{user.role}</span>
              <span className="muted">{timeAgo(user.createdAt)}</span>
            </div>
          ))}
        </section>
      )}

      {tab === "service" && (
        <section className="service-area-form">
          <div className="service-area-intro">
            <h3>Delivery area</h3>
            <p>Orders outside this area are rejected.</p>
          </div>
          <div className="form-grid">
            <label>
              Center latitude
              <input type="number" step="any" value={serviceArea.lat} onChange={(event) => setServiceArea({ ...serviceArea, lat: Number(event.target.value) })} />
            </label>
            <label>
              Center longitude
              <input type="number" step="any" value={serviceArea.lng} onChange={(event) => setServiceArea({ ...serviceArea, lng: Number(event.target.value) })} />
            </label>
            <label>
              Radius (km)
              <input type="number" min={1} max={50} value={serviceArea.radiusKm} onChange={(event) => setServiceArea({ ...serviceArea, radiusKm: Number(event.target.value) })} />
            </label>
            <label>
              Pincode
              <input value={serviceArea.pincode} onChange={(event) => setServiceArea({ ...serviceArea, pincode: event.target.value })} placeholder="182122" />
            </label>
            <label className="wide">
              Address label
              <input value={serviceArea.address} onChange={(event) => setServiceArea({ ...serviceArea, address: event.target.value })} placeholder="Ramnagar Eats Central Hub, Ramnagar, Jammu" />
            </label>
          </div>
          <button className="action accept" disabled={savingArea} onClick={() => void saveServiceArea()}>
            {savingArea ? "Saving…" : "Save delivery area"}
          </button>
        </section>
      )}

      {tab === "orders" && (
        <section className="table">
          <div className="table-header">
            <span>ORDER</span>
            <span>CUSTOMER</span>
            <span>RESTAURANT</span>
            <span>TOTAL</span>
            <span>STATUS</span>
          </div>
          {orders.map((order) => (
            <div className="table-row" key={order.id}>
              <strong>
                {order.orderNumber}
                {order.riderName && <span className="muted"> · 🛵 {order.riderName}</span>}
              </strong>
              <span>{order.customerName}</span>
              <span>{order.restaurantName}</span>
              <span>{inr(order.total)}</span>
              <span className="row-actions">
                <span className={`status ${statusTone(order.status as any)}`}>{STATUS_LABELS[order.status as keyof typeof STATUS_LABELS]}</span>
                <select
                  aria-label={`Change status for ${order.orderNumber}`}
                  value={order.status}
                  onChange={(e) => void changeOrderStatus(order.id, e.target.value)}
                >
                  {ORDER_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
                <button className="action reject" onClick={() => void deleteOrder(order)}>Delete</button>
              </span>
            </div>
          ))}
        </section>
      )}

      {tab === "menu" && (
        <section className="service-area-form">
          <div className="service-area-intro">
            <h3>Menu approval</h3>
            <p>New menu items stay hidden until approved.</p>
          </div>
          <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
            <select value={menuStatusFilter} onChange={(e) => setMenuStatusFilter(e.target.value as any)}>
              <option value="PENDING">Pending approval</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="ALL">All</option>
            </select>
            <button className="action" onClick={() => void loadMenu()}>Refresh</button>
          </div>

          <h4>Categories</h4>
          <div className="table" style={{ marginBottom: 24 }}>
            <div className="table-header">
              <span>RESTAURANT</span>
              <span>CATEGORY</span>
              <span>STATUS</span>
              <span />
            </div>
            {menuCategories.map((category) => (
              <div className="table-row" key={category.id}>
                <span>{category.restaurantName}</span>
                <strong>{category.name}</strong>
                <span className={`status ${category.approvalStatus === "APPROVED" ? "delivered" : category.approvalStatus === "REJECTED" ? "cancelled" : "preparing"}`}>
                  {category.approvalStatus}
                </span>
                <span className="row-actions">
                  <button className="action accept" onClick={() => void updateMenuCategory(category.id, { approvalStatus: "APPROVED" })}>Approve</button>
                  <button className="action reject" onClick={() => void updateMenuCategory(category.id, { approvalStatus: "REJECTED" })}>Reject</button>
                  <button className="action reject" onClick={() => void deleteMenuCategory(category)}>Delete</button>
                </span>
              </div>
            ))}
            {menuCategories.length === 0 && <p className="muted">No categories for this filter.</p>}
          </div>

          <h4>Items</h4>
          <div className="table">
            <div className="table-header">
              <span>RESTAURANT</span>
              <span>ITEM</span>
              <span>PRICE</span>
              <span>STATUS</span>
              <span />
            </div>
            {menuItems.map((item) => (
              <div className="table-row" key={item.id}>
                <span>{item.restaurantName}</span>
                <strong>{item.name}{!item.isVeg && <span className="muted"> · non-veg</span>}</strong>
                <span>{inr(item.price)}</span>
                <span className={`status ${item.approvalStatus === "APPROVED" ? "delivered" : item.approvalStatus === "REJECTED" ? "cancelled" : "preparing"}`}>
                  {item.approvalStatus}
                </span>
                <span className="row-actions">
                  <button className="action accept" onClick={() => void updateMenuItem(item.id, { approvalStatus: "APPROVED" })}>Approve</button>
                  <button className="action reject" onClick={() => void updateMenuItem(item.id, { approvalStatus: "REJECTED" })}>Reject</button>
                  <button className="action" onClick={() => setEditingMenuItem({ ...item, priceText: String(item.price), prepTimeText: String(item.prepTime) })}>Edit</button>
                  <button className="action reject" onClick={() => void deleteMenuItem(item)}>Delete</button>
                </span>
              </div>
            ))}
            {menuItems.length === 0 && <p className="muted">No items for this filter.</p>}
          </div>

          {editingMenuItem && (
            <div className="overlay">
              <section className="sheet">
                <button className="close" onClick={() => setEditingMenuItem(null)} aria-label="Close">×</button>
                <p className="eyebrow">EDIT MENU ITEM</p>
                <h2>{editingMenuItem.name}</h2>
                <div className="form-grid">
                  <label>
                    Item name
                    <input value={editingMenuItem.name} onChange={(e) => setEditingMenuItem({ ...editingMenuItem, name: e.target.value })} />
                  </label>
                  <label>
                    Price (₹)
                    <input type="number" min={0} value={editingMenuItem.priceText} onChange={(e) => setEditingMenuItem({ ...editingMenuItem, priceText: e.target.value })} />
                  </label>
                  <label>
                    Prep time (min)
                    <input type="number" min={1} max={120} value={editingMenuItem.prepTimeText} onChange={(e) => setEditingMenuItem({ ...editingMenuItem, prepTimeText: e.target.value })} />
                  </label>
                  <label>
                    Approval
                    <select value={editingMenuItem.approvalStatus} onChange={(e) => setEditingMenuItem({ ...editingMenuItem, approvalStatus: e.target.value })}>
                      <option value="PENDING">Pending</option>
                      <option value="APPROVED">Approved</option>
                      <option value="REJECTED">Rejected</option>
                    </select>
                  </label>
                  <label className="wide">
                    Description
                    <textarea value={editingMenuItem.description} onChange={(e) => setEditingMenuItem({ ...editingMenuItem, description: e.target.value })} />
                  </label>
                  <label className="check-row">
                    <input type="checkbox" checked={editingMenuItem.isVeg} onChange={(e) => setEditingMenuItem({ ...editingMenuItem, isVeg: e.target.checked })} /> Veg
                  </label>
                  <label className="check-row">
                    <input type="checkbox" checked={editingMenuItem.isAvailable} onChange={(e) => setEditingMenuItem({ ...editingMenuItem, isAvailable: e.target.checked })} /> Available
                  </label>
                  <label className="check-row">
                    <input type="checkbox" checked={editingMenuItem.isPopular} onChange={(e) => setEditingMenuItem({ ...editingMenuItem, isPopular: e.target.checked })} /> Bestseller
                  </label>
                  <label className="check-row">
                    <input type="checkbox" checked={editingMenuItem.isRecommended} onChange={(e) => setEditingMenuItem({ ...editingMenuItem, isRecommended: e.target.checked })} /> Recommended
                  </label>
                </div>
                <button className="submit" disabled={savingMenuItem || !editingMenuItem.name.trim()} onClick={() => void saveMenuItemEdit()}>
                  {savingMenuItem ? "Saving…" : "Save changes"}
                </button>
              </section>
            </div>
          )}
        </section>
      )}

      {tab === "coupons" && (
        <section className="service-area-form">
          <div className="service-area-intro">
            <h3>Coupons</h3>
            <p>Active coupons apply at checkout.</p>
          </div>
          <div className="form-grid">
            <label>
              Code
              <input value={couponForm.code} onChange={(event) => setCouponForm({ ...couponForm, code: event.target.value.toUpperCase() })} placeholder="SAVE20" />
            </label>
            <label>
              Description
              <input value={couponForm.description} onChange={(event) => setCouponForm({ ...couponForm, description: event.target.value })} placeholder="20% off up to ₹100" />
            </label>
            <label>
              Discount type
              <select value={couponForm.discountType} onChange={(event) => setCouponForm({ ...couponForm, discountType: event.target.value as "PERCENT" | "FLAT" })}>
                <option value="PERCENT">Percentage (%)</option>
                <option value="FLAT">Flat amount</option>
              </select>
            </label>
            <label>
              Discount value
              <input type="number" min={1} value={couponForm.discountValue} onChange={(event) => setCouponForm({ ...couponForm, discountValue: event.target.value })} placeholder="20" />
            </label>
            <label>
              Max discount (optional)
              <input type="number" min={0} value={couponForm.maxDiscount} onChange={(event) => setCouponForm({ ...couponForm, maxDiscount: event.target.value })} placeholder="100" />
            </label>
            <label>
              Minimum order
              <input type="number" min={0} value={couponForm.minOrderValue} onChange={(event) => setCouponForm({ ...couponForm, minOrderValue: event.target.value })} placeholder="0" />
            </label>
            <label>
              Usage limit (0 = unlimited)
              <input type="number" min={0} value={couponForm.usageLimit} onChange={(event) => setCouponForm({ ...couponForm, usageLimit: event.target.value })} placeholder="0" />
            </label>
            <label className="wide checkbox-label">
              <input type="checkbox" checked={couponForm.isActive} onChange={(event) => setCouponForm({ ...couponForm, isActive: event.target.checked })} />
              Active immediately
            </label>
          </div>
          <button className="action accept" disabled={savingCoupon || !couponForm.code.trim() || !couponForm.discountValue} onClick={() => void createCoupon()}>
            {savingCoupon ? "Creating…" : "Create coupon"}
          </button>
          <div className="table" style={{ marginTop: 28 }}>
            <div className="table-header">
              <span>CODE</span>
              <span>DISCOUNT</span>
              <span>MIN ORDER</span>
              <span>USAGE</span>
              <span>STATUS</span>
              <span />
            </div>
            {coupons.map((coupon) => (
              <div className="table-row" key={coupon.id}>
                <strong>{coupon.code}</strong>
                <span>
                  {coupon.discountType === "PERCENT" ? `${coupon.discountValue}%` : inr(coupon.discountValue)}
                  {coupon.maxDiscount ? ` (max ${inr(coupon.maxDiscount)})` : ""}
                </span>
                <span>{coupon.minOrderValue > 0 ? inr(coupon.minOrderValue) : "—"}</span>
                <span>{coupon.usageLimit > 0 ? `${coupon.usedCount}/${coupon.usageLimit}` : `${coupon.usedCount} used`}</span>
                <span className={`status ${coupon.isActive ? "delivered" : "cancelled"}`}>{coupon.isActive ? "Active" : "Paused"}</span>
                <span className="row-actions">
                  <button className="action" onClick={() => void toggleCoupon(coupon)}>
                    {coupon.isActive ? "Pause" : "Activate"}
                  </button>
                  <button className="action reject" onClick={() => void deleteCoupon(coupon)}>
                    Delete
                  </button>
                </span>
              </div>
            ))}
            {coupons.length === 0 && <p className="muted">No coupons yet — create one above.</p>}
          </div>
        </section>
      )}

      {tab === "banners" && (
        <section className="service-area-form">
          <div className="service-area-intro">
            <h3>Create platform banner</h3>
          </div>
          <div className="form-grid">
            <label className="wide">
              Image
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setNewBannerFile(e.target.files?.[0] ?? null)} />
            </label>
            <label>
              Title
              <input value={newBanner.title} onChange={(e) => setNewBanner({ ...newBanner, title: e.target.value })} maxLength={60} />
            </label>
            <label>
              Description
              <input value={newBanner.description} onChange={(e) => setNewBanner({ ...newBanner, description: e.target.value })} maxLength={140} />
            </label>
            <label>
              Deep link
              <input value={newBanner.deepLinkUrl} onChange={(e) => setNewBanner({ ...newBanner, deepLinkUrl: e.target.value })} />
            </label>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="action accept" disabled={savingBanner} onClick={() => void createBanner(false)}>
              {savingBanner ? "Saving…" : "Create banner"}
            </button>
            <button className="action" disabled={savingBanner} onClick={() => void createBanner(true)}>
              {savingBanner ? "Saving…" : "Save & push"}
            </button>
          </div>

          <div className="service-area-intro" style={{ marginTop: 24 }}>
            <h3>Promotions</h3>
          </div>
          <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
            <input placeholder="Search title" value={bannerSearch} onChange={(e) => setBannerSearch(e.target.value)} />
            <select value={bannerStatusFilter} onChange={(e) => setBannerStatusFilter(e.target.value as any)}>
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
            <button className="action" onClick={() => void loadBanners()}>Refresh</button>
          </div>
          <div className="table" style={{ marginBottom: 24 }}>
            <div className="table-header">
              <span>THUMB</span>
              <span>RESTAURANT</span>
              <span>TITLE</span>
              <span>SENT</span>
              <span>STATUS</span>
              <span />
            </div>
            {adminBanners.map((b) => (
              <div className="table-row" key={b.id}>
                <span>{b.imageUrl ? <img src={b.imageUrl} alt={b.title} loading="lazy" decoding="async" style={{ width: 48, height: 28, objectFit: "cover", borderRadius: 4 }} /> : "—"}</span>
                <span>{b.restaurantName ?? (b.createdByRole === "ADMIN" ? "Platform" : "—")}</span>
                <strong>{b.title}</strong>
                <span>{b.totalPushes}</span>
                <span className={`status ${b.isActive ? "delivered" : "cancelled"}`}>{b.isActive ? "Active" : "Disabled"}</span>
                <span className="row-actions">
                  <button className="action accept" onClick={async () => {
                    try {
                      await api.post(`/admin/notifications/${b.id}/push`);
                      push("Notification sent", { tone: "success" });
                      await loadBanners();
                    } catch (caught) { setNotice(caught instanceof Error ? caught.message : "Could not push"); }
                  }}>Send</button>
                  <button className="action" onClick={async () => {
                    try {
                      await api.patch(`/admin/notifications/${b.id}/status`, { isActive: !b.isActive });
                      await loadBanners();
                    } catch (caught) { setNotice(caught instanceof Error ? caught.message : "Could not update"); }
                  }}>{b.isActive ? "Disable" : "Enable"}</button>
                </span>
              </div>
            ))}
            {adminBanners.length === 0 && <p className="muted">No banners found.</p>}
          </div>

          <h4>Send history</h4>
          <div className="table">
            <div className="table-header">
              <span>TITLE</span>
              <span>RESTAURANT</span>
              <span>SENT BY</span>
              <span>COUNT</span>
              <span>STATUS</span>
              <span>WHEN</span>
            </div>
            {bannerLogs.map((l: any) => (
              <div className="table-row" key={l.id}>
                <strong>{l.bannerTitle}</strong>
                <span>{l.restaurantName ?? "—"}</span>
                <span>{l.pushedByRole === "ADMIN" ? "Admin" : "Restaurant"}</span>
                <span>{l.recipientCount}</span>
                <span className={`status ${l.status === "SENT" ? "delivered" : l.status === "FAILED" ? "cancelled" : "preparing"}`}>{l.status}</span>
                <span className="muted">{timeAgo(l.createdAt)}</span>
              </div>
            ))}
            {bannerLogs.length === 0 && <p className="muted">No notifications sent yet.</p>}
          </div>
        </section>
      )}
      {tab === "help" && (
        <section className="service-area-form">
          <div className="service-area-intro">
            <h3>Customer help queries</h3>
          </div>
          {helpTickets.length === 0 && <p className="muted">No help queries yet.</p>}
          {helpTickets.map((ticket) => (
            <article key={ticket.id} style={{ borderBottom: "1px solid var(--line, #eee)", paddingBottom: 16, marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <strong>{ticket.subject}</strong>
                  <p className="muted" style={{ margin: "4px 0" }}>
                    {ticket.customerName} · {ticket.restaurantName}
                    {ticket.orderNumber ? ` · ${ticket.orderNumber}` : ""} · {timeAgo(ticket.createdAt)}
                  </p>
                </div>
                <span className={`status ${ticket.status === "RESOLVED" ? "delivered" : "preparing"}`}>
                  {ticket.status === "RESOLVED" ? "Resolved" : "Open"}
                </span>
              </div>
              <p>{ticket.message}</p>
              {ticket.replies.length > 0 && (
                <div style={{ margin: "8px 0" }}>
                  {ticket.replies.map((reply) => (
                    <p key={reply.id} style={{ margin: "4px 0" }}>
                      <strong>{reply.authorRole === "CUSTOMER" ? ticket.customerName : reply.authorRole === "RESTAURANT" ? ticket.restaurantName : "Admin"}</strong>: {reply.message}
                      <span className="muted"> · {timeAgo(reply.createdAt)}</span>
                    </p>
                  ))}
                </div>
              )}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                <input
                  style={{ flex: 1, minWidth: 200 }}
                  placeholder="Write a reply"
                  value={helpReplyText[ticket.id] ?? ""}
                  onChange={(e) => setHelpReplyText((prev) => ({ ...prev, [ticket.id]: e.target.value }))}
                />
                <button className="action accept" onClick={() => void replyHelpTicket(ticket.id)}>Reply</button>
                <button className="action" onClick={() => void setHelpTicketStatus(ticket.id, ticket.status === "OPEN" ? "RESOLVED" : "OPEN")}>
                  {ticket.status === "OPEN" ? "Mark resolved" : "Reopen"}
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
      {tab === "activity" && (
        <section className="service-area-form">
          <div className="service-area-intro">
            <h3>Admin activity</h3>
          </div>
          <div className="table">
            <div className="table-header">
              <span>WHEN</span>
              <span>ADMIN</span>
              <span>ACTION</span>
              <span>DETAILS</span>
            </div>
            {logs.map((log) => (
              <div className="table-row" key={log.id}>
                <span className="muted">{new Date(log.createdAt).toLocaleString()}</span>
                <strong>{log.adminName}</strong>
                <span>{log.action}</span>
                <span>{log.detail}</span>
              </div>
            ))}
            {logs.length === 0 && <p className="muted">No admin activity for this date range.</p>}
          </div>
        </section>
      )}
        </div>
      </div>
    </>
  );
}

function activeOrdersCount(metrics: Metrics | null): number {
  return metrics?.activeOrders ?? 0;
}
