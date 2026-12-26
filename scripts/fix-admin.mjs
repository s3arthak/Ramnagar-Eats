import mongoose from "mongoose";

// One-off maintenance tool. Never hard-code connection strings or run without
// an explicit target database. Usage:
//   MONGODB_URI="mongodb://..." node scripts/fix-admin.mjs
const MONGO_URI = process.env.MONGODB_URI;
if (!MONGO_URI) {
  console.error("MONGODB_URI is required. Set it to the target database before running this script.");
  process.exit(1);
}
if (process.env.CONFIRM_FIX_ADMIN !== "1") {
  console.error("This script can change/delete admin users. Re-run with CONFIRM_FIX_ADMIN=1 after checking the target database.");
  process.exit(1);
}

async function fixAdmin() {
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db;

  const users = await db.collection("users").find({ email: "ramnagareats@gmail.com" }).toArray();
  console.log("Users with ramnagareats@gmail.com:", users.map((u) => ({ id: u._id, name: u.name, email: u.email, role: u.role })));

  if (users.length === 0) {
    console.log("No user found with this email. Use the normal admin login/setup flow to create an ADMIN user.");
    await mongoose.disconnect();
    return;
  }

  // Keep only the ADMIN record; remove duplicate non-admin records with the same email.
  for (const user of users) {
    if (user.role !== "ADMIN") {
      console.log(`Deleting non-ADMIN user: ${user._id} (role: ${user.role})`);
      await db.collection("users").deleteOne({ _id: user._id });
    }
  }

  const adminUser = users.find((u) => u.role === "ADMIN");
  if (adminUser) {
    console.log("Admin user already exists:", adminUser._id);
  } else {
    console.log("No ADMIN role user found. Updating the first user to ADMIN...");
    await db.collection("users").updateOne({ email: "ramnagareats@gmail.com" }, { $set: { role: "ADMIN" } });
  }

  const finalUser = await db.collection("users").findOne({ email: "ramnagareats@gmail.com" });
  console.log("\nFinal state:", { id: finalUser?._id, name: finalUser?.name, email: finalUser?.email, role: finalUser?.role });

  await mongoose.disconnect();
}

fixAdmin().catch((error) => {
  console.error("fix-admin failed:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
