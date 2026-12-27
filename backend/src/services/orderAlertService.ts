import { getMessaging } from "firebase-admin/messaging";
import { Restaurant } from "../models/Restaurant.js";
import { getFirebaseApp } from "./firebase.js";

export async function sendOrderAlert(
  restaurantId: string,
  tokens: string[],
  orderId: string,
  amount: number,
): Promise<void> {
  if (!tokens || tokens.length === 0) return;
  const app = getFirebaseApp();
  if (!app) return;
  const tokenList = [...new Set(tokens.filter(Boolean))];
  if (tokenList.length === 0) return;
  try {
    const response = await getMessaging(app).sendEachForMulticast({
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