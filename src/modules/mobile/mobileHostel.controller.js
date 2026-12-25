import Student from "../student/student.model.js";
import Hostel from "../hostel/hostel.model.js";
import HostelAllocation from "../hostel/hostelAllocation.model.js";
import HostelStudentMealPlan from "../hostel/hostelStudentMealPlan.model.js";
import HostelMessMenu from "../hostel/hostelMessMenu.model.js";
import HostelAttendance from "../hostel/hostelAttendance.model.js";
import HostelLeaveRequest from "../hostel/hostelLeaveRequest.model.js";
import HostelGatePass from "../hostel/hostelGatePass.model.js";

const roleNameOf = (req) => req.user?.roleId?.name;

const resolveStudentSelf = async (req) => {
  const role = roleNameOf(req);
  if (role === "Student") {
    return Student.findOne({ "studentLogin.userId": req.user._id }).lean();
  }
  if (role === "Parent") {
    return Student.findOne({ "parentLogin.userId": req.user._id }).lean();
  }
  return null;
};

const todayUtcDateOnly = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

const mealItemsList = (block) => {
  const items = Array.isArray(block?.items) ? block.items : [];
  return items
    .map((item) => {
      const name = String(item?.name || "").trim();
      const notes = String(item?.notes || "").trim();
      if (!name) return "";
      return notes ? `${name} (${notes})` : name;
    })
    .filter(Boolean);
};

const serializeStaff = (staff) => {
  if (!staff) return null;
  return {
    id: String(staff._id || ""),
    name: staff.name || "",
    phone: staff.phone || staff.mobile || "",
  };
};

/**
 * GET /api/mobile/hostel
 * View-only hostel details for the logged-in Student or Parent.
 * Returns { assigned: false } when the student is not currently in a hostel.
 */
export const getMobileHostel = async (req, res, next) => {
  try {
    const role = roleNameOf(req);
    if (role !== "Student" && role !== "Parent") {
      return res.status(403).json({
        success: false,
        message: "Only Student and Parent can view hostel details",
      });
    }

    const student = await resolveStudentSelf(req);
    if (!student) {
      return res.status(404).json({
        success: false,
        message: "Student profile not found",
      });
    }

    const allocation = await HostelAllocation.findOne({
      schoolId: student.schoolId,
      studentId: student._id,
      status: "active",
    })
      .sort({ fromDate: -1, createdAt: -1 })
      .lean();

    if (!allocation) {
      return res.json({
        success: true,
        data: {
          assigned: false,
          message: "Not in hostel",
          allocation: null,
          hostel: null,
          mealPlan: null,
          todayMenu: null,
          recentAttendance: [],
          leaveRequests: [],
          gatePasses: [],
        },
      });
    }

    const today = todayUtcDateOnly();
    const [hostel, mealPlan, todayMenu, recentAttendance, leaveRequests, gatePasses] =
      await Promise.all([
        Hostel.findById(allocation.hostelId)
          .populate("wardenStaffId", "name phone")
          .populate("assistantWardenStaffId", "name phone")
          .lean(),
        HostelStudentMealPlan.findOne({
          schoolId: student.schoolId,
          hostelId: allocation.hostelId,
          studentId: student._id,
          isActive: true,
        }).lean(),
        HostelMessMenu.findOne({
          schoolId: student.schoolId,
          hostelId: allocation.hostelId,
          date: today,
        }).lean(),
        HostelAttendance.find({
          schoolId: student.schoolId,
          studentId: student._id,
        })
          .sort({ date: -1 })
          .limit(10)
          .lean(),
        HostelLeaveRequest.find({
          schoolId: student.schoolId,
          studentId: student._id,
        })
          .sort({ createdAt: -1 })
          .limit(5)
          .lean(),
        HostelGatePass.find({
          schoolId: student.schoolId,
          studentId: student._id,
        })
          .sort({ createdAt: -1 })
          .limit(5)
          .lean(),
      ]);

    return res.json({
      success: true,
      data: {
        assigned: true,
        allocation: {
          id: String(allocation._id),
          hostelId: String(allocation.hostelId || ""),
          hostelName: allocation.hostelName || hostel?.name || "",
          buildingName: allocation.buildingName || "",
          floorName: allocation.floorName || "",
          roomName: allocation.roomName || "",
          bedLabel: allocation.bedLabel || "",
          fromDate: allocation.fromDate || null,
          status: allocation.status || "active",
          remarks: allocation.remarks || "",
        },
        hostel: hostel
          ? {
              id: String(hostel._id),
              name: hostel.name || "",
              type: hostel.type || "",
              address: hostel.address || "",
              remarks: hostel.remarks || "",
              warden: serializeStaff(hostel.wardenStaffId),
              assistantWarden: serializeStaff(hostel.assistantWardenStaffId),
            }
          : null,
        mealPlan: mealPlan
          ? {
              diet: mealPlan.diet || "veg",
              breakfast: mealPlan.breakfast !== false,
              lunch: mealPlan.lunch !== false,
              snacks: mealPlan.snacks !== false,
              dinner: mealPlan.dinner !== false,
              remarks: mealPlan.remarks || "",
            }
          : null,
        todayMenu: todayMenu
          ? {
              date: todayMenu.date || today,
              breakfast: mealItemsList(todayMenu.breakfast),
              lunch: mealItemsList(todayMenu.lunch),
              snacks: mealItemsList(todayMenu.snacks),
              dinner: mealItemsList(todayMenu.dinner),
            }
          : null,
        recentAttendance: (recentAttendance || []).map((row) => ({
          id: String(row._id),
          date: row.date || null,
          status: row.status || "",
          remarks: row.remarks || "",
        })),
        leaveRequests: (leaveRequests || []).map((row) => ({
          id: String(row._id),
          fromDate: row.fromDate || null,
          toDate: row.toDate || null,
          purpose: row.purpose || "",
          status: row.status || "Pending",
          reviewNote: row.reviewNote || "",
        })),
        gatePasses: (gatePasses || []).map((row) => ({
          id: String(row._id),
          purpose: row.purpose || "",
          status: row.status || "Issued",
          outTime: row.outTime || null,
          expectedReturnTime: row.expectedReturnTime || null,
          actualReturnTime: row.actualReturnTime || null,
        })),
      },
    });
  } catch (error) {
    next(error);
  }
};

