import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { inr, timeAgo } from "../lib/format";
import { nextAction, restaurantNext, STATUS_LABELS, statusTone } from "../lib/order";
import { getSocket } from "../lib/socket";
import { useToast } from "../context/ToastContext";
import { stopAlarm } from "../utils/orderAlerts";
import type { Order, OrderStatus } from "../lib/types";

interface RestaurantRider {
  id: string;
  name: string;
  phone: string;
  riderStatus: string;
}

type Filter = "ALL" | "NEW" | "ACTIVE" | "READY" | "DONE";

export function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [riders, setRiders] = useState<RestaurantRider[]>([]);
  const [ridersLoaded, setRidersLoaded] = useState(false);
  const [riderChoice, setRiderChoice] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const { push } = useToast();

  const load = useCallback(async () => {
    try {
      const data = await api.get<{ orders: Order[] }>("/restaurant/orders");
      setOrders(data.orders);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not load orders");
    }
  }, []);

  const loadRiders = useCallback(async () => {
    try {
      const data = await api.get<{ riders: RestaurantRider[] }>("/restaurant/riders");
      setRiders(data.riders);
    } catch {
      /* riders may be unavailable until the profile is complete */
    } finally {
      setRidersLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
    void loadRiders();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 15_000);
    const handleNew = () => void load();
    const handleUpdated = () => {
      void load();
      void loadRiders();
    };
    getSocket().on("order:new", handleNew);
    getSocket().on("order:updated", handleUpdated);
    return () => {
      clearInterval(timer);
      getSocket().off("order:new", handleNew);
      getSocket().off("order:updated", handleUpdated);
    };
  }, [load, loadRiders]);

  const selfDelivery = ridersLoaded && riders.length === 0;

  async function advance(order: Order, next: OrderStatus) {
    setBusyId(order.id);
    setNotice("");
    try {
      await api.patch(`/restaurant/orders/${order.id}/status`, { status: next });
      if (order.status === "PLACED" && (next === "CONFIRMED" || next === "CANCELLED")) stopAlarm(order.id);
      if (next === "DELIVERED") push(`Order ${order.orderNumber} delivered`, { tone: "success" });
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not update the order");
    } finally {
      setBusyId("");
    }
  }

  async function assignRider(order: Order) {
    const riderId = riderChoice[order.id] || riders[0]?.id;
    if (!riderId) {
      setNotice("No rider is enabled. You can deliver this order yourself.");
      return;
    }
    setBusyId(order.id);
    setNotice("");
    try {
      await api.post(`/restaurant/orders/${order.id}/assign-rider`, { riderId });
      push("Rider assigned", { tone: "success" });
      await load();
      await loadRiders();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not assign the rider");
    } finally {
      setBusyId("");
    }
  }

  const sorted = useMemo(() => {
    const rank = (status: OrderStatus) => {
      const map: Record<string, number> = { PLACED: 0, CONFIRMED: 1, PREPARING: 2, READY: 3, RIDER_ASSIGNED: 4, RIDER_ACCEPTED: 5, PICKED_UP: 6, OUT_FOR_DELIVERY: 7, DELIVERED: 8, CANCELLED: 9, DELIVERY_FAILED: 9 };
      return map[status] ?? 5;
    };
    const visible = orders.filter((order) => {
      if (filter === "ALL") return true;
      if (filter === "NEW") return order.status === "PLACED";
      if (filter === "READY") return order.status === "READY";
      if (filter === "DONE") return ["DELIVERED", "CANCELLED", "DELIVERY_FAILED"].includes(order.status);
      return !["PLACED", "DELIVERED", "CANCELLED", "DELIVERY_FAILED"].includes(order.status);
    });
    return [...visible].sort((a, b) => rank(a.status) - rank(b.status) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [orders, filter]);

  const counts = useMemo(
    () => ({
      all: orders.length,
      new: orders.filter((order) => order.status === "PLACED").length,
      ready: orders.filter((order) => order.status === "READY").length,
      done: orders.filter((order) => ["DELIVERED", "CANCELLED", "DELIVERY_FAILED"].includes(order.status)).length,
    }),
    [orders],
  );

  return (
    <>
      <header>
        <div>
          <p className="eyebrow">ORDER QUEUE</p>
          <h1>Orders</h1>
        </div>
        <span className="queue-count">{counts.new} new</span>
      </header>
      {notice && <p className="notice">{notice}</p>}
      <div className="order-filters" role="group" aria-label="Filter orders">
        {([
          ["ALL", `All (${counts.all})`],
          ["NEW", `New (${counts.new})`],
          ["ACTIVE", "Preparing"],
          ["READY", `Ready (${counts.ready})`],
          ["DONE", `Done (${counts.done})`],
        ] as [Filter, string][]).map(([value, label]) => (
          <button key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>
            {label}
          </button>
        ))}
      </div>
      {sorted.length === 0 ? (
        <div className="empty">
          <p>{orders.length === 0 ? "No orders yet. New orders appear here automatically." : "No orders in this filter."}</p>
        </div>
      ) : (
        <div className="order-queue">
          {sorted.map((order) => {
            const action = nextAction(order.status, selfDelivery);
            const nextOptions = restaurantNext(order.status, selfDelivery);
            return (
              <article key={order.id} className={`order-tile status-${order.status.toLowerCase()}`}>
                <div className="order-tile-head">
                  <div>
                    <strong>{order.orderNumber}</strong>
                    <span className={`status ${statusTone(order.status)}`}>{STATUS_LABELS[order.status]}</span>
                    {selfDelivery && order.status === "READY" && <span className="self-badge">Self delivery</span>}
                  </div>
                  <span className="order-tile-time">{timeAgo(order.createdAt)}</span>
                </div>
                <p className="order-tile-customer">
                  {order.customerName} · {order.paymentMethod === "COD" ? "COD" : "Paid online"}
                  {order.customerPhone && (
                    <a className="order-tile-call" href={`tel:${order.customerPhone}`}>
                      📞 {order.customerPhone}
                    </a>
                  )}
                </p>
                {order.riderName && (
                  <p className="order-tile-customer">
                    🛵 {order.riderName}
                    {order.riderPhone && (
                      <a className="order-tile-call" href={`tel:${order.riderPhone}`}>
                        📞 {order.riderPhone}
                      </a>
                    )}
                  </p>
                )}
                <ul className="order-tile-items">
                  {order.items.map((item, index) => (
                    <li key={index}>
                      <span>
                        {item.quantity} × {item.name}
                        {item.customizations.length > 0 && <small> ({item.customizations.map((c) => c.optionName).join(", ")})</small>}
                      </span>
                      <b>{inr(item.price * item.quantity)}</b>
                    </li>
                  ))}
                </ul>
                <p className="order-tile-address">
                  📍 {order.deliveryAddress.formattedAddress}, {order.deliveryAddress.pincode}
                </p>
                {order.status === "READY" && riders.length > 0 && (
                  <div className="order-tile-rider" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <select
                      value={riderChoice[order.id] ?? ""}
                      onChange={(e) => setRiderChoice((prev) => ({ ...prev, [order.id]: e.target.value }))}
                    >
                      <option value="">Select rider</option>
                      {riders.map((rider) => (
                        <option key={rider.id} value={rider.id}>
                          {rider.name} ({rider.riderStatus})
                        </option>
                      ))}
                    </select>
                    <button className="action accept" disabled={busyId === order.id || !riderChoice[order.id]} onClick={() => void assignRider(order)}>
                      Assign rider
                    </button>
                  </div>
                )}
                <div className="order-tile-foot">
                  <span>
                    Total <b>{inr(order.total)}</b>
                  </span>
                  <div className="order-tile-actions">
                    {nextOptions.length > 0 && (
                      <select
                        aria-label={`Change status for ${order.orderNumber}`}
                        value=""
                        disabled={busyId === order.id}
                        onChange={(e) => {
                          if (e.target.value) void advance(order, e.target.value as OrderStatus);
                        }}
                      >
                        <option value="">Change status…</option>
                        {nextOptions.map((next) => (
                          <option key={next} value={next}>
                            {STATUS_LABELS[next]}
                          </option>
                        ))}
                      </select>
                    )}
                    {order.status === "PLACED" && (
                      <button className="action reject" disabled={busyId === order.id} onClick={() => void advance(order, "CANCELLED")}>
                        Reject
                      </button>
                    )}
                    {action && (
                      <button className="action accept" disabled={busyId === order.id} onClick={() => void advance(order, action.next)}>
                        {action.label}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
