import mongoose, { Schema, type InferSchemaType } from "mongoose";

const notificationBannerSchema = new Schema(
  {
    restaurantId: { type: Schema.Types.ObjectId, ref: "Restaurant", default: null, index: true },
    createdByRole: { type: String, enum: ["RESTAURANT", "ADMIN"], required: true },
    title: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, required: true, trim: true, maxlength: 140 },
    imageUrl: { type: String, trim: true, default: "" },
    imageStorageKey: { type: String, trim: true, default: "" },
    deepLinkUrl: { type: String, trim: true, maxlength: 300, default: "" },
    isActive: { type: Boolean, default: true, index: true },
    lastPushedAt: { type: Date, default: null },
    totalPushes: { type: Number, default: 0 },
  },
  { timestamps: true },
);

notificationBannerSchema.index({ restaurantId: 1, createdAt: -1 });
notificationBannerSchema.index({ isActive: 1, createdAt: -1 });

export type NotificationBannerDocument = InferSchemaType<typeof notificationBannerSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const NotificationBanner = mongoose.model("NotificationBanner", notificationBannerSchema);