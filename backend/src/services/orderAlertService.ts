import { getMessaging } from "firebase-admin/messaging";
import { Restaurant } from "../models/Restaurant.js";
import { getFirebaseApp } from "./firebase.js";

export interface OrderAlertInput {
  orderId: string;
  orderNumber: string;
  amount: number;
}

export interface RestaurantPushInput {
  type?: "ORDER_UPDATE";
  title: string;
  body: string;
  url?: string;
  tag?: string;
  orderId?: string;
  highPriority?: boolean;
}

async function sendAlertToTokens(
  restaurantId: string,
  tokens: string[],
  data: Record<string, string>,
  highPriority: boolean,
): Promise<void> {
  if (!tokens || tokens.length === 0) return;
  const app = getFirebaseApp();
  if (!app) return;
  const tokenList = [...new Set(tokens.filter(Boolean))];
  if (tokenList.length === 0) return;
  try {
    const response = await getMessaging(app).sendEachForMulticast({
      tokens: tokenList,
      data,
      webpush: {
        headers: {
          Urgency: highPriority ? "high" : "normal",
          TTL: highPriority ? "300" : "3600",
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

/** Loud new-order alert to the restaurant's registered kitchen devices. */
export async function sendOrderAlert(
  restaurantId: string,
  tokens: string[],
  order: OrderAlertInput,
): Promise<void> {
  await sendAlertToTokens(
    restaurantId,
    tokens,
    {
      type: "NEW_ORDER",
      orderId: String(order.orderId),
      title: `New order ${order.orderNumber}`,
      body: `Order value: ₹${order.amount}. Tap to accept now!`,
      url: "/orders",
      tag: `order-${order.orderId}`,
    },
    true,
  );
}

/** Push an order update (for example "order delivered") to the restaurant's devices. */
export async function sendRestaurantPush(
  restaurantId: string,
  alert: RestaurantPushInput,
): Promise<void> {
  const restaurant = await Restaurant.findById(restaurantId).select("fcmTokens").lean();
  const tokens = ((restaurant as { fcmTokens?: string[] } | null)?.fcmTokens ?? []).filter(Boolean);
  if (tokens.length === 0) return;
  await sendAlertToTokens(
    restaurantId,
    tokens,
    {
      type: alert.type ?? "ORDER_UPDATE",
      ...(alert.orderId ? { orderId: String(alert.orderId) } : {}),
      title: alert.title,
      body: alert.body,
      url: alert.url ?? "/orders",
      tag: alert.tag ?? `order-${alert.orderId ?? "update"}`,
    },
    Boolean(alert.highPriority),
  );
}
