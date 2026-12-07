/**
 * Seed a demo hostel hierarchy + allocations + mess for Gurukul School Dev Test.
 *
 * Usage (from gurukulai-backend root):
 *   node scripts/seedStockDemo.js   # run first so DEMO-RICE exists for mess link
 *   node scripts/seedHostelDemo.js
 *
 * Idempotent: removes prior seed-demo hostel data for that school, then recreates.
 */
import mongoose from "mongoose";
import dotenv from "dotenv";

import School from "../src/modules/school/school.model.js";
import Student from "../src/modules/student/student.model.js";
import Hostel from "../src/modules/hostel/hostel.model.js";
import HostelBuilding from "../src/modules/hostel/hostelBuilding.model.js";
import HostelFloor from "../src/modules/hostel/hostelFloor.model.js";
import HostelRoom from "../src/modules/hostel/hostelRoom.model.js";
import HostelBed from "../src/modules/hostel/hostelBed.model.js";
import HostelAllocation from "../src/modules/hostel/hostelAllocation.model.js";
import HostelAllocationHistory from "../src/modules/hostel/hostelAllocationHistory.model.js";
import HostelMessMenu from "../src/modules/hostel/hostelMessMenu.model.js";
import HostelMessRequirement from "../src/modules/hostel/hostelMessRequirement.model.js";
import StockItem from "../src/modules/inventory/stockItem.model.js";

dotenv.config();

const DEMO_HOSTEL_NAME = "Demo Boys Hostel";
const SEED_TAG = "seed-demo";

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error("MONGO_URI is not set in .env");
  process.exit(1);
}

await mongoose.connect(uri);
console.log("Connected:", mongoose.connection.name);

const school = await School.findOne({
  name: { $regex: /Gurukul School Dev/i },
}).lean();

if (!school) {
  console.error('No school matching /Gurukul School Dev/i found.');
  await mongoose.disconnect();
  process.exit(1);
}

const schoolId = school._id;
console.log(`School: ${school.name} (${schoolId})`);

/** Remove previous demo hostel tree for this school (idempotent re-run). */
const existingDemo = await Hostel.find({
  schoolId,
  name: DEMO_HOSTEL_NAME,
}).lean();

if (existingDemo.length) {
  const hostelIds = existingDemo.map((h) => h._id);
  const buildings = await HostelBuilding.find({
    schoolId,
    hostelId: { $in: hostelIds },
  })
    .select("_id")
    .lean();
  const buildingIds = buildings.map((b) => b._id);
  const floors = await HostelFloor.find({
    schoolId,
    buildingId: { $in: buildingIds },
  })
    .select("_id")
    .lean();
  const floorIds = floors.map((f) => f._id);
  const rooms = await HostelRoom.find({
    schoolId,
    floorId: { $in: floorIds },
  })
    .select("_id")
    .lean();
  const roomIds = rooms.map((r) => r._id);
  const beds = await HostelBed.find({
    schoolId,
    roomId: { $in: roomIds },
  })
    .select("_id")
    .lean();
  const bedIds = beds.map((b) => b._id);

  const allocs = await HostelAllocation.find({
    schoolId,
    hostelId: { $in: hostelIds },
  }).lean();

  for (const a of allocs) {
    await Student.updateOne(
      { _id: a.studentId },
      { $set: { hostelRoomNo: "", bedNo: "" } },
    );
  }

  await HostelAllocationHistory.deleteMany({
    schoolId,
    $or: [
      { toHostelId: { $in: hostelIds } },
      { fromHostelId: { $in: hostelIds } },
      { remarks: SEED_TAG },
    ],
  });
  await HostelAllocation.deleteMany({ schoolId, hostelId: { $in: hostelIds } });
  await HostelMessMenu.deleteMany({ schoolId, hostelId: { $in: hostelIds } });
  await HostelMessRequirement.deleteMany({
    schoolId,
    $or: [{ hostelId: { $in: hostelIds } }, { notes: SEED_TAG }],
  });
  if (bedIds.length) await HostelBed.deleteMany({ _id: { $in: bedIds } });
  if (roomIds.length) await HostelRoom.deleteMany({ _id: { $in: roomIds } });
  if (floorIds.length) await HostelFloor.deleteMany({ _id: { $in: floorIds } });
  if (buildingIds.length) {
    await HostelBuilding.deleteMany({ _id: { $in: buildingIds } });
  }
  await Hostel.deleteMany({ _id: { $in: hostelIds } });
  console.log("Cleared previous Demo Boys Hostel data.");
}

const students = await Student.find({ schoolId })
  .select("_id name admissionNumber className section")
  .sort({ name: 1 })
  .limit(5)
  .lean();

if (!students.length) {
  console.warn(
    "No students found for this school — hierarchy will be created without allocations.",
  );
}

const hostel = await Hostel.create({
  schoolId,
  name: DEMO_HOSTEL_NAME,
  type: "boys",
  address: "Demo campus hostel block",
  remarks: SEED_TAG,
  isActive: true,
});

const building = await HostelBuilding.create({
  schoolId,
  hostelId: hostel._id,
  name: "Block A",
  remarks: SEED_TAG,
  isActive: true,
});

const ground = await HostelFloor.create({
  schoolId,
  buildingId: building._id,
  name: "Ground Floor",
  floorNumber: 0,
  remarks: SEED_TAG,
  isActive: true,
});

