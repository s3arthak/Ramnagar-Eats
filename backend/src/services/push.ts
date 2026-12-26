/**
 * FCM push notification service (Plan 13).
 *
 * Uses Firebase Admin Messaging and server-only credentials from
 * backend/src/services/firebase.ts. When Firebase Admin is not configured,
 * sending is a no-op and mobile/web ordering keeps working.
 */

import { getMessaging } from "firebase-admin/messaging";
import { NotificationAudit } from "../models/NotificationAudit.js";
import { PushToken } from "../models/PushToken.js";
import { User } from "../models/User.js";
import { getFirebaseApp, isFirebaseAdminConfigured } from "./firebase.js";
import {
  INVALID_TOKEN_CODES,
  NOTIFICATION_TYPES,
  safeNotificationUrl,
  type NotificationType,
} from "../utils/notification.js";

export interface PushPayload {
  type?: NotificationType;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  imageUrl?: string;
}

export interface PushSendResult {
  targeted: number;
  sent: number;
  failed: number;
  removed: number;
}

const MAX_TITLE = 80;
const MAX_BODY = 200;
const MAX_TAG = 120;
const BATCH_SIZE = 500;

/** Push delivery is enabled when Firebase Admin credentials are configured. */
export function isPushEnabled(): boolean {
  return isFirebaseAdminConfigured() && Boolean(getFirebaseApp());
}

function buildData(payload: PushPayload): Record<string, string> {
  const type: NotificationType = payload.type && NOTIFICATION_TYPES.includes(payload.type) ? payload.type : "ORDER_UPDATE";
  const title = payload.title.trim().slice(0, MAX_TITLE) || "Ramnagar Eats";
  const body = payload.body.trim().slice(0, MAX_BODY);
  const url = safeNotificationUrl(payload.url);
  const tag = (payload.tag || `ramnagar-${type.toLowerCase()}`).trim().slice(0, MAX_TAG) || "ramnagar-eats";
  const data: Record<string, string> = { type, title, body, url, tag };
  if (payload.imageUrl) data.image = payload.imageUrl;
  return data;
}

async function sendToTokens(tokens: string[], payload: PushPayload): Promise<PushSendResult> {
  const empty: PushSendResult = { targeted: tokens.length, sent: 0, failed: 0, removed: 0 };
  if (tokens.length === 0) return empty;

  const app = getFirebaseApp();
  if (!app) return empty;

  const messaging = getMessaging(app);
  const data = buildData(payload);
  const invalidTokens: string[] = [];
  let sent = 0;
  let failed = 0;

  const notification: Record<string, string> = { title: data.title, body: data.body };
  if (payload.imageUrl) notification.imageUrl = payload.imageUrl;
  const customerWebUrl = (process.env.CUSTOMER_WEB_URL ?? "").replace(/\/+$/, "");
  const webpushNotification: Record<string, string> = { title: data.title, body: data.body };
  if (payload.imageUrl) webpushNotification.image = payload.imageUrl;
  if (customerWebUrl) {
    webpushNotification.icon = `${customerWebUrl}/icons/icon-192.png`;
    webpushNotification.badge = `${customerWebUrl}/icons/icon-192.png`;
  }
  const webpush = { notification: webpushNotification };

  for (let index = 0; index < tokens.length; index += BATCH_SIZE) {
    const batch = tokens.slice(index, index + BATCH_SIZE);
    try {
      const response = await messaging.sendEachForMulticast({ tokens: batch, data, notification, webpush });
      sent += response.successCount;
      failed += response.failureCount;
      response.responses.forEach((result, resultIndex) => {
        if (result.success) return;
        const code = result.error?.code ?? "";
        if (INVALID_TOKEN_CODES.has(code)) invalidTokens.push(batch[resultIndex]);
      });
    } catch (error) {
      failed += batch.length;
      console.warn("[push] FCM batch failed:", error instanceof Error ? error.message : "unknown error");
    }
  }

  let removed = 0;
  if (invalidTokens.length > 0) {
    const deletion = await PushToken.deleteMany({ token: { $in: invalidTokens } }).catch(() => null);
    removed = deletion?.deletedCount ?? 0;
  }

  if (failed > 0) {
    console.warn(`[push] ${failed}/${tokens.length} FCM sends failed`);
  }
  return { targeted: tokens.length, sent, failed, removed };
}

/** Send an order/status/announcement notification to every token of one user. */
export async function sendPushToUser(
  userId: string,
  payload: PushPayload,
  options: { ignorePreferences?: boolean } = {},
): Promise<PushSendResult> {
  if (!isPushEnabled()) return { targeted: 0, sent: 0, failed: 0, removed: 0 };

  const type = payload.type ?? "ORDER_UPDATE";
  if (type === "PROMOTION" && !options.ignorePreferences) {
    const user = await User.findById(userId).select("notificationPrefs").lean();
    // Promotions are enabled by default; only an explicit opt-out blocks them.
    if (user?.notificationPrefs?.promotions === false) return { targeted: 0, sent: 0, failed: 0, removed: 0 };
  }

  const tokens = await PushToken.find({ userId }).select("token").lean();
  return sendToTokens(tokens.map((row) => row.token), { ...payload, type });
}

/** Send an announcement or promotion to eligible CUSTOMER tokens. */
export async function sendPushToCustomers(payload: PushPayload): Promise<PushSendResult & { recipients: number }> {
  if (!isPushEnabled()) return { targeted: 0, sent: 0, failed: 0, removed: 0, recipients: 0 };

  const type = payload.type ?? "ANNOUNCEMENT";
  const userFilter: Record<string, unknown> = { role: "CUSTOMER" };
  if (type === "PROMOTION") userFilter["notificationPrefs.promotions"] = { $ne: false };

  const userIds = await User.find(userFilter).distinct("_id");
  if (userIds.length === 0) return { targeted: 0, sent: 0, failed: 0, removed: 0, recipients: 0 };

  const tokens = await PushToken.find({ userId: { $in: userIds } }).select("userId token").lean();
  const result = await sendToTokens(tokens.map((row) => row.token), { ...payload, type });
  return { ...result, recipients: new Set(tokens.map((row) => row.userId.toString())).size };
}

/** Record an admin send attempt for audit (no tokens or payload extras). */
export async function recordAdminNotificationAudit(input: {
  sentBy: string;
  type: NotificationType;
  title: string;
  body: string;
  url: string;
  test: boolean;
  result: PushSendResult;
}) {
  const data = buildData({ type: input.type, title: input.title, body: input.body, url: input.url });
  return NotificationAudit.create({
    sentBy: input.sentBy,
    type: data.type as NotificationType,
    title: data.title,
    body: data.body,
    url: data.url,
    test: input.test,
    targeted: input.result.targeted,
    sent: input.result.sent,
    failed: input.result.failed,
    removed: input.result.removed,
  });
}
