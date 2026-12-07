import mongoose from "mongoose";
import XLSX from "xlsx";
import Student from "../../student/student.model.js";
import ClassModel from "../../academic/class.model.js";
import School from "../../school/school.model.js";
import PastFeeImportBatch from "./pastFeeImportBatch.model.js";
import PastFeeRecord from "./pastFeeRecord.model.js";
import FeeInvoice from "../feeInvoice.model.js";
import FeeType from "../feeType.model.js";
import Payment from "../payment.model.js";
import { writeFeeAudit, diffTrackedFields } from "../feeAudit/feeAudit.service.js";
import { syncPastFeeFromInvoice } from "./pastFeeSync.service.js";
import { normalizeWhatsAppPhone } from "../../../utils/phone.util.js";
import { schoolIdMatchValue, normalizeSchoolIdForQuery } from "../../../utils/branchScope.util.js";

const TRACKED_PAST_FEE_FIELDS = [
  "dueAmount",
  "paidAmount",
  "balance",
  "dueDate",
  "remarks",
  "session",
  "className",
  "section",
];

const ok = (res, payload = {}) => res.json({ success: true, ...payload });
const fail = (res, status, message, errors) =>
  res.status(status).json({
    success: false,
    message,
    ...(errors ? { errors } : {}),
  });

const normalizeHeader = (s) =>
  String(s || "")
    .trim()
    .replace(/\s+/g, "")
    .replace(/_/g, "")
    .toLowerCase();

const getRowValue = (row, normalizedKey, keyMap) => {
  const actualKey = keyMap[normalizedKey];
  if (!actualKey) return "";
  return row[actualKey];
};

/** Excel serial (days since 1899-12-30) → UTC date-only. */
const excelSerialToDate = (serial) => {
  const n = Number(serial);
  if (!Number.isFinite(n) || n <= 0) return null;
  const utcDays = Math.floor(n - 25569);
  const d = new Date(utcDays * 86400000);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCHours(0, 0, 0, 0);
  return d;
};

const isLikelyExcelSerial = (num, str) => {
  if (!Number.isFinite(num) || num <= 0) return false;
  const raw = String(str ?? num).trim();
  if (/^\d{4}$/.test(raw) && num >= 1900 && num <= 2100) return false;
  // Excel date serials for ~1900–2100 are roughly 1..80000
  return num > 20000 && num < 100000;
};

/** 2-digit year → full year (school fees: 00–69 → 2000+, 70–99 → 1900+). */
const expandYear = (year) => {
  const y = Number(year);
  if (!Number.isFinite(y)) return null;
  if (y >= 100) return y;
  return y <= 69 ? 2000 + y : 1900 + y;
};

/** Build a UTC date-only from day/month/year; rejects invalid calendar dates. */
const dateFromDmy = (day, month, year) => {
  const d = Number(day);
  const m = Number(month);
  const y = expandYear(year);
  if (!Number.isFinite(d) || !Number.isFinite(m) || !Number.isFinite(y)) return null;
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
};

const looksLikeDmyDateText = (value) => {
  const s = String(value || "").trim();
  if (!s) return false;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return true;
  return /^\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}/.test(s);
};

/**
 * Parse due-date text as Indian DD/MM/YYYY (also DD-MM-YYYY, DD.MM.YYYY).
 * Never use `new Date("dd/mm/yyyy")` — that uses US MM/DD and swaps days 1–12.
 */
const parseDmyDateText = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const s = String(value).trim();
  if (!s) return null;

  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (iso) return dateFromDmy(iso[3], iso[2], iso[1]);

  const dmy = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})(?:\s+.*)?$/);
  if (!dmy) return null;

  const a = Number(dmy[1]);
  const b = Number(dmy[2]);
  const y = dmy[3];

  // Always Indian DD/MM for past-fee uploads (do not accept MM/DD).
  // Unambiguous day>12 still works; ambiguous 01–12 stays day-first.
  if (b < 1 || b > 12) return null;
  return dateFromDmy(a, b, y);
};

/**
 * Excel often auto-converts typed DD/MM (e.g. 10/08/2026 = 10 Aug) as US MM/DD
 * (10 Oct) when day≤12. Days>12 stay as text. Undo that swap for serials.
 */
const excelSerialToDateAssumingIndianDmy = (serial) => {
  const stored = excelSerialToDate(serial);
  if (!stored) return null;
  const month = stored.getUTCMonth() + 1;
  const day = stored.getUTCDate();
  const year = stored.getUTCFullYear();
  if (day <= 12 && month <= 12) {
    const swapped = dateFromDmy(month, day, year);
    if (swapped) return swapped;
  }
  return stored;
};

/**
 * Parse due dates for Indian past-fee uploads.
 * Prefer DD/MM text; Excel serials (days 1–12) often need day/month undo after US auto-convert.
 */
const parseDateOnly = (value) => {
  if (value === undefined || value === null || value === "") return null;

  // Pure text / formatted cell text — always DD/MM (never Date() / MM/DD)
  if (typeof value === "string") {
    const s = value.trim();
    if (!s) return null;
    const fromText = parseDmyDateText(s);
    if (fromText) return fromText;
    if (/^\d+(\.\d+)?$/.test(s)) {
      const num = Number(s);
      if (isLikelyExcelSerial(num, s)) return excelSerialToDateAssumingIndianDmy(num);
    }
    return null;
  }

  if (typeof value === "number" && isLikelyExcelSerial(value, value)) {
    return excelSerialToDateAssumingIndianDmy(value);
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // Date cell without text: recover possible US MM/DD auto-convert
    const month = value.getMonth() + 1;
    const day = value.getDate();
    const year = value.getFullYear();
    if (day <= 12 && month <= 12) {
      const swapped = dateFromDmy(month, day, year);
      if (swapped) return swapped;
    }
    return dateFromDmy(day, month, year);
  }

  return null;
};

