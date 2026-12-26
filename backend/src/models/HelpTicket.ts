import { Schema, model } from "mongoose";

const replySchema = new Schema(
  {
    authorRole: { type: String, enum: ["CUSTOMER", "RESTAURANT", "ADMIN"], required: true },
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { timestamps: true, _id: true },
);

const helpTicketSchema = new Schema(
  {
    customerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    restaurantId: { type: Schema.Types.ObjectId, ref: "Restaurant", required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", default: null, index: true },
    orderNumber: { type: String, default: "" },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    status: { type: String, enum: ["OPEN", "RESOLVED"], default: "OPEN", index: true },
    replies: { type: [replySchema], default: [] },
  },
  { timestamps: true },
);

helpTicketSchema.index({ restaurantId: 1, createdAt: -1 });
helpTicketSchema.index({ customerId: 1, createdAt: -1 });

export const HelpTicket = model("HelpTicket", helpTicketSchema);