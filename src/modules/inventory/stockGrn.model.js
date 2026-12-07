import mongoose from "mongoose";

const { Schema } = mongoose;

const grnLineSchema = new Schema(
  {
    itemId: { type: Schema.Types.ObjectId, ref: "StockItem", required: true },
    poLineId: { type: Schema.Types.ObjectId, default: null },
    orderedQty: { type: Number, default: 0, min: 0 },
    receivedQty: { type: Number, required: true, min: 0.000001 },
    rate: { type: Number, required: true, min: 0 },
    batchNo: { type: String, default: "", trim: true },
    expiryDate: { type: Date, default: null },
  },
  { _id: true },
);

const stockGrnSchema = new Schema(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    poId: {
      type: Schema.Types.ObjectId,
      ref: "StockPurchaseOrder",
      default: null,
      index: true,
    },
    storeId: {
      type: Schema.Types.ObjectId,
      ref: "StockStore",
      required: true,
    },
    grnNumber: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["Draft", "Posted"],
      default: "Posted",
      index: true,
    },
    lines: { type: [grnLineSchema], default: [] },
    notes: { type: String, default: "", trim: true },
    postedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    postedAt: { type: Date, default: null },
    transactionId: {
      type: Schema.Types.ObjectId,
      ref: "StockTransaction",
      default: null,
    },
  },
  { timestamps: true },
);

stockGrnSchema.index({ schoolId: 1, grnNumber: 1 }, { unique: true });

export default mongoose.model("StockGrn", stockGrnSchema);
