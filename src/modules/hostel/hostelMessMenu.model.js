import mongoose from "mongoose";

const { Schema } = mongoose;

const mealItemSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    notes: { type: String, default: "", trim: true },
  },
  { _id: false },
);

const mealBlockSchema = new Schema(
  {
    items: { type: [mealItemSchema], default: [] },
  },
  { _id: false },
);

const hostelMessMenuSchema = new Schema(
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
    date: { type: Date, required: true, index: true },
    breakfast: { type: mealBlockSchema, default: () => ({ items: [] }) },
    lunch: { type: mealBlockSchema, default: () => ({ items: [] }) },
    snacks: { type: mealBlockSchema, default: () => ({ items: [] }) },
    dinner: { type: mealBlockSchema, default: () => ({ items: [] }) },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

hostelMessMenuSchema.index(
  { schoolId: 1, hostelId: 1, date: 1 },
  { unique: true },
);

export default mongoose.model("HostelMessMenu", hostelMessMenuSchema);
