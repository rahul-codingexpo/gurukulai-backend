import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelSchema = new Schema(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ["boys", "girls", "staff"],
      required: true,
      index: true,
    },
    wardenStaffId: {
      type: Schema.Types.ObjectId,
      ref: "Staff",
      default: null,
    },
    assistantWardenStaffId: {
      type: Schema.Types.ObjectId,
      ref: "Staff",
      default: null,
    },
    address: { type: String, default: "", trim: true },
    remarks: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

hostelSchema.index(
  { schoolId: 1, name: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } },
);

export default mongoose.model("Hostel", hostelSchema);