/** Normalize stored/API due dates (ISO, Excel serial, or DD/MM text). */
const normalizeDueDate = (value) => {
  if (value === undefined || value === null || value === "") return null;

  // Stored API values are ISO YYYY-MM-DD — do not apply Excel day/month swap.
  if (typeof value === "string") {
    const s = value.trim();
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
    if (iso) return dateFromDmy(iso[3], iso[2], iso[1]);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // DB Date: trust calendar components in UTC (we store UTC midnight)
    return dateFromDmy(value.getUTCDate(), value.getUTCMonth() + 1, value.getUTCFullYear());
  }

  const parsed = parseDateOnly(value);
  if (parsed) return parsed;

  const d = value instanceof Date ? value : new Date(value);
  if (!Number.isNaN(d.getTime())) {
    const year = d.getUTCFullYear();
    if (year > 2500) return excelSerialToDate(year);
  }
  return null;
};

const toISODateOnly = (value) => {
  const d = normalizeDueDate(value);
  if (!d) return null;
  return d.toISOString().slice(0, 10);
};

const parseNumber = (v) => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(String(v).replace(/,/g, "").trim());
  if (Number.isNaN(n)) return null;
  return n;
};

/**
 * Read upload rows. For DueDate column, prefer Excel formatted text (cell.w)
 * so DD/MM values are not lost to US locale serial conversion.
 */
const parseRowsFromUpload = (file) => {
  const ext = (file.originalname || "").toLowerCase().split(".").pop();
  const buffer = file.buffer;
  if (!buffer) throw new Error("File buffer missing");

  const wb =
    ext === "csv"
      ? XLSX.read(buffer.toString("utf8"), { type: "string", cellText: true, cellDates: false })
      : XLSX.read(buffer, { type: "buffer", cellText: true, cellDates: false });

  const sheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: true });
  if (!rows.length || !sheet["!ref"]) return rows;

  const range = XLSX.utils.decode_range(sheet["!ref"]);
  let dueDateCol = -1;
  let dueDateHeader = null;
  for (let C = range.s.c; C <= range.e.c; C += 1) {
    const headerCell = sheet[XLSX.utils.encode_cell({ r: range.s.r, c: C })];
    const headerName = String(headerCell?.w ?? headerCell?.v ?? "").trim();
    if (normalizeHeader(headerName) === "duedate") {
      dueDateCol = C;
      dueDateHeader = headerName;
      break;
    }
  }
  if (dueDateCol < 0 || !dueDateHeader) return rows;

  for (let R = range.s.r + 1; R <= range.e.r; R += 1) {
    const row = rows[R - range.s.r - 1];
    if (!row) continue;
    const cell = sheet[XLSX.utils.encode_cell({ r: R, c: dueDateCol })];
    if (!cell) continue;

    const formatted = cell.w != null ? String(cell.w).trim() : "";
    const rawStr = typeof cell.v === "string" ? String(cell.v).trim() : "";

    // Prefer text so we can force Indian DD/MM (Excel serials often store US MM/DD).
    if (rawStr && looksLikeDmyDateText(rawStr)) {
      row[dueDateHeader] = rawStr;
    } else if (formatted && looksLikeDmyDateText(formatted)) {
      row[dueDateHeader] = formatted;
    } else if (typeof cell.v === "number" && isLikelyExcelSerial(cell.v, cell.v)) {
      row[dueDateHeader] = cell.v;
    } else if (formatted) {
      row[dueDateHeader] = formatted;
    }
  }

  return rows;
};

