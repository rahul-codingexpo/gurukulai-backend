import Hostel from "./hostel.model.js";
import HostelComplaint from "./hostelComplaint.model.js";
import HostelAsset from "./hostelAsset.model.js";
import HostelAssetMaintenance from "./hostelAssetMaintenance.model.js";
import {
  fail,
  notDeleted,
  ok,
  parseDateOnly,
  requireSchool,
  resolveSchoolId,
  toObjectId,
} from "./hostel.util.js";

const CATEGORIES = ["room", "food", "electrical", "cleaning", "other"];
const ASSET_TYPES = ["Bed", "Mattress", "Fan", "Table", "Chair", "Other"];
const CONDITIONS = ["Good", "Fair", "Poor", "Damaged"];

const populateComplaint = (q) =>
  q
    .populate("hostelId", "name")
    .populate("studentId", "name admissionNumber")
    .populate("assignedTo", "name designation phone")
    .populate("createdBy", "name")
    .populate("verifiedBy", "name");

const populateAsset = (q) =>
  q
    .populate("hostelId", "name")
    .populate("buildingId", "name")
    .populate("floorId", "name")
    .populate("roomId", "name");

/* ─── Complaints ─── */

export const listComplaints = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId };
    if (req.query.hostelId) filter.hostelId = toObjectId(req.query.hostelId);
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.category) filter.category = String(req.query.category);

    const items = await populateComplaint(
      HostelComplaint.find(filter).sort({ createdAt: -1 }).limit(200),
    ).lean();
    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

export const createComplaint = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const hostelId = toObjectId(req.body?.hostelId);
    const category = String(req.body?.category || "").trim();
    const title = String(req.body?.title || "").trim();
    if (!hostelId) return fail(res, 400, "hostelId is required");
    if (!CATEGORIES.includes(category)) {
      return fail(res, 400, `category must be one of: ${CATEGORIES.join(", ")}`);
    }
    if (!title) return fail(res, 400, "title is required");

    const hostel = await Hostel.findOne({ _id: hostelId, schoolId, ...notDeleted }).lean();
    if (!hostel) return fail(res, 404, "Hostel not found");

    const doc = await HostelComplaint.create({
      schoolId,
      hostelId,
      buildingId: toObjectId(req.body?.buildingId) || null,
      roomId: toObjectId(req.body?.roomId) || null,
      studentId: toObjectId(req.body?.studentId) || null,
      category,
      title,
      description: String(req.body?.description || "").trim(),
      priority: ["low", "medium", "high"].includes(req.body?.priority)
        ? req.body.priority
        : "medium",
      status: "Open",
      createdBy: req.user?._id || null,
    });

    const populated = await populateComplaint(HostelComplaint.findById(doc._id)).lean();
    return ok(res, { data: populated, message: "Complaint created" });
  } catch (err) {
    next(err);
  }
};

export const assignComplaint = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    const assignedTo = toObjectId(req.body?.assignedTo);
    if (!id) return fail(res, 400, "Invalid complaint id");
    if (!assignedTo) return fail(res, 400, "assignedTo (staff) is required");

    const doc = await HostelComplaint.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Complaint not found");
    if (!["Open", "Assigned"].includes(doc.status)) {
      return fail(res, 400, `Cannot assign a complaint in status ${doc.status}`);
    }

    doc.assignedTo = assignedTo;
    doc.assignedAt = new Date();
    doc.status = "Assigned";
    await doc.save();

    const populated = await populateComplaint(HostelComplaint.findById(doc._id)).lean();
    return ok(res, { data: populated, message: "Complaint assigned" });
  } catch (err) {
    next(err);
  }
};

export const resolveComplaint = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid complaint id");

    const doc = await HostelComplaint.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Complaint not found");
    if (!["Assigned", "Open"].includes(doc.status)) {
      return fail(res, 400, `Cannot resolve a complaint in status ${doc.status}`);
    }

    doc.status = "Resolved";
    doc.resolvedAt = new Date();
    doc.resolutionNote = String(req.body?.resolutionNote || "").trim();
    await doc.save();

    const populated = await populateComplaint(HostelComplaint.findById(doc._id)).lean();
    return ok(res, { data: populated, message: "Complaint resolved" });
  } catch (err) {
    next(err);
  }
};

export const verifyComplaint = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid complaint id");

    const doc = await HostelComplaint.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Complaint not found");
    if (doc.status !== "Resolved") {
      return fail(res, 400, "Only Resolved complaints can be verified");
    }

    doc.status = "Verified";
    doc.verifiedAt = new Date();
    doc.verifiedBy = req.user?._id || null;
    await doc.save();

    const populated = await populateComplaint(HostelComplaint.findById(doc._id)).lean();
    return ok(res, { data: populated, message: "Complaint verified" });
  } catch (err) {
    next(err);
  }
};

export const rejectComplaint = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid complaint id");

    const doc = await HostelComplaint.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Complaint not found");
    if (["Verified", "Rejected"].includes(doc.status)) {
      return fail(res, 400, `Cannot reject a complaint in status ${doc.status}`);
    }

    doc.status = "Rejected";
    doc.resolutionNote = String(req.body?.resolutionNote || doc.resolutionNote || "").trim();
    await doc.save();

    const populated = await populateComplaint(HostelComplaint.findById(doc._id)).lean();
    return ok(res, { data: populated, message: "Complaint rejected" });
  } catch (err) {
    next(err);
  }
};

/* ─── Assets ─── */

