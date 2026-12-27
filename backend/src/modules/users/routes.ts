import { Router } from "express";
import { z } from "zod";
import { authenticate, authorize, type AuthRequest } from "../../middleware/auth.js";
import { Address } from "../../models/Address.js";
import { HelpTicket } from "../../models/HelpTicket.js";
import { Order } from "../../models/Order.js";
import { UserNotification } from "../../models/UserNotification.js";
import { notifyAdmins, notifyRestaurantOwner } from "../../services/inbox.js";
import { asyncHandler, badRequest, notFound, ok } from "../../utils/errors.js";

const router = Router();

const addressSchema = z.object({
  label: z.enum(["Home", "Work", "Other"]),
  formattedAddress: z.string().trim().min(5, "Enter the full address").max(300),
  pincode: z.string().regex(/^\d{6}$/, "Enter a valid 6-digit pincode"),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  locality: z.string().trim().max(80).optional(),
  latitude: z.number().gte(-90).lte(90).optional(),
  longitude: z.number().gte(-180).lte(180).optional(),
  isDefault: z.boolean().optional(),
});

router.use(authenticate, authorize("CUSTOMER"));

const addressDto = (address: any) => ({
  id: address._id.toString(),
  label: address.label,
  formattedAddress: address.formattedAddress,
  pincode: address.pincode,
  city: address.city ?? "",
  state: address.state ?? "",
  locality: address.locality ?? "",
  latitude: address.latitude,
  longitude: address.longitude,
  isDefault: address.isDefault,
});

router.get("/addresses", asyncHandler(async (request: AuthRequest, response) => {
  const addresses = await Address.find({ userId: request.user!.id }).sort({ isDefault: -1, updatedAt: -1 });
  return ok(response, { addresses: addresses.map(addressDto) });
}));

router.post("/addresses", asyncHandler(async (request: AuthRequest, response) => {
  const parsed = addressSchema.safeParse(request.body);
  if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
  const { isDefault, ...data } = parsed.data;
  if (isDefault) await Address.updateMany({ userId: request.user!.id }, { $set: { isDefault: false } });
  const address = await Address.create({ ...data, isDefault: Boolean(isDefault), userId: request.user!.id });
  return ok(response, { address: addressDto(address) }, 201);
}));

router.patch("/addresses/:id", asyncHandler(async (request: AuthRequest, response) => {
  const parsed = addressSchema.partial().safeParse(request.body);
  if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
  if (parsed.data.isDefault) await Address.updateMany({ userId: request.user!.id, _id: { $ne: request.params.id } }, { $set: { isDefault: false } });
  const address = await Address.findOneAndUpdate({ _id: request.params.id, userId: request.user!.id }, parsed.data, { returnDocument: "after", runValidators: true });
  if (!address) throw notFound("Address not found", "ADDRESS_NOT_FOUND");
  return ok(response, { address: addressDto(address) });
}));

router.delete("/addresses/:id", asyncHandler(async (request: AuthRequest, response) => {
  const address = await Address.findOneAndDelete({ _id: request.params.id, userId: request.user!.id });
  if (!address) throw notFound("Address not found", "ADDRESS_NOT_FOUND");
  return response.status(204).send();
}));

router.get("/notifications", asyncHandler(async (request: AuthRequest, response) => {
  const notifications = await UserNotification.find({ userId: request.user!.id }).sort({ createdAt: -1 }).limit(50).lean();
  return ok(response, {
    notifications: notifications.map((n: any) => ({
      id: n._id.toString(),
      type: n.type,
      title: n.title,
      body: n.body,
      imageUrl: n.imageUrl,
      deepLinkUrl: n.deepLinkUrl,
      readAt: n.readAt,
      createdAt: n.createdAt,
    })),
  });
}));

const helpTicketDto = (ticket: any) => ({
  id: ticket._id.toString(),
  customerId: ticket.customerId.toString(),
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
    const tickets = await HelpTicket.find({ customerId: request.user!.id }).sort({ createdAt: -1 }).limit(50);
    return ok(response, { tickets: tickets.map(helpTicketDto) });
  }),
);

router.post(
  "/help-tickets",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z
      .object({
        orderId: z.string().optional(),
        restaurantId: z.string().optional(),
        subject: z.string().trim().min(2, "Subject is required").max(120),
        message: z.string().trim().min(5, "Message is required").max(1000),
      })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");

    let restaurantId = parsed.data.restaurantId;
    let orderNumber = "";
    if (parsed.data.orderId) {
      const order = await Order.findOne({ _id: parsed.data.orderId, customerId: request.user!.id });
      if (!order) throw notFound("Order not found", "ORDER_NOT_FOUND");
      restaurantId = order.restaurantId.toString();
      orderNumber = order.orderNumber;
    }
    if (!restaurantId) throw badRequest("restaurantId or orderId is required", "VALIDATION_ERROR");

    const ticket = await HelpTicket.create({
      customerId: request.user!.id,
      restaurantId,
      orderId: parsed.data.orderId ?? null,
      orderNumber,
      subject: parsed.data.subject,
      message: parsed.data.message,
    });
    void notifyRestaurantOwner(restaurantId, {
      type: "HELP_TICKET",
      title: "New customer help request",
      body: `${ticket.subject}${orderNumber ? ` · ${orderNumber}` : ""}`,
      url: "/help",
    });
    void notifyAdmins({
      type: "HELP_TICKET",
      title: "New customer help request",
      body: `${ticket.subject}${orderNumber ? ` · ${orderNumber}` : ""}`,
      url: "/admin/help",
    });
    return ok(response, { ticket: helpTicketDto(ticket) }, 201);
  }),
);

router.post(
  "/help-tickets/:id/replies",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ message: z.string().trim().min(1, "Message is required").max(1000) }).safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const ticket = await HelpTicket.findOne({ _id: request.params.id, customerId: request.user!.id });
    if (!ticket) throw notFound("Help ticket not found", "HELP_TICKET_NOT_FOUND");
    ticket.replies.push({ authorRole: "CUSTOMER", authorId: request.user!.id as any, message: parsed.data.message });
    await ticket.save();
    void notifyRestaurantOwner(ticket.restaurantId.toString(), {
      type: "HELP_REPLY",
      title: "Customer replied to a help ticket",
      body: `${ticket.subject}: ${parsed.data.message.slice(0, 120)}`,
      url: "/help",
    });
    void notifyAdmins({
      type: "HELP_REPLY",
      title: "Customer replied to a help ticket",
      body: `${ticket.subject}: ${parsed.data.message.slice(0, 120)}`,
      url: "/admin/help",
    });
    return ok(response, { ticket: helpTicketDto(ticket) });
  }),
);

export default router;