const validateAndNormalizeBatchRows = async ({
  req,
  rows,
  schoolId,
  sessionOverride,
  batch,
}) => {
  const admissionKey = "admissionno";
  const dueAmountKey = "dueamount";
  const paidAmountKey = "paidamount";
  const classKey = "class";
  const sectionKey = "section";
  const sessionKey = "session";
  const dueDateKey = "duedate";
  const remarksKey = "remarks";
  const studentNameKey = "studentname";
  const fatherNameKey = "fathername";

  const requiredHeaders = [admissionKey, dueAmountKey];
  if (!sessionOverride) requiredHeaders.push(sessionKey);

  const firstRow = rows[0] || {};
  const firstKeyMap = Object.fromEntries(
    Object.keys(firstRow).map((k) => [normalizeHeader(k), k]),
  );

  for (const rh of requiredHeaders) {
    if (!firstKeyMap[rh]) {
      throw new Error(
        `Header mismatch: missing required column ${rh}`,
      );
    }
  }

  // Collect admissions for bulk student fetch
  const admissions = [];
  for (const r of rows) {
    const keyMap = Object.fromEntries(
      Object.keys(r).map((k) => [normalizeHeader(k), k]),
    );
    const admissionNo = getRowValue(r, admissionKey, keyMap);
    if (admissionNo && String(admissionNo).trim()) {
      admissions.push(String(admissionNo).trim());
    }
  }

  const uniqueAdmissions = [...new Set(admissions)];

  const students = await Student.find({
    schoolId,
    admissionNumber: { $in: uniqueAdmissions },
  }).lean();

  const studentMap = new Map(
    students.map((s) => [String(s.admissionNumber), s]),
  );

  const importedDocs = [];
  let skipped = 0;

  for (const row of rows) {
    const keyMap = Object.fromEntries(
      Object.keys(row).map((k) => [normalizeHeader(k), k]),
    );

    const admissionNumber = String(
      getRowValue(row, admissionKey, keyMap),
    ).trim();
    const dueAmountNum = parseNumber(
      getRowValue(row, dueAmountKey, keyMap),
    );

    if (!admissionNumber || dueAmountNum === null) {
      skipped += 1;
      continue;
    }

    if (!(dueAmountNum >= 0)) {
      skipped += 1;
      continue;
    }

    const paidAmountNumRaw = parseNumber(
      getRowValue(row, paidAmountKey, keyMap),
    );
    const paidAmountNum =
      paidAmountNumRaw === null ? 0 : paidAmountNumRaw;
    if (paidAmountNum < 0) {
      skipped += 1;
      continue;
    }

    const sessionFromRow = String(
      getRowValue(row, sessionKey, keyMap),
    ).trim();
    const session = String(sessionOverride || sessionFromRow || "").trim();
    if (!session) {
      skipped += 1;
      continue;
    }

    const student = studentMap.get(admissionNumber);
    if (!student) {
      skipped += 1;
      continue;
    }

    // Cap paidAmount at dueAmount (avoid negative balance)
    const paidAmount = paidAmountNum > dueAmountNum ? dueAmountNum : paidAmountNum;
    const balance = dueAmountNum - paidAmount;

    const classNameFromRow = String(
      getRowValue(row, classKey, keyMap),
    ).trim();
    const sectionFromRow = String(
      getRowValue(row, sectionKey, keyMap),
    ).trim();

    const className = String(student.className || classNameFromRow || "").trim();
    const section = String(student.section || sectionFromRow || "").trim();
    if (!className) {
      skipped += 1;
      continue;
    }

    const dueDate = parseDateOnly(getRowValue(row, dueDateKey, keyMap));

    const remarksVal = getRowValue(row, remarksKey, keyMap);
    const remarks =
      remarksVal === undefined || remarksVal === null
        ? ""
        : String(remarksVal).trim();

    const studentNameFromRow = String(
      getRowValue(row, studentNameKey, keyMap),
    ).trim();
    const studentName = String(student.name || studentNameFromRow || "").trim();
    if (!studentName) {
      skipped += 1;
      continue;
    }

    const fatherNameFromRow = String(
      getRowValue(row, fatherNameKey, keyMap),
    ).trim();
    const fatherName = String(
      student.parents?.father?.name || fatherNameFromRow || "",
    ).trim();

    importedDocs.push({
      schoolId,
      studentId: student._id,
      studentName,
      fatherName,
      admissionNumber,
      className,
      section,
      session,
      dueAmount: dueAmountNum,
      paidAmount,
      balance,
      dueDate,
      remarks,
      importBatchId: batch._id,
      createdBy: req.user?._id,
    });
  }

  return {
    importedDocs,
    skipped,
  };
};

export const importPastFees = async (req, res, next) => {
  try {
    const schoolId = normalizeSchoolIdForQuery(schoolIdMatchValue(req));
    if (!schoolId) return fail(res, 400, "School context missing");
    if (!req.file) return fail(res, 400, "file is required");

    const sessionOverride = req.body?.sessionYear
      ? String(req.body.sessionYear).trim()
      : "";

    const importName = req.body?.importName
      ? String(req.body.importName).trim()
      : `Past fees import #${Date.now()}`;

    const rows = parseRowsFromUpload(req.file);
    if (!Array.isArray(rows) || rows.length === 0) {
      return fail(res, 400, "No rows found in file");
    }

    const firstRow = rows[0] || {};
    const firstKeyMap = Object.fromEntries(
      Object.keys(firstRow).map((k) => [normalizeHeader(k), k]),
    );
    const sessionFromFileFirstRow = String(
      firstKeyMap.session ? firstRow[firstKeyMap.session] : "",
    ).trim();
    const session = sessionOverride || sessionFromFileFirstRow || "";
    if (!session) {
      return fail(
        res,
        400,
        "Session is required either in file column `Session` or via `sessionYear`",
      );
    }

    const batch = await PastFeeImportBatch.create({
      schoolId,
      batchName: importName,
      session,
      fileMeta: {
        filename: req.file.originalname,
        originalSize: req.file.size,
      },
      recordsRead: rows.length,
      recordsImported: 0,
      recordsSkipped: 0,
      createdBy: req.user?._id,
      importedOn: new Date(),
    });

    const { importedDocs, skipped } =
      await validateAndNormalizeBatchRows({
        req,
        rows,
        schoolId,
        sessionOverride: sessionOverride || null,
        batch,
      });

    const importedCount = importedDocs.length;

    let insertedDocs = [];
    if (importedDocs.length) {
      insertedDocs = await PastFeeRecord.insertMany(importedDocs);
      for (const doc of insertedDocs) {
        await writeFeeAudit({
          schoolId,
          sourceType: "PastFeeRecord",
          sourceId: doc._id,
          action: "created",
          after: doc.toObject(),
          user: req.user,
        });
      }
    }

    batch.recordsImported = importedCount;
    batch.recordsSkipped = skipped;
    await batch.save();

    return res.status(201).json({
      success: true,
      message: "Past fee data imported",
      data: {
        batchId: batch._id,
        batchName: batch.batchName,
        session: batch.session,
        totals: {
          recordsRead: batch.recordsRead,
          recordsImported: batch.recordsImported,
          recordsSkipped: batch.recordsSkipped,
        },
      },
    });
  } catch (err) {
    return fail(res, 400, err.message || "Past fee import failed");
  }
};

