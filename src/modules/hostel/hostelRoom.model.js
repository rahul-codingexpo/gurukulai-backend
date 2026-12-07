import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelRoomSchema = new Schema(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    floorId: {
      type: Schema.Types.ObjectId,
      ref: "HostelFloor",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    capacity: { type: Number, required: true, min: 1, default: 1 },
    remarks: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

hostelRoomSchema.index(
  { schoolId: 1, floorId: 1, name: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } },
);

export default mongoose.model("HostelRoom", hostelRoomSchema);