export const listAssets = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId };
    if (req.query.hostelId) filter.hostelId = toObjectId(req.query.hostelId);
    if (req.query.roomId) filter.roomId = toObjectId(req.query.roomId);
    if (req.query.condition) filter.condition = String(req.query.condition);
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.assetType) filter.assetType = String(req.query.assetType);

    const items = await populateAsset(
      HostelAsset.find(filter).sort({ updatedAt: -1 }).limit(300),
    ).lean();
    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

export const createAsset = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const hostelId = toObjectId(req.body?.hostelId);
    const assetType = String(req.body?.assetType || "").trim();
    const tagCode = String(req.body?.tagCode || "").trim();
    if (!hostelId) return fail(res, 400, "hostelId is required");
    if (!ASSET_TYPES.includes(assetType)) {
      return fail(res, 400, `assetType must be one of: ${ASSET_TYPES.join(", ")}`);
    }
    if (!tagCode) return fail(res, 400, "tagCode is required");

    const hostel = await Hostel.findOne({ _id: hostelId, schoolId, ...notDeleted }).lean();
    if (!hostel) return fail(res, 404, "Hostel not found");

    const doc = await HostelAsset.create({
      schoolId,
      hostelId,
      buildingId: toObjectId(req.body?.buildingId) || null,
      floorId: toObjectId(req.body?.floorId) || null,
      roomId: toObjectId(req.body?.roomId) || null,
      assetType,
      customType: String(req.body?.customType || "").trim(),
      tagCode,
      condition: CONDITIONS.includes(req.body?.condition)
        ? req.body.condition
        : "Good",
      status: req.body?.status === "Retired" ? "Retired" : "Active",
      notes: String(req.body?.notes || "").trim(),
      createdBy: req.user?._id || null,
    });

    const populated = await populateAsset(HostelAsset.findById(doc._id)).lean();
    return ok(res, { data: populated, message: "Asset created" });
  } catch (err) {
    if (err?.code === 11000) {
      return fail(res, 409, "Asset tagCode already exists for this school");
    }
    next(err);
  }
};

export const updateAsset = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid asset id");

    const doc = await HostelAsset.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Asset not found");

    if (req.body?.hostelId !== undefined) {
      doc.hostelId = toObjectId(req.body.hostelId) || doc.hostelId;
    }
    if (req.body?.buildingId !== undefined) {
      doc.buildingId = toObjectId(req.body.buildingId);
    }
    if (req.body?.floorId !== undefined) {
      doc.floorId = toObjectId(req.body.floorId);
    }
    if (req.body?.roomId !== undefined) {
      doc.roomId = toObjectId(req.body.roomId);
    }
    if (ASSET_TYPES.includes(req.body?.assetType)) doc.assetType = req.body.assetType;
    if (req.body?.customType !== undefined) {
      doc.customType = String(req.body.customType || "").trim();
    }
    if (req.body?.tagCode !== undefined) {
      doc.tagCode = String(req.body.tagCode || "").trim() || doc.tagCode;
    }
    if (CONDITIONS.includes(req.body?.condition)) doc.condition = req.body.condition;
    if (["Active", "Retired"].includes(req.body?.status)) doc.status = req.body.status;
    if (req.body?.notes !== undefined) doc.notes = String(req.body.notes || "").trim();

    await doc.save();
    const populated = await populateAsset(HostelAsset.findById(doc._id)).lean();
    return ok(res, { data: populated, message: "Asset updated" });
  } catch (err) {
    if (err?.code === 11000) {
      return fail(res, 409, "Asset tagCode already exists for this school");
    }
    next(err);
  }
};

export const deleteAsset = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid asset id");

    const doc = await HostelAsset.findOneAndDelete({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Asset not found");
    await HostelAssetMaintenance.deleteMany({ assetId: id, schoolId });
    return ok(res, { data: { id }, message: "Asset deleted" });
  } catch (err) {
    next(err);
  }
};

export const listAssetMaintenance = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const assetId = toObjectId(req.query.assetId || req.params.assetId);
    if (!assetId) return fail(res, 400, "assetId is required");

    const asset = await HostelAsset.findOne({ _id: assetId, schoolId }).lean();
    if (!asset) return fail(res, 404, "Asset not found");

    const items = await HostelAssetMaintenance.find({ schoolId, assetId })
      .sort({ date: -1 })
      .limit(100)
      .lean();
    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

export const createAssetMaintenance = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const assetId = toObjectId(req.body?.assetId || req.params.assetId);
    if (!assetId) return fail(res, 400, "assetId is required");

    const asset = await HostelAsset.findOne({ _id: assetId, schoolId });
    if (!asset) return fail(res, 404, "Asset not found");

    const date = parseDateOnly(req.body?.date) || new Date();
    const doc = await HostelAssetMaintenance.create({
      schoolId,
      assetId,
      date,
      type: ["repair", "service", "replace", "inspection"].includes(req.body?.type)
        ? req.body.type
        : "repair",
      notes: String(req.body?.notes || "").trim(),
      cost: Math.max(0, Number(req.body?.cost) || 0),
      doneBy: String(req.body?.doneBy || "").trim(),
      createdBy: req.user?._id || null,
    });

    if (CONDITIONS.includes(req.body?.newCondition)) {
      asset.condition = req.body.newCondition;
      await asset.save();
    }

    return ok(res, { data: doc, message: "Maintenance record added" });
  } catch (err) {
    next(err);
  }
};
