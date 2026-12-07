import crypto from "crypto";
import mongoose from "mongoose";
import Staff from "../staff/staff.model.js";
import Hostel from "./hostel.model.js";

export const HOSTEL_ROLES = ["SuperAdmin", "Admin", "Principal"];
export const HOSTEL_MOBILE_ROLES = ["SuperAdmin", "Admin", "Principal", "Staff"];

export const roleNameOf = (req) => req.user?.roleId?.name;

export const isHostelAdminRole = (role) =>
  ["SuperAdmin", "Admin", "Principal"].includes(role);

export const makeGatePassToken = () => crypto.randomBytes(24).toString("hex");

/** Resolve Staff linked to the logged-in user (for warden mobile). */
export const resolveStaffForUser = async (req) => {
  const userId = req.user?._id || req.user?.id;
  if (!userId) return null;
  return Staff.findOne({ userId }).select("_id name schoolId").lean();
};

/**
 * Allow Admin/Principal/SuperAdmin, or Staff assigned as warden/assistant on the hostel.
 */
export const assertHostelWardenAccess = async (req, hostelId) => {
  const role = roleNameOf(req);
  if (isHostelAdminRole(role)) return { ok: true };

  const staff = await resolveStaffForUser(req);
  if (!staff) {
    return { ok: false, status: 403, message: "Staff profile not found for this user" };
  }

  const hostel = await Hostel.findById(hostelId)
    .select("wardenStaffId assistantWardenStaffId schoolId isDeleted")
    .lean();
  if (!hostel || hostel.isDeleted) {
    return { ok: false, status: 404, message: "Hostel not found" };
  }

  const staffId = String(staff._id);
  const isWarden =
    String(hostel.wardenStaffId || "") === staffId ||
    String(hostel.assistantWardenStaffId || "") === staffId;
  if (!isWarden) {
    return {
      ok: false,
      status: 403,
      message: "Not assigned as warden for this hostel",
    };
  }
  return { ok: true, staff, hostel };
};

export const resolveSchoolId = (req) => {
  const role = roleNameOf(req);
  if (role === "SuperAdmin") {
    return (
      req.query.schoolId ||
      req.body?.schoolId ||
      req.params?.schoolId ||
      req.schoolId ||
      null
    );
  }
  return req.schoolId || req.user?.schoolId?._id || req.user?.schoolId || null;
};

export const requireSchool = (res, schoolId) => {
  if (!schoolId) {
    res.status(400).json({ success: false, message: "schoolId is required" });
    return false;
  }
  return true;
};

export const toObjectId = (value) => {
  if (!value) return null;
  const raw = value._id || value;
  if (raw instanceof mongoose.Types.ObjectId) return raw;
  const str = String(raw);
  if (!mongoose.Types.ObjectId.isValid(str)) return null;
  return new mongoose.Types.ObjectId(str);
};

export const ok = (res, payload = {}) => res.json({ success: true, ...payload });

export const fail = (res, status, message, extra) =>
  res.status(status).json({
    success: false,
    message,
    ...(extra || {}),
  });

export const parseDateOnly = (value) => {
  if (!value) return null;
  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const dt = new Date(`${s}T00:00:00.000Z`);
    if (Number.isNaN(dt.getTime())) return null;
    return dt;
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCHours(0, 0, 0, 0);
  return d;
};

export const notDeleted = { isDeleted: { $ne: true } };
