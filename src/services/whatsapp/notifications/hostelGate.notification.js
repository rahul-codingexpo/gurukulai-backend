import Student from "../../../modules/student/student.model.js";
import School from "../../../modules/school/school.model.js";
import HostelNotificationLog from "../../../modules/hostel/hostelNotificationLog.model.js";
import { notifyStudentsByIds } from "../../../modules/notifications/notification.service.js";
import {
  WhatsAppTemplateKey,
  isWhatsAppTemplateConfigured,
} from "../../../config/whatsappTemplates.config.js";
import {
  applyDebugContactRouting,
  collectStudentFamilyRecipients,
} from "./feeWhatsApp.shared.js";
import { sendTemplateBatch } from "../whatsAppMessenger.service.js";
import { queueWhatsAppJob } from "../whatsAppMessenger.service.js";

const formatWhen = (d) => {
  if (!d) return "-";
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "-";
  return x.toLocaleString("en-IN", { hour12: true });
};

const writeLogs = async (entries) => {
  if (!entries.length) return;
  await HostelNotificationLog.insertMany(entries);
};

/**
 * Notify parents for hostel leave / gate events.
 * Always writes HostelNotificationLog (sent / failed / skipped).
 *
 * @param {object} args
 * @param {"leave_approved"|"leave_rejected"|"gate_out"|"gate_return"} args.eventType
 * @param {"HostelLeaveRequest"|"HostelGatePass"} args.refType
 * @param {string|object} args.refId
 * @param {string|object} args.schoolId
 * @param {string|object} args.studentId
 * @param {string} [args.purpose]
 * @param {Date|string} [args.when]
 * @param {string} [args.statusLabel]
 */
export const notifyHostelParentWhatsApp = async ({
  eventType,
  refType,
  refId,
  schoolId,
  studentId,
  purpose = "",
  when = null,
  statusLabel = "",
}) => {
  const student = await Student.findById(studentId)
    .select("name admissionNumber className section phone parents")
    .lean();
  const school = await School.findById(schoolId).select("name").lean();

  if (!student) {
    await writeLogs([
      {
        schoolId,
        studentId,
        channel: "whatsapp",
        eventType,
        refType,
        refId,
        phone: "",
        status: "skipped",
        error: "Student not found",
      },
    ]);
    return { skipped: true, reason: "Student not found" };
  }

  const inAppTitleMap = {
    leave_approved: "Hostel Leave Approved",
    leave_rejected: "Hostel Leave Rejected",
    gate_out: "Hostel Gate Pass — Checked Out",
    gate_return: "Hostel Gate Pass — Returned",
  };
  notifyStudentsByIds({
    schoolId,
    studentIds: [studentId],
    type: "hostel",
    title: inAppTitleMap[eventType] || "Hostel Update",
    body: purpose ? `${statusLabel || eventType}: ${purpose}` : (statusLabel || "Hostel status updated."),
    route: "/hostel",
    meta: { refType, refId: String(refId || ""), eventType },
  });

  const templateKey =
    eventType === "leave_approved" || eventType === "leave_rejected"
      ? WhatsAppTemplateKey.HOSTEL_LEAVE_STATUS
      : WhatsAppTemplateKey.HOSTEL_GATE_PASS;

  let family = collectStudentFamilyRecipients(student);
  family = applyDebugContactRouting(family, student, `hostel_${eventType}`);

  if (!family.length) {
    await writeLogs([
      {
        schoolId,
        studentId,
        channel: "whatsapp",
        eventType,
        refType,
        refId,
        phone: "",
        status: "skipped",
        error: "No valid parent/student phone",
      },
    ]);
    return { skipped: true, reason: "No valid phone" };
  }

  if (!isWhatsAppTemplateConfigured(templateKey)) {
    await writeLogs(
      family.map((m) => ({
        schoolId,
        studentId,
        channel: "whatsapp",
        eventType,
        refType,
        refId,
        phone: m.phone,
        status: "skipped",
        error: `${templateKey} template not configured`,
        payload: { purpose, statusLabel },
      })),
    );
    return { skipped: true, reason: "template not configured" };
  }

  const studentName = student.name?.trim() || "Student";
  const classSection =
    [student.className, student.section].filter(Boolean).join(" - ") || "-";
  const schoolName = school?.name || "School";
  const whenStr = formatWhen(when || new Date());

  // Keep variable count small and stable for WhySMS templates.
  const variables =
    templateKey === WhatsAppTemplateKey.HOSTEL_LEAVE_STATUS
      ? [
          studentName,
          schoolName,
          statusLabel || eventType,
          purpose || "-",
          classSection,
          student.admissionNumber || "-",
        ]
      : [
          studentName,
          schoolName,
          statusLabel || eventType,
          purpose || "-",
          whenStr,
          classSection,
        ];

  const recipients = family.map((member) => ({
    phone: member.phone,
    recipientType: member.recipientType,
    recipientName: studentName,
    variables,
  }));

  await writeLogs(
    family.map((m) => ({
      schoolId,
      studentId,
      channel: "whatsapp",
      eventType,
      refType,
      refId,
      phone: m.phone,
      status: "queued",
      payload: { variables, statusLabel, purpose },
    })),
  );

  try {
    const result = await sendTemplateBatch({
      templateKey,
      recipients,
      header: { type: "none" },
    });

    const byPhone = new Map(
      (result?.logs || []).map((l) => [String(l.phone || ""), l]),
    );

    for (const m of family) {
      const log = byPhone.get(String(m.phone));
      const nextStatus = log?.status || (result?.skipped ? "skipped" : "failed");
      // eslint-disable-next-line no-await-in-loop
      await HostelNotificationLog.updateOne(
        {
          schoolId,
          studentId,
          eventType,
          refId,
          phone: m.phone,
          status: "queued",
        },
        {
          $set: {
            status: nextStatus,
            error: log?.error || (result?.skipped ? result.reason || "" : ""),
          },
        },
      );
    }

    return { ok: true, result };
  } catch (err) {
    await HostelNotificationLog.updateMany(
      { schoolId, studentId, eventType, refId, status: "queued" },
      { $set: { status: "failed", error: err?.message || "Send failed" } },
    );
    return { ok: false, error: err?.message };
  }
};

export const queueHostelParentWhatsApp = (args) => {
  const key = `hostel_${args.eventType}:${args.refId}`;
  queueWhatsAppJob(key, () => notifyHostelParentWhatsApp(args));
};
