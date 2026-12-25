import Hostel from "./hostel.model.js";
import HostelBuilding from "./hostelBuilding.model.js";
import HostelFloor from "./hostelFloor.model.js";
import HostelRoom from "./hostelRoom.model.js";
import HostelBed from "./hostelBed.model.js";
import HostelAllocation from "./hostelAllocation.model.js";
import { notifyStudentsByIds } from "../notifications/notification.service.js";
import HostelAllocationHistory from "./hostelAllocationHistory.model.js";
import HostelAttendance from "./hostelAttendance.model.js";
import HostelLeaveRequest from "./hostelLeaveRequest.model.js";
import HostelGatePass from "./hostelGatePass.model.js";
import HostelComplaint from "./hostelComplaint.model.js";
import HostelAsset from "./hostelAsset.model.js";
import HostelMessMenu from "./hostelMessMenu.model.js";
import Student from "../student/student.model.js";
import {
  fail,
  notDeleted,
  ok,
  parseDateOnly,
  requireSchool,
  resolveSchoolId,
  toObjectId,
} from "./hostel.util.js";

const syncStudentHostelLabels = async (studentId, roomName, bedLabel) => {
  if (!studentId) return;
  await Student.updateOne(
    { _id: studentId },
    {
      $set: {
        hostelRoomNo: roomName != null ? String(roomName) : "",
        bedNo: bedLabel != null ? String(bedLabel) : "",
      },
    },
  );
};

const loadPlacement = async (schoolId, { hostelId, buildingId, floorId, roomId, bedId }) => {
  const hostel = await Hostel.findOne({ _id: hostelId, schoolId, ...notDeleted }).lean();
  if (!hostel) return { error: "Hostel not found" };
  const building = await HostelBuilding.findOne({
    _id: buildingId,
    schoolId,
    hostelId,
    ...notDeleted,
  }).lean();
  if (!building) return { error: "Building not found" };
  const floor = await HostelFloor.findOne({
    _id: floorId,
    schoolId,
    buildingId,
    ...notDeleted,
  }).lean();
  if (!floor) return { error: "Floor not found" };
  const room = await HostelRoom.findOne({
    _id: roomId,
    schoolId,
    floorId,
    ...notDeleted,
  }).lean();
  if (!room) return { error: "Room not found" };
  const bed = await HostelBed.findOne({
    _id: bedId,
    schoolId,
    roomId,
    ...notDeleted,
  }).lean();
  if (!bed) return { error: "Bed not found" };
  return { hostel, building, floor, room, bed };
};

const writeHistory = async (payload) => {
  await HostelAllocationHistory.create(payload);
};

/** GET /api/hostel/dashboard */
export const getHostelDashboard = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const todayEnd = new Date(todayStart);
    todayEnd.setUTCDate(todayEnd.getUTCDate() + 1);

    const [
      hostels,
      beds,
      occupiedBeds,
      maintenanceBeds,
      activeAllocations,
      todayAbsent,
      todayOuting,
      pendingLeaves,
      currentlyOut,
      openComplaints,
      assetsNeedingCare,
      messMenusToday,
    ] = await Promise.all([
      Hostel.countDocuments({ schoolId, ...notDeleted, isActive: true }),
      HostelBed.countDocuments({ schoolId, ...notDeleted, isActive: true }),
      HostelBed.countDocuments({
        schoolId,
        ...notDeleted,
        isActive: true,
        status: "occupied",
      }),
      HostelBed.countDocuments({
        schoolId,
        ...notDeleted,
        isActive: true,
        status: "maintenance",
      }),
      HostelAllocation.countDocuments({ schoolId, status: "active" }),
      HostelAttendance.countDocuments({
        schoolId,
        date: { $gte: todayStart, $lt: todayEnd },
        status: "Absent",
      }),
      HostelAttendance.countDocuments({
        schoolId,
        date: { $gte: todayStart, $lt: todayEnd },
        status: "Outing",
      }),
      HostelLeaveRequest.countDocuments({ schoolId, status: "Pending" }),
      HostelGatePass.countDocuments({ schoolId, status: "Out" }),
      HostelComplaint.countDocuments({
        schoolId,
        status: { $in: ["Open", "Assigned"] },
      }),
      HostelAsset.countDocuments({
        schoolId,
        status: "Active",
        condition: { $in: ["Poor", "Damaged"] },
      }),
      HostelMessMenu.countDocuments({
        schoolId,
        date: { $gte: todayStart, $lt: todayEnd },
      }),
    ]);

    const availableBeds = Math.max(0, beds - occupiedBeds - maintenanceBeds);

    return ok(res, {
      data: {
        hostels,
        bedsTotal: beds,
        bedsOccupied: occupiedBeds,
        bedsAvailable: availableBeds,
        bedsMaintenance: maintenanceBeds,
        activeAllocations,
        todayAbsent,
        todayOuting,
        pendingLeaves,
        currentlyOut,
        openComplaints,
        assetsNeedingCare,
        messMenusToday,
      },
    });
  } catch (error) {
    next(error);
  }
};

