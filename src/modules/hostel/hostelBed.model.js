import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelBedSchema = new Schema(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    roomId: {
      type: Schema.Types.ObjectId,
      ref: "HostelRoom",
      required: true,
      index: true,
    },
    label: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["available", "occupied", "maintenance"],
      default: "available",
      index: true,
    },
    remarks: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

hostelBedSchema.index(
  { schoolId: 1, roomId: 1, label: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } },
);

export default mongoose.model("HostelBed", hostelBedSchema);
