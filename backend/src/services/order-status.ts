import type { OrderStatus } from "../models/Order.js";
import { ApiError } from "../utils/errors.js";

/** Statuses a restaurant can move an order to, per current status. */
export const RESTAURANT_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ["CONFIRMED", "CANCELLED"], // accept / reject
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY", "CANCELLED"],
  READY: ["READY", "RIDER_ASSIGNED", "CANCELLED"], // READY stays until rider is assigned
  RIDER_ASSIGNED: ["RIDER_ASSIGNED", "RIDER_ACCEPTED"],
  RIDER_ACCEPTED: ["PICKED_UP"],
  PICKED_UP: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED", "DELIVERY_FAILED"],
  DELIVERED: [],
  CANCELLED: [],
  DELIVERY_FAILED: [],
};

/**
 * When the admin has enabled no rider for a restaurant, the restaurant can
 * fulfil the order itself: it may move READY straight to delivery and mark it
 * delivered without a rider assignment.
 */
export const SELF_DELIVERY_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  ...RESTAURANT_TRANSITIONS,
  READY: ["READY", "RIDER_ASSIGNED", "PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"],
  PICKED_UP: ["OUT_FOR_DELIVERY", "DELIVERED"],
  OUT_FOR_DELIVERY: ["OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED"],
};

/** Statuses a rider can move an order to, per current status. */
export const RIDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: [],
  CONFIRMED: [],
  PREPARING: [],
  READY: [],
  RIDER_ASSIGNED: ["RIDER_ACCEPTED"],
  RIDER_ACCEPTED: ["PICKED_UP"],
  PICKED_UP: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED", "DELIVERY_FAILED"],
  DELIVERED: [],
  CANCELLED: [],
  DELIVERY_FAILED: [],
};

/** Statuses from which the customer may cancel. */
export const CUSTOMER_CANCELABLE: OrderStatus[] = ["PLACED", "CONFIRMED"];

export const TERMINAL_STATUSES: OrderStatus[] = ["DELIVERED", "CANCELLED", "DELIVERY_FAILED"];

export function transitionsForRestaurant(hasEnabledRiders: boolean): Record<OrderStatus, OrderStatus[]> {
  return hasEnabledRiders ? RESTAURANT_TRANSITIONS : SELF_DELIVERY_TRANSITIONS;
}

export function assertTransition(current: OrderStatus, next: OrderStatus, allowed: Record<OrderStatus, OrderStatus[]>) {
  if (!allowed[current]?.includes(next)) {
    throw new ApiError(409, `Cannot change an order from ${current} to ${next}`, "INVALID_STATUS_TRANSITION");
  }
}
