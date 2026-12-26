import mongoose from "mongoose";
import { User } from "../src/models/User.js";
await mongoose.connect("mongodb://127.0.0.1:27017/ramnagar-eats");
const r = await User.updateMany({ role: "ADMIN", email: "ramnagareats@admin.com" }, { $set: { email: "ramnagareats6006@admin.com" } });
console.log("local admins updated:", r.modifiedCount);
await mongoose.disconnect();