/* ─── Hostels ─── */

export const listHostels = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId, ...notDeleted };
    if (req.query.type) filter.type = String(req.query.type).toLowerCase();
    if (req.query.isActive === "true") filter.isActive = true;
    if (req.query.isActive === "false") filter.isActive = false;
    const items = await Hostel.find(filter)
      .populate("wardenStaffId", "name designation phone")
      .populate("assistantWardenStaffId", "name designation phone")
      .sort({ name: 1 })
      .lean();
    return ok(res, { data: items });
  } catch (error) {
    next(error);
  }
};

export const createHostel = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const name = String(req.body?.name || "").trim();
    const type = String(req.body?.type || "").trim().toLowerCase();
    if (!name) return fail(res, 400, "Hostel name is required");
    if (!["boys", "girls", "staff"].includes(type)) {
      return fail(res, 400, "Hostel type must be boys, girls, or staff");
    }
    const doc = await Hostel.create({
      schoolId,
      name,
      type,
      wardenStaffId: toObjectId(req.body?.wardenStaffId) || null,
      assistantWardenStaffId: toObjectId(req.body?.assistantWardenStaffId) || null,
      address: String(req.body?.address || "").trim(),
      remarks: String(req.body?.remarks || "").trim(),
      isActive: req.body?.isActive !== false,
      createdBy: req.user?._id,
    });
    return ok(res, { data: doc, message: "Hostel created" });
  } catch (error) {
    if (error?.code === 11000) return fail(res, 409, "Hostel name already exists");
    next(error);
  }
};

export const updateHostel = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid hostel id");
    const doc = await Hostel.findOne({ _id: id, schoolId, ...notDeleted });
    if (!doc) return fail(res, 404, "Hostel not found");

    if (req.body?.name != null) doc.name = String(req.body.name).trim();
    if (req.body?.type != null) {
      const type = String(req.body.type).trim().toLowerCase();
      if (!["boys", "girls", "staff"].includes(type)) {
        return fail(res, 400, "Hostel type must be boys, girls, or staff");
      }
      doc.type = type;
    }
    if (req.body?.wardenStaffId !== undefined) {
      doc.wardenStaffId = toObjectId(req.body.wardenStaffId) || null;
    }
    if (req.body?.assistantWardenStaffId !== undefined) {
      doc.assistantWardenStaffId = toObjectId(req.body.assistantWardenStaffId) || null;
    }
    if (req.body?.address != null) doc.address = String(req.body.address).trim();
    if (req.body?.remarks != null) doc.remarks = String(req.body.remarks).trim();
    if (req.body?.isActive != null) doc.isActive = Boolean(req.body.isActive);
    await doc.save();
    return ok(res, { data: doc, message: "Hostel updated" });
  } catch (error) {
    if (error?.code === 11000) return fail(res, 409, "Hostel name already exists");
    next(error);
  }
};

