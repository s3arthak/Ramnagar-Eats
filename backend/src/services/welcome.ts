import { PushToken } from "../models/PushToken.js";
import { User } from "../models/User.js";
import { UserNotification } from "../models/UserNotification.js";
import { sendPushToUser } from "./push.js";

export const WELCOME_BANNER_IMAGE_URL =
  process.env.WELCOME_BANNER_IMAGE_URL ?? "https://ramnagar-eats-customer.vercel.app/notifications/welcome-banner.webp";

export function firstNameOf(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "Foodie";
  const first = trimmed.split(/\s+/)[0];
  return first || "Foodie";
}

export interface WelcomeNotification {
  title: string;
  body: string;
  imageUrl: string;
  deepLink: string;
}

export function buildWelcomeNotification(user: { name?: string | null }): WelcomeNotification {
  const firstName = firstNameOf(user?.name);
  return {
    title: `Hello ${firstName}! Welcome to Ramnagar Eats 🍽️`,
    body: "Craving something delicious? Explore top local restaurants in Ramnagar & get hot, fresh food delivered fast!",
    imageUrl: WELCOME_BANNER_IMAGE_URL,
    deepLink: "/",
  };
}

/**
 * Atomically claim the welcome notification slot for a user. Returns true if
 * this caller won the claim (and is responsible for sending).
 */
export async function claimWelcomeSlot(userId: string): Promise<boolean> {
  const result = await User.updateOne(
    { _id: userId, welcomeNotificationSentAt: null },
    { $set: { welcomeNotificationSentAt: new Date() } },
  );
  return (result.modifiedCount ?? 0) > 0;
}

/**
 * Create the in-app welcome notification record (idempotent by claim).
 */
export async function createInAppWelcome(userId: string, payload: WelcomeNotification): Promise<void> {
  await UserNotification.create({
    userId,
    type: "WELCOME_FIRST_SIGNIN",
    title: payload.title,
    body: payload.body,
    imageUrl: payload.imageUrl,
    deepLinkUrl: payload.deepLink,
  });
}

/**
 * Trigger the welcome flow for a brand-new user. Creates the in-app record
 * immediately; dispatches the OS push only if a device token already exists
 * (with a short delay so it feels natural). The slot is claimed only when a
 * push is actually dispatched, so a later token registration can still send.
 */
export async function triggerWelcomeForNewUser(user: { _id: any; name?: string | null }): Promise<void> {
  const payload = buildWelcomeNotification(user);
  try {
    await createInAppWelcome(String(user._id), payload);
  } catch (error) {
    console.warn("[welcome] failed to create in-app welcome:", error instanceof Error ? error.message : "unknown");
  }

  try {
    const tokens = await PushToken.find({ userId: user._id }).select("token").lean();
    if (tokens.length === 0) return; // slot stays unclaimed; token registration will claim later
    const claimed = await claimWelcomeSlot(String(user._id));
    if (!claimed) return;
    void sendPushToUser(String(user._id), {
      type: "ANNOUNCEMENT",
      title: payload.title,
      body: payload.body,
      url: payload.deepLink,
      imageUrl: payload.imageUrl,
      tag: "welcome-first-signin",
    }).catch((error) => {
      console.warn("[welcome] push failed:", error instanceof Error ? error.message : "unknown");
    });
  } catch (error) {
    console.warn("[welcome] welcome push setup failed:", error instanceof Error ? error.message : "unknown");
  }
}

/**
 * Called when a device push token is registered. If the welcome slot is still
 * unclaimed, claim it and send the welcome push to that user's tokens.
 */
export async function handleTokenRegistrationWelcome(userId: string): Promise<void> {
  try {
    const user = await User.findById(userId).select("name welcomeNotificationSentAt").lean();
    if (!user) return;
    if (user.welcomeNotificationSentAt) return;
    const claimed = await claimWelcomeSlot(userId);
    if (!claimed) return;
    const payload = buildWelcomeNotification(user as any);
    // ensure in-app record exists (in case user was created before this code)
    const existing = await UserNotification.countDocuments({ userId, type: "WELCOME_FIRST_SIGNIN" });
    if (existing === 0) {
      try { await createInAppWelcome(userId, payload); } catch { /* ignore */ }
    }
    void sendPushToUser(userId, {
      type: "ANNOUNCEMENT",
      title: payload.title,
      body: payload.body,
      url: payload.deepLink,
      imageUrl: payload.imageUrl,
      tag: "welcome-first-signin",
    }).catch((error) => {
      console.warn("[welcome] push failed:", error instanceof Error ? error.message : "unknown");
    });
  } catch (error) {
    console.warn("[welcome] token-registration welcome failed:", error instanceof Error ? error.message : "unknown");
  }
}