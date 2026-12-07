import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelAllocationHistorySchema = new Schema(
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
      required: true,
      index: true,
    },
    allocationId: {
      type: Schema.Types.ObjectId,
      ref: "HostelAllocation",
      default: null,
    },
    action: {
      type: String,
      enum: ["allocate", "transfer", "vacate"],
      required: true,
      index: true,
    },
    studentName: { type: String, default: "", trim: true },
    admissionNumber: { type: String, default: "", trim: true },
    fromHostelId: { type: Schema.Types.ObjectId, ref: "Hostel", default: null },
    fromRoomId: { type: Schema.Types.ObjectId, ref: "HostelRoom", default: null },
    fromBedId: { type: Schema.Types.ObjectId, ref: "HostelBed", default: null },
    fromHostelName: { type: String, default: "" },
    fromRoomName: { type: String, default: "" },
    fromBedLabel: { type: String, default: "" },
    toHostelId: { type: Schema.Types.ObjectId, ref: "Hostel", default: null },
    toRoomId: { type: Schema.Types.ObjectId, ref: "HostelRoom", default: null },
    toBedId: { type: Schema.Types.ObjectId, ref: "HostelBed", default: null },
    toHostelName: { type: String, default: "" },
    toRoomName: { type: String, default: "" },
    toBedLabel: { type: String, default: "" },
    remarks: { type: String, default: "", trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

hostelAllocationHistorySchema.index({ schoolId: 1, studentId: 1, createdAt: -1 });
hostelAllocationHistorySchema.index({ schoolId: 1, toHostelId: 1, createdAt: -1 });
hostelAllocationHistorySchema.index({ schoolId: 1, toRoomId: 1, createdAt: -1 });

export default mongoose.model(
  "HostelAllocationHistory",
  hostelAllocationHistorySchema,
);
