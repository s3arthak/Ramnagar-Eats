import { Schema, model } from "mongoose";

export interface AdminLogDoc {
  adminId: Schema.Types.ObjectId;
  action: string;
  detail: string;
  createdAt: Date;
}

const adminLogSchema = new Schema<AdminLogDoc>(
  {
    adminId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    action: { type: String, required: true, trim: true, maxlength: 80 },
    detail: { type: String, required: true, trim: true, maxlength: 400 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const AdminLog = model<AdminLogDoc>("AdminLog", adminLogSchema);
