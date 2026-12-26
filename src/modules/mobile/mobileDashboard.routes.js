import express from "express";
import { protect } from "../../middleware/auth.middleware.js";
import {
  getMobileDashboard,
  getMobileEventById,
  getTeacherDashboard,
  listMobileEvents,
  markMobileEventRead,
} from "./mobileDashboard.controller.js";
import {
  getMobileProfile,
  uploadMobileProfilePhoto,
} from "./mobileProfile.controller.js";
import {
  getMobileStudentAttendanceMonth,
  getMobileStaffAttendanceMonth,
  getTeacherStudentAttendanceClasses,
  getTeacherSelfAttendanceMonth,
  getTeacherStudentsForMarking,
  teacherMarkSelfAttendance,
  teacherMarkStudentAttendance,
} from "./mobileAttendance.controller.js";
import {
  getMobileTimetable,
  getMobileTimetableCourses,
} from "./mobileTimetable.controller.js";
import {
  mobileGetExamMarks,
  mobileUpsertExamMarks,
  getExamStudents,
} from "../exam/exam.controller.js";
import { listMobileExams, getMobileExamById } from "./mobileExam.controller.js";
import { mobileQuizRoutes } from "../quiz/quizQuestion.routes.js";
import { getGalleryList, getGalleryById } from "../gallery/gallery.controller.js";
import {
  applyMyLeaveMobile,
  getMyLeavesMobile,
  updateMyLeaveMobile,
  deleteMyLeaveMobile,
  listPendingLeavesMobile,
  approveRejectLeaveMobile,
  applyStudentLeaveMobile,
  getStudentLeavesMobile,
  updateStudentLeaveMobile,
  deleteStudentLeaveMobile,
  listPendingStudentLeavesMobile,
  updateStudentLeaveStatusMobile,
  applyStaffLeaveMobile,
  getStaffLeavesMobile,
  getTeacherLeaveByIdMobile,
  getTeacherLeavesDashboardMobile,
  updateStaffLeaveMobile,
  deleteStaffLeaveMobile,
  listPendingStaffLeavesMobile,
  updateStaffLeaveStatusMobile,
} from "./mobileLeaves.controller.js";
import {
  uploadStudyMaterials,
  uploadStudentProfilePhoto,
} from "../../middleware/upload.middleware.js";
import {
  askTeacherOnHomework,
  listMobileHomework,
  listMobileHomeworkSubjects,
  getMobileHomeworkById,
  createMobileHomework,
  updateMobileHomework,
  deleteMobileHomework,
  submitMobileHomework,
  getMyMobileHomeworkSubmission,
  listMobileHomeworkSubmissions,
  getMobileHomeworkSubmissionByStudent,
} from "./mobileHomework.controller.js";
import {
  listMobileStudyMaterials,
  getMobileStudyMaterialById,
  createMobileStudyMaterial,
} from "./mobileStudyMaterial.controller.js";
import {
  listMobileClasses,
  listMobileSections,
} from "./mobileClasses.controller.js";
import {
  listMobileClassDiary,
  createMobileClassDiary,
  deleteMobileClassDiary,
} from "./mobileClassDiary.controller.js";
import { getMobileGuardian } from "./mobileGuardian.controller.js";
import { listMobileTeachers } from "./mobileTeachers.controller.js";
import {
  getMobileFeeHistory,
  getMobileInvoices,
  getMobileFeeStructure,
} from "./mobileFees.controller.js";
import {
  getMobileAdmitCard,
  listMobileAdmitCardChildren,
} from "./mobileAdmitCard.controller.js";
import { createMobileEvent, listMobileHolidays } from "./mobileHolidays.controller.js";
import { getMobileTransport } from "./mobileTransport.controller.js";
import { getMobileHostel } from "./mobileHostel.controller.js";
import {
  listMobileNotifications,
  markMobileNotificationRead,
  markAllMobileNotificationsRead,
} from "./mobileNotifications.controller.js";

const router = express.Router();
const mobileOnly = (req, res, next) => {
  const roleName = req.user?.roleId?.name;
  if (
    [
      "Student",
      "Parent",
      "Teacher",
      "Staff",
      "Principal",
      "Admin",
      "Accountant",
      "Librarian",
    ].includes(roleName)
  ) {
    return next();
  }
  return res.status(403).json({
    success: false,
    message: "Mobile APIs are not allowed for this role",
  });
};

// Mobile dashboard: any authenticated user
router.get("/dashboard", protect, mobileOnly, getMobileDashboard);
router.get("/dashboard/teacher", protect, mobileOnly, getTeacherDashboard);

// Mobile profile (header avatar -> profile screen)
router.get("/profile", protect, mobileOnly, getMobileProfile);

