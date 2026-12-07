import express from "express";
import { protect } from "../../middleware/auth.middleware.js";
import { authorize } from "../../middleware/role.middleware.js";
import { injectSchool } from "../../middleware/injectSchool.middleware.js";
import {
  getHostelDashboard,
  listHostels,
  createHostel,
  updateHostel,
  deleteHostel,
  listBuildings,
  createBuilding,
  updateBuilding,
  deleteBuilding,
  listFloors,
  createFloor,
  updateFloor,
  deleteFloor,
  listRooms,
  createRoom,
  updateRoom,
  deleteRoom,
  listBeds,
  createBed,
  bulkCreateBeds,
  updateBed,
  deleteBed,
  listAllocations,
  createAllocation,
  transferAllocation,
  vacateAllocation,
  listAllocationHistory,
} from "./hostel.controller.js";
import {
  getHostelAttendanceRoster,
  bulkMarkHostelAttendance,
  updateHostelAttendance,
} from "./hostelAttendance.controller.js";
import {
  listLeaveRequests,
  createLeaveRequest,
  updateLeaveRequestStatus,
  listGatePasses,
  createGatePass,
  checkoutGatePass,
  returnGatePass,
  verifyGatePassByToken,
  scanGatePass,
  listHostelNotifications,
  getMobileWardenHostels,
} from "./hostelLeaveGate.controller.js";
import {
  getMessMenu,
  upsertMessMenu,
  listMealPlans,
  createMealPlan,
  updateMealPlan,
  getMealConsumptionRoster,
  bulkMarkMealConsumption,
  listMessRequirements,
  createMessRequirement,
  updateMessRequirement,
  generateMessRequirements,
} from "./hostelMess.controller.js";
import {
  listComplaints,
  createComplaint,
  assignComplaint,
  resolveComplaint,
  verifyComplaint,
  rejectComplaint,
  listAssets,
  createAsset,
  updateAsset,
  deleteAsset,
  listAssetMaintenance,
  createAssetMaintenance,
} from "./hostelComplaintAsset.controller.js";
import { HOSTEL_MOBILE_ROLES, HOSTEL_ROLES } from "./hostel.util.js";

const router = express.Router();

const hostelAuth = [protect, authorize(...HOSTEL_ROLES), injectSchool];
const hostelMobileAuth = [protect, authorize(...HOSTEL_MOBILE_ROLES), injectSchool];

router.get("/dashboard", ...hostelAuth, getHostelDashboard);

router.get("/hostels", ...hostelAuth, listHostels);
router.post("/hostels", ...hostelAuth, createHostel);
router.put("/hostels/:id", ...hostelAuth, updateHostel);
router.delete("/hostels/:id", ...hostelAuth, deleteHostel);

router.get("/buildings", ...hostelAuth, listBuildings);
router.post("/buildings", ...hostelAuth, createBuilding);
router.put("/buildings/:id", ...hostelAuth, updateBuilding);
router.delete("/buildings/:id", ...hostelAuth, deleteBuilding);

router.get("/floors", ...hostelAuth, listFloors);
router.post("/floors", ...hostelAuth, createFloor);
router.put("/floors/:id", ...hostelAuth, updateFloor);
router.delete("/floors/:id", ...hostelAuth, deleteFloor);

router.get("/rooms", ...hostelAuth, listRooms);
router.post("/rooms", ...hostelAuth, createRoom);
router.put("/rooms/:id", ...hostelAuth, updateRoom);
router.delete("/rooms/:id", ...hostelAuth, deleteRoom);
router.post("/rooms/:id/beds/bulk", ...hostelAuth, bulkCreateBeds);

router.get("/beds", ...hostelAuth, listBeds);
router.post("/beds", ...hostelAuth, createBed);
router.put("/beds/:id", ...hostelAuth, updateBed);
router.delete("/beds/:id", ...hostelAuth, deleteBed);

router.get("/allocations/history", ...hostelAuth, listAllocationHistory);
router.get("/allocations", ...hostelAuth, listAllocations);
router.post("/allocations", ...hostelAuth, createAllocation);
router.post("/allocations/:id/transfer", ...hostelAuth, transferAllocation);
router.post("/allocations/:id/vacate", ...hostelAuth, vacateAllocation);

