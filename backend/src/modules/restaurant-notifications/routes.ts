import { Router } from "express";
import multer from "multer";
import sharp from "sharp";
import { z } from "zod";
import { authenticate, authorize, type AuthRequest } from "../../middleware/auth.js";
import { NotificationBanner } from "../../models/NotificationBanner.js";
import { NotificationPushLog } from "../../models/NotificationPushLog.js";
import { Restaurant } from "../../models/Restaurant.js";
import { imageService } from "../../services/images.js";
import { sendPushToCustomers } from "../../services/push.js";
import { asyncHandler, badRequest, notFound, ok } from "../../utils/errors.js";
import { sniffImageType } from "../../services/images.js";
import { istDateString, nextMidnightIstIso } from "../../utils/ist.js";
import { normalizeNotificationUrl } from "../../utils/notification.js";

const router = Router();
router.use(authenticate, authorize("RESTAURANT"));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

const ALLOWED_BANNER_TYPES = ["image/jpeg", "image/png", "image/webp"];

async function ownedRestaurant(request: AuthRequest) {
  return Restaurant.findOne({ ownerId: request.user!.id });
}

function bannerDto(banner: any) {
  return {
    id: banner._id.toString(),
    restaurantId: banner.restaurantId ? banner.restaurantId.toString() : null,
    createdByRole: banner.createdByRole,
    title: banner.title,
    description: banner.description,
    imageUrl: banner.imageUrl,
    deepLinkUrl: banner.deepLinkUrl,
    isActive: banner.isActive,
    lastPushedAt: banner.lastPushedAt,
    totalPushes: banner.totalPushes,
    createdAt: banner.createdAt,
    updatedAt: banner.updatedAt,
  };
}

async function optimizeBanner(buffer: Buffer): Promise<Buffer> {
  let quality = 80;
  let output = await sharp(buffer).rotate().resize({ width: 1024, withoutEnlargement: true }).webp({ quality }).toBuffer();
  while (output.length > 150 * 1024 && quality > 40) {
    quality -= 5;
    output = await sharp(buffer).rotate().resize({ width: 1024, withoutEnlargement: true }).webp({ quality }).toBuffer();
  }
  return output;
}

async function handleImageUpload(request: AuthRequest, file: Express.Multer.File | undefined, previousKey: string | null) {
  if (!file) return { imageUrl: undefined as string | undefined, imageStorageKey: undefined as string | undefined };
  const mimeType = sniffImageType(file.buffer, file.mimetype);
  if (!ALLOWED_BANNER_TYPES.includes(mimeType)) throw badRequest("Only JPEG, PNG or WebP images are allowed", "INVALID_IMAGE_TYPE");
  const optimized = await optimizeBanner(file.buffer);
  const uploaded = await imageService.upload(optimized, { folder: "notification-banners", fileName: file.originalname, mimeType: "image/webp" });
  if (uploaded.url.startsWith("/")) {
    const host = request.get("host") ?? `localhost:${process.env.PORT ?? 5000}`;
    uploaded.url = `${request.protocol}://${host}${uploaded.url}`;
  }
  // delete previous image if replaced
  if (previousKey) {
    await imageService.delete(previousKey).catch(() => undefined);
  }
  return { imageUrl: uploaded.url, imageStorageKey: uploaded.fileId };
}

// GET /api/v1/restaurant/notifications
router.get(
  "/",
  asyncHandler(async (request: AuthRequest, response) => {
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    const banners = await NotificationBanner.find({ restaurantId: restaurant._id }).sort({ createdAt: -1 });
    const today = istDateString();
    const usedToday = await NotificationPushLog.countDocuments({
      restaurantId: restaurant._id,
      pushedByRole: "RESTAURANT",
      pushDateIst: today,
    });
    const limit = 5;
    return ok(response, {
      banners: banners.map(bannerDto),
      quota: { usedToday, limit, remainingToday: Math.max(0, limit - usedToday), resetsAt: nextMidnightIstIso() },
    });
  }),
);

// POST /api/v1/restaurant/notifications
router.post(
  "/",
  upload.single("file"),
  asyncHandler(async (request: AuthRequest, response) => {
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    const parsed = z
      .object({
        title: z.string().trim().min(2).max(60),
        description: z.string().trim().min(1).max(140),
        deepLinkUrl: z.string().trim().max(300).optional().default(""),
        pushNow: z
          .union([z.boolean(), z.string()])
          .optional()
          .transform((v) => v === true || v === "true" || v === "1"),
      })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    if (!request.file) throw badRequest("Attach a banner image", "VALIDATION_ERROR");
    const normalizedLink = parsed.data.deepLinkUrl ? normalizeNotificationUrl(parsed.data.deepLinkUrl) : null;
    if (parsed.data.deepLinkUrl && !normalizedLink) throw badRequest("Invalid deep link", "VALIDATION_ERROR");

    const { imageUrl, imageStorageKey } = await handleImageUpload(request, request.file, null);

    const banner = await NotificationBanner.create({
      restaurantId: restaurant._id,
      createdByRole: "RESTAURANT",
      title: parsed.data.title,
      description: parsed.data.description,
      imageUrl: imageUrl ?? "",
      imageStorageKey: imageStorageKey ?? "",
      deepLinkUrl: normalizedLink ?? "",
      isActive: true,
    });

    if (parsed.data.pushNow) {
      await triggerPush(banner, restaurant._id, request.user!.id, "RESTAURANT", response);
      return;
    }

    return ok(response, { banner: bannerDto(banner), pushed: false }, 201);
  }),
);

