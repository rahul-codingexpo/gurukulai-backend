import mongoose from "mongoose";

const { Schema } = mongoose;

const poLineSchema = new Schema(
  {
    itemId: { type: Schema.Types.ObjectId, ref: "StockItem", required: true },
    qty: { type: Number, required: true, min: 0.000001 },
    rate: { type: Number, required: true, min: 0 },
    gstPercent: { type: Number, default: 0, min: 0 },
    receivedQty: { type: Number, default: 0, min: 0 },
  },
  { _id: true },
);

const stockPurchaseOrderSchema = new Schema(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    vendorId: {
      type: Schema.Types.ObjectId,
      ref: "StockVendor",
      required: true,
      index: true,
    },
    storeId: {
      type: Schema.Types.ObjectId,
      ref: "StockStore",
      required: true,
    },
    poNumber: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["Draft", "Approved", "Ordered", "Partial", "Received", "Cancelled"],
      default: "Draft",
      index: true,
    },
    lines: { type: [poLineSchema], default: [] },
    notes: { type: String, default: "", trim: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

stockPurchaseOrderSchema.index({ schoolId: 1, poNumber: 1 }, { unique: true });

export default mongoose.model("StockPurchaseOrder", stockPurchaseOrderSchema);
