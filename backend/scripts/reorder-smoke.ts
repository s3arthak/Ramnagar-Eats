import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";

process.env.JWT_SECRET = "test-secret";
process.env.OTP_DELIVERY = "console";
process.env.FIREBASE_PROJECT_ID = "";
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "";
process.env.GOOGLE_APPLICATION_CREDENTIALS = "";

async function main() {
  const mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri("ramnagar-eats");
  const { seedDatabase } = await import("../src/seed.js");
  await seedDatabase(process.env.MONGODB_URI);
  const { User } = await import("../src/models/User.js");
  const { Restaurant } = await import("../src/models/Restaurant.js");
  const { Order } = await import("../src/models/Order.js");
  const { runReorderNotifications } = await import("../src/services/reorder.js");

  const customer = await User.findOne({ role: "CUSTOMER" });
  const restaurant = await Restaurant.findOne({});
  const deliveredAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const order = await Order.create({
    orderNumber: "RE-TEST-1",
    customerId: customer!._id,
    restaurantId: restaurant!._id,
    restaurantName: restaurant!.name,
    items: [{ itemId: restaurant!._id, name: "Item", price: 100, quantity: 1, customizations: [] }],
    deliveryAddress: { label: "Home", formattedAddress: "x", pincode: "182122" },
    subtotal: 100,
    deliveryFee: 20,
    discount: 0,
    total: 120,
    paymentMethod: "COD",
    status: "DELIVERED",
    deliveredAt,
  });

  const r1 = await runReorderNotifications();
  console.log("run1:", r1);
  const o1 = await Order.findById(order._id).select("reorderNotificationSentAt").lean();
  console.log("sentAt after run1:", o1?.reorderNotificationSentAt);

  // duplicate run should not claim again
  const r2 = await runReorderNotifications();
  console.log("run2:", r2);

  await mongoose.disconnect();
  await mongod.stop();
  console.log("REORDER SMOKE OK");
}

main().catch((e) => { console.error(e); process.exit(1); });