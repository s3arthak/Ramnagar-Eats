import mongoose, { Schema, type InferSchemaType } from "mongoose";

/** One FCM device token per browser install. Multiple tokens per user are allowed. */
const pushTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    token: { type: String, required: true, unique: true },
    platform: { type: String, default: "web", trim: true, maxlength: 40 },
    userAgent: { type: String, default: "", trim: true, maxlength: 300 },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

export type PushTokenDocument = InferSchemaType<typeof pushTokenSchema> & { _id: mongoose.Types.ObjectId };

export const PushToken = mongoose.model("PushToken", pushTokenSchema);