// PATCH /api/v1/restaurant/notifications/:id
router.patch(
  "/:id",
  upload.single("file"),
  asyncHandler(async (request: AuthRequest, response) => {
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    const banner = await NotificationBanner.findOne({ _id: request.params.id, restaurantId: restaurant._id });
    if (!banner) throw notFound("Banner not found", "BANNER_NOT_FOUND");

    const parsed = z
      .object({
        title: z.string().trim().min(2).max(60).optional(),
        description: z.string().trim().min(1).max(140).optional(),
        deepLinkUrl: z.string().trim().max(300).optional(),
        isActive: z.boolean().optional(),
      })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");

    if (parsed.data.title !== undefined) banner.title = parsed.data.title;
    if (parsed.data.description !== undefined) banner.description = parsed.data.description;
    if (parsed.data.isActive !== undefined) banner.isActive = parsed.data.isActive;
    if (parsed.data.deepLinkUrl !== undefined) {
      const normalized = parsed.data.deepLinkUrl ? normalizeNotificationUrl(parsed.data.deepLinkUrl) : null;
      if (parsed.data.deepLinkUrl && !normalized) throw badRequest("Invalid deep link", "VALIDATION_ERROR");
      banner.deepLinkUrl = normalized ?? "";
    }

    if (request.file) {
      const { imageUrl, imageStorageKey } = await handleImageUpload(request, request.file, banner.imageStorageKey || null);
      if (imageUrl) banner.imageUrl = imageUrl;
      if (imageStorageKey) banner.imageStorageKey = imageStorageKey;
    }

    await banner.save();
    return ok(response, { banner: bannerDto(banner), message: "Banner updated" });
  }),
);

// DELETE
router.delete(
  "/:id",
  asyncHandler(async (request: AuthRequest, response) => {
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    const banner = await NotificationBanner.findOne({ _id: request.params.id, restaurantId: restaurant._id });
    if (!banner) throw notFound("Banner not found", "BANNER_NOT_FOUND");
    if (banner.imageStorageKey) await imageService.delete(banner.imageStorageKey).catch(() => undefined);
    await banner.deleteOne();
    return response.status(204).send();
  }),
);

// POST /:id/push
router.post(
  "/:id/push",
  asyncHandler(async (request: AuthRequest, response) => {
    const restaurant = await ownedRestaurant(request);
    if (!restaurant) throw badRequest("Complete your restaurant profile first", "RESTAURANT_PROFILE_REQUIRED");
    const banner = await NotificationBanner.findOne({ _id: request.params.id, restaurantId: restaurant._id });
    if (!banner) throw notFound("Banner not found", "BANNER_NOT_FOUND");
    if (!banner.isActive) throw badRequest("Banner is disabled", "BANNER_DISABLED");
    await triggerPush(banner, restaurant._id, request.user!.id, "RESTAURANT", response);
    return; // triggerPush sends response
  }),
);

async function triggerPush(banner: any, restaurantId: any, userId: string, role: "RESTAURANT" | "ADMIN", response: any) {
  // cooldown 30s
  if (banner.lastPushedAt && Date.now() - new Date(banner.lastPushedAt).getTime() < 30_000) {
    response.status(429).json({ success: false, message: "Please wait 30 seconds before pushing this banner again", code: "PUSH_COOLDOWN" });
    return;
  }
  // quota for restaurant role
  if (role === "RESTAURANT") {
    const today = istDateString();
    const used = await NotificationPushLog.countDocuments({ restaurantId, pushedByRole: "RESTAURANT", pushDateIst: today });
    if (used >= 5) {
      response.status(429).json({ success: false, message: "Daily push limit reached (5 per day)", code: "PUSH_QUOTA_EXCEEDED", resetsAt: nextMidnightIstIso() });
      return;
    }
  }

  const log = await NotificationPushLog.create({
    bannerId: banner._id,
    restaurantId,
    pushedByUserId: userId,
    pushedByRole: role,
    pushDateIst: istDateString(),
    status: "QUEUED",
  });

  // Mark pushed synchronously so cooldown/double-click protection works even
  // while the async fan-out is still in flight.
  await NotificationBanner.findByIdAndUpdate(banner._id, {
    lastPushedAt: new Date(),
    $inc: { totalPushes: 1 },
  });

  const deepLink = banner.deepLinkUrl || `/restaurant/${restaurantId}`;
  // async dispatch
  void (async () => {
    try {
      const result = await sendPushToCustomers({
        type: "PROMOTION",
        title: banner.title,
        body: banner.description,
        url: deepLink,
        imageUrl: banner.imageUrl || undefined,
        tag: `banner-${banner._id.toString()}`,
      });
      const status = result.failed > 0 && result.sent > 0 ? "PARTIAL" : result.failed > 0 && result.sent === 0 ? "FAILED" : "SENT";
      await NotificationPushLog.findByIdAndUpdate(log._id, {
        status,
        recipientCount: result.recipients ?? 0,
        errorSummary: result.failed > 0 ? `${result.failed} device sends failed` : "",
      });
      // lastPushedAt and totalPushes already updated synchronously above.
    } catch (error) {
      await NotificationPushLog.findByIdAndUpdate(log._id, {
        status: "FAILED",
        errorSummary: error instanceof Error ? error.message : "Unknown error",
      });
    }
  })();

  response.status(202).json({ success: true, message: "Push queued", logId: log._id.toString() });
}

export default router;