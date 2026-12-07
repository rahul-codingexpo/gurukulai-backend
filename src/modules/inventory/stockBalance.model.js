import mongoose from "mongoose";

const { Schema } = mongoose;

const stockBalanceSchema = new Schema(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    storeId: {
      type: Schema.Types.ObjectId,
      ref: "StockStore",
      required: true,
      index: true,
    },
    itemId: {
      type: Schema.Types.ObjectId,
      ref: "StockItem",
      required: true,
      index: true,
    },
    batchNo: { type: String, default: "", trim: true },
    expiryDate: { type: Date, default: null },
    qty: { type: Number, default: 0, min: 0 },
    avgRate: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

stockBalanceSchema.index(
  { schoolId: 1, storeId: 1, itemId: 1, batchNo: 1 },
  { unique: true },
);

export default mongoose.model("StockBalance", stockBalanceSchema);
