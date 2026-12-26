import mongoose, { Schema, type InferSchemaType } from "mongoose";

const userNotificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, required: true, trim: true, maxlength: 60 },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    body: { type: String, required: true, trim: true, maxlength: 300 },
    imageUrl: { type: String, trim: true, default: "" },
    deepLinkUrl: { type: String, trim: true, default: "" },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

userNotificationSchema.index({ userId: 1, createdAt: -1 });

export type UserNotificationDocument = InferSchemaType<typeof userNotificationSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const UserNotification = mongoose.model("UserNotification", userNotificationSchema);