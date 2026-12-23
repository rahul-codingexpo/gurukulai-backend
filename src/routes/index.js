import express from "express";
import authRoutes from "../modules/auth/auth.routes.js";
import userRoutes from "../modules/user/user.routes.js";
import schoolRoutes from "../modules/school/school.routes.js";
import idCardTemplateRoutes from "../modules/school/idCardTemplate.routes.js";
import sessionRoutes from "../modules/academic/session.routes.js";
import subjectRoutes from "../modules/academic/subject.routes.js";
import classRoutes from "../modules/academic/class.routes.js";
import sectionRoutes from "../modules/academic/section.routes.js";
import attendanceRoutes from "../modules/attendance/attendance.routes.js";
import timetableRoutes from "../modules/timetable/timetable.routes.js";
import classTimetableRoutes from "../modules/classTimetable/classTimetable.routes.js";
import staffRoutes from "../modules/staff/staff.routes.js";
import studentRoutes from "../modules/student/student.routes.js";
import eventRoutes from "../modules/events/event.routes.js";
import leaveRoutes from "../modules/leaves/leave.routes.js";
import studyMaterialRoutes from "../modules/studyMaterials/studyMaterial.routes.js";
import homeworkRoutes from "../modules/homework/homework.routes.js";
import classDiaryRoutes from "../modules/classDiary/classDiary.routes.js";
import promoteRoutes from "../modules/promote/promote.routes.js";
import liveClassRoutes from "../modules/liveClass/liveClass.routes.js";
import accountingRoutes from "../modules/accounting/accounting.routes.js";
import tcRoutes from "../modules/tc/tc.routes.js";
import walletRoutes from "../modules/wallet/wallet.routes.js";
import mobileRoutes from "../modules/mobile/mobileDashboard.routes.js";
import examRoutes from "../modules/exam/exam.routes.js";
import examAttendanceRoutes from "../modules/exam/examAttendance.routes.js";
import { quizQuestionRoutes } from "../modules/quiz/quizQuestion.routes.js";
import galleryRoutes from "../modules/gallery/gallery.routes.js";
import inventoryExpenseRoutes from "../modules/inventory/inventoryExpense.routes.js";
import payrollRoutes from "../modules/payroll/payroll.routes.js";
import transportRoutes from "../modules/transport/transport.routes.js";
import hostelRoutes from "../modules/hostel/hostel.routes.js";
import studentFeeDiscountRoutes from "../modules/accounting/studentFeeDiscount.routes.js";
import siteSettingsRoutes from "../modules/siteSettings/siteSettings.routes.js";
const router = express.Router();

router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/schools", schoolRoutes);
router.use("/school/id-card-template", idCardTemplateRoutes);
router.use("/staff", staffRoutes);
router.use("/students/tc", tcRoutes);
router.use("/students", studentRoutes);
router.use("/mobile", mobileRoutes);
router.use("/events", eventRoutes);
router.use("/sessions", sessionRoutes);
router.use("/subjects", subjectRoutes);
router.use("/classes", classRoutes);
router.use("/sections", sectionRoutes);
router.use("/timetable", timetableRoutes);
router.use("/class-timetable", classTimetableRoutes);
router.use("/academic/exams", examRoutes);
router.use("/academic/exam-attendance", examAttendanceRoutes);
router.use("/quiz-questions", quizQuestionRoutes);
router.use("/inventory", inventoryExpenseRoutes);
router.use("/gallery", galleryRoutes);
router.use("/attendance", attendanceRoutes);
router.use("/leaves", leaveRoutes);
router.use("/study-materials", studyMaterialRoutes);
router.use("/homework", homeworkRoutes);
router.use("/class-diary", classDiaryRoutes);
router.use("/promote", promoteRoutes);
router.use("/live-class", liveClassRoutes);
router.use(accountingRoutes);
router.use("/transport", transportRoutes);
router.use("/hostel", hostelRoutes);
router.use(studentFeeDiscountRoutes);
router.use(payrollRoutes);
router.use("/wallet", walletRoutes);
router.use("/site-settings", siteSettingsRoutes);
router.get("/health", (req, res) => {
  res.json({
    success: true,
    message: "API Running 🚀",
  });
});

export default router;


