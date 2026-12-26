import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import { authenticate, authorize, type AuthRequest } from "../../middleware/auth.js";
import { AdminLog } from "../../models/AdminLog.js";
import { NotificationBanner } from "../../models/NotificationBanner.js";
import { NotificationPushLog } from "../../models/NotificationPushLog.js";
import { Restaurant } from "../../models/Restaurant.js";
import { User } from "../../models/User.js";
import { imageService, sniffImageType } from "../../services/images.js";
import { sendPushToCustomers } from "../../services/push.js";
import { asyncHandler, badRequest, notFound, ok } from "../../utils/errors.js";
import { istDateString, nextMidnightIstIso } from "../../utils/ist.js";
import { normalizeNotificationUrl } from "../../utils/notification.js";
import sharp from "sharp";

const router = Router();
router.use(authenticate, authorize("ADMIN"));

async function logAdminAction(adminId: string, action: string, detail: string) {
  try {
    await AdminLog.create({ adminId: adminId as any, action, detail });
  } catch {
    /* logging must never break the action */
  }
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
const ALLOWED_BANNER_TYPES = ["image/jpeg", "image/png", "image/webp"];

function bannerDto(banner: any, restaurantName?: string) {
  return {
    id: banner._id.toString(),
    restaurantId: banner.restaurantId ? banner.restaurantId.toString() : null,
    restaurantName: restaurantName ?? null,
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
  let output = await sharp(buffer).rotate().resize(1024, 512, { fit: "cover" }).webp({ quality }).toBuffer();
  while (output.length > 150 * 1024 && quality > 40) {
    quality -= 5;
    output = await sharp(buffer).rotate().resize(1024, 512, { fit: "cover" }).webp({ quality }).toBuffer();
  }
  return output;
}

// GET /api/v1/admin/notifications
router.get(
  "/",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z
      .object({
        page: z.coerce.number().min(1).optional().default(1),
        limit: z.coerce.number().min(1).max(100).optional().default(20),
        restaurantId: z.string().optional(),
        status: z.enum(["all", "active", "disabled"]).optional().default("all"),
        search: z.string().trim().optional(),
      })
      .safeParse(request.query);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const { page, limit, restaurantId, status, search } = parsed.data;

    const filter: Record<string, unknown> = {};
    if (restaurantId) filter.restaurantId = restaurantId;
    if (status === "active") filter.isActive = true;
    if (status === "disabled") filter.isActive = false;
    if (search) filter.title = { $regex: search, $options: "i" };

    const total = await NotificationBanner.countDocuments(filter);
    const banners = await NotificationBanner.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const restaurantIds = [...new Set(banners.map((b: any) => b.restaurantId).filter(Boolean).map((id: any) => id.toString()))];
    const restaurants = restaurantIds.length > 0 ? await Restaurant.find({ _id: { $in: restaurantIds } }).select("name").lean() : [];
    const nameById = new Map(restaurants.map((r: any) => [r._id.toString(), r.name]));

    return ok(response, {
      banners: banners.map((b: any) => bannerDto(b, b.restaurantId ? nameById.get(b.restaurantId.toString()) : null)),
      total,
      page,
      limit,
      hasMore: page * limit < total,
    });
  }),
);

