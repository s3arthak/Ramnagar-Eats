import type { OrderStatus } from "./types";

export const STATUS_LABELS: Record<OrderStatus, string> = {
  PLACED: "Order placed",
  CONFIRMED: "Restaurant confirmed",
  PREPARING: "Food preparing",
  READY: "Food preparing",
  RIDER_ASSIGNED: "Food preparing",
  RIDER_ACCEPTED: "Rider on the way",
  PICKED_UP: "Out for delivery",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  DELIVERY_FAILED: "Delivery failed",
};

export const TIMELINE: OrderStatus[] = ["PLACED", "CONFIRMED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

/** Map any backend status to the simplified customer-facing stage. */
export function timelineStage(status: OrderStatus): OrderStatus {
  if (status === "READY" || status === "RIDER_ASSIGNED") return "PREPARING";
  if (status === "PICKED_UP" || status === "OUT_FOR_DELIVERY") return "OUT_FOR_DELIVERY";
  if (status === "RIDER_ACCEPTED") return "PREPARING";
  return status;
}

/** Short labels used on the order-status header and success screens. */
export const STATUS_SHORT: Record<OrderStatus, string> = {
  PLACED: "Order placed",
  CONFIRMED: "Confirmed",
  PREPARING: "Preparing",
  READY: "Preparing",
  RIDER_ASSIGNED: "Preparing",
  RIDER_ACCEPTED: "Rider coming",
  PICKED_UP: "On the way",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  DELIVERY_FAILED: "Failed",
};

export function statusTone(status: OrderStatus): string {
  if (status === "CANCELLED") return "cancelled";
  if (status === "DELIVERED") return "delivered";
  if (status === "PLACED") return "new";
  return "preparing";
}

export function isActive(status: OrderStatus): boolean {
  return status !== "DELIVERED" && status !== "CANCELLED" && status !== "DELIVERY_FAILED";
}

export function isCancelable(status: OrderStatus): boolean {
  return status === "PLACED" || status === "CONFIRMED";
}
