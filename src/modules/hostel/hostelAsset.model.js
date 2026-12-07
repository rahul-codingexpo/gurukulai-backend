import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelAssetSchema = new Schema(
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
    floorId: {
      type: Schema.Types.ObjectId,
      ref: "HostelFloor",
      default: null,
    },
    roomId: {
      type: Schema.Types.ObjectId,
      ref: "HostelRoom",
      default: null,
    },
    assetType: {
      type: String,
      enum: ["Bed", "Mattress", "Fan", "Table", "Chair", "Other"],
      required: true,
      index: true,
    },
    customType: { type: String, default: "", trim: true },
    tagCode: { type: String, required: true, trim: true },
    condition: {
      type: String,
      enum: ["Good", "Fair", "Poor", "Damaged"],
      default: "Good",
      index: true,
    },
    status: {
      type: String,
      enum: ["Active", "Retired"],
      default: "Active",
      index: true,
    },
    notes: { type: String, default: "", trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

hostelAssetSchema.index(
  { schoolId: 1, tagCode: 1 },
  { unique: true },
);

export default mongoose.model("HostelAsset", hostelAssetSchema);
