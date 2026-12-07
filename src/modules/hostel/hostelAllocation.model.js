import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelAllocationSchema = new Schema(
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
    studentName: { type: String, default: "", trim: true },
    admissionNumber: { type: String, default: "", trim: true },
    className: { type: String, default: "", trim: true },
    section: { type: String, default: "", trim: true },
    hostelId: {
      type: Schema.Types.ObjectId,
      ref: "Hostel",
      required: true,
      index: true,
    },
    buildingId: {
      type: Schema.Types.ObjectId,
      ref: "HostelBuilding",
      required: true,
    },
    floorId: {
      type: Schema.Types.ObjectId,
      ref: "HostelFloor",
      required: true,
    },
    roomId: {
      type: Schema.Types.ObjectId,
      ref: "HostelRoom",
      required: true,
      index: true,
    },
    bedId: {
      type: Schema.Types.ObjectId,
      ref: "HostelBed",
      required: true,
      index: true,
    },
    hostelName: { type: String, default: "", trim: true },
    buildingName: { type: String, default: "", trim: true },
    floorName: { type: String, default: "", trim: true },
    roomName: { type: String, default: "", trim: true },
    bedLabel: { type: String, default: "", trim: true },
    fromDate: { type: Date, default: Date.now },
    toDate: { type: Date, default: null },
    status: {
      type: String,
      enum: ["active", "vacated"],
      default: "active",
      index: true,
    },
    remarks: { type: String, default: "", trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

hostelAllocationSchema.index(
  { schoolId: 1, studentId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "active" },
  },
);
hostelAllocationSchema.index(
  { schoolId: 1, bedId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "active" },
  },
);

export default mongoose.model("HostelAllocation", hostelAllocationSchema);