export const deleteHostel = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid hostel id");
    const active = await HostelAllocation.countDocuments({
      schoolId,
      hostelId: id,
      status: "active",
    });
    if (active > 0) {
      return fail(res, 400, "Cannot delete hostel with active allocations");
    }
    const doc = await Hostel.findOneAndUpdate(
      { _id: id, schoolId, ...notDeleted },
      { $set: { isDeleted: true, isActive: false } },
      { new: true },
    );
    if (!doc) return fail(res, 404, "Hostel not found");
    return ok(res, { message: "Hostel deleted" });
  } catch (error) {
    next(error);
  }
};

/* ─── Buildings ─── */

export const listBuildings = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId, ...notDeleted };
    if (req.query.hostelId) filter.hostelId = toObjectId(req.query.hostelId);
    const items = await HostelBuilding.find(filter).sort({ name: 1 }).lean();
    return ok(res, { data: items });
  } catch (error) {
    next(error);
  }
};

export const createBuilding = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const hostelId = toObjectId(req.body?.hostelId);
    const name = String(req.body?.name || "").trim();
    if (!hostelId) return fail(res, 400, "hostelId is required");
    if (!name) return fail(res, 400, "Building name is required");
    const hostel = await Hostel.findOne({ _id: hostelId, schoolId, ...notDeleted });
    if (!hostel) return fail(res, 404, "Hostel not found");
    const doc = await HostelBuilding.create({
      schoolId,
      hostelId,
      name,
      remarks: String(req.body?.remarks || "").trim(),
      isActive: req.body?.isActive !== false,
      createdBy: req.user?._id,
    });
    return ok(res, { data: doc, message: "Building created" });
  } catch (error) {
    if (error?.code === 11000) return fail(res, 409, "Building name already exists");
    next(error);
  }
};

export const updateBuilding = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid building id");
    const doc = await HostelBuilding.findOne({ _id: id, schoolId, ...notDeleted });
    if (!doc) return fail(res, 404, "Building not found");
    if (req.body?.name != null) doc.name = String(req.body.name).trim();
    if (req.body?.remarks != null) doc.remarks = String(req.body.remarks).trim();
    if (req.body?.isActive != null) doc.isActive = Boolean(req.body.isActive);
    await doc.save();
    return ok(res, { data: doc, message: "Building updated" });
  } catch (error) {
    if (error?.code === 11000) return fail(res, 409, "Building name already exists");
    next(error);
  }
};

export const deleteBuilding = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid building id");
    const floors = await HostelFloor.countDocuments({
      schoolId,
      buildingId: id,
      ...notDeleted,
    });
    if (floors > 0) return fail(res, 400, "Delete floors under this building first");
    const doc = await HostelBuilding.findOneAndUpdate(
      { _id: id, schoolId, ...notDeleted },
      { $set: { isDeleted: true, isActive: false } },
      { new: true },
    );
    if (!doc) return fail(res, 404, "Building not found");
    return ok(res, { message: "Building deleted" });
  } catch (error) {
    next(error);
  }
};

/* ─── Floors ─── */

export const listFloors = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId, ...notDeleted };
    if (req.query.buildingId) filter.buildingId = toObjectId(req.query.buildingId);
    const items = await HostelFloor.find(filter)
      .sort({ floorNumber: 1, name: 1 })
      .lean();
    return ok(res, { data: items });
  } catch (error) {
    next(error);
  }
};

