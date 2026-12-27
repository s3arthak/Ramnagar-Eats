import { Router } from "express";
import { z } from "zod";
import { authenticate, authorize, type AuthRequest } from "../../middleware/auth.js";
import { Order, ORDER_STATUSES, type OrderStatus } from "../../models/Order.js";
import { HelpTicket } from "../../models/HelpTicket.js";
import { Restaurant } from "../../models/Restaurant.js";
import { User } from "../../models/User.js";
import { emailService } from "../../services/email.js";
import { sendPushToUser } from "../../services/push.js";
import { notifyAdmins, notifyUsers } from "../../services/inbox.js";
import { assertTransition, transitionsForRestaurant } from "../../services/order-status.js";
import { emitOrder, emitToUser, getIo } from "../../sockets/index.js";
import { orderDto } from "../../utils/order-dto.js";
import { deliveredEmailDetails } from "../../utils/order-email.js";
import { asyncHandler, badRequest, notFound, ok } from "../../utils/errors.js";

const router = Router();

async function ownedRestaurant(request: AuthRequest) {
  return Restaurant.findOne({ ownerId: request.user!.id });
}

/** True when the admin has enabled at least one approved rider for this restaurant. */
async function hasEnabledRiders(restaurant: any): Promise<boolean> {
  const riderIds = (restaurant.riderIds ?? []).map((id: any) => id.toString());
  if (riderIds.length === 0) return false;
  const count = await User.countDocuments({ _id: { $in: riderIds }, role: "RIDER", riderApproval: "APPROVED" });
  return count > 0;
}

router.use(authenticate, authorize("RESTAURANT"));

router.get(
  "/orders",
  asyncHandler(async (request: AuthRequest, response) => {
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    const orders = await Order.find({ restaurantId: restaurant.id }).sort({ createdAt: -1 }).limit(100);
    const customerIds = [...new Set(orders.map((order) => order.customerId.toString()))];
    const riderIds = [...new Set(orders.filter((order) => order.riderId).map((order) => order.riderId!.toString()))];
    const [customers, riders] = await Promise.all([
      User.find({ _id: { $in: customerIds } }).select("name phone"),
      riderIds.length > 0 ? User.find({ _id: { $in: riderIds } }).select("name phone") : [],
    ]);
    const nameBy = new Map(customers.map((customer) => [customer._id.toString(), customer.name]));
    const phoneBy = new Map(customers.map((customer) => [customer._id.toString(), customer.phone]));
    const riderByName = new Map(riders.map((r) => [r._id.toString(), r.name]));
    const riderPhoneBy = new Map(riders.map((r) => [r._id.toString(), r.phone]));
    return ok(response, {
      orders: orders.map((order) => ({
        ...orderDto(order, order.riderId ? { name: riderByName.get(order.riderId.toString()) ?? "", phone: riderPhoneBy.get(order.riderId.toString()) ?? "" } : null),
        customerName: nameBy.get(order.customerId.toString()) ?? "Customer",
        customerPhone: phoneBy.get(order.customerId.toString()) ?? "",
      })),
    });
  }),
);

// Riders enabled for this restaurant by the admin.
router.get(
  "/riders",
  asyncHandler(async (request: AuthRequest, response) => {
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    const riderIds = (restaurant.riderIds ?? []).map((id: any) => id.toString());
    const riders = riderIds.length > 0
      ? await User.find({ _id: { $in: riderIds }, role: "RIDER", riderApproval: "APPROVED" }).select("name phone riderStatus").sort({ name: 1 })
      : [];
    return ok(response, {
      riders: riders.map((rider) => ({
        id: rider._id.toString(),
        name: rider.name,
        phone: rider.phone ?? "",
        riderStatus: rider.riderStatus,
      })),
    });
  }),
);

