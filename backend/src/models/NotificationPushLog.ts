import mongoose, { Schema, type InferSchemaType } from "mongoose";

const notificationPushLogSchema = new Schema(
  {
    bannerId: { type: Schema.Types.ObjectId, ref: "NotificationBanner", required: true, index: true },
    restaurantId: { type: Schema.Types.ObjectId, ref: "Restaurant", default: null, index: true },
    pushedByUserId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    pushedByRole: { type: String, enum: ["RESTAURANT", "ADMIN"], required: true },
    pushDateIst: { type: String, required: true, trim: true, maxlength: 10 },
    recipientCount: { type: Number, default: 0 },
    status: { type: String, enum: ["QUEUED", "SENT", "PARTIAL", "FAILED"], default: "QUEUED" },
    errorSummary: { type: String, trim: true, default: "", maxlength: 500 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

notificationPushLogSchema.index({ restaurantId: 1, pushedByRole: 1, pushDateIst: 1 });

export type NotificationPushLogDocument = InferSchemaType<typeof notificationPushLogSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const NotificationPushLog = mongoose.model("NotificationPushLog", notificationPushLogSchema);