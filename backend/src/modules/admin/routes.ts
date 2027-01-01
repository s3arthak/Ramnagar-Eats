import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { config } from "../../config.js";
import { authenticate, authorize, type AuthRequest } from "../../middleware/auth.js";
import { AdminLog } from "../../models/AdminLog.js";
import { Banner } from "../../models/Banner.js";
import { Coupon } from "../../models/Coupon.js";
import { HelpTicket } from "../../models/HelpTicket.js";
import { MenuCategory, MenuItem } from "../../models/Menu.js";
import { NotificationAudit } from "../../models/NotificationAudit.js";
import { Order, ORDER_STATUSES } from "../../models/Order.js";

import { Restaurant } from "../../models/Restaurant.js";
import { User } from "../../models/User.js";
import { getServiceArea, updateServiceArea } from "../../services/service-area.js";
import { runReorderNotifications } from "../../services/reorder.js";
import { sendRestaurantPush } from "../../services/orderAlertService.js";
import { isPushEnabled, recordAdminNotificationAudit, sendPushToCustomers, sendPushToUser } from "../../services/push.js";
import { notifyRestaurantOwner, notifyUsers } from "../../services/inbox.js";
import { NOTIFICATION_TYPES, normalizeNotificationUrl } from "../../utils/notification.js";
import { orderDto } from "../../utils/order-dto.js";
import { emitOrder, getIo } from "../../sockets/index.js";
import { ApiError, asyncHandler, badRequest, notFound, ok } from "../../utils/errors.js";

const router = Router();

router.use(authenticate, authorize("ADMIN"));

function dateRangeFilter(from?: string, to?: string): Record<string, unknown> | null {
  if (!from && !to) return null;
  const filter: Record<string, unknown> = {};
  if (from) {
    const start = new Date(from);
    if (!Number.isNaN(start.getTime())) filter.$gte = start;
  }
  if (to) {
    const end = new Date(to);
    if (!Number.isNaN(end.getTime())) {
      end.setHours(23, 59, 59, 999);
      filter.$lte = end;
    }
  }
  return Object.keys(filter).length > 0 ? filter : null;
}

async function logAdminAction(adminId: string, action: string, detail: string) {
  try {
    await AdminLog.create({ adminId: adminId as any, action, detail });
  } catch {
    /* logging must never break the action */
  }
}

/* ===== Banner management (home-page carousel) ===== */

const bannerDto = (banner: any) => ({
  id: banner._id.toString(),
  title: banner.title,
  subtitle: banner.subtitle,
  ctaLabel: banner.ctaLabel,
  ctaLink: banner.ctaLink,
  image: banner.image,
  theme: banner.theme,
  sortOrder: banner.sortOrder,
  isActive: banner.isActive,
  createdAt: banner.createdAt,
});

const bannerSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(60),
  subtitle: z.string().trim().max(120).optional().default(""),
  ctaLabel: z.string().trim().max(24).optional().default("ORDER NOW"),
  ctaLink: z.string().trim().max(300).optional().default("/restaurants"),
  image: z.string().trim().max(2000).optional().default(""),
  theme: z.enum(["purple", "orange", "green", "dark"]).optional().default("purple"),
  sortOrder: z.coerce.number().min(0).max(100).optional().default(0),
  isActive: z.boolean().optional().default(true),
});

router.get(
  "/banners",
  asyncHandler(async (_request, response) => {
    const banners = await Banner.find().sort({ sortOrder: 1, createdAt: -1 });
    return ok(response, { banners: banners.map(bannerDto) });
  }),
);

router.post(
  "/banners",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = bannerSchema.safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const banner = await Banner.create(parsed.data);
    void logAdminAction(request.user!.id, "Banner created", `Home banner "${banner.title}"`);
    return ok(response, { banner: bannerDto(banner), message: "Banner created" }, 201);
  }),
);

router.patch(
  "/banners/:bannerId",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = bannerSchema.partial().safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const banner = await Banner.findByIdAndUpdate(request.params.bannerId, parsed.data, { returnDocument: "after", runValidators: true });
    if (!banner) throw notFound("Banner not found", "BANNER_NOT_FOUND");
    void logAdminAction(request.user!.id, "Banner updated", `Home banner "${banner.title}"`);
    return ok(response, { banner: bannerDto(banner), message: "Banner updated" });
  }),
);

router.delete(
  "/banners/:bannerId",
  asyncHandler(async (request: AuthRequest, response) => {
    const banner = await Banner.findByIdAndDelete(request.params.bannerId);
    if (!banner) throw notFound("Banner not found", "BANNER_NOT_FOUND");
    void logAdminAction(request.user!.id, "Banner deleted", `Home banner "${banner.title}"`);
    return response.status(204).send();
  }),
);


router.get(
  "/service-area",
  asyncHandler(async (_request, response) => {
    return ok(response, { serviceArea: await getServiceArea() });
  }),
);