export const createPastFeeRecord = async (req, res, next) => {
  try {
    const schoolId = normalizeSchoolIdForQuery(schoolIdMatchValue(req));
    if (!schoolId) return fail(res, 400, "School context missing");

    const admissionNo = String(req.body?.admissionNumber || "").trim();
    const sessionVal = String(req.body?.session || "").trim();
    const dueAmountNum = parseNumber(req.body?.dueAmount);

    if (!admissionNo) return fail(res, 400, "admissionNumber is required");
    if (!sessionVal) return fail(res, 400, "session is required");
    if (dueAmountNum === null || dueAmountNum < 0) {
      return fail(res, 400, "dueAmount is required and must be 0 or greater");
    }

    const batch = await PastFeeImportBatch.create({
      schoolId,
      batchName: `Single entry · ${admissionNo} · ${new Date().toLocaleDateString("en-IN")}`,
      session: sessionVal,
      fileMeta: { filename: "single-entry", originalSize: 0 },
      recordsRead: 1,
      recordsImported: 0,
      recordsSkipped: 0,
      createdBy: req.user?._id,
      importedOn: new Date(),
    });

    const row = {
      AdmissionNo: admissionNo,
      StudentName: req.body?.studentName || "",
      Class: req.body?.className || "",
      Section: req.body?.section || "",
      Session: sessionVal,
      DueAmount: req.body?.dueAmount,
      PaidAmount: req.body?.paidAmount ?? 0,
      DueDate: req.body?.dueDate || "",
      Remarks: req.body?.remarks || "",
    };

    const { importedDocs, skipped } = await validateAndNormalizeBatchRows({
      req,
      rows: [row],
      schoolId,
      sessionOverride: sessionVal,
      batch,
    });

    if (!importedDocs.length) {
      await PastFeeImportBatch.deleteOne({ _id: batch._id });
      return fail(
        res,
        400,
        "Could not create record. Check admission number exists and student has class assigned.",
      );
    }

    const [record] = await PastFeeRecord.insertMany(importedDocs);
    batch.recordsImported = 1;
    batch.recordsSkipped = skipped;
    await batch.save();

    await writeFeeAudit({
      schoolId,
      sourceType: "PastFeeRecord",
      sourceId: record._id,
      action: "created",
      after: record.toObject(),
      user: req.user,
    });

    return res.status(201).json({
      success: true,
      message: "Past fee record created",
      data: { record, batchId: batch._id },
    });
  } catch (err) {
    return fail(res, 400, err.message || "Failed to create past fee record");
  }
};

