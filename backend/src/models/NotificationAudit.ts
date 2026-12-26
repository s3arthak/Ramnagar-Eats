import { Schema, model } from "mongoose";
import { NOTIFICATION_TYPES } from "../utils/notification.js";

/** Minimal record of an admin notification send (no customer tokens or payload dumps). */
const notificationAuditSchema = new Schema(
  {
    sentBy: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, maxlength: 80 },
    body: { type: String, required: true, maxlength: 200 },
    url: { type: String, required: true, maxlength: 200 },
    test: { type: Boolean, default: false },
    targeted: { type: Number, default: 0 },
    sent: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    removed: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const NotificationAudit = model("NotificationAudit", notificationAuditSchema);
