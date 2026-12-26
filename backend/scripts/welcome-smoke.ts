import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";

process.env.JWT_SECRET = "test-secret";
process.env.OTP_DELIVERY = "console";
process.env.OTP_RESEND_COOLDOWN_MS = "100";
process.env.FIREBASE_PROJECT_ID = "";
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "";
process.env.GOOGLE_APPLICATION_CREDENTIALS = "";

async function main() {
  const mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri("ramnagar-eats");
  const { seedDatabase } = await import("../src/seed.js");
  await seedDatabase(process.env.MONGODB_URI);
  const { User } = await import("../src/models/User.js");
  const { PushToken } = await import("../src/models/PushToken.js");
  const { UserNotification } = await import("../src/models/UserNotification.js");
  const welcome = await import("../src/services/welcome.js");

  // User with name
  const user = await User.create({ name: "Rahul Verma", email: "rahul@test.test", passwordHash: "x", role: "CUSTOMER" });
  const payload = welcome.buildWelcomeNotification(user as any);
  console.log("payload title:", payload.title);
  console.log("payload image:", payload.imageUrl);
  console.log("expected image:", welcome.WELCOME_BANNER_IMAGE_URL);

  // in-app + delayed token flow
  await welcome.triggerWelcomeForNewUser(user as any);
  // no token yet -> slot unclaimed
  const u1 = await User.findById(user._id).select("welcomeNotificationSentAt").lean();
  console.log("after no-token register, sentAt:", u1?.welcomeNotificationSentAt);
  const notifs = await UserNotification.find({ userId: user._id }).lean();
  console.log("in-app notifications:", notifs.length, notifs[0]?.title);

  // register a token -> claim + push
  await PushToken.create({ userId: user._id, token: "tok_12345678901234567890" });
  await welcome.handleTokenRegistrationWelcome(String(user._id));
  const u2 = await User.findById(user._id).select("welcomeNotificationSentAt").lean();
  console.log("after token reg, sentAt:", u2?.welcomeNotificationSentAt);

  // duplicate token registration does not re-send (slot claimed)
  const before = u2?.welcomeNotificationSentAt?.getTime();
  await welcome.handleTokenRegistrationWelcome(String(user._id));
  const u3 = await User.findById(user._id).select("welcomeNotificationSentAt").lean();
  console.log("after duplicate, sentAt unchanged:", before === u3?.welcomeNotificationSentAt?.getTime());

  // fallback name
  const u2b = await User.create({ name: "   ", email: "noname@test.test", passwordHash: "x", role: "CUSTOMER" });
  // name empty string not allowed by schema min? schema required trim maxlength but no min. Use name "Foodie"? Actually fallback triggers on empty/missing.
  const p2 = welcome.buildWelcomeNotification({ name: "" });
  console.log("fallback title:", p2.title);

  await mongoose.disconnect();
  await mongod.stop();
  console.log("SMOKE OK");
}

main().catch((e) => { console.error(e); process.exit(1); });