export const listPastFeeImports = async (req, res, next) => {
  try {
    const schoolId = normalizeSchoolIdForQuery(schoolIdMatchValue(req));
    if (!schoolId) return fail(res, 400, "School context missing");

    const session = req.query.session ? String(req.query.session).trim() : "";
    const fromDate = req.query.fromDate ? parseDateOnly(req.query.fromDate) : null;
    const toDate = req.query.toDate ? parseDateOnly(req.query.toDate) : null;

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 25));

    const query = { schoolId };
    if (session) query.session = session;
    if (fromDate || toDate) {
      query.importedOn = {};
      if (fromDate) query.importedOn.$gte = fromDate;
      if (toDate) query.importedOn.$lte = toDate;
    }

    const [total, items] = await Promise.all([
      PastFeeImportBatch.countDocuments(query),
      PastFeeImportBatch.find(query)
        .populate("createdBy", "name")
        .sort({ importedOn: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    return ok(res, {
      data: {
        items: items.map((b) => ({
          batchId: b._id,
          batchName: b.batchName,
          session: b.session,
          importedOn: b.importedOn,
          records: b.recordsImported,
          createdBy: { name: b.createdBy?.name || "" },
        })),
        total,
        page,
        limit,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const listPastFeeRecords = async (req, res, next) => {
  try {
    const schoolId = normalizeSchoolIdForQuery(schoolIdMatchValue(req));
    if (!schoolId) return fail(res, 400, "School context missing");

    const session = req.query.session ? String(req.query.session).trim() : null;
    const section = req.query.section ? String(req.query.section).trim() : null;

    const className = req.query.className
      ? String(req.query.className).trim()
      : null;
    const classId = req.query.classId ? String(req.query.classId).trim() : null;
    const search = req.query.search ? String(req.query.search).trim() : null;

    const status = req.query.status ? String(req.query.status).trim() : null;
    const studentId = req.query.studentId ? String(req.query.studentId).trim() : null;

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 25));

    let classNameFromClassId = null;
    if (!className && classId) {
      const cls = await ClassModel.findOne({ _id: classId, schoolId }).select("name").lean();
      classNameFromClassId = cls?.name || null;
    }

    const effectiveClassName = className || classNameFromClassId;

    const includeDeleted = String(req.query.includeDeleted || "").toLowerCase() === "true";

    const statusMatch = (() => {
      if (!status) return null;
      const s = status.toLowerCase();
      if (s === "due" || s === "unpaid" || s === "pending") return "Due";
      if (s === "partial" || s === "partially paid" || s === "partially") return "Partial";
      if (s === "overdue") return "Overdue";
      if (s === "paid") return "Paid";
      return null;
    })();

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const match = { schoolId };
    if (!includeDeleted) match.isDeleted = { $ne: true };
    if (studentId) {
      if (!mongoose.Types.ObjectId.isValid(studentId)) {
        return fail(res, 400, "Invalid studentId");
      }
      match.studentId = new mongoose.Types.ObjectId(studentId);
    }
    if (session) match.session = session;
    if (effectiveClassName) match.className = effectiveClassName;
    if (section) match.section = section;

    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      match.$or = [{ admissionNumber: rx }, { studentName: rx }, { fatherName: rx }];
    }

    if (statusMatch === "Paid") {
      match.balance = { $lte: 0 };
    } else if (statusMatch === "Partial") {
      match.balance = { $gt: 0 };
      match.paidAmount = { $gt: 0 };
    } else if (statusMatch === "Overdue") {
      match.balance = { $gt: 0 };
      match.paidAmount = { $lte: 0 };
      match.dueDate = { $lt: today, $ne: null };
    } else if (statusMatch === "Due") {
      match.balance = { $gt: 0 };
      match.paidAmount = { $lte: 0 };
      match.$and = [
        ...(match.$and || []),
        { $or: [{ dueDate: null }, { dueDate: { $gte: today } }] },
      ];
    }

    const [total, rows] = await Promise.all([
      PastFeeRecord.countDocuments(match),
      PastFeeRecord.find(match)
        .populate("studentId", "name parents.father.name")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    const repairOps = [];
    for (const row of rows || []) {
      if (!row?.dueDate) continue;
      const orig = new Date(row.dueDate);
      if (Number.isNaN(orig.getTime()) || orig.getUTCFullYear() <= 2500) continue;
      const fixed = normalizeDueDate(row.dueDate);
      if (fixed && fixed.getTime() !== orig.getTime()) {
        repairOps.push({
          updateOne: {
            filter: { _id: row._id },
            update: { $set: { dueDate: fixed } },
          },
        });
        row.dueDate = fixed;
      }
    }
    if (repairOps.length) {
      await PastFeeRecord.bulkWrite(repairOps, { ordered: false });
    }

    const fatherBackfillOps = [];
    const items = (rows || []).map((i) => {
      const studentDoc =
        i.studentId && typeof i.studentId === "object" ? i.studentId : null;
      const fatherFromStudent = String(studentDoc?.parents?.father?.name || "").trim();
      const fatherName = String(i.fatherName || fatherFromStudent || "").trim();
      if (!i.fatherName && fatherFromStudent && i._id) {
        fatherBackfillOps.push({
          updateOne: {
            filter: { _id: i._id },
            update: { $set: { fatherName: fatherFromStudent } },
          },
        });
      }
      return {
        _id: i._id,
        studentId: studentDoc?._id || i.studentId,
        studentName: i.studentName,
        fatherName,
        admissionNumber: i.admissionNumber,
        className: i.className,
        section: i.section,
        session: i.session,
        dueAmount: i.dueAmount,
        paidAmount: i.paidAmount,
        balance: i.balance,
        dueDate: toISODateOnly(i.dueDate),
        remarks: i.remarks,
        invoiceId: i.invoiceId || null,
        createdAt: i.createdAt,
      };
    });
    if (fatherBackfillOps.length) {
      PastFeeRecord.bulkWrite(fatherBackfillOps, { ordered: false }).catch(() => {});
    }

    return ok(res, {
      data: {
        items,
        total,
        page,
        limit,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const getStudentPastFeeSummary = async (req, res, next) => {
  try {
    const schoolId = normalizeSchoolIdForQuery(schoolIdMatchValue(req));
    if (!schoolId) return fail(res, 400, "School context missing");
    const { studentId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(studentId)) {
      return fail(res, 400, "Invalid studentId");
    }
    const studentObjectId = new mongoose.Types.ObjectId(studentId);

    const student = await Student.findOne({ _id: studentObjectId, schoolId }).lean();
    if (!student) return fail(res, 404, "Student not found");

    const recordMatch = {
      schoolId,
      studentId: studentObjectId,
      isDeleted: { $ne: true },
    };

    const [agg] = await PastFeeRecord.aggregate([
      { $match: recordMatch },
      {
        $group: {
          _id: null,
          totalBilled: { $sum: "$dueAmount" },
          totalPaid: { $sum: "$paidAmount" },
          balance: { $sum: "$balance" },
        },
      },
    ]);

    const summaryBase = agg || { totalBilled: 0, totalPaid: 0, balance: 0 };

    const bySessionAgg = await PastFeeRecord.aggregate([
      { $match: recordMatch },
      {
        $group: {
          _id: "$session",
          balance: { $sum: "$balance" },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    return ok(res, {
      data: {
        studentId,
        totalBilled: summaryBase.totalBilled,
        totalPaid: summaryBase.totalPaid,
        balance: summaryBase.balance,
        bySession: bySessionAgg.map((x) => ({
          session: x._id,
          balance: x.balance,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
};

/** Edit a single past-fee record. Updates due/paid/balance, dates, remarks etc. */
export const updatePastFeeRecord = async (req, res, next) => {
  try {
    const schoolId = normalizeSchoolIdForQuery(schoolIdMatchValue(req));
    if (!schoolId) return fail(res, 400, "School context missing");

    const record = await PastFeeRecord.findOne({
      _id: req.params.id,
      schoolId,
      isDeleted: { $ne: true },
    });
    if (!record) return fail(res, 404, "Past fee record not found");

    const before = record.toObject();

    const setNumberIfPresent = (key, transform = (v) => v) => {
      if (req.body?.[key] !== undefined && req.body?.[key] !== "") {
        const num = parseNumber(req.body[key]);
        if (num === null || num < 0) {
          throw new Error(`${key} must be 0 or greater`);
        }
        record[key] = transform(num);
      }
    };

    try {
      setNumberIfPresent("dueAmount");
      setNumberIfPresent("paidAmount");
    } catch (e) {
      return fail(res, 400, e.message);
    }

    if (req.body?.dueDate !== undefined) {
      const d = req.body.dueDate ? parseDateOnly(req.body.dueDate) : null;
      record.dueDate = d || null;
    }
    if (req.body?.remarks !== undefined) {
      record.remarks = String(req.body.remarks || "").trim();
    }
    if (req.body?.session !== undefined && String(req.body.session).trim()) {
      record.session = String(req.body.session).trim();
    }
    if (req.body?.className !== undefined && String(req.body.className).trim()) {
      record.className = String(req.body.className).trim();
    }
    if (req.body?.section !== undefined) {
      record.section = String(req.body.section || "").trim();
    }

    if (record.paidAmount > record.dueAmount) {
      return fail(res, 400, "Paid amount cannot exceed due amount");
    }

    const requestedStatus = req.body?.status
      ? String(req.body.status).trim()
      : null;
    if (requestedStatus) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);

      if (requestedStatus === "Paid") {
        record.paidAmount = record.dueAmount;
        record.balance = 0;
      } else if (requestedStatus === "Due" || requestedStatus === "Unpaid") {
        record.paidAmount = 0;
        record.balance = record.dueAmount;
        if (!record.dueDate || record.dueDate < today) {
          record.dueDate = today;
        }
      } else if (requestedStatus === "Overdue") {
        record.paidAmount = 0;
        record.balance = record.dueAmount;
        if (!record.dueDate || record.dueDate >= today) {
          record.dueDate = yesterday;
        }
      } else if (requestedStatus === "Partial" || requestedStatus === "Partially Paid") {
        if (record.paidAmount <= 0 || record.paidAmount >= record.dueAmount) {
          return fail(
            res,
            400,
            "Partial requires paid amount greater than 0 and less than due amount",
          );
        }
        record.balance = Math.max(0, record.dueAmount - record.paidAmount);
      } else {
        return fail(res, 400, "Invalid status. Use Paid, Due, Partial, or Overdue");
      }
    } else {
      record.balance = Math.max(0, record.dueAmount - record.paidAmount);
    }

    await record.save();
    const after = record.toObject();
    const changes = diffTrackedFields(before, after, TRACKED_PAST_FEE_FIELDS);
    if (changes.length) {
      await writeFeeAudit({
        schoolId,
        sourceType: "PastFeeRecord",
        sourceId: record._id,
        action: "updated",
        before,
        after,
        changes,
        user: req.user,
      });
    }

    return ok(res, {
      message: "Past fee record updated",
      data: after,
    });
  } catch (err) {
    next(err);
  }
};

/** Soft delete a past fee record. */
export const softDeletePastFeeRecord = async (req, res, next) => {
  try {
    const schoolId = normalizeSchoolIdForQuery(schoolIdMatchValue(req));
    if (!schoolId) return fail(res, 400, "School context missing");

    const record = await PastFeeRecord.findOne({
      _id: req.params.id,
      schoolId,
      isDeleted: { $ne: true },
    });
    if (!record) return fail(res, 404, "Past fee record not found");

    const before = record.toObject();
    record.isDeleted = true;
    record.deletedAt = new Date();
    record.deletedBy = req.user?._id;
    await record.save();

    await writeFeeAudit({
      schoolId,
      sourceType: "PastFeeRecord",
      sourceId: record._id,
      action: "deleted",
      before,
      after: before,
      user: req.user,
    });

    return ok(res, { message: "Past fee record deleted" });
  } catch (err) {
    next(err);
  }
};

/** Restore a soft-deleted past fee record. */
export const restorePastFeeRecord = async (req, res, next) => {
  try {
    const schoolId = normalizeSchoolIdForQuery(schoolIdMatchValue(req));
    if (!schoolId) return fail(res, 400, "School context missing");

    const record = await PastFeeRecord.findOne({
      _id: req.params.id,
      schoolId,
      isDeleted: true,
    });
    if (!record) return fail(res, 404, "Deleted past fee record not found");

    record.isDeleted = false;
    record.deletedAt = null;
    record.deletedBy = null;
    await record.save();

    await writeFeeAudit({
      schoolId,
      sourceType: "PastFeeRecord",
      sourceId: record._id,
      action: "restored",
      after: record.toObject(),
      user: req.user,
    });

    return ok(res, { message: "Past fee record restored", data: record.toObject() });
  } catch (err) {
    next(err);
  }
};

const roundMoney = (n) => Math.round(Number(n || 0) * 100) / 100;

const formatInrPlain = (n) =>
  `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const formatDueDateLong = (d) => {
  const normalized = normalizeDueDate(d);
  if (!normalized) return "—";
  return normalized.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const serializePastFee = (record) => {
  const obj = typeof record.toObject === "function" ? record.toObject() : { ...record };
  return {
    ...obj,
    dueDate: toISODateOnly(obj.dueDate),
    invoiceId: obj.invoiceId || null,
  };
};

const resolveWhatsAppRecipient = (student, recipient) => {
  const target = String(recipient || "").toLowerCase() === "student" ? "student" : "parents";
  if (target === "student") {
    const phone = normalizeWhatsAppPhone(student?.phone);
    return {
      recipient: "student",
      phone,
      used: phone ? "student" : null,
      error: phone ? null : "No valid WhatsApp phone on student",
    };
  }
  const father = normalizeWhatsAppPhone(student?.parents?.father?.phone);
  if (father) {
    return { recipient: "parents", phone: father, used: "father", error: null };
  }
  const mother = normalizeWhatsAppPhone(student?.parents?.mother?.phone);
  if (mother) {
    return { recipient: "parents", phone: mother, used: "mother", error: null };
  }
  return {
    recipient: "parents",
    phone: null,
    used: null,
    error: "No valid WhatsApp phone on parents (father or mother)",
  };
};

async function getNextInvoiceNumber(schoolId) {
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  const last = await FeeInvoice.findOne({
    schoolId,
    invoiceNumber: new RegExp(`^${prefix}`),
  })
    .sort({ createdAt: -1 })
    .select("invoiceNumber")
    .lean();
  let seq = 1;
  if (last?.invoiceNumber) {
    const m = last.invoiceNumber.match(new RegExp(`^${prefix}(\\d+)$`));
    if (m) seq = parseInt(m[1], 10) + 1;
  }
  return `${prefix}${String(seq).padStart(3, "0")}`;
}

async function ensureBackDuesFeeType(schoolId) {
  const code = "PASTDUES";
  let feeType = await FeeType.findOne({ schoolId, code });
  if (feeType) return feeType;
  feeType = await FeeType.create({
    schoolId,
    name: "Past Dues",
    code,
    amount: 0,
    period: "One-Time",
    description: "Auto-created for past fee payments recorded from Past Fee Data",
    classIds: [],
    status: "Active",
  });
  return feeType;
}

async function ensurePastFeeInvoice(record, schoolId, user) {
  if (record.invoiceId) {
    const existing = await FeeInvoice.findOne({
      _id: record.invoiceId,
      schoolId,
      isDeleted: { $ne: true },
    });
    if (existing) return existing;
  }

  const linked = await FeeInvoice.findOne({
    schoolId,
    pastFeeRecordId: record._id,
    isDeleted: { $ne: true },
  });
  if (linked) {
    record.invoiceId = linked._id;
    await record.save();
    return linked;
  }

  const feeType = await ensureBackDuesFeeType(schoolId);
  const due = roundMoney(record.dueAmount);
  const paid = roundMoney(record.paidAmount);
  const dueDate = record.dueDate || new Date();
  let status = "Pending";
  if (due > 0 && paid >= due) status = "Paid";
  else if (paid > 0) status = "Partial";

  const invoice = await FeeInvoice.create({
    schoolId,
    invoiceNumber: await getNextInvoiceNumber(schoolId),
    studentId: record.studentId,
    feeTypeId: feeType._id,
    baseAmount: due,
    discountPercent: 0,
    discountAmount: 0,
    amount: due,
    paid,
    status,
    dueDate,
    paidDate: due > 0 && paid >= due ? new Date() : null,
    period: record.session || "",
    remarks: record.remarks || `Past dues — ${record.session || ""}`.trim(),
    isLegacyDue: true,
    pastFeeRecordId: record._id,
  });

  record.invoiceId = invoice._id;
  await record.save();

  await writeFeeAudit({
    schoolId,
    sourceType: "FeeInvoice",
    sourceId: invoice._id,
    action: "created",
    after: invoice.toObject(),
    user,
  });

  return invoice;
}

/** Prepare WhatsApp message for past-fee due balance (student or parents). */
export const preparePastFeeWhatsApp = async (req, res, next) => {
  try {
    const schoolId = normalizeSchoolIdForQuery(schoolIdMatchValue(req));
    if (!schoolId) return fail(res, 400, "School context missing");
    if (!schoolId) return fail(res, 400, "School context missing");

    const record = await PastFeeRecord.findOne({
      _id: req.params.id,
      schoolId,
      isDeleted: { $ne: true },
    });
    if (!record) return fail(res, 404, "Past fee record not found");

    const campusSchoolId = record.schoolId;

    const student = await Student.findOne({ _id: record.studentId, schoolId: campusSchoolId })
      .select("name admissionNumber className section phone parents")
      .lean();
    if (!student) return fail(res, 404, "Student not found");

    const resolved = resolveWhatsAppRecipient(student, req.body?.recipient);
    if (!resolved.phone) {
      return fail(res, 400, resolved.error || "No valid WhatsApp phone found");
    }

    const school = await School.findById(campusSchoolId).select("name").lean();
    const schoolName = school?.name || "School";
    const classSection =
      [record.className || student.className, record.section || student.section]
        .filter(Boolean)
        .join("-") || "—";
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const status =
      Number(record.balance) <= 0
        ? "Paid"
        : Number(record.paidAmount) > 0
          ? "Partial"
          : record.dueDate && new Date(record.dueDate) < todayStart
            ? "Overdue"
            : "Due";

    const greeting =
      resolved.recipient === "student"
        ? `Dear ${student.name || record.studentName || "Student"},`
        : "Dear Parent/Guardian,";

    const closingLine =
      Number(record.balance) <= 0
        ? "This fee record is marked as paid. Please contact the school if you need any clarification."
        : "Kindly clear the outstanding balance at the earliest.";

    const message = [
      `*Past Fee Dues — ${schoolName}*`,
      "",
      greeting,
      "",
      resolved.recipient === "student"
        ? Number(record.balance) <= 0
          ? "Please find your past fee details below."
          : "Please find your pending past fee details below."
        : Number(record.balance) <= 0
          ? `Please find the past fee details for *${student.name || record.studentName || "Student"}*.`
          : `Please find the pending past fee details for *${student.name || record.studentName || "Student"}*.`,
      "",
      `*Admission No:* ${record.admissionNumber || student.admissionNumber || "—"}`,
      `*Class:* ${classSection}`,
      `*Session:* ${record.session || "—"}`,
      `*Due Amount:* ${formatInrPlain(record.dueAmount)}`,
      `*Paid:* ${formatInrPlain(record.paidAmount)}`,
      `*Balance Due:* ${formatInrPlain(record.balance)}`,
      `*Status:* ${status}`,
      `*Due Date:* ${formatDueDateLong(record.dueDate)}`,
      record.remarks ? `*Remarks:* ${record.remarks}` : null,
      "",
      closingLine,
      "",
      "Thank you.",
    ]
      .filter((line) => line !== null)
      .join("\n");

    const waUrl = `https://web.whatsapp.com/send?phone=${resolved.phone}&text=${encodeURIComponent(message)}`;

    return ok(res, {
      message: "WhatsApp share prepared",
      data: {
        phone: resolved.phone,
        message,
        studentName: student.name || record.studentName,
        recipient: resolved.recipient,
        recipientUsed: resolved.used,
        waUrl,
      },
    });
  } catch (err) {
    next(err);
  }
};

/** Record a payment on a past-fee row and create/update the linked fee invoice. */
export const recordPastFeePayment = async (req, res, next) => {
  try {
    const schoolId = normalizeSchoolIdForQuery(schoolIdMatchValue(req));
    if (!schoolId) return fail(res, 400, "School context missing");

    const record = await PastFeeRecord.findOne({
      _id: req.params.id,
      schoolId,
      isDeleted: { $ne: true },
    });
    if (!record) return fail(res, 404, "Past fee record not found");

    const campusSchoolId = record.schoolId;
    const { amount, method, receiptNumber, chequeNumber, bankRef, paymentDate, remarks } =
      req.body || {};
    if (amount == null || !method) {
      return fail(res, 400, "amount and method are required");
    }
    const validMethods = ["Cash", "Cheque", "Bank Transfer", "UPI"];
    if (!validMethods.includes(method)) {
      return fail(res, 400, "method must be one of: " + validMethods.join(", "));
    }
    const payAmount = roundMoney(amount);
    if (payAmount <= 0) return fail(res, 400, "Amount must be greater than 0");

    // No linked invoice yet: the record balance is the only source of truth.
    if (!record.invoiceId) {
      const recordBalance = roundMoney(record.balance);
      if (recordBalance <= 0) return fail(res, 400, "This past fee record is already fully paid");
      if (payAmount > recordBalance) {
        return fail(res, 400, `Amount exceeds balance of ₹${recordBalance}`);
      }
    }

    const invoice = await ensurePastFeeInvoice(record, campusSchoolId, req.user);

    // Linked invoice is the source of truth (payments may have been made on it directly).
    const invoiceBalance = roundMoney((invoice.amount || 0) - (invoice.paid || 0));
    if (invoiceBalance <= 0) {
      await syncPastFeeFromInvoice(invoice, req.user);
      return fail(res, 400, "This past fee record is already fully paid");
    }
    if (payAmount > invoiceBalance) {
      return fail(res, 400, `Amount exceeds balance of ₹${invoiceBalance}`);
    }

    const date = paymentDate ? new Date(paymentDate) : new Date();
    const payment = await Payment.create({
      schoolId: campusSchoolId,
      invoiceId: invoice._id,
      studentId: record.studentId,
      amount: payAmount,
      method,
      receiptNumber: receiptNumber ? String(receiptNumber).trim() : "",
      chequeNumber: chequeNumber ? String(chequeNumber).trim() : "",
      bankRef: bankRef ? String(bankRef).trim() : "",
      paymentDate: date,
      receivedBy: req.user._id,
      remarks: remarks ? String(remarks).trim() : "",
    });

    invoice.paid = roundMoney((Number(invoice.paid) || 0) + payAmount);
    const payable = roundMoney(invoice.amount);
    const paidTotal = roundMoney(invoice.paid);
    if (payable > 0 && paidTotal >= payable) {
      invoice.status = "Paid";
      invoice.paidDate = new Date();
    } else if (payable > 0 && paidTotal > 0) {
      invoice.status = "Partial";
    }
    await invoice.save();

    // Past fee record follows the invoice (paid amount, balance, audit).
    const syncResult = await syncPastFeeFromInvoice(invoice, req.user);
    const syncedRecord = syncResult.record || (await PastFeeRecord.findById(record._id)) || record;

    const invPopulated = await FeeInvoice.findById(invoice._id)
      .populate("studentId", "name admissionNumber className section rollNumber")
      .populate("feeTypeId", "name code");

    return res.status(201).json({
      success: true,
      message: "Payment recorded and fee invoice updated",
      data: {
        record: serializePastFee(syncedRecord),
        invoice: invPopulated,
        payment: await Payment.findById(payment._id).populate("receivedBy", "name"),
      },
    });
  } catch (err) {
    next(err);
  }
};

/** Create (or return) a Fee Invoice linked to a past-fee due — without recording payment. */
export const createInvoiceFromPastFee = async (req, res, next) => {
  try {
    const schoolId = normalizeSchoolIdForQuery(schoolIdMatchValue(req));
    if (!schoolId) return fail(res, 400, "School context missing");

    const record = await PastFeeRecord.findOne({
      _id: req.params.id,
      schoolId,
      isDeleted: { $ne: true },
    });
    if (!record) return fail(res, 404, "Past fee record not found");

    const balance = roundMoney(record.balance);
    if (balance <= 0) {
      return fail(res, 400, "This past fee record has no outstanding balance");
    }

    const campusSchoolId = record.schoolId;
    const invoice = await ensurePastFeeInvoice(record, campusSchoolId, req.user);

    // A stale record (invoice already paid elsewhere) self-corrects instead of being re-billed.
    const synced = await syncPastFeeFromInvoice(invoice, req.user);
    if (synced.record && roundMoney(synced.record.balance) <= 0) {
      return fail(res, 400, "This past fee record has no outstanding balance");
    }

    const body = req.body || {};
    let changed = false;
    if (body.period !== undefined) {
      invoice.period = String(body.period || "").trim();
      changed = true;
    }
    if (body.dueDate) {
      const d = parseDateOnly(body.dueDate);
      if (d) {
        invoice.dueDate = d;
        changed = true;
      }
    }
    if (body.isFamilyInvoice !== undefined) {
      invoice.isFamilyInvoice = Boolean(body.isFamilyInvoice);
      changed = true;
    }
    if (changed) await invoice.save();

    const invPopulated = await FeeInvoice.findById(invoice._id)
      .populate("studentId", "name admissionNumber className section rollNumber")
      .populate("feeTypeId", "name code");

    return res.status(201).json({
      success: true,
      message: "Past dues added as fee invoice",
      data: {
        record: serializePastFee(record),
        invoice: invPopulated,
      },
    });
  } catch (err) {
    next(err);
  }
};

