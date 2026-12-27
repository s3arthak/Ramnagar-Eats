import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { inr, timeAgo } from "../lib/format";
import { nextAction, RESTAURANT_NEXT, STATUS_LABELS, statusTone } from "../lib/order";
import { getSocket } from "../lib/socket";
import { useToast } from "../context/ToastContext";
import type { Order, OrderStatus } from "../lib/types";

interface RestaurantRider {
  id: string;
  name: string;
  phone: string;
  riderStatus: string;
}

export function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [riders, setRiders] = useState<RestaurantRider[]>([]);
  const [riderChoice, setRiderChoice] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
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
    }
  }, []);

  useEffect(() => {
    void load();
    void loadRiders();
    const timer = setInterval(() => void load(), 10000);
    const handleNew = (payload: { order: Order }) => {
      push("New order received", { body: `${payload.order.orderNumber} · ${payload.order.customerName} · ${inr(payload.order.total)}`, tone: "success" });
      void load();
    };
    const handleUpdated = () => void load();
    getSocket().on("order:new", handleNew);
    getSocket().on("order:updated", handleUpdated);
    return () => {
      clearInterval(timer);
      getSocket().off("order:new", handleNew);
      getSocket().off("order:updated", handleUpdated);
    };
  }, [load, push]);

  async function advance(order: Order, next: OrderStatus) {
    setBusyId(order.id);
    setNotice("");
    try {
      await api.patch(`/restaurant/orders/${order.id}/status`, { status: next });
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
      setNotice("No rider is enabled for your restaurant yet. Ask the admin to enable riders.");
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

  const sorted = [...orders].sort((a, b) => {
    const rank = (status: OrderStatus) => {
      const map: Record<string, number> = { PLACED: 0, CONFIRMED: 1, PREPARING: 2, READY: 3, RIDER_ASSIGNED: 4, RIDER_ACCEPTED: 5, PICKED_UP: 6, OUT_FOR_DELIVERY: 7, DELIVERED: 8, CANCELLED: 9 };
      return map[status] ?? 5;
    };
    return rank(a.status) - rank(b.status) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return (
    <>
      <header>
        <div>
          <p className="eyebrow">ORDER QUEUE</p>
          <h1>Orders</h1>
        </div>
        <span className="queue-count">{orders.filter((order) => order.status === "PLACED").length} new</span>
      </header>
      {notice && <p className="notice">{notice}</p>}
      {sorted.length === 0 ? (
        <div className="empty">
          <p>No orders yet. New orders from customers will appear here automatically.</p>
        </div>
      ) : (
        <div className="order-queue">
          {sorted.map((order) => {
            const action = nextAction(order.status);
            return (
              <article key={order.id} className={`order-tile status-${order.status.toLowerCase()}`}>
                <div className="order-tile-head">
                  <div>
                    <strong>{order.orderNumber}</strong>
                    <span className={`status ${statusTone(order.status)}`}>{STATUS_LABELS[order.status]}</span>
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
                {order.status === "READY" && (
                  <div className="order-tile-rider" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    {riders.length > 0 ? (
                      <>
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
                      </>
                    ) : (
                      <small className="muted">No rider is enabled for your restaurant. Ask the admin to enable riders.</small>
                    )}
                  </div>
                )}
                <div className="order-tile-foot">
                  <span>
                    Total <b>{inr(order.total)}</b>
                  </span>
                  <div className="order-tile-actions">
                    {(RESTAURANT_NEXT[order.status] ?? []).length > 0 && (
                      <select
                        aria-label={`Change status for ${order.orderNumber}`}
                        value=""
                        disabled={busyId === order.id}
                        onChange={(e) => {
                          if (e.target.value) void advance(order, e.target.value as OrderStatus);
                        }}
                      >
                        <option value="">Change status…</option>
                        {(RESTAURANT_NEXT[order.status] ?? []).map((next) => (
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
