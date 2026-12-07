import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelLeaveRequestSchema = new Schema(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    hostelId: {
      type: Schema.Types.ObjectId,
      ref: "Hostel",
      required: true,
      index: true,
    },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    fromDate: { type: Date, required: true },
    toDate: { type: Date, required: true },
    purpose: { type: String, required: true, trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
      index: true,
    },
    requestedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, default: "", trim: true },
    gatePassId: {
      type: Schema.Types.ObjectId,
      ref: "HostelGatePass",
      default: null,
    },
  },
  { timestamps: true },
);

hostelLeaveRequestSchema.index({ schoolId: 1, status: 1, createdAt: -1 });

export default mongoose.model("HostelLeaveRequest", hostelLeaveRequestSchema);
