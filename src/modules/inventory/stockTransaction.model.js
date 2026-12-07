import mongoose from "mongoose";

const { Schema } = mongoose;

const txnLineSchema = new Schema(
  {
    itemId: { type: Schema.Types.ObjectId, ref: "StockItem", required: true },
    qty: { type: Number, required: true }, // base unit; sign depends on type handling
    rate: { type: Number, default: 0, min: 0 },
    batchNo: { type: String, default: "", trim: true },
    expiryDate: { type: Date, default: null },
  },
  { _id: false },
);

const stockTransactionSchema = new Schema(
  {
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["IN", "ISSUE", "TRANSFER", "RETURN", "DAMAGE", "ADJUST"],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ["Posted", "Dispatched", "Received", "Cancelled"],
      default: "Posted",
      index: true,
    },
    fromStoreId: {
      type: Schema.Types.ObjectId,
      ref: "StockStore",
      default: null,
    },
    toStoreId: {
      type: Schema.Types.ObjectId,
      ref: "StockStore",
      default: null,
    },
    lines: { type: [txnLineSchema], default: [] },
    purpose: { type: String, default: "", trim: true },
    issuedBy: { type: String, default: "", trim: true },
    receivedBy: { type: String, default: "", trim: true },
    department: { type: String, default: "", trim: true },
    hostelId: {
      type: Schema.Types.ObjectId,
      ref: "Hostel",
      default: null,
    },
    refType: { type: String, default: "", trim: true },
    refId: { type: Schema.Types.ObjectId, default: null },
    notes: { type: String, default: "", trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

stockTransactionSchema.index({ schoolId: 1, createdAt: -1 });

export default mongoose.model("StockTransaction", stockTransactionSchema);