// Restaurant assigns an enabled rider to its own order (manual assignment).
router.post(
  "/orders/:orderId/assign-rider",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ riderId: z.string().min(1) }).safeParse(request.body);
    if (!parsed.success) throw badRequest("Choose a rider", "VALIDATION_ERROR");
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    const order = await Order.findOne({ _id: request.params.orderId, restaurantId: restaurant.id });
    if (!order) throw notFound("Order not found", "ORDER_NOT_FOUND");
    if (!["READY", "RIDER_ASSIGNED"].includes(order.status)) {
      throw badRequest("A rider can be assigned only when the order is ready", "INVALID_STATUS_TRANSITION");
    }
    const allowedRiderIds = (restaurant.riderIds ?? []).map((id: any) => id.toString());
    if (!allowedRiderIds.includes(parsed.data.riderId)) {
      throw badRequest("This rider is not enabled for your restaurant", "RIDER_NOT_ENABLED");
    }
    const rider = await User.findOne({ _id: parsed.data.riderId, role: "RIDER", riderApproval: "APPROVED" }).select("name phone riderStatus");
    if (!rider) throw badRequest("Rider is not available", "RIDER_NOT_AVAILABLE");

    const previousRiderId = order.riderId?.toString();
    if (previousRiderId && previousRiderId !== rider._id.toString()) {
      await User.updateOne(
        { _id: previousRiderId, currentOrderId: order._id },
        { $unset: { currentOrderId: 1 }, $set: { riderStatus: "ONLINE" } },
      );
    }

    order.riderId = rider._id as any;
    if (order.status !== "RIDER_ASSIGNED" || previousRiderId !== rider._id.toString()) {
      order.status = "RIDER_ASSIGNED";
      order.statusHistory.push({ status: "RIDER_ASSIGNED", at: new Date() });
    }
    await order.save();

    await User.findByIdAndUpdate(rider._id, { $set: { currentOrderId: order._id, riderStatus: "BUSY" } });

    void sendPushToUser(rider._id.toString(), {
      type: "ORDER_UPDATE",
      title: "New delivery assigned",
      body: `${order.orderNumber} — ${order.restaurantName} · ${order.items.length} item(s)`,
      url: "/delivery",
      tag: `order-${order.id}`,
    }).catch(() => undefined);
    try {
      emitToUser(rider._id.toString(), "order:assigned", { order: orderDto(order) });
      emitToUser(rider._id.toString(), "order:updated", { order: orderDto(order) });
      emitOrder(getIo(), order, "order:updated");
    } catch {
      /* sockets not initialized */
    }

    return ok(response, {
      order: orderDto(order, { name: rider.name, phone: rider.phone ?? "" }),
      message: `Rider ${rider.name} assigned`,
    });
  }),
);

const statusSchema = z.object({ status: z.enum(ORDER_STATUSES) });

