import { Router } from "express";
import { z } from "zod";
import { authenticate, type AuthRequest } from "../../middleware/auth.js";
import { UserNotification } from "../../models/UserNotification.js";
import { inboxDto } from "../../services/inbox.js";
import { asyncHandler, badRequest, notFound, ok } from "../../utils/errors.js";

const router = Router();
router.use(authenticate);

router.get(
  "/",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ limit: z.coerce.number().min(1).max(50).optional().default(25) }).safeParse(request.query);
    const limit = parsed.success ? parsed.data.limit : 25;
    const userId = request.user!.id;
    const [notifications, unreadCount] = await Promise.all([
      UserNotification.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean(),
      UserNotification.countDocuments({ userId, readAt: null }),
    ]);
    return ok(response, {
      notifications: notifications.map((n: any) => inboxDto(n)),
      unreadCount,
    });
  }),
);

router.get(
  "/unread-count",
  asyncHandler(async (request: AuthRequest, response) => {
    const unreadCount = await UserNotification.countDocuments({ userId: request.user!.id, readAt: null });
    return ok(response, { unreadCount });
  }),
);

router.patch(
  "/:id/read",
  asyncHandler(async (request: AuthRequest, response) => {
    const notification = await UserNotification.findOneAndUpdate(
      { _id: request.params.id, userId: request.user!.id },
      { $set: { readAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!notification) throw notFound("Notification not found", "NOTIFICATION_NOT_FOUND");
    return ok(response, { notification: inboxDto(notification) });
  }),
);

router.post(
  "/read-all",
  asyncHandler(async (request: AuthRequest, response) => {
    const result = await UserNotification.updateMany(
      { userId: request.user!.id, readAt: null },
      { $set: { readAt: new Date() } },
    );
    return ok(response, { updated: result.modifiedCount ?? 0 });
  }),
);

// Remove one notification from the list.
router.delete(
  "/:id",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ id: z.string().min(1) }).safeParse(request.params);
    if (!parsed.success) throw badRequest("Invalid notification", "VALIDATION_ERROR");
    await UserNotification.deleteOne({ _id: request.params.id, userId: request.user!.id });
    return response.status(204).send();
  }),
);

export default router;