// Student self profile photo upload (do not reuse Admin PUT /students/:id)
router.post(
  "/profile/photo",
  protect,
  mobileOnly,
  uploadStudentProfilePhoto.fields([{ name: "studentPhoto", maxCount: 1 }]),
  uploadMobileProfilePhoto,
);

// Guardian details (Student/Parent)
router.get("/guardian", protect, mobileOnly, getMobileGuardian);

// Classes list (mobile — replaces web GET /classes for app)
router.get("/classes", protect, mobileOnly, listMobileClasses);

// Class diary (teacher posts topic + photos; student/parent view)
router.get("/class-diary", protect, mobileOnly, listMobileClassDiary);
router.post(
  "/class-diary",
  protect,
  mobileOnly,
  uploadStudyMaterials.fields([
    { name: "topicPhoto", maxCount: 1 },
    { name: "classworkPhoto", maxCount: 1 },
  ]),
  createMobileClassDiary,
);
router.delete("/class-diary/:id", protect, mobileOnly, deleteMobileClassDiary);

// Sections list (mobile — replaces web GET /sections for app)
router.get("/sections", protect, mobileOnly, listMobileSections);

// Teachers / staff contacts (mobile)
router.get("/teachers", protect, mobileOnly, listMobileTeachers);

// Fees / invoices (Student / Parent)
router.get("/fees/history", protect, mobileOnly, getMobileFeeHistory);
router.get("/fees/structure", protect, mobileOnly, getMobileFeeStructure);
router.get("/invoices", protect, mobileOnly, getMobileInvoices);

// Admit card (Student / Parent) — dedicated route (not under /exams/:examId)
router.get(
  "/admit-card/children",
  protect,
  mobileOnly,
  listMobileAdmitCardChildren,
);
router.get("/admit-card", protect, mobileOnly, getMobileAdmitCard);

// Holidays calendar (maps school events)
router.get("/holidays", protect, mobileOnly, listMobileHolidays);

// Student transport / bus details
router.get("/transport", protect, mobileOnly, getMobileTransport);

// Student hostel details (view-only)
router.get("/hostel", protect, mobileOnly, getMobileHostel);

// In-app notifications (all mobile roles)
router.get("/notifications", protect, mobileOnly, listMobileNotifications);
router.put(
  "/notifications/read-all",
  protect,
  mobileOnly,
  markAllMobileNotificationsRead,
);
router.put(
  "/notifications/:id/read",
  protect,
  mobileOnly,
  markMobileNotificationRead,
);

// Study materials (mobile)
router.get("/study-materials", protect, mobileOnly, listMobileStudyMaterials);
router.get("/study-materials/:id", protect, mobileOnly, getMobileStudyMaterialById);
router.post(
  "/study-materials",
  protect,
  mobileOnly,
  uploadStudyMaterials.fields([{ name: "files", maxCount: 10 }]),
  createMobileStudyMaterial,
);

// Teacher/Staff add a calendar event. Registered before /events/:id.
router.post("/events", protect, mobileOnly, createMobileEvent);

// Mobile events list (filter=all|read|unread)
router.get("/events", protect, mobileOnly, listMobileEvents);

// Mobile event details page (click event -> details)
router.get("/events/:id", protect, mobileOnly, getMobileEventById);

// Mark event as read
router.put("/events/:id/read", protect, mobileOnly, markMobileEventRead);

// -------- Attendance (Mobile) --------
// Student/Parent month view (ignore entry/exit for students)
router.get(
  "/attendance/student",
  protect,
  mobileOnly,
  getMobileStudentAttendanceMonth
);

// Staff/Teacher month view
router.get(
  "/attendance/staff",
  protect,
  mobileOnly,
  getMobileStaffAttendanceMonth
);

// Teacher self attendance (mobile mark attendance screen)
router.post(
  "/attendance/teacher/self",
  protect,
  mobileOnly,
  teacherMarkSelfAttendance
);
router.get(
  "/attendance/teacher/self",
  protect,
  mobileOnly,
  getTeacherSelfAttendanceMonth
);

// Teacher flow: select class -> list students
router.get(
  "/attendance/teacher/classes",
  protect,
  mobileOnly,
  getTeacherStudentAttendanceClasses
);
router.get(
  "/attendance/teacher/students",
  protect,
  mobileOnly,
  getTeacherStudentsForMarking
);

// Teacher flow: mark attendance (single or bulk)
router.post(
  "/attendance/teacher/mark-students",
  protect,
  mobileOnly,
  teacherMarkStudentAttendance
);

// -------- Timetable (Mobile) --------
// Aggregated course cards (week): register before /timetable so "courses" is not shadowed
router.get("/timetable/courses", protect, mobileOnly, getMobileTimetableCourses);
// Student/Parent: own class timetable by day
// Teacher: own timetable by day
// Staff: optional classId/sectionId/teacherId filters
router.get("/timetable", protect, mobileOnly, getMobileTimetable);