router.patch(
  "/orders/:orderId/status",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = statusSchema.safeParse(request.body);
    if (!parsed.success) throw badRequest("Invalid status", "VALIDATION_ERROR");
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    const order = await Order.findOne({ _id: request.params.orderId, restaurantId: restaurant.id });
    if (!order) throw notFound("Order not found", "ORDER_NOT_FOUND");
    const hasRiders = await hasEnabledRiders(restaurant);
    assertTransition(order.status, parsed.data.status, transitionsForRestaurant(hasRiders));
    order.status = parsed.data.status as OrderStatus;
    order.statusHistory.push({ status: order.status, at: new Date() });
    if (order.status === "DELIVERED" && !order.deliveredAt) order.deliveredAt = new Date();
    await order.save();
    // Only the final delivered email is sent to customers (no status spam).
    if (order.status === "DELIVERED") {
      const customer = await User.findById(order.customerId).select("email name");
      if (customer?.email) {
        void emailService.sendOrderDelivered(customer.email, deliveredEmailDetails(order, customer.name)).catch(() => undefined);
      }
    }
    // In-app update for the customer and important alerts for admins.
    const deliveredNow = order.status === "DELIVERED";
    void notifyUsers([order.customerId.toString()], {
      type: "ORDER_UPDATE",
      title: deliveredNow ? "Order delivered!" : `Order ${order.orderNumber}`,
      body: deliveredNow
        ? `Your order from ${order.restaurantName} has been delivered.`
        : `Your order is now: ${order.status.toLowerCase().replace(/_/g, " ")}`,
      url: deliveredNow ? `/restaurant/${order.restaurantId}` : `/orders/${order.id}`,
    }).catch(() => undefined);
    if (["DELIVERED", "CANCELLED", "DELIVERY_FAILED"].includes(order.status)) {
      void notifyAdmins({
        type: "ORDER_STATUS",
        title: `Order ${order.status.toLowerCase().replace(/_/g, " ")} · ${order.orderNumber}`,
        body: `${order.restaurantName} marked the order ${order.status.toLowerCase().replace(/_/g, " ")}.`,
        url: "/admin/orders",
      });
    }
    // Push notification to the customer (fire-and-forget).
    const isDelivered = order.status === "DELIVERED";
    void (async () => {
      let imageUrl: string | undefined;
      if (isDelivered) {
        const restaurant = await Restaurant.findById(order.restaurantId).select("coverImage logo").lean();
        imageUrl = (restaurant as any)?.coverImage || (restaurant as any)?.logo || undefined;
      }
      await sendPushToUser(order.customerId.toString(), {
        type: "ORDER_UPDATE",
        title: isDelivered ? `Order delivered! 🎉` : `Order ${order.orderNumber}`,
        body: isDelivered
          ? `Your order ${order.orderNumber} from ${order.restaurantName} has been delivered. Enjoy your meal! Tap to reorder.`
          : `Your order is now: ${order.status.toLowerCase().replace(/_/g, " ")}`,
        url: isDelivered ? `/restaurant/${order.restaurantId}` : `/orders/${order.id}`,
        imageUrl,
        tag: `order-${order.id}`,
      });
    })().catch(() => undefined);
    try {
      emitOrder(getIo(), order, "order:updated");
    } catch {
      /* sockets not initialized */
    }
    // Free the rider when the restaurant closes the order itself.
    if (order.riderId && ["DELIVERED", "CANCELLED", "DELIVERY_FAILED"].includes(order.status)) {
      await User.updateOne(
        { _id: order.riderId, currentOrderId: order._id },
        { $unset: { currentOrderId: 1 }, $set: { riderStatus: "ONLINE" } },
      );
    }
    // Riders are assigned manually by the restaurant through the assign-rider route.
    return ok(response, { order: orderDto(order) });
  }),
);

router.patch(
  "/status",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z
      .object({ isOpen: z.boolean().optional(), isAcceptingOrders: z.boolean().optional() })
      .refine((value) => value.isOpen !== undefined || value.isAcceptingOrders !== undefined, "Provide isOpen or isAcceptingOrders")
      .safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? "Invalid status", "VALIDATION_ERROR");
    const update: Record<string, boolean> = {};
    if (parsed.data.isOpen !== undefined) update.isOpen = parsed.data.isOpen;
    if (parsed.data.isAcceptingOrders !== undefined) update.isAcceptingOrders = parsed.data.isAcceptingOrders;
    const restaurant = await Restaurant.findOneAndUpdate({ ownerId: request.user!.id }, { $set: update }, { returnDocument: "after" });
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    return ok(response, {
      restaurant: {
        id: restaurant.id.toString(),
        name: restaurant.name,
        isOpen: restaurant.isOpen,
        isAcceptingOrders: restaurant.isAcceptingOrders,
      },
    });
  }),
);

router.get(
  "/dashboard",
  asyncHandler(async (request: AuthRequest, response) => {
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [todayOrders, pendingOrders, activeOrders, readyOrders, revenue, totalOrders, recentOrders] = await Promise.all([
      Order.countDocuments({ restaurantId: restaurant.id, createdAt: { $gte: todayStart } }),
      Order.countDocuments({ restaurantId: restaurant.id, status: { $in: ["PLACED", "CONFIRMED"] } }),
      Order.countDocuments({ restaurantId: restaurant.id, status: { $in: ["PREPARING", "READY", "PICKED_UP", "OUT_FOR_DELIVERY"] } }),
      Order.countDocuments({ restaurantId: restaurant.id, status: "READY" }),
      Order.aggregate([
        { $match: { restaurantId: restaurant._id, status: "DELIVERED", createdAt: { $gte: todayStart } } },
        { $group: { _id: null, total: { $sum: "$total" } } },
      ]),
      Order.countDocuments({ restaurantId: restaurant.id }),
      Order.find({ restaurantId: restaurant.id }).sort({ createdAt: -1 }).limit(8),
    ]);

    const ridersEnabled = await hasEnabledRiders(restaurant);
    return ok(response, {
      restaurant: {
        id: restaurant.id.toString(),
        name: restaurant.name,
        isOpen: restaurant.isOpen,
        isAcceptingOrders: restaurant.isAcceptingOrders !== false,
      },
      ridersEnabled,
      stats: {
        todayOrders,
        pendingOrders,
        activeOrders,
        readyOrders,
        todayRevenue: revenue[0]?.total ?? 0,
        totalOrders,
      },
      recentOrders: recentOrders.map((o) => orderDto(o)),
    });
  }),
);

