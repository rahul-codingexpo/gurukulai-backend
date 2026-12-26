import express from "express";
import {
  createSubject,
  createSubjectsBulk,
  getSubjects,
  deleteSubject,
  updateSubject,
} from "./subject.controller.js";

import { protect } from "../../middleware/auth.middleware.js";
import { authorize } from "../../middleware/role.middleware.js";
import { injectSchool } from "../../middleware/injectSchool.middleware.js";

const router = express.Router();

// Bulk create subject for multiple classes - Admin & Principal
router.post(
  "/bulk",
  protect,
  authorize("Admin", "Principal"),
  injectSchool,
  createSubjectsBulk,
);

// Create subject (single class) - Admin & Principal
router.post(
  "/",
  protect,
  authorize("Admin", "Principal"),
  injectSchool,
  createSubject,
);

// List subjects - all school staff / teacher roles
router.get(
  "/",
  protect,
  authorize(
    "SuperAdmin",
    "Admin",
    "Principal",
    "Teacher",
    "Staff",
    "Accountant",
    "Librarian",
  ),
  injectSchool,
  getSubjects,
);

// Update subject - Admin & Principal
router.put(
  "/:id",
  protect,
  authorize("Admin", "Principal"),
  injectSchool,
  updateSubject,
);

// Delete subject - Admin & Principal
router.delete(
  "/:id",
  protect,
  authorize("Admin", "Principal"),
  injectSchool,
  deleteSubject,
);

export default router;
