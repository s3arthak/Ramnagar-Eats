import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { config } from "../../config.js";
import { authenticate, type AuthRequest } from "../../middleware/auth.js";
import { PushToken } from "../../models/PushToken.js";
import { User } from "../../models/User.js";
import { isPushEnabled } from "../../services/push.js";
import { handleTokenRegistrationWelcome } from "../../services/welcome.js";
import { asyncHandler, badRequest, notFound, ok } from "../../utils/errors.js";

const router = Router();

// Device-token registration is authenticated; limit floods per IP as well.
const tokenLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => config.env === "test",
  message: { success: false, message: "Too many device token requests, please wait", code: "RATE_LIMITED" },
});

const tokenBodySchema = z.object({
  token: z.string().trim().min(20, "Invalid device token").max(4096),
  platform: z.string().trim().max(40).optional().default("web"),
  userAgent: z.string().trim().max(300).optional().default(""),
});

/** Public push configuration (no secrets; the VAPID key is a frontend build variable). */
router.get("/config", (_request, response) => {
  return ok(response, { provider: "fcm", enabled: isPushEnabled() });
});

/** Register or refresh the caller's own FCM token. */
router.post(
  "/tokens",
  tokenLimiter,
  authenticate,
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = tokenBodySchema.safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");

    const token = await PushToken.findOneAndUpdate(
      { token: parsed.data.token },
      {
        userId: request.user!.id,
        token: parsed.data.token,
        platform: parsed.data.platform || "web",
        userAgent: parsed.data.userAgent ?? "",
        lastSeenAt: new Date(),
      },
      { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true },
    );

    if (!token) throw badRequest("Could not register device token", "TOKEN_REGISTRATION_FAILED");
    void handleTokenRegistrationWelcome(request.user!.id).catch(() => undefined);
    return ok(response, { registered: true, tokenId: token._id.toString() });
  }),
);

/** Remove the caller's own FCM token (sign-out or notifications disabled). */
router.delete(
  "/tokens",
  tokenLimiter,
  authenticate,
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ token: z.string().trim().min(20).max(4096) }).safeParse(request.body);
    if (!parsed.success) throw badRequest("Invalid device token", "VALIDATION_ERROR");

    const result = await PushToken.deleteOne({ token: parsed.data.token, userId: request.user!.id });
    return ok(response, { removed: result.deletedCount > 0 });
  }),
);

/** Current push state and preferences for the caller. */
router.get(
  "/status",
  authenticate,
  asyncHandler(async (request: AuthRequest, response) => {
    const [tokenCount, user] = await Promise.all([
      PushToken.countDocuments({ userId: request.user!.id }),
      User.findById(request.user!.id).select("notificationPrefs").lean(),
    ]);
    return ok(response, {
      enabled: isPushEnabled(),
      tokenCount,
      registered: tokenCount > 0,
      // Promotions default to on when the field is missing on older accounts.
      preferences: { promotions: user?.notificationPrefs?.promotions !== false },
    });
  }),
);

/** Notification preferences for the signed-in customer (Plan 14). */
router.get(
  "/preferences",
  authenticate,
  asyncHandler(async (request: AuthRequest, response) => {
    const user = await User.findById(request.user!.id).select("notificationPrefs").lean();
    if (!user) throw notFound("User not found", "USER_NOT_FOUND");
    return ok(response, { preferences: { promotions: user.notificationPrefs?.promotions !== false } });
  }),
);

router.patch(
  "/preferences",
  authenticate,
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ promotions: z.boolean() }).safeParse(request.body);
    if (!parsed.success) throw badRequest("promotions must be true or false", "VALIDATION_ERROR");

    const user = await User.findByIdAndUpdate(
      request.user!.id,
      { $set: { "notificationPrefs.promotions": parsed.data.promotions } },
      { returnDocument: "after", runValidators: true },
    ).select("notificationPrefs");
    if (!user) throw notFound("User not found", "USER_NOT_FOUND");

    return ok(response, {
      preferences: { promotions: Boolean(user.notificationPrefs?.promotions) },
      message: "Notification preferences updated",
    });
  }),
);

export default router;