export const createFloor = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const buildingId = toObjectId(req.body?.buildingId);
    const name = String(req.body?.name || "").trim();
    if (!buildingId) return fail(res, 400, "buildingId is required");
    if (!name) return fail(res, 400, "Floor name is required");
    const building = await HostelBuilding.findOne({
      _id: buildingId,
      schoolId,
      ...notDeleted,
    });
    if (!building) return fail(res, 404, "Building not found");
    const doc = await HostelFloor.create({
      schoolId,
      buildingId,
      name,
      floorNumber: Number(req.body?.floorNumber) || 0,
      remarks: String(req.body?.remarks || "").trim(),
      isActive: req.body?.isActive !== false,
      createdBy: req.user?._id,
    });
    return ok(res, { data: doc, message: "Floor created" });
  } catch (error) {
    if (error?.code === 11000) return fail(res, 409, "Floor name already exists");
    next(error);
  }
};

export const updateFloor = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid floor id");
    const doc = await HostelFloor.findOne({ _id: id, schoolId, ...notDeleted });
    if (!doc) return fail(res, 404, "Floor not found");
    if (req.body?.name != null) doc.name = String(req.body.name).trim();
    if (req.body?.floorNumber != null) doc.floorNumber = Number(req.body.floorNumber) || 0;
    if (req.body?.remarks != null) doc.remarks = String(req.body.remarks).trim();
    if (req.body?.isActive != null) doc.isActive = Boolean(req.body.isActive);
    await doc.save();
    return ok(res, { data: doc, message: "Floor updated" });
  } catch (error) {
    if (error?.code === 11000) return fail(res, 409, "Floor name already exists");
    next(error);
  }
};

export const deleteFloor = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid floor id");
    const rooms = await HostelRoom.countDocuments({
      schoolId,
      floorId: id,
      ...notDeleted,
    });
    if (rooms > 0) return fail(res, 400, "Delete rooms under this floor first");
    const doc = await HostelFloor.findOneAndUpdate(
      { _id: id, schoolId, ...notDeleted },
      { $set: { isDeleted: true, isActive: false } },
      { new: true },
    );
    if (!doc) return fail(res, 404, "Floor not found");
    return ok(res, { message: "Floor deleted" });
  } catch (error) {
    next(error);
  }
};

/* ─── Rooms ─── */

export const listRooms = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId, ...notDeleted };
    if (req.query.floorId) filter.floorId = toObjectId(req.query.floorId);
    const items = await HostelRoom.find(filter).sort({ name: 1 }).lean();

    const roomIds = items.map((r) => r._id);
    const beds = await HostelBed.find({
      schoolId,
      roomId: { $in: roomIds },
      ...notDeleted,
      isActive: true,
    })
      .select("roomId status")
      .lean();

    const byRoom = new Map();
    for (const b of beds) {
      const key = String(b.roomId);
      if (!byRoom.has(key)) {
        byRoom.set(key, { total: 0, occupied: 0, available: 0, maintenance: 0 });
      }
      const stats = byRoom.get(key);
      stats.total += 1;
      if (b.status === "occupied") stats.occupied += 1;
      else if (b.status === "maintenance") stats.maintenance += 1;
      else stats.available += 1;
    }

    const data = items.map((r) => ({
      ...r,
      bedStats: byRoom.get(String(r._id)) || {
        total: 0,
        occupied: 0,
        available: 0,
        maintenance: 0,
      },
    }));
    return ok(res, { data });
  } catch (error) {
    next(error);
  }
};

export const createRoom = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const floorId = toObjectId(req.body?.floorId);
    const name = String(req.body?.name || "").trim();
    const capacity = Math.max(1, Number(req.body?.capacity) || 1);
    if (!floorId) return fail(res, 400, "floorId is required");
    if (!name) return fail(res, 400, "Room name is required");
    const floor = await HostelFloor.findOne({ _id: floorId, schoolId, ...notDeleted });
    if (!floor) return fail(res, 404, "Floor not found");
    const doc = await HostelRoom.create({
      schoolId,
      floorId,
      name,
      capacity,
      remarks: String(req.body?.remarks || "").trim(),
      isActive: req.body?.isActive !== false,
      createdBy: req.user?._id,
    });
    return ok(res, { data: doc, message: "Room created" });
  } catch (error) {
    if (error?.code === 11000) return fail(res, 409, "Room name already exists");
    next(error);
  }
};

