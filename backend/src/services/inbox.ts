import { Restaurant } from "../models/Restaurant.js";
import { User, type UserRole } from "../models/User.js";
import { UserNotification } from "../models/UserNotification.js";
import { emitToUser } from "../sockets/index.js";

export interface InboxMessage {
  type: string;
  title: string;
  body: string;
  url?: string;
  imageUrl?: string;
}

export interface InboxNotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  imageUrl: string;
  deepLinkUrl: string;
  readAt: string | null;
  createdAt: string;
}

export function inboxDto(doc: any): InboxNotificationDto {
  return {
    id: doc._id.toString(),
    type: doc.type,
    title: doc.title,
    body: doc.body,
    imageUrl: doc.imageUrl ?? "",
    deepLinkUrl: doc.deepLinkUrl ?? "",
    readAt: doc.readAt ? new Date(doc.readAt).toISOString() : null,
    createdAt: new Date(doc.createdAt).toISOString(),
  };
}

function normalize(input: InboxMessage) {
  return {
    type: input.type.slice(0, 60),
    title: input.title.trim().slice(0, 120),
    body: input.body.trim().slice(0, 300),
    imageUrl: (input.imageUrl ?? "").slice(0, 500),
    deepLinkUrl: (input.url ?? "").slice(0, 300),
  };
}

/** Store an in-app notification for each user and push it live over Socket.IO. */
export async function notifyUsers(userIds: string[], input: InboxMessage): Promise<InboxNotificationDto[]> {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return [];
  const data = normalize(input);
  const docs = await UserNotification.insertMany(unique.map((userId) => ({ userId, ...data })));
  const dtos = docs.map((doc) => inboxDto(doc));
  docs.forEach((doc, index) => emitToUser(doc.userId.toString(), "notification:new", dtos[index]));
  return dtos;
}

/** Notify every user with the given role. */
export async function notifyRole(role: UserRole, input: InboxMessage): Promise<InboxNotificationDto[]> {
  const users = await User.find({ role }).select("_id").lean();
  return notifyUsers(users.map((user) => user._id.toString()), input);
}

/** Notify every admin user. Never fails the calling request. */
export async function notifyAdmins(input: InboxMessage): Promise<void> {
  try {
    await notifyRole("ADMIN", input);
  } catch (error) {
    console.warn("[inbox] admin notify failed:", error instanceof Error ? error.message : "unknown");
  }
}

/** Notify the owner of a restaurant. Never fails the calling request. */
export async function notifyRestaurantOwner(restaurantId: string, input: InboxMessage): Promise<void> {
  try {
    const restaurant = await Restaurant.findById(restaurantId).select("ownerId name").lean();
    const ownerId = (restaurant as any)?.ownerId?.toString();
    if (ownerId) await notifyUsers([ownerId], input);
  } catch (error) {
    console.warn("[inbox] restaurant notify failed:", error instanceof Error ? error.message : "unknown");
  }
}

/** Remove inbox rows older than the retention window (called by the cron). */
export async function pruneOldNotifications(days = 30): Promise<number> {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const result = await UserNotification.deleteMany({ createdAt: { $lt: cutoff }, readAt: { $ne: null } });
  return result.deletedCount ?? 0;
}
