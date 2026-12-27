import { User } from "../models/User.js";
import { Restaurant } from "../models/Restaurant.js";
import { Order, type OrderStatus } from "../models/Order.js";
import { sendPushToUser } from "./push.js";
import { emitToUser } from "../sockets/index.js";
import { orderDto } from "../utils/order-dto.js";

/**
 * When an order reaches READY status, try to find an eligible rider and assign them.
 * Assignment is best-effort — failures never break the order flow.
 *
 * Live rider GPS was removed, so eligibility uses account state only:
 * approved, online, and not already on a delivery.
 */
export async function assignRiderToOrder(orderId: string): Promise<void> {
  try {
    const order = await Order.findById(orderId);
    if (!order || order.status !== "READY") return;
    if (order.riderId) return; // already assigned

    // Only riders enabled by admin for this restaurant can be auto-assigned.
    // If admin enabled none, the restaurant must assign a rider itself (or leave it).
    const restaurant = await Restaurant.findById(order.restaurantId).select("riderIds").lean();
    const allowedRiderIds = ((restaurant as any)?.riderIds ?? []).map((id: any) => id.toString());
    if (allowedRiderIds.length === 0) return;

    const riders = await User.find({
      _id: { $in: allowedRiderIds },
      role: "RIDER",
      riderStatus: "ONLINE",
      riderApproval: "APPROVED",
      currentOrderId: { $exists: false },
    })
      .sort({ _id: 1 })
      .limit(5)
      .select("_id name deliveryArea");

    if (riders.length === 0) return; // no riders available

    const selectedRider = riders[0];

    order.riderId = selectedRider._id;
    order.status = "RIDER_ASSIGNED" as OrderStatus;
    order.statusHistory.push({ status: "RIDER_ASSIGNED", at: new Date() });
    await order.save();

    // Also set currentOrderId on the rider so their dashboard immediately shows
    // the delivery instead of "Waiting for a delivery…".
    await User.findByIdAndUpdate(selectedRider._id, {
      $set: { currentOrderId: order._id, riderStatus: "BUSY" },
    });

    void sendPushToUser(selectedRider._id.toString(), {
      type: "ORDER_UPDATE",
      title: "New delivery assigned",
      body: `${order.orderNumber} — ${order.restaurantName} · ${order.items.length} item(s)`,
      url: "/delivery",
      tag: `order-${order.id}`,
    }).catch(() => undefined);

    try {
      emitToUser(selectedRider._id.toString(), "order:assigned", {
        order: orderDto(order),
      });
      emitToUser(selectedRider._id.toString(), "order:updated", {
        order: orderDto(order),
      });
    } catch {
      /* sockets not initialized */
    }
  } catch (error) {
    console.error("[rider-assignment] Failed to assign rider:", error);
  }
}
