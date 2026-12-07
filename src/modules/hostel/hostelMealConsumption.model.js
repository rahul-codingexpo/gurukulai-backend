import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelMealConsumptionSchema = new Schema(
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
    studentId: {
      type: Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    date: { type: Date, required: true, index: true },
    mealType: {
      type: String,
      enum: ["breakfast", "lunch", "snacks", "dinner"],
      required: true,
    },
    status: {
      type: String,
      enum: ["Taken", "Skipped", "Absent"],
      required: true,
      default: "Taken",
    },
    markedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    remarks: { type: String, default: "", trim: true },
  },
  { timestamps: true },
);

hostelMealConsumptionSchema.index(
  { schoolId: 1, studentId: 1, date: 1, mealType: 1 },
  { unique: true },
);
hostelMealConsumptionSchema.index({ schoolId: 1, hostelId: 1, date: 1, mealType: 1 });

export default mongoose.model(
  "HostelMealConsumption",
  hostelMealConsumptionSchema,
);
