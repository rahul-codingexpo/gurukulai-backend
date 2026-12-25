import Notification from "./notification.model.js";
import Student from "../student/student.model.js";
import Staff from "../staff/staff.model.js";
import ClassModel from "../academic/class.model.js";
import Section from "../academic/section.model.js";

const toIdStr = (v) => String(v?._id ?? v ?? "").trim();

/**
 * Create in-app notifications for a list of User IDs.
 * Fire-and-forget safe: logs errors and never throws to callers.
 */
export const notifyUsers = async ({
  schoolId,
  userIds = [],
  type = "general",
  title,
  body = "",
  route = "",
  meta = {},
  createdBy = null,
  excludeActor = true,
}) => {
  try {
    const sid = toIdStr(schoolId);
    const cleanTitle = String(title || "").trim();
    if (!sid || !cleanTitle) return;

    const actorStr = excludeActor ? toIdStr(createdBy) : "";
    const uniqueUserIds = [
      ...new Set(
        userIds
          .map(toIdStr)
          .filter((id) => id && id !== actorStr),
      ),
    ];
    if (!uniqueUserIds.length) return;

    const docs = uniqueUserIds.map((userId) => ({
      schoolId: sid,
      userId,
      type,
      title: cleanTitle.slice(0, 200),
      body: String(body || "").trim().slice(0, 1000),
      route: String(route || "").trim(),
      meta: meta && typeof meta === "object" ? meta : {},
      createdBy: createdBy || null,
    }));

    await Notification.insertMany(docs, { ordered: false });
  } catch (err) {
    console.error("[notifications] notifyUsers failed:", err?.message || err);
  }
};

/**
 * Notify the linked Student and Parent login accounts for one or more Student IDs.
 */
export const notifyStudentsByIds = async ({
  schoolId,
  studentIds = [],
  type = "general",
  title,
  body = "",
  route = "",
  meta = {},
  createdBy = null,
}) => {
  try {
    const ids = [...new Set(studentIds.map(toIdStr).filter(Boolean))];
    if (!ids.length) return;

    const students = await Student.find({ _id: { $in: ids } })
      .select("schoolId studentLogin.userId parentLogin.userId")
      .lean();

    const userIds = [];
    let resolvedSchoolId = toIdStr(schoolId);
    for (const s of students) {
      if (!resolvedSchoolId && s.schoolId) resolvedSchoolId = toIdStr(s.schoolId);
      if (s.studentLogin?.userId) userIds.push(s.studentLogin.userId);
      if (s.parentLogin?.userId) userIds.push(s.parentLogin.userId);
    }

    await notifyUsers({
      schoolId: resolvedSchoolId,
      userIds,
      type,
      title,
      body,
      route,
      meta,
      createdBy,
    });
  } catch (err) {
    console.error("[notifications] notifyStudentsByIds failed:", err?.message || err);
  }
};

/**
 * Notify all students & parents belonging to a Class (and optional Section).
 */
export const notifyClassSectionStudents = async ({
  schoolId,
  classId,
  sectionId = null,
  type = "general",
  title,
  body = "",
  route = "",
  meta = {},
  createdBy = null,
}) => {
  try {
    const sid = toIdStr(schoolId);
    const cid = toIdStr(classId);
    if (!sid || !cid) return;

    const [cls, sec] = await Promise.all([
      ClassModel.findById(cid).select("name").lean(),
      sectionId ? Section.findById(toIdStr(sectionId)).select("name").lean() : null,
    ]);
    if (!cls?.name) return;

    const studentFilter = {
      schoolId: sid,
      className: cls.name,
      ...(sec?.name ? { section: sec.name } : {}),
    };

    const students = await Student.find(studentFilter)
      .select("studentLogin.userId parentLogin.userId")
      .lean();

    const userIds = [];
    for (const s of students) {
      if (s.studentLogin?.userId) userIds.push(s.studentLogin.userId);
      if (s.parentLogin?.userId) userIds.push(s.parentLogin.userId);
    }

    await notifyUsers({
      schoolId: sid,
      userIds,
      type,
      title,
      body,
      route,
      meta,
      createdBy,
    });
  } catch (err) {
    console.error(
      "[notifications] notifyClassSectionStudents failed:",
      err?.message || err,
    );
  }
};

/**
 * Notify one or more Staff records via their linked User accounts.
 */
export const notifyStaffByIds = async ({
  schoolId,
  staffIds = [],
  type = "general",
  title,
  body = "",
  route = "",
  meta = {},
  createdBy = null,
}) => {
  try {
    const ids = [...new Set(staffIds.map(toIdStr).filter(Boolean))];
    if (!ids.length) return;

    const staffRows = await Staff.find({ _id: { $in: ids } })
      .select("schoolId userId")
      .lean();

    const userIds = staffRows.map((s) => s.userId).filter(Boolean);
    const resolvedSchoolId =
      toIdStr(schoolId) || toIdStr(staffRows[0]?.schoolId);

    await notifyUsers({
      schoolId: resolvedSchoolId,
      userIds,
      type,
      title,
      body,
      route,
      meta,
      createdBy,
    });
  } catch (err) {
    console.error("[notifications] notifyStaffByIds failed:", err?.message || err);
  }
};