router.patch(
  "/service-area",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z
      .object({
        lat: z.coerce.number().gte(-90).lte(90),
        lng: z.coerce.number().gte(-180).lte(180),
        radiusKm: z.coerce.number().min(1).max(50),
        address: z.string().trim().max(200).optional().default(""),
        pincode: z.string().regex(/^\d{6}$/, "Enter a valid 6-digit pincode").optional().default(""),
      })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest("Invalid service area settings", "VALIDATION_ERROR");
    const serviceArea = await updateServiceArea(parsed.data, request.user!.id);
    void logAdminAction(request.user!.id, "Delivery area updated", `${parsed.data.address || "Center"} · ${parsed.data.radiusKm} km`);
    return ok(response, { serviceArea, message: "Delivery area updated" });
  }),
);

router.get(
  "/restaurants",
  asyncHandler(async (_request, response) => {
    const restaurants = await Restaurant.find().sort({ createdAt: -1 }).populate("ownerId", "name phone email");
    return ok(response, {
      restaurants: restaurants.map((restaurant) => ({
        id: restaurant._id.toString(),
        name: restaurant.name,
        cuisines: restaurant.cuisines,
        isOpen: restaurant.isOpen,
        isActive: restaurant.isActive,
        rating: restaurant.rating,
        owner: restaurant.ownerId ? { name: (restaurant.ownerId as any).name, phone: (restaurant.ownerId as any).phone } : null,
        riderIds: (restaurant.riderIds ?? []).map((id: any) => id.toString()),
        createdAt: restaurant.createdAt,
      })),
    });
  }),
);

router.patch(
  "/restaurants/:restaurantId",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z
      .object({
        isActive: z.boolean().optional(),
        isOpen: z.boolean().optional(),
        riderIds: z.array(z.string()).optional(),
      })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest("Invalid update", "VALIDATION_ERROR");
    const update: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.riderIds) {
      const riderIds = [...new Set(parsed.data.riderIds)];
      const riders = await User.find({ _id: { $in: riderIds }, role: "RIDER" }).select("_id");
      if (riders.length !== riderIds.length) throw badRequest("Some selected riders were not found", "RIDER_NOT_FOUND");
      update.riderIds = riderIds;
    }
    const restaurant = await Restaurant.findByIdAndUpdate(request.params.restaurantId, update, { returnDocument: "after" });
    if (!restaurant) throw notFound("Restaurant not found", "RESTAURANT_NOT_FOUND");
    const detail = parsed.data.riderIds
      ? `${restaurant.name} · ${restaurant.riderIds.length} rider(s) enabled`
      : `${restaurant.name} · ${restaurant.isActive ? "active" : "disabled"}`;
    void logAdminAction(request.user!.id, "Restaurant updated", detail);
    if (parsed.data.isActive !== undefined) {
      void notifyRestaurantOwner(restaurant._id.toString(), {
        type: "RESTAURANT_STATUS",
        title: parsed.data.isActive ? "Your restaurant is active" : "Your restaurant is disabled",
        body: parsed.data.isActive ? "Customers can find and order from you again." : "Customers cannot place new orders until an admin re-enables it.",
        url: "/restaurant",
      });
    }
    return ok(response, {
      restaurant: {
        id: restaurant._id.toString(),
        name: restaurant.name,
        isActive: restaurant.isActive,
        isOpen: restaurant.isOpen,
        riderIds: restaurant.riderIds.map((id: any) => id.toString()),
      },
    });
  }),
);

router.get(
  "/users",
  asyncHandler(async (_request, response) => {
    const users = await User.find({ role: { $ne: "ADMIN" } }).sort({ createdAt: -1 }).limit(200);
    return ok(response, {
      users: users.map((user) => ({ id: user._id.toString(), name: user.name, phone: user.phone, email: user.email, role: user.role, riderApproval: user.riderApproval, createdAt: user.createdAt })),
    });
  }),
);

router.get(
  "/orders",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ status: z.enum(ORDER_STATUSES).optional(), from: z.string().optional(), to: z.string().optional() }).safeParse(request.query);
    const filter: Record<string, unknown> = parsed.success && parsed.data.status ? { status: parsed.data.status } : {};
    const range = parsed.success ? dateRangeFilter(parsed.data.from, parsed.data.to) : null;
    if (range) filter.createdAt = range;
    const orders = await Order.find(filter).sort({ createdAt: -1 }).limit(200);
    const customerIds = [...new Set(orders.map((order) => order.customerId.toString()))];
    const riderIds = [...new Set(orders.filter((order) => order.riderId).map((order) => order.riderId!.toString()))];
    const [customers, riders] = await Promise.all([
      User.find({ _id: { $in: customerIds } }).select("name phone"),
      riderIds.length > 0 ? User.find({ _id: { $in: riderIds } }).select("name phone") : [],
    ]);
    const nameBy = new Map(customers.map((customer) => [customer._id.toString(), customer.name]));
    const riderByName = new Map(riders.map((rider) => [rider._id.toString(), rider.name]));
    return ok(response, {
      orders: orders.map((order) => ({
        ...orderDto(order),
        customerName: nameBy.get(order.customerId.toString()) ?? "Customer",
        riderName: order.riderId ? riderByName.get(order.riderId.toString()) ?? "Rider" : undefined,
      })),
    });
  }),
);