/* Attendance */
router.get("/attendance", ...hostelAuth, getHostelAttendanceRoster);
router.post("/attendance", ...hostelAuth, bulkMarkHostelAttendance);
router.put("/attendance/:id", ...hostelAuth, updateHostelAttendance);

/* Leave & gate pass */
router.get("/leave-requests", ...hostelAuth, listLeaveRequests);
router.post("/leave-requests", ...hostelAuth, createLeaveRequest);
router.put("/leave-requests/:id/status", ...hostelAuth, updateLeaveRequestStatus);

router.get("/gate-passes/verify/:qrToken", ...hostelAuth, verifyGatePassByToken);
router.get("/gate-passes", ...hostelAuth, listGatePasses);
router.post("/gate-passes", ...hostelAuth, createGatePass);
router.post("/gate-passes/:id/checkout", ...hostelAuth, checkoutGatePass);
router.post("/gate-passes/:id/return", ...hostelAuth, returnGatePass);

router.get("/notifications", ...hostelAuth, listHostelNotifications);

/* Mess management */
router.get("/mess/menu", ...hostelAuth, getMessMenu);
router.put("/mess/menu", ...hostelAuth, upsertMessMenu);
router.get("/mess/meal-plans", ...hostelAuth, listMealPlans);
router.post("/mess/meal-plans", ...hostelAuth, createMealPlan);
router.put("/mess/meal-plans/:id", ...hostelAuth, updateMealPlan);
router.get("/mess/consumption", ...hostelAuth, getMealConsumptionRoster);
router.post("/mess/consumption", ...hostelAuth, bulkMarkMealConsumption);
router.get("/mess/requirements", ...hostelAuth, listMessRequirements);
router.post("/mess/requirements", ...hostelAuth, createMessRequirement);
router.put("/mess/requirements/:id", ...hostelAuth, updateMessRequirement);
router.post("/mess/requirements/generate", ...hostelAuth, generateMessRequirements);

/* Complaints */
router.get("/complaints", ...hostelAuth, listComplaints);
router.post("/complaints", ...hostelAuth, createComplaint);
router.put("/complaints/:id/assign", ...hostelAuth, assignComplaint);
router.put("/complaints/:id/resolve", ...hostelAuth, resolveComplaint);
router.put("/complaints/:id/verify", ...hostelAuth, verifyComplaint);
router.put("/complaints/:id/reject", ...hostelAuth, rejectComplaint);

/* Assets */
router.get("/assets", ...hostelAuth, listAssets);
router.post("/assets", ...hostelAuth, createAsset);
router.put("/assets/:id", ...hostelAuth, updateAsset);
router.delete("/assets/:id", ...hostelAuth, deleteAsset);
router.get("/assets/:assetId/maintenance", ...hostelAuth, listAssetMaintenance);
router.post("/assets/:assetId/maintenance", ...hostelAuth, createAssetMaintenance);
router.get("/asset-maintenance", ...hostelAuth, listAssetMaintenance);
router.post("/asset-maintenance", ...hostelAuth, createAssetMaintenance);

/* Warden mobile-ready APIs (Staff JWT + assigned warden, or Admin/Principal) */
router.get("/mobile/me", ...hostelMobileAuth, getMobileWardenHostels);
router.get("/mobile/attendance", ...hostelMobileAuth, getHostelAttendanceRoster);
router.post("/mobile/attendance", ...hostelMobileAuth, bulkMarkHostelAttendance);
router.get("/mobile/leave-requests", ...hostelMobileAuth, listLeaveRequests);
router.put(
  "/mobile/leave-requests/:id/status",
  ...hostelMobileAuth,
  updateLeaveRequestStatus,
);
router.post(
  "/mobile/gate-passes/:id/checkout",
  ...hostelMobileAuth,
  checkoutGatePass,
);
router.post("/mobile/gate-passes/:id/return", ...hostelMobileAuth, returnGatePass);
router.post("/mobile/gate-passes/scan", ...hostelMobileAuth, scanGatePass);

export default router;
