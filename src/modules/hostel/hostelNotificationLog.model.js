import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelNotificationLogSchema = new Schema(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: "Student",
      default: null,
      index: true,
    },
    channel: {
      type: String,
      enum: ["whatsapp"],
      default: "whatsapp",
    },
    eventType: {
      type: String,
      enum: ["leave_approved", "leave_rejected", "gate_out", "gate_return"],
      required: true,
      index: true,
    },
    refType: {
      type: String,
      enum: ["HostelLeaveRequest", "HostelGatePass"],
      required: true,
    },
    refId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    phone: { type: String, default: "", trim: true },
    status: {
      type: String,
      enum: ["queued", "sent", "failed", "skipped"],
      default: "queued",
      index: true,
    },
    payload: { type: Schema.Types.Mixed, default: null },
    error: { type: String, default: "", trim: true },
  },
  { timestamps: true },
);

hostelNotificationLogSchema.index({ schoolId: 1, createdAt: -1 });

export default mongoose.model(
  "HostelNotificationLog",
  hostelNotificationLogSchema,
);