router.patch(
  "/orders/:orderId/status",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ status: z.enum(ORDER_STATUSES) }).safeParse(request.body);
    if (!parsed.success) throw badRequest("Invalid status", "VALIDATION_ERROR");
    const order = await Order.findById(request.params.orderId);
    if (!order) throw notFound("Order not found", "ORDER_NOT_FOUND");
    const previousStatus = order.status;
    const nextStatus = parsed.data.status as typeof order.status;
    order.status = nextStatus;
    order.statusHistory.push({ status: nextStatus, at: new Date() });
    if (nextStatus === "DELIVERED" && !order.deliveredAt) order.deliveredAt = new Date();
    if (nextStatus === "DELIVERED" || nextStatus === "CANCELLED" || nextStatus === "DELIVERY_FAILED") order.deliveredAt = order.deliveredAt ?? null;
    await order.save();
    // Keep the assigned rider free when the admin closes or cancels the order.
    if (order.riderId && ["DELIVERED", "CANCELLED", "DELIVERY_FAILED"].includes(nextStatus)) {
      await User.updateOne(
        { _id: order.riderId, currentOrderId: order._id },
        { $unset: { currentOrderId: 1 }, $set: { riderStatus: "ONLINE" } },
      );
    }
    void logAdminAction(request.user!.id, "Order status updated", `${order.orderNumber} · ${previousStatus} → ${nextStatus}`);
    void notifyRestaurantOwner(order.restaurantId.toString(), {
      type: "ORDER_UPDATE",
      title: `Order ${order.orderNumber} updated`,
      body: `Admin changed the status to ${nextStatus.toLowerCase().replace(/_/g, " ")}.`,
      url: "/orders",
    });
    if (nextStatus === "DELIVERED") {
      void sendRestaurantPush(order.restaurantId.toString(), {
        type: "ORDER_UPDATE",
        title: `Order ${order.orderNumber} delivered`,
        body: `Admin marked the order delivered.`,
        url: "/orders",
        tag: `order-${order.id}`,
        orderId: order.id.toString(),
      }).catch(() => undefined);
    }
    // Notify the customer about the status change.
    void sendPushToUser(order.customerId.toString(), {
      type: "ORDER_UPDATE",
      title: nextStatus === "DELIVERED" ? "Order delivered! 🎉" : `Order ${order.orderNumber}`,
      body: `Your order is now: ${nextStatus.toLowerCase().replace(/_/g, " ")}`,
      url: `/orders/${order.id}`,
      tag: `order-${order.id}`,
    }).catch(() => undefined);
    try {
      emitOrder(getIo(), order, "order:updated");
    } catch {
      /* sockets not initialized */
    }
    return ok(response, { order: orderDto(order) });
  }),
);

router.get(
  "/orders/:orderId",
  asyncHandler(async (request: AuthRequest, response) => {
    const order = await Order.findById(request.params.orderId);
    if (!order) throw notFound("Order not found", "ORDER_NOT_FOUND");
    const customer = await User.findById(order.customerId).select("name phone");
    return ok(response, { order: { ...orderDto(order), customerName: customer?.name ?? "Customer" } });
  }),
);

const couponSchema = z.object({
  code: z.string().trim().min(2, "Code must be at least 2 characters").max(20).transform((value) => value.toUpperCase()),
  description: z.string().trim().max(200).optional().default(""),
  discountType: z.enum(["PERCENT", "FLAT"]),
  discountValue: z.coerce.number().min(1, "Discount must be at least 1"),
  maxDiscount: z.coerce.number().min(0).optional(),
  minOrderValue: z.coerce.number().min(0).optional().default(0),
  restaurantIds: z.array(z.string()).optional().default([]),
  usageLimit: z.coerce.number().min(0).optional().default(0),
  perUserLimit: z.coerce.number().min(1).optional().default(1),
  validFrom: z.coerce.date().optional(),
  validUntil: z.coerce.date().optional(),
  isActive: z.boolean().optional().default(true),
});

const couponDto = (coupon: any) => ({
  id: coupon._id.toString(),
  code: coupon.code,
  description: coupon.description,
  discountType: coupon.discountType,
  discountValue: coupon.discountValue,
  maxDiscount: coupon.maxDiscount ?? null,
  minOrderValue: coupon.minOrderValue,
  restaurantIds: coupon.restaurantIds.map((id: any) => id.toString()),
  usageLimit: coupon.usageLimit,
  perUserLimit: coupon.perUserLimit,
  usedCount: coupon.usedCount,
  validFrom: coupon.validFrom,
  validUntil: coupon.validUntil,
  isActive: coupon.isActive,
  createdAt: coupon.createdAt,
});