export const updateRoom = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid room id");
    const doc = await HostelRoom.findOne({ _id: id, schoolId, ...notDeleted });
    if (!doc) return fail(res, 404, "Room not found");
    if (req.body?.name != null) doc.name = String(req.body.name).trim();
    if (req.body?.capacity != null) {
      doc.capacity = Math.max(1, Number(req.body.capacity) || 1);
    }
    if (req.body?.remarks != null) doc.remarks = String(req.body.remarks).trim();
    if (req.body?.isActive != null) doc.isActive = Boolean(req.body.isActive);
    await doc.save();
    return ok(res, { data: doc, message: "Room updated" });
  } catch (error) {
    if (error?.code === 11000) return fail(res, 409, "Room name already exists");
    next(error);
  }
};

export const deleteRoom = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid room id");
    const active = await HostelAllocation.countDocuments({
      schoolId,
      roomId: id,
      status: "active",
    });
    if (active > 0) return fail(res, 400, "Cannot delete room with active allocations");
    await HostelBed.updateMany(
      { schoolId, roomId: id, ...notDeleted },
      { $set: { isDeleted: true, isActive: false } },
    );
    const doc = await HostelRoom.findOneAndUpdate(
      { _id: id, schoolId, ...notDeleted },
      { $set: { isDeleted: true, isActive: false } },
      { new: true },
    );
    if (!doc) return fail(res, 404, "Room not found");
    return ok(res, { message: "Room deleted" });
  } catch (error) {
    next(error);
  }
};

/* ─── Beds ─── */

export const listBeds = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId, ...notDeleted };
    if (req.query.roomId) filter.roomId = toObjectId(req.query.roomId);
    if (req.query.status) filter.status = String(req.query.status).toLowerCase();
    const items = await HostelBed.find(filter).sort({ label: 1 }).lean();
    return ok(res, { data: items });
  } catch (error) {
    next(error);
  }
};

export const createBed = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const roomId = toObjectId(req.body?.roomId);
    const label = String(req.body?.label || "").trim();
    if (!roomId) return fail(res, 400, "roomId is required");
    if (!label) return fail(res, 400, "Bed label is required");
    const room = await HostelRoom.findOne({ _id: roomId, schoolId, ...notDeleted });
    if (!room) return fail(res, 404, "Room not found");
    const existingCount = await HostelBed.countDocuments({
      schoolId,
      roomId,
      ...notDeleted,
    });
    if (existingCount >= room.capacity) {
      return fail(res, 400, "Room is at capacity; increase capacity first");
    }
    const status = ["available", "occupied", "maintenance"].includes(
      String(req.body?.status || "").toLowerCase(),
    )
      ? String(req.body.status).toLowerCase()
      : "available";
    const doc = await HostelBed.create({
      schoolId,
      roomId,
      label,
      status,
      remarks: String(req.body?.remarks || "").trim(),
      isActive: req.body?.isActive !== false,
      createdBy: req.user?._id,
    });
    return ok(res, { data: doc, message: "Bed created" });
  } catch (error) {
    if (error?.code === 11000) return fail(res, 409, "Bed label already exists in this room");
    next(error);
  }
};