// -------- Exams / Admit / Marksheet (Mobile GET) --------
router.get("/exams", protect, mobileOnly, listMobileExams);
router.get("/exams/:examId", protect, mobileOnly, getMobileExamById);
router.get("/exams/:examId/students", protect, mobileOnly, getExamStudents);
router.get("/exams/:examId/marks", protect, mobileOnly, mobileGetExamMarks);
router.put("/exams/:examId/marks", protect, mobileOnly, mobileUpsertExamMarks);
router.post("/exams/:examId/marks", protect, mobileOnly, mobileUpsertExamMarks);

// -------- MCQ Quizzes (Mobile) --------
router.use("/quiz", protect, mobileOnly, mobileQuizRoutes);

// -------- Gallery (Mobile GET) --------
router.get("/gallery", protect, mobileOnly, getGalleryList);
router.get("/gallery/:id", protect, mobileOnly, getGalleryById);

// -------- Homework (Mobile) --------
router.get("/homework/subjects", protect, mobileOnly, listMobileHomeworkSubjects);
router.get("/homework", protect, mobileOnly, listMobileHomework);
router.post(
  "/homework",
  protect,
  mobileOnly,
  uploadStudyMaterials.fields([{ name: "files", maxCount: 10 }]),
  createMobileHomework,
);
router.post(
  "/homework/:id/submit",
  protect,
  mobileOnly,
  uploadStudyMaterials.fields([{ name: "files", maxCount: 10 }]),
  submitMobileHomework,
);
router.get(
  "/homework/:id/submission",
  protect,
  mobileOnly,
  getMyMobileHomeworkSubmission,
);
router.get(
  "/homework/:id/submissions",
  protect,
  mobileOnly,
  listMobileHomeworkSubmissions,
);
router.get(
  "/homework/:id/submissions/:studentId",
  protect,
  mobileOnly,
  getMobileHomeworkSubmissionByStudent,
);
router.post("/homework/:id/questions", protect, mobileOnly, askTeacherOnHomework);
router.get("/homework/:id", protect, mobileOnly, getMobileHomeworkById);
router.put(
  "/homework/:id",
  protect,
  mobileOnly,
  uploadStudyMaterials.fields([{ name: "files", maxCount: 10 }]),
  updateMobileHomework,
);
router.delete("/homework/:id", protect, mobileOnly, deleteMobileHomework);

// -------- Leaves (Mobile clean APIs) --------
router.post("/leaves/me/apply", protect, mobileOnly, applyMyLeaveMobile);
router.get("/leaves/me", protect, mobileOnly, getMyLeavesMobile);
router.put("/leaves/me/:id", protect, mobileOnly, updateMyLeaveMobile);
router.delete("/leaves/me/:id", protect, mobileOnly, deleteMyLeaveMobile);
router.get("/leaves/pending", protect, mobileOnly, listPendingLeavesMobile);
router.put("/leaves/:id/status", protect, mobileOnly, approveRejectLeaveMobile);

// Clean separated mobile leave APIs (aligned with separate DB collections)
// Student leaves
router.post("/leaves/students/me/apply", protect, mobileOnly, applyStudentLeaveMobile);
router.get("/leaves/students/me", protect, mobileOnly, getStudentLeavesMobile);
router.put("/leaves/students/me/:id", protect, mobileOnly, updateStudentLeaveMobile);
router.delete("/leaves/students/me/:id", protect, mobileOnly, deleteStudentLeaveMobile);
router.get("/leaves/students/pending", protect, mobileOnly, listPendingStudentLeavesMobile);
router.put("/leaves/students/:id/status", protect, mobileOnly, updateStudentLeaveStatusMobile);

// Staff leaves
router.post("/leaves/staff/me/apply", protect, mobileOnly, applyStaffLeaveMobile);
router.get("/leaves/staff/me", protect, mobileOnly, getStaffLeavesMobile);
router.get("/leaves/staff/me/dashboard", protect, mobileOnly, getTeacherLeavesDashboardMobile);
router.get("/leaves/staff/me/:id", protect, mobileOnly, getTeacherLeaveByIdMobile);
router.put("/leaves/staff/me/:id", protect, mobileOnly, updateStaffLeaveMobile);
router.delete("/leaves/staff/me/:id", protect, mobileOnly, deleteStaffLeaveMobile);
router.get("/leaves/staff/pending", protect, mobileOnly, listPendingStaffLeavesMobile);
router.put("/leaves/staff/:id/status", protect, mobileOnly, updateStaffLeaveStatusMobile);

export default router;

