import { Order } from "../models/Order.js";
import { Restaurant } from "../models/Restaurant.js";
import { UserNotification } from "../models/UserNotification.js";
import { istDateString } from "../utils/ist.js";
import { notifyAdmins, notifyRestaurantOwner, pruneOldNotifications } from "./inbox.js";
import { config } from "../config.js";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function istDayStart(date = new Date()): Date {
  const istNow = new Date(date.getTime() + IST_OFFSET_MS);
  return new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - IST_OFFSET_MS);
}

/**
 * Alert the restaurant (and admins) once when a new order has waited too long
 * without being accepted. This is the "time to time" reminder push.
 */
export async function runPendingOrderReminders(): Promise<{ reminded: number }> {
  const cutoff = new Date(Date.now() - 3 * 60 * 1000);
  const orders = await Order.find({
    status: "PLACED",
    createdAt: { $lte: cutoff },
    restaurantReminderSentAt: null,
  }).limit(100);

  let reminded = 0;
  for (const order of orders) {
    const claim = await Order.updateOne(
      { _id: order._id, status: "PLACED", restaurantReminderSentAt: null },
      { $set: { restaurantReminderSentAt: new Date() } },
    );
    if ((claim.modifiedCount ?? 0) === 0) continue;
    reminded += 1;
    const restaurant = await Restaurant.findById(order.restaurantId).select("name").lean();
    const restaurantName = (restaurant as any)?.name ?? order.restaurantName;
    void notifyRestaurantOwner(order.restaurantId.toString(), {
      type: "ORDER_REMINDER",
      title: `Order ${order.orderNumber} is waiting`,
      body: `Accept or reject it now — ${config.currency}${order.total} · ${restaurantName}.`,
      url: "/orders",
    });
    void notifyAdmins({
      type: "ORDER_REMINDER",
      title: `Unaccepted order at ${restaurantName}`,
      body: `${order.orderNumber} has waited more than 3 minutes.`,
      url: "/admin/orders",
    });
  }
  return { reminded };
}

/**
 * Once every evening (after 21:00 IST), send admins a single daily digest with
 * today's order and revenue numbers.
 */
export async function runDailyAdminDigest(now = new Date()): Promise<{ sent: boolean }> {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  if (istNow.getUTCHours() < 21) return { sent: false };
  const dayStart = istDayStart(now);
  const existing = await UserNotification.exists({
    type: "DAILY_DIGEST",
    createdAt: { $gte: dayStart },
  });
  if (existing) return { sent: false };

  const [todayOrders, activeOrders, delivered] = await Promise.all([
    Order.countDocuments({ createdAt: { $gte: dayStart } }),
    Order.countDocuments({ status: { $in: ["PLACED", "CONFIRMED", "PREPARING", "READY", "PICKED_UP", "OUT_FOR_DELIVERY"] } }),
    Order.aggregate([
      { $match: { status: "DELIVERED", createdAt: { $gte: dayStart } } },
      { $group: { _id: null, total: { $sum: "$total" } } },
    ]),
  ]);
  const revenue = delivered[0]?.total ?? 0;
  await notifyAdmins({
    type: "DAILY_DIGEST",
    title: `Daily summary · ${istDateString(now)}`,
    body: `${todayOrders} order(s) today · ${config.currency}${revenue} delivered · ${activeOrders} still active.`,
    url: "/admin",
  });
  return { sent: true };
}

/** Housekeeping: drop read notifications older than 30 days. */
export async function runNotificationCleanup(): Promise<number> {
  return pruneOldNotifications(30);
}

/** Run everything the periodic scheduler needs. */
export async function runScheduledMaintenance(): Promise<void> {
  await Promise.allSettled([
    runPendingOrderReminders(),
    runDailyAdminDigest(),
  ]);
}
