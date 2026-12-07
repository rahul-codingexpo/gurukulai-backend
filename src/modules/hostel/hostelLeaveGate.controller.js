import HostelLeaveRequest from "./hostelLeaveRequest.model.js";
import HostelGatePass from "./hostelGatePass.model.js";
import HostelNotificationLog from "./hostelNotificationLog.model.js";
import HostelAllocation from "./hostelAllocation.model.js";
import Hostel from "./hostel.model.js";
import Student from "../student/student.model.js";
import { queueHostelParentWhatsApp } from "../../services/whatsapp/notifications/hostelGate.notification.js";
import {
  assertHostelWardenAccess,
  fail,
  isHostelAdminRole,
  makeGatePassToken,
  notDeleted,
  ok,
  parseDateOnly,
  requireSchool,
  resolveSchoolId,
  resolveStaffForUser,
  roleNameOf,
  toObjectId,
} from "./hostel.util.js";

const populateLeave = (q) =>
  q
    .populate("studentId", "name admissionNumber className section phone parents")
    .populate("hostelId", "name")
    .populate("reviewedBy", "name")
    .populate("requestedBy", "name");

const populateGate = (q) =>
  q
    .populate("studentId", "name admissionNumber className section phone parents")
    .populate("hostelId", "name")
    .populate("issuedBy", "name")
    .populate("verifiedBy", "name")
    .populate("leaveRequestId", "purpose status fromDate toDate");

const ensureActiveAllocation = async (schoolId, studentId, hostelId) => {
  const filter = { schoolId, studentId, status: "active" };
  if (hostelId) filter.hostelId = hostelId;
  return HostelAllocation.findOne(filter).lean();
};

const issueGatePass = async ({
  schoolId,
  hostelId,
  studentId,
  leaveRequestId,
  purpose,
  expectedReturnTime,
  issuedBy,
}) => {
  const pass = await HostelGatePass.create({
    schoolId,
    hostelId,
    studentId,
    leaveRequestId: leaveRequestId || null,
    purpose,
    expectedReturnTime: expectedReturnTime || null,
    status: "Issued",
    qrToken: makeGatePassToken(),
    issuedBy: issuedBy || null,
  });
  return pass;
};

/** GET /hostel/leave-requests */
export const listLeaveRequests = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const filter = { schoolId };
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.hostelId) filter.hostelId = toObjectId(req.query.hostelId);
    if (req.query.studentId) filter.studentId = toObjectId(req.query.studentId);

    const items = await populateLeave(
      HostelLeaveRequest.find(filter).sort({ createdAt: -1 }).limit(200),
    ).lean();
    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

/** POST /hostel/leave-requests */
export const createLeaveRequest = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const studentId = toObjectId(req.body?.studentId);
    const hostelId = toObjectId(req.body?.hostelId);
    const fromDate = parseDateOnly(req.body?.fromDate);
    const toDate = parseDateOnly(req.body?.toDate);
    const purpose = String(req.body?.purpose || "").trim();

    if (!studentId || !hostelId) return fail(res, 400, "studentId and hostelId are required");
    if (!fromDate || !toDate) return fail(res, 400, "fromDate and toDate are required");
    if (toDate < fromDate) return fail(res, 400, "toDate must be on or after fromDate");
    if (!purpose) return fail(res, 400, "purpose is required");

    const hostel = await Hostel.findOne({ _id: hostelId, schoolId, ...notDeleted }).lean();
    if (!hostel) return fail(res, 404, "Hostel not found");

    const allocation = await ensureActiveAllocation(schoolId, studentId, hostelId);
    if (!allocation) {
      return fail(res, 400, "Student is not actively allocated in this hostel");
    }

    const student = await Student.findById(studentId).select("_id").lean();
    if (!student) return fail(res, 404, "Student not found");

    const doc = await HostelLeaveRequest.create({
      schoolId,
      hostelId,
      studentId,
      fromDate,
      toDate,
      purpose,
      status: "Pending",
      requestedBy: req.user?._id || null,
    });

    const populated = await populateLeave(HostelLeaveRequest.findById(doc._id)).lean();
    return ok(res, { data: populated, message: "Leave request created" });
  } catch (err) {
    next(err);
  }
};