export const bulkCreateBeds = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const roomId = toObjectId(req.params.id);
    if (!roomId) return fail(res, 400, "Invalid room id");
    const room = await HostelRoom.findOne({ _id: roomId, schoolId, ...notDeleted });
    if (!room) return fail(res, 404, "Room not found");

    let labels = Array.isArray(req.body?.labels)
      ? req.body.labels.map((l) => String(l).trim()).filter(Boolean)
      : [];
    const count = Math.max(0, Number(req.body?.count) || 0);
    if (!labels.length && count > 0) {
      labels = Array.from({ length: count }, (_, i) => String(i + 1));
    }
    if (!labels.length) return fail(res, 400, "Provide labels[] or count");

    const existing = await HostelBed.find({
      schoolId,
      roomId,
      ...notDeleted,
    })
      .select("label")
      .lean();
    const existingSet = new Set(existing.map((b) => String(b.label).toLowerCase()));
    const remaining = Math.max(0, room.capacity - existing.length);
    if (labels.length > remaining) {
      return fail(
        res,
        400,
        `Only ${remaining} bed(s) can be added (room capacity ${room.capacity})`,
      );
    }

    const toCreate = [];
    for (const label of labels) {
      if (existingSet.has(label.toLowerCase())) continue;
      toCreate.push({
        schoolId,
        roomId,
        label,
        status: "available",
        createdBy: req.user?._id,
      });
      existingSet.add(label.toLowerCase());
    }
    if (!toCreate.length) return fail(res, 400, "No new bed labels to create");
    const created = await HostelBed.insertMany(toCreate);
    return ok(res, { data: created, message: `${created.length} bed(s) created` });
  } catch (error) {
    next(error);
  }
};

export const updateBed = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid bed id");
    const doc = await HostelBed.findOne({ _id: id, schoolId, ...notDeleted });
    if (!doc) return fail(res, 404, "Bed not found");
    if (req.body?.label != null) doc.label = String(req.body.label).trim();
    if (req.body?.status != null) {
      const status = String(req.body.status).toLowerCase();
      if (!["available", "occupied", "maintenance"].includes(status)) {
        return fail(res, 400, "Invalid bed status");
      }
      if (doc.status === "occupied" && status !== "occupied") {
        const active = await HostelAllocation.findOne({
          schoolId,
          bedId: id,
          status: "active",
        });
        if (active) {
          return fail(res, 400, "Vacate allocation before changing occupied bed status");
        }
      }
      doc.status = status;
    }
    if (req.body?.remarks != null) doc.remarks = String(req.body.remarks).trim();
    if (req.body?.isActive != null) doc.isActive = Boolean(req.body.isActive);
    await doc.save();
    return ok(res, { data: doc, message: "Bed updated" });
  } catch (error) {
    if (error?.code === 11000) return fail(res, 409, "Bed label already exists in this room");
    next(error);
  }
};

export const deleteBed = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid bed id");
    const active = await HostelAllocation.countDocuments({
      schoolId,
      bedId: id,
      status: "active",
    });
    if (active > 0) return fail(res, 400, "Cannot delete bed with active allocation");
    const doc = await HostelBed.findOneAndUpdate(
      { _id: id, schoolId, ...notDeleted },
      { $set: { isDeleted: true, isActive: false } },
      { new: true },
    );
    if (!doc) return fail(res, 404, "Bed not found");
    return ok(res, { message: "Bed deleted" });
  } catch (error) {
    next(error);
  }
};

/* ─── Allocations ─── */

export const listAllocations = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId };
    if (req.query.status) filter.status = String(req.query.status).toLowerCase();
    else filter.status = "active";
    if (req.query.hostelId) filter.hostelId = toObjectId(req.query.hostelId);
    if (req.query.roomId) filter.roomId = toObjectId(req.query.roomId);
    if (req.query.studentId) filter.studentId = toObjectId(req.query.studentId);
    const items = await HostelAllocation.find(filter)
      .sort({ updatedAt: -1 })
      .lean();
    return ok(res, { data: items });
  } catch (error) {
    next(error);
  }
};