router.get(
  "/coupons",
  asyncHandler(async (_request, response) => {
    const coupons = await Coupon.find().sort({ createdAt: -1 });
    return ok(response, { coupons: coupons.map(couponDto) });
  }),
);

router.post(
  "/coupons",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = couponSchema.safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const existing = await Coupon.findOne({ code: parsed.data.code });
    if (existing) throw badRequest("A coupon with this code already exists", "COUPON_EXISTS");
    const coupon = await Coupon.create(parsed.data);
    void logAdminAction(request.user!.id, "Coupon created", coupon.code);
    return ok(response, { coupon: couponDto(coupon), message: "Coupon created" }, 201);
  }),
);

router.patch(
  "/coupons/:couponId",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = couponSchema.partial().safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    if (parsed.data.code) {
      const existing = await Coupon.findOne({ code: parsed.data.code, _id: { $ne: request.params.couponId } });
      if (existing) throw badRequest("A coupon with this code already exists", "COUPON_EXISTS");
    }
    const coupon = await Coupon.findByIdAndUpdate(request.params.couponId, parsed.data, { returnDocument: "after", runValidators: true });
    if (!coupon) throw notFound("Coupon not found", "COUPON_NOT_FOUND");
    void logAdminAction(request.user!.id, "Coupon updated", coupon.code);
    return ok(response, { coupon: couponDto(coupon), message: "Coupon updated" });
  }),
);

router.delete(
  "/coupons/:couponId",
  asyncHandler(async (request: AuthRequest, response) => {
    const coupon = await Coupon.findByIdAndDelete(request.params.couponId);
    if (!coupon) throw notFound("Coupon not found", "COUPON_NOT_FOUND");
    void logAdminAction(request.user!.id, "Coupon deleted", coupon.code);
    return response.status(204).send();
  }),
);

router.get(
  "/riders",
  asyncHandler(async (_request, response) => {
    const riders = await User.find({ role: "RIDER" }).sort({ createdAt: -1 });

    // Aggregate total deliveries and earnings per rider from delivered orders.
    const riderIds = riders.map((r) => r._id);
    const stats = await Order.aggregate([
      { $match: { riderId: { $in: riderIds }, status: "DELIVERED" } },
      { $group: { _id: "$riderId", totalDeliveries: { $sum: 1 }, totalEarnings: { $sum: "$deliveryFee" } } },
    ]);
    const statsByRider = new Map(stats.map((s) => [s._id.toString(), { totalDeliveries: s.totalDeliveries, totalEarnings: s.totalEarnings }]));

    const restaurants = await Restaurant.find({ riderIds: { $in: riderIds } }).select("name riderIds");
    const restaurantsByRider = new Map<string, string[]>();
    for (const restaurant of restaurants) {
      for (const riderId of restaurant.riderIds) {
        const key = riderId.toString();
        const list = restaurantsByRider.get(key) ?? [];
        list.push(restaurant.name);
        restaurantsByRider.set(key, list);
      }
    }

    return ok(response, {
      riders: riders.map((r) => {
        const riderStats = statsByRider.get(r._id.toString());
        return {
          id: r._id.toString(),
          name: r.name,
          phone: r.phone,
          email: r.email,
          riderStatus: r.riderStatus,
          riderApproval: r.riderApproval,
          vehicleType: r.vehicleType,
          vehicleNumber: r.vehicleNumber,
          deliveryArea: r.deliveryArea,
          todayDeliveries: r.todayDeliveries,
          todayEarnings: r.todayEarnings ?? 0,
          totalDeliveries: riderStats?.totalDeliveries ?? 0,
          totalEarnings: riderStats?.totalEarnings ?? 0,
          restaurantNames: restaurantsByRider.get(r._id.toString()) ?? [],
          createdAt: r.createdAt,
        };
      }),
    });
  }),
);

router.patch(
  "/riders/:riderId",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ riderApproval: z.enum(["APPROVED", "REJECTED"]) }).safeParse(request.body);
    if (!parsed.success) throw badRequest("riderApproval must be APPROVED or REJECTED", "VALIDATION_ERROR");
    const rider = await User.findOneAndUpdate(
      { _id: request.params.riderId, role: "RIDER" },
      { $set: { riderApproval: parsed.data.riderApproval } },
      { returnDocument: "after" },
    );
    if (!rider) throw notFound("Rider not found", "NOT_FOUND");
    void logAdminAction(request.user!.id, `Rider ${parsed.data.riderApproval.toLowerCase()}`, rider.name);
    void notifyUsers([rider._id.toString()], {
      type: "RIDER_APPROVAL",
      title: parsed.data.riderApproval === "APPROVED" ? "Your rider account is approved" : "Your rider account was rejected",
      body: parsed.data.riderApproval === "APPROVED" ? "Turn yourself online to start receiving deliveries." : "Contact support if you think this is a mistake.",
      url: "/profile",
    }).catch(() => undefined);
    return ok(response, { rider: { id: rider._id.toString(), name: rider.name, riderApproval: rider.riderApproval } });
  }),
);

