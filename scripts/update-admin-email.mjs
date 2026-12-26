import mongoose from "mongoose";

// One-off maintenance tool. Never hard-code connection strings. Usage:
//   MONGODB_URI="mongodb://..." node scripts/update-admin-email.mjs
const MONGO_URI = process.env.MONGODB_URI;
if (!MONGO_URI) {
  console.error("MONGODB_URI is required. Set it to the target database before running this script.");
  process.exit(1);
}

async function updateAdminEmail() {
  await mongoose.connect(MONGO_URI);

  const result = await mongoose.connection.db.collection("users").updateOne(
    { email: "admin@ramnagareats.test", role: "ADMIN" },
    { $set: { email: "ramnagareats@gmail.com" } },
  );
  console.log("Update result:", { matched: result.matchedCount, modified: result.modifiedCount });

  const admin = await mongoose.connection.db.collection("users").findOne({ role: "ADMIN" });
  console.log("Admin user now:", { email: admin?.email, name: admin?.name, role: admin?.role });

  await mongoose.disconnect();
}

updateAdminEmail().catch((error) => {
  console.error("update-admin-email failed:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
