import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelStudentMealPlanSchema = new Schema(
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
    allocationId: {
      type: Schema.Types.ObjectId,
      ref: "HostelAllocation",
      default: null,
    },
    breakfast: { type: Boolean, default: true },
    lunch: { type: Boolean, default: true },
    snacks: { type: Boolean, default: true },
    dinner: { type: Boolean, default: true },
    diet: {
      type: String,
      enum: ["veg", "non_veg", "jain"],
      default: "veg",
    },
    remarks: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

hostelStudentMealPlanSchema.index(
  { schoolId: 1, hostelId: 1, studentId: 1 },
  { unique: true, partialFilterExpression: { isActive: true } },
);

export default mongoose.model(
  "HostelStudentMealPlan",
  hostelStudentMealPlanSchema,
);