router.get(
  "/metrics",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ from: z.string().optional(), to: z.string().optional() }).safeParse(request.query);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const range = parsed.success ? dateRangeFilter(parsed.data.from, parsed.data.to) : null;
    const orderFilter: Record<string, unknown> = range ? { createdAt: range } : {};
    const revenueMatch: Record<string, unknown> = range ? { status: "DELIVERED", createdAt: range } : { status: "DELIVERED" };
    const sevenDaysStart = new Date();
    sevenDaysStart.setHours(0, 0, 0, 0);
    sevenDaysStart.setDate(sevenDaysStart.getDate() - 6);
    const [
      totalOrders,
      todayOrders,
      rangeOrders,
      activeOrders,
      restaurants,
      customers,
      revenue,
      rangeRevenue,
      pendingRiders,
      onlineRiders,
      openHelpTickets,
      pendingMenuItems,
      todayRevenue,
      deliveredCount,
      dailyRows,
      topRestaurantRows,
    ] = await Promise.all([
      Order.countDocuments({}),
      Order.countDocuments({ createdAt: { $gte: todayStart } }),
      range ? Order.countDocuments(orderFilter) : Promise.resolve(null),
      Order.countDocuments({ status: { $in: ["PLACED", "CONFIRMED", "PREPARING", "READY", "PICKED_UP", "OUT_FOR_DELIVERY"] } }),
      Restaurant.countDocuments({ isActive: true }),
      User.countDocuments({ role: "CUSTOMER" }),
      Order.aggregate([{ $match: { status: "DELIVERED" } }, { $group: { _id: null, total: { $sum: "$total" } } }]),
      Order.aggregate([{ $match: revenueMatch }, { $group: { _id: null, total: { $sum: "$total" } } }]),
      User.countDocuments({ role: "RIDER", riderApproval: "PENDING" }),
      User.countDocuments({ role: "RIDER", riderApproval: "APPROVED", riderStatus: { $in: ["ONLINE", "BUSY"] } }),
      HelpTicket.countDocuments({ status: "OPEN" }),
      MenuItem.countDocuments({ approvalStatus: "PENDING" }),
      Order.aggregate([{ $match: { status: "DELIVERED", createdAt: { $gte: todayStart } } }, { $group: { _id: null, total: { $sum: "$total" } } }]),
      Order.countDocuments({ status: "DELIVERED" }),
      Order.aggregate([
        { $match: { createdAt: { $gte: sevenDaysStart } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "Asia/Kolkata" } },
            orders: { $sum: 1 },
            revenue: { $sum: { $cond: [{ $eq: ["$status", "DELIVERED"] }, "$total", 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Order.aggregate([
        { $match: { status: "DELIVERED" } },
        { $group: { _id: "$restaurantName", orders: { $sum: 1 }, revenue: { $sum: "$total" } } },
        { $sort: { revenue: -1 } },
        { $limit: 5 },
      ]),
    ]);
    const dailyMap = new Map(dailyRows.map((row: any) => [row._id, row]));
    const daily = Array.from({ length: 7 }, (_, index) => {
      const day = new Date(sevenDaysStart);
      day.setDate(sevenDaysStart.getDate() + index);
      const key = day.toISOString().slice(0, 10);
      const row: any = dailyMap.get(key);
      return { date: key, orders: row?.orders ?? 0, revenue: row?.revenue ?? 0 };
    });
    return ok(response, {
      metrics: {
        totalOrders,
        todayOrders,
        rangeOrders,
        activeOrders,
        restaurants,
        customers,
        revenue: revenue[0]?.total ?? 0,
        rangeRevenue: range ? (rangeRevenue[0]?.total ?? 0) : null,
        pendingRiders,
        onlineRiders,
        openHelpTickets,
        pendingMenuItems,
        todayRevenue: todayRevenue[0]?.total ?? 0,
        avgOrderValue: deliveredCount > 0 ? Math.round((revenue[0]?.total ?? 0) / deliveredCount) : 0,
        daily,
        topRestaurants: topRestaurantRows.map((row: any) => ({ name: row._id, orders: row.orders, revenue: row.revenue })),
        from: parsed.success ? parsed.data.from ?? null : null,
        to: parsed.success ? parsed.data.to ?? null : null,
      },
    });
  }),
);

/* ===== Admin notification send (Plan 13) ===== */

const notificationSendLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => config.env === "test",
  message: { success: false, message: "Too many notification sends, please wait", code: "RATE_LIMITED" },
});

const notificationSendSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(80, "Title is too long"),
  body: z.string().trim().min(1, "Body is required").max(200, "Body is too long"),
  type: z.enum([...NOTIFICATION_TYPES] as [string, ...string[]]).default("ANNOUNCEMENT"),
  url: z.string().trim().max(200).optional(),
  tag: z.string().trim().max(120).optional(),
  test: z.boolean().optional().default(false),
});

router.get(
  "/notifications/audit",
  asyncHandler(async (_request, response) => {
    const audits = await NotificationAudit.find().sort({ createdAt: -1 }).limit(30).lean();
    const senderIds = [...new Set(audits.map((audit) => audit.sentBy.toString()))];
    const senders = await User.find({ _id: { $in: senderIds } }).select("name email").lean();
    const senderById = new Map(senders.map((sender) => [sender._id.toString(), sender]));
    return ok(response, {
      audits: audits.map((audit) => {
        const sender = senderById.get(audit.sentBy.toString());
        return {
          id: audit._id.toString(),
          sentBy: {
            id: audit.sentBy.toString(),
            name: sender?.name ?? "Admin",
            email: sender?.email ?? "",
          },
          type: audit.type,
          title: audit.title,
          body: audit.body,
          url: audit.url,
          test: audit.test,
          targeted: audit.targeted,
          sent: audit.sent,
          failed: audit.failed,
          removed: audit.removed,
          createdAt: audit.createdAt,
        };
      }),
    });
  }),
);

router.post(
  "/notifications/send",
  notificationSendLimiter,
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = notificationSendSchema.safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");

    const type = parsed.data.type as (typeof NOTIFICATION_TYPES)[number];
    const defaultUrl = type === "PROMOTION" ? "/restaurants" : "/";
    const url = parsed.data.url ? normalizeNotificationUrl(parsed.data.url) : defaultUrl;
    if (!url) throw badRequest("Destination must be an allowed internal route", "INVALID_NOTIFICATION_URL");

    if (!isPushEnabled()) {
      throw new ApiError(503, "Push notifications are not configured on this server", "PUSH_NOT_CONFIGURED");
    }

    const payload = {
      type,
      title: parsed.data.title,
      body: parsed.data.body,
      url,
      tag: parsed.data.tag,
    };

    const result = parsed.data.test
      ? await sendPushToUser(request.user!.id, payload, { ignorePreferences: true })
      : await sendPushToCustomers(payload);

    await recordAdminNotificationAudit({
      sentBy: request.user!.id,
      type,
      title: parsed.data.title,
      body: parsed.data.body,
      url,
      test: parsed.data.test,
      result,
    });

    return ok(response, {
      message: parsed.data.test ? "Test notification sent" : "Notification sent",
      result,
    });
  }),
);

router.post(
  "/reorder/run",
  asyncHandler(async (_request, response) => {
    const result = await runReorderNotifications();
    return ok(response, { message: "Reorder notifications processed", ...result });
  }),
);

const adminHelpTicketDto = async (ticket: any) => {
  const [customer, restaurant] = await Promise.all([
    User.findById(ticket.customerId).select("name").lean(),
    Restaurant.findById(ticket.restaurantId).select("name").lean(),
  ]);
  return {
    id: ticket._id.toString(),
    customerId: ticket.customerId.toString(),
    customerName: (customer as any)?.name ?? "Customer",
    restaurantId: ticket.restaurantId.toString(),
    restaurantName: (restaurant as any)?.name ?? "Restaurant",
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
  };
};

router.get(
  "/help-tickets",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ status: z.enum(["OPEN", "RESOLVED"]).optional(), from: z.string().optional(), to: z.string().optional() }).safeParse(request.query);
    const filter: Record<string, unknown> = parsed.success && parsed.data.status ? { status: parsed.data.status } : {};
    const range = parsed.success ? dateRangeFilter(parsed.data.from, parsed.data.to) : null;
    if (range) filter.createdAt = range;
    const tickets = await HelpTicket.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    // Batch lookups — the old per-ticket queries were an N+1 hotspot.
    const customerIds = [...new Set(tickets.map((t: any) => t.customerId.toString()))];
    const restaurantIds = [...new Set(tickets.map((t: any) => t.restaurantId.toString()))];
    const [customers, restaurants] = await Promise.all([
      User.find({ _id: { $in: customerIds } }).select("name").lean(),
      Restaurant.find({ _id: { $in: restaurantIds } }).select("name").lean(),
    ]);
    const customerName = new Map(customers.map((c: any) => [c._id.toString(), c.name]));
    const restaurantName = new Map(restaurants.map((r: any) => [r._id.toString(), r.name]));
    const dtos = tickets.map((ticket: any) => ({
      id: ticket._id.toString(),
      customerId: ticket.customerId.toString(),
      customerName: customerName.get(ticket.customerId.toString()) ?? "Customer",
      restaurantId: ticket.restaurantId.toString(),
      restaurantName: restaurantName.get(ticket.restaurantId.toString()) ?? "Restaurant",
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
    }));
    return ok(response, { tickets: dtos });
  }),
);

