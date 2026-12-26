import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { inr, timeAgo } from "../lib/format";
import { STATUS_LABELS, statusTone } from "../lib/order";
import { useToast } from "../context/ToastContext";

interface Metrics {
  totalOrders: number;
  todayOrders: number;
  activeOrders: number;
  restaurants: number;
  customers: number;
  revenue: number;
}
interface AdminRestaurant {
  id: string;
  name: string;
  cuisines: string[];
  isOpen: boolean;
  isActive: boolean;
  rating: number;
  owner: { name: string; phone: string } | null;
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
  createdAt: string;
}
interface NotificationAuditRow {
  id: string;
  sentBy: { id: string; name: string; email: string };
  type: string;
  title: string;
  body: string;
  url: string;
  test: boolean;
  targeted: number;
  sent: number;
  failed: number;
  removed: number;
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
interface NotificationForm {
  type: "ANNOUNCEMENT" | "PROMOTION";
  title: string;
  body: string;
  url: string;
}

const EMPTY_AREA: ServiceArea = { lat: 32.80674, lng: 75.314854, address: "", pincode: "", radiusKm: 15 };
const EMPTY_NOTIFICATION: NotificationForm = { type: "ANNOUNCEMENT", title: "", body: "", url: "" };

type Tab = "metrics" | "restaurants" | "riders" | "users" | "orders" | "service" | "coupons" | "notifications" | "banners" | "help";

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
  const [tab, setTab] = useState<Tab>("metrics");
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [restaurants, setRestaurants] = useState<AdminRestaurant[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [serviceArea, setServiceArea] = useState<ServiceArea>(EMPTY_AREA);
  const [riders, setRiders] = useState<AdminRider[]>([]);
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [couponForm, setCouponForm] = useState<CouponForm>(EMPTY_COUPON);
  const [notificationForm, setNotificationForm] = useState<NotificationForm>(EMPTY_NOTIFICATION);
  const [notificationAudits, setNotificationAudits] = useState<NotificationAuditRow[]>([]);
  const [adminBanners, setAdminBanners] = useState<AdminBanner[]>([]);
  const [bannerSearch, setBannerSearch] = useState("");
  const [bannerStatusFilter, setBannerStatusFilter] = useState<"all" | "active" | "disabled">("all");
  const [bannerLogs, setBannerLogs] = useState<any[]>([]);
  const [newBanner, setNewBanner] = useState({ title: "", description: "", deepLinkUrl: "" });
  const [newBannerFile, setNewBannerFile] = useState<File | null>(null);
  const [savingBanner, setSavingBanner] = useState(false);
  const [pushReady, setPushReady] = useState(false);
  const [sendingNotification, setSendingNotification] = useState<"" | "test" | "broadcast">("");
  const [notificationResult, setNotificationResult] = useState("");
  const [notice, setNotice] = useState("");
  const { push } = useToast();
  const [savingArea, setSavingArea] = useState(false);
  const [savingCoupon, setSavingCoupon] = useState(false);
  const [helpTickets, setHelpTickets] = useState<AdminHelpTicket[]>([]);
  const [helpReplyText, setHelpReplyText] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const [metricsData, restaurantData, riderData, userData, orderData, areaData, couponData, auditData, pushData] = await Promise.all([
        api.get<{ metrics: Metrics }>("/admin/metrics"),
        api.get<{ restaurants: AdminRestaurant[] }>("/admin/restaurants"),
        api.get<{ riders: AdminRider[] }>("/admin/riders"),
        api.get<{ users: AdminUser[] }>("/admin/users"),
        api.get<{ orders: AdminOrder[] }>("/admin/orders"),
        api.get<{ serviceArea: ServiceArea }>("/admin/service-area"),
        api.get<{ coupons: AdminCoupon[] }>("/admin/coupons"),
        api.get<{ audits: NotificationAuditRow[] }>("/admin/notifications/audit"),
        api.get<{ enabled: boolean }>("/push/config"),
      ]);
      setMetrics(metricsData.metrics);
      setRestaurants(restaurantData.restaurants);
      setRiders(riderData.riders);
      setUsers(userData.users);
      setOrders(orderData.orders);
      setServiceArea(areaData.serviceArea);
      setCoupons(couponData.coupons);
      setNotificationAudits(auditData.audits);
      setPushReady(Boolean(pushData.enabled));
      setNotice("");
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not load admin data");
    }
  }, []);

  const loadHelp = useCallback(async () => {
    try {
      const data = await api.get<{ tickets: AdminHelpTicket[] }>("/admin/help-tickets");
      setHelpTickets(data.tickets);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not load help tickets");
    }
  }, []);

  const loadBanners = useCallback(async () => {
    try {
      const [bData, lData] = await Promise.all([
        api.get<{ banners: AdminBanner[] }>(`/admin/notifications?status=${bannerStatusFilter}&search=${encodeURIComponent(bannerSearch)}`),
        api.get<{ logs: any[] }>("/admin/notifications/logs"),
      ]);
      setAdminBanners(bData.banners);
      setBannerLogs(lData.logs);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not load banners");
    }
  }, [bannerStatusFilter, bannerSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (tab === "banners") void loadBanners();
    if (tab === "help") void loadHelp();
  }, [tab, loadBanners, loadHelp]);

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

  async function approveRider(riderId: string, riderName: string, approval: "APPROVED" | "REJECTED") {
    try {
      await api.patch(`/admin/riders/${riderId}`, { riderApproval: approval });
      push(`Rider ${riderName} ${approval.toLowerCase()}`, { tone: approval === "APPROVED" ? "success" : "danger" });
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not update rider");
    }
  }

  async function sendNotification(test: boolean) {
    const title = notificationForm.title.trim();
    const body = notificationForm.body.trim();
    if (title.length < 2 || !body) {
      setNotice("Add a title and message before sending.");
      return;
    }
    if (!test) {
      const audience = notificationForm.type === "PROMOTION" ? "customers who turned on offers" : "all customers";
      if (!window.confirm(`Send "${title}" to ${audience}?\n\nThis sends immediately and cannot be undone.`)) return;
    }
    setNotice("");
    setNotificationResult("");
    setSendingNotification(test ? "test" : "broadcast");
    try {
      const data = await api.post<{
        message: string;
        result: { targeted: number; sent: number; failed: number; removed: number; recipients?: number };
      }>("/admin/notifications/send", {
        type: notificationForm.type,
        title,
        body,
        url: notificationForm.url.trim() || undefined,
        test,
      });
      const result = data.result;
      const customers = typeof result.recipients === "number" ? `, ${result.recipients} customers` : "";
      setNotificationResult(`${data.message}: ${result.sent} sent, ${result.failed} failed, ${result.targeted} devices targeted${customers}.`);
      push(data.message, { tone: "success" });
      setNotificationForm(EMPTY_NOTIFICATION);
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not send the notification");
    } finally {
      setSendingNotification("");
    }
  }

  return (
    <>
      <header>
        <div>
          <p className="eyebrow">PLATFORM ADMIN</p>
          <h1>Admin</h1>
        </div>
      </header>
      {notice && <p className="notice">{notice}</p>}
      <div className="admin-tabs">
        {(["metrics", "restaurants", "riders", "users", "orders", "service", "coupons", "notifications", "banners", "help"] as Tab[]).map((name) => (
          <button key={name} className={tab === name ? "active" : ""} onClick={() => setTab(name)}>
            {name === "service" ? "Service area" : name === "notifications" ? "Notifications" : name === "banners" ? "Push banners" : name === "help" ? "Help" : name[0].toUpperCase() + name.slice(1)}
          </button>
        ))}
      </div>

      {tab === "metrics" && metrics && (
        <section className="stats">
          {[
            ["Total orders", String(metrics.totalOrders), "All time"],
            ["Today's orders", String(metrics.todayOrders), "Since midnight"],
            ["Active orders", String(metrics.activeOrders), "In progress"],
            ["Restaurants", String(metrics.restaurants), "Online"],
            ["Customers", String(metrics.customers), "Registered"],
            ["Revenue", inr(metrics.revenue), "Delivered orders"],
          ].map(([label, value, note]) => (
            <article key={label}>
              <p>{label}</p>
              <strong>{value}</strong>
              <small>{note}</small>
            </article>
          ))}
        </section>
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
            <div className="table-row" key={restaurant.id}>
              <strong>
                {restaurant.name} <span className="muted">★ {restaurant.rating.toFixed(1)}</span>
              </strong>
              <span>{restaurant.owner?.name ?? "—"}</span>
              <span>{restaurant.cuisines.join(", ")}</span>
              <span>
                <span className={`status ${restaurant.isOpen ? "delivered" : "cancelled"}`}>{restaurant.isOpen ? "Open" : "Closed"}</span>
              </span>
              <button className={`action ${restaurant.isActive ? "" : "reject"}`} onClick={() => void toggleRestaurant(restaurant)}>
                {restaurant.isActive ? "Disable" : "Approve"}
              </button>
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
            <p>This is the center for your delivery area. Orders outside this area are not accepted.</p>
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
              <strong>{order.orderNumber}</strong>
              <span>{order.customerName}</span>
              <span>{order.restaurantName}</span>
              <span>{inr(order.total)}</span>
              <span className={`status ${statusTone(order.status as any)}`}>{STATUS_LABELS[order.status as keyof typeof STATUS_LABELS]}</span>
            </div>
          ))}
        </section>
      )}

      {tab === "coupons" && (
        <section className="service-area-form">
          <div className="service-area-intro">
            <h3>Coupons</h3>
            <p>Create and manage discount codes. Active coupons are applied automatically at checkout (usage, limits and restaurant targeting are enforced by the backend).</p>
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

      {tab === "notifications" && (
        <section className="service-area-form notification-admin">
          <div className="service-area-intro">
            <h3>Notifications</h3>
            <p>
              Send one announcement or promotion. Test with your own device first. Broadcasts to customers respect their
              offers setting, and every send is listed below.
            </p>
          </div>

          {!pushReady && (
            <p className="notice notice--error" role="status">
              Push notifications are not configured on the server right now. You can prepare a message, but sending is
              disabled until Firebase Admin credentials are set.
            </p>
          )}

          <div className="form-grid">
            <label>
              Type
              <select
                value={notificationForm.type}
                onChange={(event) =>
                  setNotificationForm({ ...notificationForm, type: event.target.value as NotificationForm["type"] })
                }
              >
                <option value="ANNOUNCEMENT">Announcement</option>
                <option value="PROMOTION">Promotion (opted-in customers only)</option>
              </select>
            </label>
            <label>
              Destination (optional)
              <input
                value={notificationForm.url}
                onChange={(event) => setNotificationForm({ ...notificationForm, url: event.target.value })}
                placeholder="/restaurants or /orders/<id>"
                maxLength={200}
              />
            </label>
            <label className="wide">
              Title ({notificationForm.title.length}/80)
              <input
                value={notificationForm.title}
                onChange={(event) => setNotificationForm({ ...notificationForm, title: event.target.value })}
                placeholder="Tonight's special"
                maxLength={80}
              />
            </label>
            <label className="wide">
              Message ({notificationForm.body.length}/200)
              <textarea
                value={notificationForm.body}
                onChange={(event) => setNotificationForm({ ...notificationForm, body: event.target.value })}
                placeholder="Order now from local kitchens in Ramnagar."
                maxLength={200}
              />
            </label>
          </div>

          <div className="notification-preview" aria-label="Notification preview">
            <small>PREVIEW</small>
            <strong>{notificationForm.title.trim() || "Ramnagar Eats"}</strong>
            <p>{notificationForm.body.trim() || "Your message will appear here."}</p>
            <span>Opens: {notificationForm.url.trim() || (notificationForm.type === "PROMOTION" ? "/restaurants" : "/")}</span>
          </div>

          <div className="notification-actions">
            <button
              className="action"
              disabled={!pushReady || sendingNotification !== "" || notificationForm.title.trim().length < 2 || !notificationForm.body.trim()}
              onClick={() => void sendNotification(true)}
            >
              {sendingNotification === "test" ? "Sending test…" : "Send test to my devices"}
            </button>
            <button
              className="action accept"
              disabled={!pushReady || sendingNotification !== "" || notificationForm.title.trim().length < 2 || !notificationForm.body.trim()}
              onClick={() => void sendNotification(false)}
            >
              {sendingNotification === "broadcast" ? "Sending…" : "Send to customers"}
            </button>
          </div>
          {notificationResult && <p className="notice notice--success" role="status">{notificationResult}</p>}

          <div className="notification-audit">
            <h4>Recent sends</h4>
            {notificationAudits.length === 0 && <p className="muted">No notifications have been sent yet.</p>}
            {notificationAudits.map((audit) => (
              <article key={audit.id} className="notification-audit-row">
                <div>
                  <strong>{audit.title}</strong>
                  <p>{audit.body}</p>
                  <small>
                    {audit.type} · {audit.test ? "Test" : "Broadcast"} · sent by {audit.sentBy.name}
                    {audit.sentBy.email ? ` (${audit.sentBy.email})` : ""} · {timeAgo(audit.createdAt)}
                  </small>
                </div>
                <span>
                  {audit.sent} sent / {audit.failed} failed / {audit.targeted} devices
                </span>
              </article>
            ))}
          </div>
        </section>
      )}

      {tab === "banners" && (
        <section className="service-area-form">
          <div className="service-area-intro">
            <h3>Create platform banner</h3>
            <p>Upload a banner image and save it as a platform-wide promotional banner.</p>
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
            <h3>Push banners</h3>
            <p>All promotional banners created by restaurants and admins. Push any saved banner to all users, or disable inappropriate ones.</p>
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
              <span>PUSHES</span>
              <span>STATUS</span>
              <span />
            </div>
            {adminBanners.map((b) => (
              <div className="table-row" key={b.id}>
                <span>{b.imageUrl ? <img src={b.imageUrl} alt={b.title} style={{ width: 48, height: 28, objectFit: "cover", borderRadius: 4 }} /> : "—"}</span>
                <span>{b.restaurantName ?? (b.createdByRole === "ADMIN" ? "Platform" : "—")}</span>
                <strong>{b.title}</strong>
                <span>{b.totalPushes}</span>
                <span className={`status ${b.isActive ? "delivered" : "cancelled"}`}>{b.isActive ? "Active" : "Disabled"}</span>
                <span className="row-actions">
                  <button className="action accept" onClick={async () => {
                    try {
                      await api.post(`/admin/notifications/${b.id}/push`);
                      push("Push queued", { tone: "success" });
                      await loadBanners();
                    } catch (caught) { setNotice(caught instanceof Error ? caught.message : "Could not push"); }
                  }}>Push</button>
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

          <h4>Push history</h4>
          <div className="table">
            <div className="table-header">
              <span>BANNER</span>
              <span>RESTAURANT</span>
              <span>BY</span>
              <span>COUNT</span>
              <span>STATUS</span>
              <span>WHEN</span>
            </div>
            {bannerLogs.map((l: any) => (
              <div className="table-row" key={l.id}>
                <strong>{l.bannerTitle}</strong>
                <span>{l.restaurantName ?? "—"}</span>
                <span>{l.pushedByRole}</span>
                <span>{l.recipientCount}</span>
                <span className={`status ${l.status === "SENT" ? "delivered" : l.status === "FAILED" ? "cancelled" : "preparing"}`}>{l.status}</span>
                <span className="muted">{timeAgo(l.createdAt)}</span>
              </div>
            ))}
            {bannerLogs.length === 0 && <p className="muted">No push logs yet.</p>}
          </div>
        </section>
      )}
      {tab === "help" && (
        <section className="service-area-form">
          <div className="service-area-intro">
            <h3>Customer help queries</h3>
            <p>Questions sent by customers about their orders. Reply here to answer the customer and restaurant.</p>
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
    </>
  );
}
