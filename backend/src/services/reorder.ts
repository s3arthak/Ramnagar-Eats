import { Order } from "../models/Order.js";
import { Restaurant } from "../models/Restaurant.js";
import { sendPushToUser } from "./push.js";

const WINDOW_MS = 60 * 60 * 1000; // 1 hour tolerance around 24h

export async function runReorderNotifications(): Promise<{ claimed: number; sent: number }> {
  const now = Date.now();
  const target = now - 24 * 60 * 60 * 1000;
  const from = new Date(target - WINDOW_MS);
  const to = new Date(target + WINDOW_MS);

  const candidates = await Order.find({
    status: "DELIVERED",
    deliveredAt: { $gte: from, $lte: to },
    reorderNotificationSentAt: null,
  }).limit(200);

  let claimed = 0;
  let sent = 0;
  for (const order of candidates) {
    const claim = await Order.updateOne(
      { _id: order._id, reorderNotificationSentAt: null },
      { $set: { reorderNotificationSentAt: new Date() } },
    );
    if ((claim.modifiedCount ?? 0) === 0) continue;
    claimed += 1;

    try {
      const restaurant = await Restaurant.findById(order.restaurantId).select("name coverImage logo").lean();
      const imageUrl = (restaurant as any)?.coverImage || (restaurant as any)?.logo || "";
      const restaurantName = (restaurant as any)?.name || order.restaurantName;
      await sendPushToUser(order.customerId.toString(), {
        type: "PROMOTION",
        title: `Craving ${restaurantName} again?`,
        body: "Reorder your last order in one tap.",
        url: `/restaurant/${order.restaurantId}`,
        imageUrl: imageUrl || undefined,
        tag: `reorder-${order._id.toString()}`,
      });
      sent += 1;
    } catch (error) {
      console.warn("[reorder] push failed:", error instanceof Error ? error.message : "unknown");
    }
  }
  return { claimed, sent };
}