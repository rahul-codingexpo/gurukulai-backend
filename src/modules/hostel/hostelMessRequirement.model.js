import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelMessRequirementSchema = new Schema(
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
    mealDate: { type: Date, required: true, index: true },
    mealType: {
      type: String,
      enum: ["breakfast", "lunch", "snacks", "dinner", "all"],
      default: "all",
    },
    itemName: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, min: 0 },
    unit: { type: String, default: "portion", trim: true },
    status: {
      type: String,
      enum: ["draft", "submitted", "fulfilled"],
      default: "draft",
      index: true,
    },
    stockItemId: {
      type: Schema.Types.ObjectId,
      ref: "StockItem",
      default: null,
    },
    notes: { type: String, default: "", trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

hostelMessRequirementSchema.index({ schoolId: 1, hostelId: 1, mealDate: 1 });

export default mongoose.model(
  "HostelMessRequirement",
  hostelMessRequirementSchema,
);