export const createAllocation = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const studentId = toObjectId(req.body?.studentId);
    const hostelId = toObjectId(req.body?.hostelId);
    const buildingId = toObjectId(req.body?.buildingId);
    const floorId = toObjectId(req.body?.floorId);
    const roomId = toObjectId(req.body?.roomId);
    const bedId = toObjectId(req.body?.bedId);
    if (!studentId || !hostelId || !buildingId || !floorId || !roomId || !bedId) {
      return fail(res, 400, "studentId, hostelId, buildingId, floorId, roomId, bedId are required");
    }

    const existing = await HostelAllocation.findOne({
      schoolId,
      studentId,
      status: "active",
    });
    if (existing) {
      return fail(res, 409, "Student already has an active hostel allocation; transfer instead");
    }

    const placement = await loadPlacement(schoolId, {
      hostelId,
      buildingId,
      floorId,
      roomId,
      bedId,
    });
    if (placement.error) return fail(res, 404, placement.error);
    const { hostel, building, floor, room, bed } = placement;
    if (bed.status !== "available") {
      return fail(res, 400, `Bed is ${bed.status}; choose an available bed`);
    }

    const student = await Student.findOne({ _id: studentId, schoolId }).lean();
    if (!student) return fail(res, 404, "Student not found");

    const fromDate = parseDateOnly(req.body?.fromDate) || new Date();
    const doc = await HostelAllocation.create({
      schoolId,
      studentId,
      studentName: student.name || "",
      admissionNumber: student.admissionNumber || "",
      className: student.className || "",
      section: student.section || "",
      hostelId,
      buildingId,
      floorId,
      roomId,
      bedId,
      hostelName: hostel.name,
      buildingName: building.name,
      floorName: floor.name,
      roomName: room.name,
      bedLabel: bed.label,
      fromDate,
      status: "active",
      remarks: String(req.body?.remarks || "").trim(),
      createdBy: req.user?._id,
    });

    await HostelBed.updateOne(
      { _id: bedId, schoolId },
      { $set: { status: "occupied" } },
    );
    await syncStudentHostelLabels(studentId, room.name, bed.label);
    await writeHistory({
      schoolId,
      studentId,
      allocationId: doc._id,
      action: "allocate",
      studentName: student.name || "",
      admissionNumber: student.admissionNumber || "",
      toHostelId: hostelId,
      toRoomId: roomId,
      toBedId: bedId,
      toHostelName: hostel.name,
      toRoomName: room.name,
      toBedLabel: bed.label,
      remarks: String(req.body?.remarks || "").trim(),
      createdBy: req.user?._id,
    });

    notifyStudentsByIds({
      schoolId,
      studentIds: [studentId],
      type: "hostel",
      title: "Hostel Room Allocated",
      body: `Assigned to ${hostel.name}, Room ${room.name}, Bed ${bed.label}.`,
      route: "/hostel",
      meta: { allocationId: String(doc._id), hostelId: String(hostelId) },
      createdBy: req.user?._id,
    });

    return ok(res, { data: doc, message: "Student allocated" });
  } catch (error) {
    if (error?.code === 11000) {
      return fail(res, 409, "Bed or student already has an active allocation");
    }
    next(error);
  }
};

