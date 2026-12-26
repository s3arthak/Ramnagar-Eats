import mongoose from "mongoose";

// One-off maintenance tool. Never hard-code connection strings or run without
// an explicit target database. Usage:
//   MONGODB_URI="mongodb://..." node scripts/assign-owner.mjs
const MONGO_URI = process.env.MONGODB_URI;
if (!MONGO_URI) {
  console.error("MONGODB_URI is required. Set it to the target database before running this script.");
  process.exit(1);
}

async function assignOwner() {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db;

  const user = await db.collection("users").findOne({ email: "kharkasarthak@gmail.com" });
  if (!user) {
    console.error("Owner user not found.");
    process.exit(1);
  }
  console.log("Found user:", { id: user._id, email: user.email, name: user.name });

  const restaurant = await db.collection("restaurants").findOne({ name: "Royal Biryani House" });
  if (!restaurant) {
    console.error("Restaurant 'Royal Biryani House' not found.");
    process.exit(1);
  }
  console.log("Found restaurant:", { id: restaurant._id, name: restaurant.name, ownerId: restaurant.ownerId });

  const result = await db.collection("restaurants").updateOne(
    { _id: restaurant._id },
    { $set: { ownerId: user._id } },
  );
  console.log("Update result:", { matched: result.matchedCount, modified: result.modifiedCount });

  const updated = await db.collection("restaurants").findOne({ _id: restaurant._id });
  console.log("Verified restaurant:", { name: updated?.name, ownerId: updated?.ownerId });

  await mongoose.disconnect();
}

assignOwner().catch((error) => {
  console.error("assign-owner failed:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