// POST /api/v1/admin/notifications (create platform-wide banner)
router.post(
  "/",
  upload.single("file"),
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z
      .object({
        title: z.string().trim().min(2).max(60),
        description: z.string().trim().min(1).max(140),
        deepLinkUrl: z.string().trim().max(300).optional().default(""),
        restaurantId: z.string().optional(),
        pushNow: z
          .union([z.boolean(), z.string()])
          .optional()
          .transform((v) => v === true || v === "true" || v === "1"),
      })
      .safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    if (!request.file) throw badRequest("Attach a banner image", "VALIDATION_ERROR");

    const mimeType = sniffImageType(request.file.buffer, request.file.mimetype);
    if (!ALLOWED_BANNER_TYPES.includes(mimeType)) throw badRequest("Only JPEG, PNG or WebP images are allowed", "INVALID_IMAGE_TYPE");

    const normalizedLink = parsed.data.deepLinkUrl ? normalizeNotificationUrl(parsed.data.deepLinkUrl) : null;
    if (parsed.data.deepLinkUrl && !normalizedLink) throw badRequest("Invalid deep link", "VALIDATION_ERROR");

    const optimized = await optimizeBanner(request.file.buffer);
    const uploaded = await imageService.upload(optimized, { folder: "notification-banners", fileName: request.file.originalname, mimeType: "image/webp" });
    let imageUrl = uploaded.url;
    if (imageUrl.startsWith("/")) {
      const host = request.get("host") ?? `localhost:${process.env.PORT ?? 5000}`;
      imageUrl = `${request.protocol}://${host}${imageUrl}`;
    }

    const banner = await NotificationBanner.create({
      restaurantId: parsed.data.restaurantId || null,
      createdByRole: "ADMIN",
      title: parsed.data.title,
      description: parsed.data.description,
      imageUrl,
      imageStorageKey: uploaded.fileId,
      deepLinkUrl: normalizedLink ?? "",
      isActive: true,
    });

    if (parsed.data.pushNow) {
      const log = await NotificationPushLog.create({
        bannerId: banner._id,
        restaurantId: banner.restaurantId,
        pushedByUserId: request.user!.id,
        pushedByRole: "ADMIN",
        pushDateIst: istDateString(),
        status: "QUEUED",
      });
      await NotificationBanner.findByIdAndUpdate(banner._id, { lastPushedAt: new Date(), $inc: { totalPushes: 1 } });
      const deepLink = banner.deepLinkUrl || (banner.restaurantId ? `/restaurant/${banner.restaurantId}` : "/");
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
          await NotificationPushLog.findByIdAndUpdate(log._id, { status, recipientCount: result.recipients ?? 0, errorSummary: result.failed > 0 ? `${result.failed} device sends failed` : "" });
        } catch (error) {
          await NotificationPushLog.findByIdAndUpdate(log._id, { status: "FAILED", errorSummary: error instanceof Error ? error.message : "Unknown error" });
        }
      })();
      void logAdminAction(request.user!.id, "Promotion sent", banner.title);
      response.status(202).json({ success: true, message: "Push queued", logId: log._id.toString(), banner: bannerDto(banner) });
      return;
    }

    void logAdminAction(request.user!.id, "Promotion created", banner.title);
    return ok(response, { banner: bannerDto(banner), message: "Banner created" }, 201);
  }),
);

// POST /api/v1/admin/notifications/:id/push
router.post(
  "/:id/push",
  asyncHandler(async (request: AuthRequest, response) => {
    const banner = await NotificationBanner.findById(request.params.id);
    if (!banner) throw notFound("Banner not found", "BANNER_NOT_FOUND");
    if (!banner.isActive) throw badRequest("Banner is disabled", "BANNER_DISABLED");

    // cooldown
    if (banner.lastPushedAt && Date.now() - new Date(banner.lastPushedAt).getTime() < 30_000) {
      response.status(429).json({ success: false, message: "Please wait 30 seconds before pushing this banner again", code: "PUSH_COOLDOWN" });
      return;
    }

    const restaurantId = banner.restaurantId;
    const log = await NotificationPushLog.create({
      bannerId: banner._id,
      restaurantId,
      pushedByUserId: request.user!.id,
      pushedByRole: "ADMIN",
      pushDateIst: istDateString(),
      status: "QUEUED",
    });

    await NotificationBanner.findByIdAndUpdate(banner._id, {
      lastPushedAt: new Date(),
      $inc: { totalPushes: 1 },
    });
    void logAdminAction(request.user!.id, "Promotion sent", banner.title);

    const deepLink = banner.deepLinkUrl || (restaurantId ? `/restaurant/${restaurantId}` : "/");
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
  }),
);

// PATCH /api/v1/admin/notifications/:id/status
router.patch(
  "/:id/status",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z.object({ isActive: z.boolean() }).safeParse(request.body);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const banner = await NotificationBanner.findByIdAndUpdate(
      request.params.id,
      { isActive: parsed.data.isActive },
      { returnDocument: "after" },
    );
    if (!banner) throw notFound("Banner not found", "BANNER_NOT_FOUND");
    void logAdminAction(request.user!.id, parsed.data.isActive ? "Promotion enabled" : "Promotion disabled", banner.title);
    return ok(response, { banner: bannerDto(banner), message: "Status updated" });
  }),
);

