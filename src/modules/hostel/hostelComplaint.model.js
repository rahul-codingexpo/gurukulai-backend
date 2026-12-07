import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelComplaintSchema = new Schema(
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
    buildingId: {
      type: Schema.Types.ObjectId,
      ref: "HostelBuilding",
      default: null,
    },
    roomId: {
      type: Schema.Types.ObjectId,
      ref: "HostelRoom",
      default: null,
    },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: "Student",
      default: null,
    },
    category: {
      type: String,
      enum: ["room", "food", "electrical", "cleaning", "other"],
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: "", trim: true, maxlength: 2000 },
    priority: {
      type: String,
      enum: ["low", "medium", "high"],
      default: "medium",
    },
    status: {
      type: String,
      enum: ["Open", "Assigned", "Resolved", "Verified", "Rejected"],
      default: "Open",
      index: true,
    },
    assignedTo: {
      type: Schema.Types.ObjectId,
      ref: "Staff",
      default: null,
    },
    assignedAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    verifiedAt: { type: Date, default: null },
    resolutionNote: { type: String, default: "", trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    verifiedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

hostelComplaintSchema.index({ schoolId: 1, status: 1, createdAt: -1 });

export default mongoose.model("HostelComplaint", hostelComplaintSchema);