/** PUT /hostel/leave-requests/:id/status */
export const updateLeaveRequestStatus = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const id = toObjectId(req.params.id);
    const status = String(req.body?.status || "").trim();
    const reviewNote = String(req.body?.reviewNote || "").trim();
    if (!id) return fail(res, 400, "Invalid leave request id");
    if (!["Approved", "Rejected"].includes(status)) {
      return fail(res, 400, "status must be Approved or Rejected");
    }

    const doc = await HostelLeaveRequest.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Leave request not found");
    if (doc.status !== "Pending") {
      return fail(res, 400, `Leave request is already ${doc.status}`);
    }

    if (!isHostelAdminRole(roleNameOf(req))) {
      const access = await assertHostelWardenAccess(req, doc.hostelId);
      if (!access.ok) return fail(res, access.status, access.message);
    }

    doc.status = status;
    doc.reviewedBy = req.user?._id || null;
    doc.reviewedAt = new Date();
    doc.reviewNote = reviewNote;

    let gatePass = null;
    if (status === "Approved") {
      gatePass = await issueGatePass({
        schoolId,
        hostelId: doc.hostelId,
        studentId: doc.studentId,
        leaveRequestId: doc._id,
        purpose: doc.purpose,
        expectedReturnTime: doc.toDate,
        issuedBy: req.user?._id,
      });
      doc.gatePassId = gatePass._id;
    }

    await doc.save();

    queueHostelParentWhatsApp({
      eventType: status === "Approved" ? "leave_approved" : "leave_rejected",
      refType: "HostelLeaveRequest",
      refId: doc._id,
      schoolId,
      studentId: doc.studentId,
      purpose: doc.purpose,
      when: doc.reviewedAt,
      statusLabel: status,
    });

    const populated = await populateLeave(HostelLeaveRequest.findById(doc._id)).lean();
    return ok(res, {
      data: { leaveRequest: populated, gatePass },
      message: `Leave request ${status.toLowerCase()}`,
    });
  } catch (err) {
    next(err);
  }
};

/** GET /hostel/gate-passes */
export const listGatePasses = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const filter = { schoolId };
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.hostelId) filter.hostelId = toObjectId(req.query.hostelId);
    if (req.query.studentId) filter.studentId = toObjectId(req.query.studentId);

    const items = await populateGate(
      HostelGatePass.find(filter).sort({ createdAt: -1 }).limit(200),
    ).lean();
    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

/** POST /hostel/gate-passes — manual issue */
export const createGatePass = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const studentId = toObjectId(req.body?.studentId);
    const hostelId = toObjectId(req.body?.hostelId);
    const purpose = String(req.body?.purpose || "").trim();
    const expectedReturnTime = req.body?.expectedReturnTime
      ? new Date(req.body.expectedReturnTime)
      : null;

    if (!studentId || !hostelId) return fail(res, 400, "studentId and hostelId are required");
    if (!purpose) return fail(res, 400, "purpose is required");

    const hostel = await Hostel.findOne({ _id: hostelId, schoolId, ...notDeleted }).lean();
    if (!hostel) return fail(res, 404, "Hostel not found");

    const allocation = await ensureActiveAllocation(schoolId, studentId, hostelId);
    if (!allocation) {
      return fail(res, 400, "Student is not actively allocated in this hostel");
    }

    if (!isHostelAdminRole(roleNameOf(req))) {
      const access = await assertHostelWardenAccess(req, hostelId);
      if (!access.ok) return fail(res, access.status, access.message);
    }

    const pass = await issueGatePass({
      schoolId,
      hostelId,
      studentId,
      purpose,
      expectedReturnTime:
        expectedReturnTime && !Number.isNaN(expectedReturnTime.getTime())
          ? expectedReturnTime
          : null,
      issuedBy: req.user?._id,
    });

    const populated = await populateGate(HostelGatePass.findById(pass._id)).lean();
    return ok(res, { data: populated, message: "Gate pass issued" });
  } catch (err) {
    next(err);
  }
};

