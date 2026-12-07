import mongoose from "mongoose";

const { Schema } = mongoose;

const hostelAttendanceSchema = new Schema(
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
    date: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ["Present", "Absent", "Leave", "Outing"],
      required: true,
      default: "Present",
    },
    markedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    remarks: { type: String, default: "", trim: true },
  },
  { timestamps: true },
);

hostelAttendanceSchema.index(
  { schoolId: 1, studentId: 1, date: 1 },
  { unique: true },
);
hostelAttendanceSchema.index({ schoolId: 1, hostelId: 1, date: 1 });

export default mongoose.model("HostelAttendance", hostelAttendanceSchema);
