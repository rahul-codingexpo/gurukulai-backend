import mongoose from "mongoose";

const { Schema } = mongoose;

const conversionSchema = new Schema(
  {
    unit: { type: String, required: true, trim: true },
    factor: { type: Number, required: true, min: 0.000001 }, // qty * factor = base qty
  },
  { _id: false },
);

const stockItemSchema = new Schema(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    sku: { type: String, required: true, trim: true },
    category: { type: String, default: "", trim: true, index: true },
    subCategory: { type: String, default: "", trim: true },
    baseUnit: { type: String, required: true, trim: true, default: "pcs" },
    conversions: { type: [conversionSchema], default: [] },
    minLevel: { type: Number, default: 0, min: 0 },
    maxLevel: { type: Number, default: 0, min: 0 },
    reorderLevel: { type: Number, default: 0, min: 0 },
    trackBatch: { type: Boolean, default: false },
    trackExpiry: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },
    notes: { type: String, default: "", trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

stockItemSchema.index({ schoolId: 1, sku: 1 }, { unique: true });

export default mongoose.model("StockItem", stockItemSchema);