const transitionGatePass = async (req, res, next, nextStatus) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid gate pass id");

    const doc = await HostelGatePass.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Gate pass not found");

    if (!isHostelAdminRole(roleNameOf(req))) {
      const access = await assertHostelWardenAccess(req, doc.hostelId);
      if (!access.ok) return fail(res, access.status, access.message);
    }

    if (nextStatus === "Out") {
      if (!["Issued", "Out"].includes(doc.status)) {
        return fail(res, 400, `Cannot checkout a gate pass in status ${doc.status}`);
      }
      if (doc.status === "Issued") {
        doc.status = "Out";
        doc.outTime = new Date();
        doc.verifiedBy = req.user?._id || null;
        await doc.save();
        queueHostelParentWhatsApp({
          eventType: "gate_out",
          refType: "HostelGatePass",
          refId: doc._id,
          schoolId,
          studentId: doc.studentId,
          purpose: doc.purpose,
          when: doc.outTime,
          statusLabel: "Out",
        });
      }
    } else if (nextStatus === "Returned") {
      if (doc.status !== "Out") {
        return fail(res, 400, "Gate pass must be Out before marking return");
      }
      doc.status = "Returned";
      doc.actualReturnTime = new Date();
      doc.verifiedBy = req.user?._id || doc.verifiedBy;
      await doc.save();
      queueHostelParentWhatsApp({
        eventType: "gate_return",
        refType: "HostelGatePass",
        refId: doc._id,
        schoolId,
        studentId: doc.studentId,
        purpose: doc.purpose,
        when: doc.actualReturnTime,
        statusLabel: "Returned",
      });
    }

    const populated = await populateGate(HostelGatePass.findById(doc._id)).lean();
    return ok(res, { data: populated, message: `Gate pass marked ${nextStatus}` });
  } catch (err) {
    next(err);
  }
};

export const checkoutGatePass = (req, res, next) =>
  transitionGatePass(req, res, next, "Out");

export const returnGatePass = (req, res, next) =>
  transitionGatePass(req, res, next, "Returned");

/** GET /hostel/gate-passes/verify/:qrToken */
export const verifyGatePassByToken = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const qrToken = String(req.params.qrToken || "").trim();
    if (!qrToken) return fail(res, 400, "qrToken is required");

    const pass = await populateGate(
      HostelGatePass.findOne({ schoolId, qrToken }),
    ).lean();
    if (!pass) return fail(res, 404, "Gate pass not found");

    return ok(res, {
      data: {
        _id: pass._id,
        status: pass.status,
        purpose: pass.purpose,
        outTime: pass.outTime,
        expectedReturnTime: pass.expectedReturnTime,
        actualReturnTime: pass.actualReturnTime,
        qrToken: pass.qrToken,
        student: pass.studentId,
        hostel: pass.hostelId,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /hostel/mobile/gate-passes/scan
 * Body: { qrToken, action?: "verify"|"checkout"|"return" }
 */
export const scanGatePass = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const qrToken = String(req.body?.qrToken || "").trim();
    const action = String(req.body?.action || "verify").trim().toLowerCase();
    if (!qrToken) return fail(res, 400, "qrToken is required");

    const doc = await HostelGatePass.findOne({ schoolId, qrToken });
    if (!doc) return fail(res, 404, "Gate pass not found");

    if (!isHostelAdminRole(roleNameOf(req))) {
      const access = await assertHostelWardenAccess(req, doc.hostelId);
      if (!access.ok) return fail(res, access.status, access.message);
    }

    if (action === "checkout") {
      req.params.id = String(doc._id);
      return checkoutGatePass(req, res, next);
    }
    if (action === "return") {
      req.params.id = String(doc._id);
      return returnGatePass(req, res, next);
    }

    const populated = await populateGate(HostelGatePass.findById(doc._id)).lean();
    return ok(res, { data: populated });
  } catch (err) {
    next(err);
  }
};

/** GET /hostel/notifications */
export const listHostelNotifications = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const filter = { schoolId };
    if (req.query.eventType) filter.eventType = String(req.query.eventType);
    if (req.query.studentId) filter.studentId = toObjectId(req.query.studentId);

    const items = await HostelNotificationLog.find(filter)
      .populate("studentId", "name admissionNumber className section")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

/** GET /hostel/mobile/me — hostels for assigned warden (or all for admin) */
export const getMobileWardenHostels = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const role = roleNameOf(req);
    let filter = { schoolId, ...notDeleted, isActive: true };

    if (!isHostelAdminRole(role)) {
      const staff = await resolveStaffForUser(req);
      if (!staff) return fail(res, 403, "Staff profile not found for this user");
      filter = {
        ...filter,
        $or: [
          { wardenStaffId: staff._id },
          { assistantWardenStaffId: staff._id },
        ],
      };
    }

    const hostels = await Hostel.find(filter)
      .select("name type wardenStaffId assistantWardenStaffId")
      .populate("wardenStaffId", "name")
      .populate("assistantWardenStaffId", "name")
      .lean();

    return ok(res, { data: hostels });
  } catch (err) {
    next(err);
  }
};