router.post(
  "/help-tickets/:id/replies",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ message: z.string().trim().min(1, "Message is required").max(1000) }).safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const ticket = await HelpTicket.findById(request.params.id);
    if (!ticket) throw notFound("Help ticket not found", "HELP_TICKET_NOT_FOUND");
    ticket.replies.push({ authorRole: "ADMIN", authorId: request.user!.id as any, message: parsed.data.message });
    await ticket.save();
    void logAdminAction(request.user!.id, "Help reply sent", ticket.subject);
    void notifyUsers([ticket.customerId.toString()], {
      type: "HELP_REPLY",
      title: "Support replied to your help request",
      body: parsed.data.message.slice(0, 140),
      url: "/help",
    }).catch(() => undefined);
    void notifyRestaurantOwner(ticket.restaurantId.toString(), {
      type: "HELP_REPLY",
      title: "Admin replied to a help ticket",
      body: `${ticket.subject}: ${parsed.data.message.slice(0, 120)}`,
      url: "/help",
    });
    return ok(response, { ticket: await adminHelpTicketDto(ticket) });
  }),
);

router.patch(
  "/help-tickets/:id/status",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ status: z.enum(["OPEN", "RESOLVED"]) }).safeParse(request.body);
    if (!parsed.success) throw badRequest("Invalid status", "VALIDATION_ERROR");
    const ticket = await HelpTicket.findByIdAndUpdate(request.params.id, { status: parsed.data.status }, { returnDocument: "after" });
    if (!ticket) throw notFound("Help ticket not found", "HELP_TICKET_NOT_FOUND");
    void logAdminAction(request.user!.id, `Help ticket ${parsed.data.status.toLowerCase()}`, ticket.subject);
    return ok(response, { ticket: await adminHelpTicketDto(ticket) });
  }),
);

router.get(
  "/logs",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ from: z.string().optional(), to: z.string().optional(), limit: z.coerce.number().min(1).max(200).optional().default(100) }).safeParse(request.query);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const filter: Record<string, unknown> = {};
    const range = dateRangeFilter(parsed.data.from, parsed.data.to);
    if (range) filter.createdAt = range;
    const logs = await AdminLog.find(filter).sort({ createdAt: -1 }).limit(parsed.data.limit).lean();
    const adminIds = [...new Set(logs.map((log) => log.adminId.toString()))];
    const admins = await User.find({ _id: { $in: adminIds } }).select("name email").lean();
    const adminById = new Map(admins.map((admin) => [admin._id.toString(), admin]));
    return ok(response, {
      logs: logs.map((log: any) => ({
        id: log._id.toString(),
        adminName: adminById.get(log.adminId.toString())?.name ?? "Admin",
        action: log.action,
        detail: log.detail,
        createdAt: log.createdAt,
      })),
    });
  }),
);

/* ===== Menu approval and full admin control ===== */

router.get(
  "/menu",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ status: z.enum(["ALL", "PENDING", "APPROVED", "REJECTED"]).optional() }).safeParse(request.query);
    if (!parsed.success) throw badRequest("Invalid status filter", "VALIDATION_ERROR");
    const status = parsed.data.status ?? "ALL";
    const statusFilter = status === "ALL" ? {} : { approvalStatus: status };
    const [categories, items, restaurants] = await Promise.all([
      MenuCategory.find(statusFilter).sort({ createdAt: -1 }).limit(500).lean(),
      MenuItem.find(statusFilter).sort({ createdAt: -1 }).limit(500).lean(),
      Restaurant.find().select("name").lean(),
    ]);
    const restaurantName = new Map(restaurants.map((restaurant) => [restaurant._id.toString(), restaurant.name]));
    return ok(response, {
      categories: categories.map((category) => ({
        id: category._id.toString(),
        restaurantId: category.restaurantId.toString(),
        restaurantName: restaurantName.get(category.restaurantId.toString()) ?? "Restaurant",
        name: category.name,
        sortOrder: category.sortOrder,
        approvalStatus: category.approvalStatus ?? "APPROVED",
        createdAt: (category as any).createdAt,
      })),
      items: items.map((item) => ({
        id: item._id.toString(),
        restaurantId: item.restaurantId.toString(),
        restaurantName: restaurantName.get(item.restaurantId.toString()) ?? "Restaurant",
        categoryId: item.categoryId.toString(),
        name: item.name,
        description: item.description ?? "",
        price: item.price,
        image: item.image,
        isVeg: item.isVeg,
        isAvailable: item.isAvailable,
        isPopular: item.isPopular,
        isRecommended: item.isRecommended ?? false,
        prepTime: item.prepTime ?? 15,
        approvalStatus: item.approvalStatus ?? "APPROVED",
        createdAt: (item as any).createdAt,
      })),
    });
  }),
);

