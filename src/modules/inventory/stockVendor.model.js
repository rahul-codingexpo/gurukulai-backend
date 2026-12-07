import mongoose from "mongoose";

const { Schema } = mongoose;

const stockVendorSchema = new Schema(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    phone: { type: String, default: "", trim: true },
    email: { type: String, default: "", trim: true },
    gstin: { type: String, default: "", trim: true },
    address: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true, index: true },
    notes: { type: String, default: "", trim: true },
  },
  { timestamps: true },
);

stockVendorSchema.index({ schoolId: 1, name: 1 });

export default mongoose.model("StockVendor", stockVendorSchema);
