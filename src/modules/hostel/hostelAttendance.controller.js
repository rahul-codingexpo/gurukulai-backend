import HostelAttendance from "./hostelAttendance.model.js";
import HostelAllocation from "./hostelAllocation.model.js";
import Hostel from "./hostel.model.js";
import {
  assertHostelWardenAccess,
  fail,
  isHostelAdminRole,
  notDeleted,
  ok,
  parseDateOnly,
  requireSchool,
  resolveSchoolId,
  roleNameOf,
  toObjectId,
} from "./hostel.util.js";

const ATTENDANCE_STATUSES = ["Present", "Absent", "Leave", "Outing"];

const dayRange = (date) => {
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
};

const loadRoster = async ({ schoolId, hostelId, date }) => {
  const { start, end } = dayRange(date);
  const allocations = await HostelAllocation.find({
    schoolId,
    hostelId,
    status: "active",
  })
    .select(
      "studentId studentName admissionNumber className section hostelId hostelName roomName bedLabel",
    )
    .lean();

  const studentIds = allocations.map((a) => a.studentId);
  const existing = await HostelAttendance.find({
    schoolId,
    hostelId,
    date: { $gte: start, $lt: end },
    studentId: { $in: studentIds },
  }).lean();

  const byStudent = new Map(existing.map((r) => [String(r.studentId), r]));

  return allocations.map((a) => {
    const row = byStudent.get(String(a.studentId));
    return {
      allocationId: a._id,
      studentId: a.studentId,
      studentName: a.studentName,
      admissionNumber: a.admissionNumber,
      className: a.className,
      section: a.section,
      hostelId: a.hostelId,
      hostelName: a.hostelName,
      roomName: a.roomName,
      bedLabel: a.bedLabel,
      attendanceId: row?._id || null,
      status: row?.status || null,
      remarks: row?.remarks || "",
      date: start,
    };
  });
};

/** GET /hostel/attendance?hostelId&date */
export const getHostelAttendanceRoster = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const hostelId = toObjectId(req.query.hostelId);
    const date = parseDateOnly(req.query.date) || parseDateOnly(new Date().toISOString().slice(0, 10));
    if (!hostelId) return fail(res, 400, "hostelId is required");
    if (!date) return fail(res, 400, "Invalid date");

    const hostel = await Hostel.findOne({ _id: hostelId, schoolId, ...notDeleted }).lean();
    if (!hostel) return fail(res, 404, "Hostel not found");

    if (!isHostelAdminRole(roleNameOf(req))) {
      const access = await assertHostelWardenAccess(req, hostelId);
      if (!access.ok) return fail(res, access.status, access.message);
    }

    const roster = await loadRoster({ schoolId, hostelId, date });
    return ok(res, { data: { date, hostelId, hostelName: hostel.name, roster } });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /hostel/attendance
 * Body: { hostelId, date, marks: [{ studentId, allocationId?, status, remarks? }] }
 */
export const bulkMarkHostelAttendance = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const hostelId = toObjectId(req.body?.hostelId);
    const date = parseDateOnly(req.body?.date);
    const marks = Array.isArray(req.body?.marks) ? req.body.marks : [];
    if (!hostelId) return fail(res, 400, "hostelId is required");
    if (!date) return fail(res, 400, "Valid date is required");
    if (!marks.length) return fail(res, 400, "marks array is required");

    const hostel = await Hostel.findOne({ _id: hostelId, schoolId, ...notDeleted }).lean();
    if (!hostel) return fail(res, 404, "Hostel not found");

    if (!isHostelAdminRole(roleNameOf(req))) {
      const access = await assertHostelWardenAccess(req, hostelId);
      if (!access.ok) return fail(res, access.status, access.message);
    }

    const { start } = dayRange(date);
    const results = [];

    for (const mark of marks) {
      const studentId = toObjectId(mark.studentId);
      const status = String(mark.status || "").trim();
      if (!studentId || !ATTENDANCE_STATUSES.includes(status)) continue;

      const allocationId = toObjectId(mark.allocationId);
      // eslint-disable-next-line no-await-in-loop
      const doc = await HostelAttendance.findOneAndUpdate(
        { schoolId, studentId, date: start },
        {
          $set: {
            schoolId,
            hostelId,
            studentId,
            allocationId: allocationId || null,
            date: start,
            status,
            remarks: String(mark.remarks || "").trim(),
            markedBy: req.user?._id || null,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
      results.push(doc);
    }

    return ok(res, {
      data: results,
      message: `Marked attendance for ${results.length} student(s)`,
    });
  } catch (err) {
    next(err);
  }
};

/** PUT /hostel/attendance/:id */
export const updateHostelAttendance = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid attendance id");

    const doc = await HostelAttendance.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Attendance record not found");

    if (!isHostelAdminRole(roleNameOf(req))) {
      const access = await assertHostelWardenAccess(req, doc.hostelId);
      if (!access.ok) return fail(res, access.status, access.message);
    }

    const status = String(req.body?.status || "").trim();
    if (status && !ATTENDANCE_STATUSES.includes(status)) {
      return fail(res, 400, `status must be one of: ${ATTENDANCE_STATUSES.join(", ")}`);
    }
    if (status) doc.status = status;
    if (req.body?.remarks !== undefined) {
      doc.remarks = String(req.body.remarks || "").trim();
    }
    doc.markedBy = req.user?._id || doc.markedBy;
    await doc.save();

    return ok(res, { data: doc, message: "Attendance updated" });
  } catch (err) {
    next(err);
  }
};