const first = await HostelFloor.create({
  schoolId,
  buildingId: building._id,
  name: "First Floor",
  floorNumber: 1,
  remarks: SEED_TAG,
  isActive: true,
});

const roomDefs = [
  { floor: ground, name: "G-101", capacity: 2 },
  { floor: ground, name: "G-102", capacity: 2 },
  { floor: first, name: "F-201", capacity: 3 },
];

const createdRooms = [];
const createdBeds = [];

for (const def of roomDefs) {
  const room = await HostelRoom.create({
    schoolId,
    floorId: def.floor._id,
    name: def.name,
    capacity: def.capacity,
    remarks: SEED_TAG,
    isActive: true,
  });
  createdRooms.push(room);
  for (let i = 1; i <= def.capacity; i += 1) {
    const bed = await HostelBed.create({
      schoolId,
      roomId: room._id,
      label: String(i),
      status: "available",
      remarks: SEED_TAG,
      isActive: true,
    });
    createdBeds.push({ bed, room, floor: def.floor });
  }
}

const allocateCount = Math.min(3, students.length, createdBeds.length);
let allocated = 0;

for (let i = 0; i < allocateCount; i += 1) {
  const student = students[i];
  const slot = createdBeds[i];
  const { bed, room, floor } = slot;

  const alloc = await HostelAllocation.create({
    schoolId,
    studentId: student._id,
    studentName: student.name || "",
    admissionNumber: student.admissionNumber || "",
    className: student.className || "",
    section: student.section || "",
    hostelId: hostel._id,
    buildingId: building._id,
    floorId: floor._id,
    roomId: room._id,
    bedId: bed._id,
    hostelName: hostel.name,
    buildingName: building.name,
    floorName: floor.name,
    roomName: room.name,
    bedLabel: bed.label,
    fromDate: new Date(),
    status: "active",
    remarks: SEED_TAG,
  });

  await HostelBed.updateOne({ _id: bed._id }, { $set: { status: "occupied" } });
  await Student.updateOne(
    { _id: student._id },
    { $set: { hostelRoomNo: room.name, bedNo: bed.label } },
  );
  await HostelAllocationHistory.create({
    schoolId,
    studentId: student._id,
    allocationId: alloc._id,
    action: "allocate",
    studentName: student.name || "",
    admissionNumber: student.admissionNumber || "",
    toHostelId: hostel._id,
    toRoomId: room._id,
    toBedId: bed._id,
    toHostelName: hostel.name,
    toRoomName: room.name,
    toBedLabel: bed.label,
    remarks: SEED_TAG,
  });
  allocated += 1;
  console.log(
    `  Allocated ${student.name} → ${room.name}-${bed.label}`,
  );
}

const bedsTotal = createdBeds.length;
const bedsOccupied = allocated;
const bedsAvailable = bedsTotal - bedsOccupied;

/* ─── Mess menu (today UTC) + stock-linked requirement ─── */
const mealDate = new Date();
mealDate.setUTCHours(0, 0, 0, 0);

await HostelMessMenu.create({
  schoolId,
  hostelId: hostel._id,
  date: mealDate,
  breakfast: {
    items: [
      { name: "Poha", notes: SEED_TAG },
      { name: "Tea", notes: SEED_TAG },
    ],
  },
  lunch: {
    items: [
      { name: "Rice", notes: SEED_TAG },
      { name: "Dal", notes: SEED_TAG },
      { name: "Sabzi", notes: SEED_TAG },
    ],
  },
  snacks: { items: [{ name: "Banana", notes: SEED_TAG }] },
  dinner: {
    items: [
      { name: "Roti", notes: SEED_TAG },
      { name: "Paneer", notes: SEED_TAG },
    ],
  },
});
console.log("Mess menu seeded for today.");

const riceItem = await StockItem.findOne({
  schoolId,
  sku: "DEMO-RICE",
}).lean();

const reqQty = Math.max(allocated, 1) * 2;
await HostelMessRequirement.create({
  schoolId,
  hostelId: hostel._id,
  mealDate,
  mealType: "lunch",
  itemName: riceItem?.name || "Rice 25kg",
  quantity: reqQty,
  unit: riceItem?.baseUnit || "kg",
  status: "draft",
  stockItemId: riceItem?._id || null,
  notes: SEED_TAG,
});

if (riceItem) {
  console.log(
    `Mess requirement linked to stock item ${riceItem.sku} (qty ${reqQty} ${riceItem.baseUnit}).`,
  );
} else {
  console.warn(
    "DEMO-RICE not found — requirement created without stockItemId. Run seedStockDemo.js first, then re-run this script.",
  );
}

console.log("\n--- Seed summary ---");
console.log(`School: ${school.name} (${schoolId})`);
console.log(`Hostel: ${hostel.name}`);
console.log(`Building: ${building.name}`);
console.log(`Floors: 2 | Rooms: ${createdRooms.length} | Beds: ${bedsTotal}`);
console.log(
  `Occupied: ${bedsOccupied} | Available: ${bedsAvailable} | Allocations: ${allocated}`,
);
console.log(
  `Mess: menu today + 1 requirement${riceItem ? " (stock-linked)" : " (no stock link)"}`,
);
console.log("Done. Refresh Hostel Dashboard in the UI.");

await mongoose.disconnect();
process.exit(0);