const helpTicketDtoRestaurant = (ticket: any, customerName?: string) => ({
  id: ticket._id.toString(),
  customerId: ticket.customerId.toString(),
  customerName: customerName ?? "Customer",
  restaurantId: ticket.restaurantId.toString(),
  orderId: ticket.orderId ? ticket.orderId.toString() : null,
  orderNumber: ticket.orderNumber ?? "",
  subject: ticket.subject,
  message: ticket.message,
  status: ticket.status,
  replies: (ticket.replies ?? []).map((reply: any) => ({
    id: reply._id.toString(),
    authorRole: reply.authorRole,
    authorId: reply.authorId.toString(),
    message: reply.message,
    createdAt: reply.createdAt,
  })),
  createdAt: ticket.createdAt,
  updatedAt: ticket.updatedAt,
});

router.get(
  "/help-tickets",
  asyncHandler(async (request: AuthRequest, response) => {
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    const tickets = await HelpTicket.find({ restaurantId: restaurant.id }).sort({ createdAt: -1 }).limit(100);
    const customerIds = [...new Set(tickets.map((t) => t.customerId.toString()))];
    const customers = await User.find({ _id: { $in: customerIds } }).select("name");
    const nameBy = new Map(customers.map((c) => [c._id.toString(), c.name]));
    return ok(response, { tickets: tickets.map((t) => helpTicketDtoRestaurant(t, nameBy.get(t.customerId.toString()))) });
  }),
);

router.post(
  "/help-tickets/:id/replies",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ message: z.string().trim().min(1, "Message is required").max(1000) }).safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    const ticket = await HelpTicket.findOne({ _id: request.params.id, restaurantId: restaurant.id });
    if (!ticket) throw notFound("Help ticket not found", "HELP_TICKET_NOT_FOUND");
    ticket.replies.push({ authorRole: "RESTAURANT", authorId: request.user!.id as any, message: parsed.data.message });
    await ticket.save();
    void notifyUsers([ticket.customerId.toString()], {
      type: "HELP_REPLY",
      title: `Reply to your help request`,
      body: `${restaurant.name} replied: ${parsed.data.message.slice(0, 120)}`,
      url: "/help",
    }).catch(() => undefined);
    void notifyAdmins({
      type: "HELP_REPLY",
      title: `Restaurant replied to a help ticket`,
      body: `${restaurant.name}: ${parsed.data.message.slice(0, 120)}`,
      url: "/admin/help",
    });
    return ok(response, { ticket: helpTicketDtoRestaurant(ticket) });
  }),
);

router.patch(
  "/help-tickets/:id/status",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ status: z.enum(["OPEN", "RESOLVED"]) }).safeParse(request.body);
    if (!parsed.success) throw badRequest("Invalid status", "VALIDATION_ERROR");
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    const ticket = await HelpTicket.findOneAndUpdate(
      { _id: request.params.id, restaurantId: restaurant.id },
      { status: parsed.data.status },
      { returnDocument: "after" },
    );
    if (!ticket) throw notFound("Help ticket not found", "HELP_TICKET_NOT_FOUND");
    return ok(response, { ticket: helpTicketDtoRestaurant(ticket) });
  }),
);

router.post(
  "/fcm-token",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ token: z.string().trim().min(10, "Invalid token") }).safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    await Restaurant.updateOne(
      { _id: restaurant.id },
      { $addToSet: { fcmTokens: parsed.data.token } },
    );
    return ok(response, { message: "Token registered" });
  }),
);

router.delete(
  "/fcm-token",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ token: z.string().trim().min(10) }).safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    await Restaurant.updateOne({ _id: restaurant.id }, { $pull: { fcmTokens: parsed.data.token } });
    return response.status(204).send();
  }),
);

export default router;
