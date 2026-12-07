import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelGatePassSchema = new Schema(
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
    leaveRequestId: {
      type: Schema.Types.ObjectId,
      ref: "HostelLeaveRequest",
      default: null,
    },
    purpose: { type: String, required: true, trim: true, maxlength: 1000 },
    outTime: { type: Date, default: null },
    expectedReturnTime: { type: Date, default: null },
    actualReturnTime: { type: Date, default: null },
    status: {
      type: String,
      enum: ["Issued", "Out", "Returned", "Cancelled"],
      default: "Issued",
      index: true,
    },
    qrToken: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    issuedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    verifiedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

hostelGatePassSchema.index({ schoolId: 1, status: 1, createdAt: -1 });

export default mongoose.model("HostelGatePass", hostelGatePassSchema);
