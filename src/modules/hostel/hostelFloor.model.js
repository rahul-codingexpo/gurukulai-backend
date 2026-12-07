import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelFloorSchema = new Schema(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    buildingId: {
      type: Schema.Types.ObjectId,
      ref: "HostelBuilding",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    floorNumber: { type: Number, default: 0 },
    remarks: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

hostelFloorSchema.index(
  { schoolId: 1, buildingId: 1, name: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } },
);

export default mongoose.model("HostelFloor", hostelFloorSchema);