export const transferAllocation = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid allocation id");

    const current = await HostelAllocation.findOne({
      _id: id,
      schoolId,
      status: "active",
    });
    if (!current) return fail(res, 404, "Active allocation not found");

    const hostelId = toObjectId(req.body?.hostelId) || current.hostelId;
    const buildingId = toObjectId(req.body?.buildingId) || current.buildingId;
    const floorId = toObjectId(req.body?.floorId) || current.floorId;
    const roomId = toObjectId(req.body?.roomId) || current.roomId;
    const bedId = toObjectId(req.body?.bedId);
    if (!bedId) return fail(res, 400, "bedId is required for transfer");
    if (String(bedId) === String(current.bedId)) {
      return fail(res, 400, "Select a different bed to transfer");
    }

    const placement = await loadPlacement(schoolId, {
      hostelId,
      buildingId,
      floorId,
      roomId,
      bedId,
    });
    if (placement.error) return fail(res, 404, placement.error);
    const { hostel, building, floor, room, bed } = placement;
    if (bed.status !== "available") {
      return fail(res, 400, `Target bed is ${bed.status}`);
    }

    const prevBedId = current.bedId;
    const fromSnap = {
      fromHostelId: current.hostelId,
      fromRoomId: current.roomId,
      fromBedId: current.bedId,
      fromHostelName: current.hostelName,
      fromRoomName: current.roomName,
      fromBedLabel: current.bedLabel,
    };

    current.hostelId = hostelId;
    current.buildingId = buildingId;
    current.floorId = floorId;
    current.roomId = roomId;
    current.bedId = bedId;
    current.hostelName = hostel.name;
    current.buildingName = building.name;
    current.floorName = floor.name;
    current.roomName = room.name;
    current.bedLabel = bed.label;
    current.fromDate = parseDateOnly(req.body?.fromDate) || new Date();
    if (req.body?.remarks != null) current.remarks = String(req.body.remarks).trim();
    await current.save();

    await HostelBed.updateOne(
      { _id: prevBedId, schoolId },
      { $set: { status: "available" } },
    );
    await HostelBed.updateOne(
      { _id: bedId, schoolId },
      { $set: { status: "occupied" } },
    );
    await syncStudentHostelLabels(current.studentId, room.name, bed.label);
    await writeHistory({
      schoolId,
      studentId: current.studentId,
      allocationId: current._id,
      action: "transfer",
      studentName: current.studentName,
      admissionNumber: current.admissionNumber,
      ...fromSnap,
      toHostelId: hostelId,
      toRoomId: roomId,
      toBedId: bedId,
      toHostelName: hostel.name,
      toRoomName: room.name,
      toBedLabel: bed.label,
      remarks: String(req.body?.remarks || "").trim(),
      createdBy: req.user?._id,
    });

    return ok(res, { data: current, message: "Allocation transferred" });
  } catch (error) {
    if (error?.code === 11000) return fail(res, 409, "Target bed already allocated");
    next(error);
  }
};

export const vacateAllocation = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid allocation id");

    const current = await HostelAllocation.findOne({
      _id: id,
      schoolId,
      status: "active",
    });
    if (!current) return fail(res, 404, "Active allocation not found");

    current.status = "vacated";
    current.toDate = parseDateOnly(req.body?.toDate) || new Date();
    if (req.body?.remarks != null) current.remarks = String(req.body.remarks).trim();
    await current.save();

    await HostelBed.updateOne(
      { _id: current.bedId, schoolId },
      { $set: { status: "available" } },
    );
    await syncStudentHostelLabels(current.studentId, "", "");
    await writeHistory({
      schoolId,
      studentId: current.studentId,
      allocationId: current._id,
      action: "vacate",
      studentName: current.studentName,
      admissionNumber: current.admissionNumber,
      fromHostelId: current.hostelId,
      fromRoomId: current.roomId,
      fromBedId: current.bedId,
      fromHostelName: current.hostelName,
      fromRoomName: current.roomName,
      fromBedLabel: current.bedLabel,
      remarks: String(req.body?.remarks || "").trim(),
      createdBy: req.user?._id,
    });

    return ok(res, { data: current, message: "Allocation vacated" });
  } catch (error) {
    next(error);
  }
};

export const listAllocationHistory = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId };
    if (req.query.studentId) filter.studentId = toObjectId(req.query.studentId);
    if (req.query.hostelId) {
      filter.$or = [
        { toHostelId: toObjectId(req.query.hostelId) },
        { fromHostelId: toObjectId(req.query.hostelId) },
      ];
    }
    if (req.query.roomId) {
      filter.$or = [
        { toRoomId: toObjectId(req.query.roomId) },
        { fromRoomId: toObjectId(req.query.roomId) },
      ];
    }
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
    const items = await HostelAllocationHistory.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    return ok(res, { data: items });
  } catch (error) {
    next(error);
  }
};
