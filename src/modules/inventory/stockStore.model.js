import mongoose from "mongoose";

const { Schema } = mongoose;

const stockStoreSchema = new Schema(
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
      enum: ["main", "hostel", "mess", "lab", "sports", "other"],
      default: "other",
      index: true,
    },
    hostelId: {
      type: Schema.Types.ObjectId,
      ref: "Hostel",
      default: null,
    },
    isActive: { type: Boolean, default: true, index: true },
    notes: { type: String, default: "", trim: true },
  },
  { timestamps: true },
);

stockStoreSchema.index(
  { schoolId: 1, name: 1 },
  { unique: true },
);

export default mongoose.model("StockStore", stockStoreSchema);