router.patch(
  "/menu/categories/:categoryId",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(80).optional(),
        sortOrder: z.coerce.number().min(0).max(999).optional(),
        approvalStatus: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
      })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const category = await MenuCategory.findByIdAndUpdate(request.params.categoryId, parsed.data, { returnDocument: "after", runValidators: true });
    if (!category) throw notFound("Category not found", "CATEGORY_NOT_FOUND");
    void logAdminAction(request.user!.id, "Menu category updated", `${category.name} · ${category.approvalStatus}`);
    if (parsed.data.approvalStatus) {
      void notifyRestaurantOwner(category.restaurantId.toString(), {
        type: "MENU_REVIEW",
        title: `Category ${parsed.data.approvalStatus.toLowerCase()} · ${category.name}`,
        body: parsed.data.approvalStatus === "APPROVED" ? "Your category is now visible to customers." : "Review the category in your menu.",
        url: "/menu",
      });
    }
    return ok(response, {
      category: {
        id: category._id.toString(),
        restaurantId: category.restaurantId.toString(),
        name: category.name,
        sortOrder: category.sortOrder,
        approvalStatus: category.approvalStatus ?? "APPROVED",
      },
    });
  }),
);

router.delete(
  "/menu/categories/:categoryId",
  asyncHandler(async (request: AuthRequest, response) => {
    const category = await MenuCategory.findByIdAndDelete(request.params.categoryId);
    if (!category) throw notFound("Category not found", "CATEGORY_NOT_FOUND");
    await MenuItem.deleteMany({ categoryId: category._id });
    void logAdminAction(request.user!.id, "Menu category deleted", category.name);
    return response.status(204).send();
  }),
);

router.patch(
  "/menu/items/:itemId",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(120).optional(),
        description: z.string().trim().max(700).optional(),
        price: z.coerce.number().min(0).optional(),
        image: z.string().trim().max(2000).optional(),
        categoryId: z.string().optional(),
        isVeg: z.boolean().optional(),
        isAvailable: z.boolean().optional(),
        isPopular: z.boolean().optional(),
        isRecommended: z.boolean().optional(),
        prepTime: z.coerce.number().min(1).max(120).optional(),
        approvalStatus: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
      })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const item = await MenuItem.findByIdAndUpdate(request.params.itemId, parsed.data, { returnDocument: "after", runValidators: true });
    if (!item) throw notFound("Menu item not found", "MENU_ITEM_NOT_FOUND");
    void logAdminAction(request.user!.id, "Menu item updated", `${item.name} · ${item.approvalStatus}`);
    if (parsed.data.approvalStatus) {
      void notifyRestaurantOwner(item.restaurantId.toString(), {
        type: "MENU_REVIEW",
        title: `Item ${parsed.data.approvalStatus.toLowerCase()} · ${item.name}`,
        body: parsed.data.approvalStatus === "APPROVED" ? "Your item is now live on the menu." : "Review the item in your menu.",
        url: "/menu",
      });
    }
    return ok(response, {
      item: {
        id: item._id.toString(),
        restaurantId: item.restaurantId.toString(),
        categoryId: item.categoryId.toString(),
        name: item.name,
        description: item.description ?? "",
        price: item.price,
        image: item.image,
        isVeg: item.isVeg,
        isAvailable: item.isAvailable,
        isPopular: item.isPopular,
        isRecommended: item.isRecommended ?? false,
        prepTime: item.prepTime ?? 15,
        approvalStatus: item.approvalStatus ?? "APPROVED",
      },
    });
  }),
);

router.delete(
  "/menu/items/:itemId",
  asyncHandler(async (request: AuthRequest, response) => {
    const item = await MenuItem.findByIdAndDelete(request.params.itemId);
    if (!item) throw notFound("Menu item not found", "MENU_ITEM_NOT_FOUND");
    void logAdminAction(request.user!.id, "Menu item deleted", item.name);
    return response.status(204).send();
  }),
);

router.delete(
  "/orders/:orderId",
  asyncHandler(async (request: AuthRequest, response) => {
    const order = await Order.findByIdAndDelete(request.params.orderId);
    if (!order) throw notFound("Order not found", "ORDER_NOT_FOUND");
    if (order.riderId) {
      await User.updateOne(
        { _id: order.riderId, currentOrderId: order._id },
        { $unset: { currentOrderId: 1 }, $set: { riderStatus: "ONLINE" } },
      );
    }
    void logAdminAction(request.user!.id, "Order deleted", order.orderNumber);
    return response.status(204).send();
  }),
);

export default router;
