import type { OrderStatus } from "./types";

export const ORDER_STATUSES: OrderStatus[] = [
  "PLACED",
  "CONFIRMED",
  "PREPARING",
  "READY",
  "RIDER_ASSIGNED",
  "RIDER_ACCEPTED",
  "PICKED_UP",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
  "DELIVERY_FAILED",
];

export const STATUS_LABELS: Record<OrderStatus, string> = {
  PLACED: "New",
  CONFIRMED: "Accepted",
  PREPARING: "Preparing",
  READY: "Ready",
  RIDER_ASSIGNED: "Rider assigned",
  RIDER_ACCEPTED: "Rider on the way",
  PICKED_UP: "Picked up",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  DELIVERY_FAILED: "Delivery failed",
};

export function statusTone(status: OrderStatus): string {
  if (status === "CANCELLED" || status === "DELIVERY_FAILED") return "cancelled";
  if (status === "DELIVERED") return "delivered";
  if (status === "PLACED") return "new";
  if (status === "READY") return "ready";
  return "preparing";
}

/** Statuses a restaurant can move an order to when a rider is enabled. */
export const RESTAURANT_NEXT: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY", "CANCELLED"],
  READY: [],
  RIDER_ASSIGNED: ["RIDER_ACCEPTED"],
  RIDER_ACCEPTED: ["PICKED_UP"],
  PICKED_UP: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED", "DELIVERY_FAILED"],
  DELIVERED: [],
  CANCELLED: [],
  DELIVERY_FAILED: [],
};

/** When the admin has enabled no rider, the restaurant delivers orders itself. */
export const SELF_DELIVERY_NEXT: Record<OrderStatus, OrderStatus[]> = {
  ...RESTAURANT_NEXT,
  READY: ["PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"],
  PICKED_UP: ["OUT_FOR_DELIVERY", "DELIVERED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "DELIVERY_FAILED"],
};

/** Statuses a restaurant can move an order to from its current status. */
export function restaurantNext(status: OrderStatus, selfDelivery: boolean): OrderStatus[] {
  return (selfDelivery ? SELF_DELIVERY_NEXT : RESTAURANT_NEXT)[status] ?? [];
}

/** The next action a restaurant can take, if any. */
export function nextAction(
  status: OrderStatus,
  selfDelivery = false,
): { label: string; next: OrderStatus; tone?: "primary" | "danger" } | null {
  switch (status) {
    case "PLACED":
      return { label: "Accept order", next: "CONFIRMED" };
    case "CONFIRMED":
      return { label: "Start preparing", next: "PREPARING" };
    case "PREPARING":
      return { label: "Mark ready", next: "READY" };
    case "READY":
      return selfDelivery ? { label: "Out for delivery", next: "OUT_FOR_DELIVERY" } : null;
    case "PICKED_UP":
      return { label: "Out for delivery", next: "OUT_FOR_DELIVERY" };
    case "RIDER_ASSIGNED":
      return { label: "Mark rider accepted", next: "RIDER_ACCEPTED" };
    case "RIDER_ACCEPTED":
      return { label: "Mark picked up", next: "PICKED_UP" };
    case "OUT_FOR_DELIVERY":
      return { label: "Mark delivered", next: "DELIVERED" };
    default:
      return null;
  }
}
