import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelAssetMaintenanceSchema = new Schema(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    assetId: {
      type: Schema.Types.ObjectId,
      ref: "HostelAsset",
      required: true,
      index: true,
    },
    date: { type: Date, required: true, default: Date.now },
    type: {
      type: String,
      enum: ["repair", "service", "replace", "inspection"],
      default: "repair",
    },
    notes: { type: String, default: "", trim: true },
    cost: { type: Number, default: 0, min: 0 },
    doneBy: { type: String, default: "", trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

hostelAssetMaintenanceSchema.index({ assetId: 1, date: -1 });

export default mongoose.model(
  "HostelAssetMaintenance",
  hostelAssetMaintenanceSchema,
);