// DELETE /api/v1/admin/notifications/:id
router.delete(
  "/:id",
  asyncHandler(async (request: AuthRequest, response) => {
    const banner = await NotificationBanner.findById(request.params.id);
    if (!banner) throw notFound("Banner not found", "BANNER_NOT_FOUND");
    if (banner.imageStorageKey) await imageService.delete(banner.imageStorageKey).catch(() => undefined);
    await banner.deleteOne();
    void logAdminAction(request.user!.id, "Promotion deleted", banner.title);
    return response.status(204).send();
  }),
);

// GET /api/v1/admin/notifications/logs
router.get(
  "/logs",
  asyncHandler(async (request: AuthRequest, response) => {
    const parsed = z
      .object({
        page: z.coerce.number().min(1).optional().default(1),
        limit: z.coerce.number().min(1).max(100).optional().default(20),
        restaurantId: z.string().optional(),
        status: z.enum(["QUEUED", "SENT", "PARTIAL", "FAILED"]).optional(),
        from: z.string().optional(),
        to: z.string().optional(),
      })
      .safeParse(request.query);
    if (!parsed.success) throw badRequest(parsed.error.issues[0].message, "VALIDATION_ERROR");
    const { page, limit, restaurantId, status, from, to } = parsed.data;

    const filter: Record<string, unknown> = {};
    if (restaurantId) filter.restaurantId = restaurantId;
    if (status) filter.status = status;
    if (from || to) {
      const range: Record<string, unknown> = {};
      if (from) {
        const start = new Date(from);
        if (!Number.isNaN(start.getTime())) range.$gte = start;
      }
      if (to) {
        const end = new Date(to);
        if (!Number.isNaN(end.getTime())) {
          end.setHours(23, 59, 59, 999);
          range.$lte = end;
        }
      }
      if (Object.keys(range).length > 0) filter.createdAt = range;
    }

    const total = await NotificationPushLog.countDocuments(filter);
    const logs = await NotificationPushLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean();

    const bannerIds = [...new Set(logs.map((l: any) => l.bannerId.toString()))];
    const banners = bannerIds.length > 0 ? await NotificationBanner.find({ _id: { $in: bannerIds } }).select("title").lean() : [];
    const bannerTitleById = new Map(banners.map((b: any) => [b._id.toString(), b.title]));

    const restaurantIds = [...new Set(logs.map((l: any) => l.restaurantId).filter(Boolean).map((id: any) => id.toString()))];
    const restaurants = restaurantIds.length > 0 ? await Restaurant.find({ _id: { $in: restaurantIds } }).select("name").lean() : [];
    const restaurantNameById = new Map(restaurants.map((r: any) => [r._id.toString(), r.name]));

    const userIds = [...new Set(logs.map((l: any) => l.pushedByUserId.toString()))];
    const users = userIds.length > 0 ? await User.find({ _id: { $in: userIds } }).select("name").lean() : [];
    const userNameById = new Map(users.map((u: any) => [u._id.toString(), u.name]));

    return ok(response, {
      logs: logs.map((l: any) => ({
        id: l._id.toString(),
        bannerId: l.bannerId.toString(),
        bannerTitle: bannerTitleById.get(l.bannerId.toString()) ?? "Unknown",
        restaurantId: l.restaurantId ? l.restaurantId.toString() : null,
        restaurantName: l.restaurantId ? restaurantNameById.get(l.restaurantId.toString()) ?? null : null,
        pushedByUserId: l.pushedByUserId.toString(),
        pushedByName: userNameById.get(l.pushedByUserId.toString()) ?? "Unknown",
        pushedByRole: l.pushedByRole,
        pushDateIst: l.pushDateIst,
        recipientCount: l.recipientCount,
        status: l.status,
        errorSummary: l.errorSummary,
        createdAt: l.createdAt,
      })),
      total,
      page,
      limit,
      hasMore: page * limit < total,
    });
  }),
);

export default router;