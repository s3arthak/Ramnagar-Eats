import mongoose from "mongoose";
import { User } from "../src/models/User.js";

const key = process.env.RENDER_KEY!;
const svc = "srv-da0tlbe1egvs739hmnk0";
const res = await fetch(`https://api.render.com/v1/services/${svc}/env-vars`, { headers: { Authorization: `Bearer ${key}` } });
const data = await res.json();
const mongo = (data as any[]).find((x) => x.envVar?.key === "MONGODB_URI")?.envVar?.value;
if (!mongo) throw new Error("MONGODB_URI not found");
await mongoose.connect(mongo);
const result = await User.updateMany(
  { role: "ADMIN", email: "ramnagareats@admin.com" },
  { $set: { email: "ramnagareats6006@admin.com" } },
);
console.log("admins updated:", result.modifiedCount);
// also update local? handled separately
await mongoose.disconnect();
