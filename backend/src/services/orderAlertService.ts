import { initializeApp, getApps, cert, type ServiceAccount } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import { Restaurant } from "../models/Restaurant.js";

let initialized = false;

function ensureInitialized(): boolean {
  if (initialized) return true;
  if (getApps().length > 0) {
    initialized = true;
    return true;
  }
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (projectId && clientEmail && privateKey) {
    try {
      initializeApp({
        credential: cert({ projectId, clientEmail, privateKey } as ServiceAccount),
        projectId,
      });
      initialized = true;
      return true;
    } catch (error) {
      console.error("[order-alert] firebase init failed", error);
      return false;
    }
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    try {
      initializeApp();
      initialized = true;
      return true;
    } catch (error) {
      console.error("[order-alert] firebase init failed", error);
      return false;
    }
  }
  return false;
}

export async function sendOrderAlert(
  restaurantId: string,
  tokens: string[],
  orderId: string,
  amount: number,
): Promise<void> {
  if (!tokens || tokens.length === 0) return;
  if (!ensureInitialized()) {
    console.warn("[order-alert] firebase not configured; skipping push");
    return;
  }
  const tokenList = [...new Set(tokens.filter(Boolean))];
  if (tokenList.length === 0) return;
  try {
    const response = await getMessaging().sendEachForMulticast({
      tokens: tokenList,
      data: {
        type: "NEW_ORDER",
        orderId: String(orderId),
        title: `New Order #${orderId}!`,
        body: `Order value: ₹${amount}. Tap to accept now!`,
        url: "/orders",
      },
      webpush: {
        headers: {
          Urgency: "high",
          TTL: "300",
        },
      },
    });
    const stale: string[] = [];
    response.responses.forEach((resp, index) => {
      if (!resp.success) {
        const code = resp.error?.code;
        if (
          code === "messaging/registration-token-not-registered" ||
          code === "messaging/invalid-registration-token"
        ) {
          stale.push(tokenList[index]);
        }
      }
    });
    if (stale.length > 0) {
      await Restaurant.updateOne(
        { _id: restaurantId },
        { $pull: { fcmTokens: { $in: stale } } },
      );
    }
  } catch (error) {
    console.error("[order-alert] send failed", error);
  }
}