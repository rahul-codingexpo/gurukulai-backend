import Hostel from "./hostel.model.js";
import HostelAllocation from "./hostelAllocation.model.js";
import HostelMessMenu from "./hostelMessMenu.model.js";
import HostelStudentMealPlan from "./hostelStudentMealPlan.model.js";
import HostelMealConsumption from "./hostelMealConsumption.model.js";
import HostelMessRequirement from "./hostelMessRequirement.model.js";
import {
  fail,
  notDeleted,
  ok,
  parseDateOnly,
  requireSchool,
  resolveSchoolId,
  toObjectId,
} from "./hostel.util.js";

const MEAL_TYPES = ["breakfast", "lunch", "snacks", "dinner"];
const CONSUMPTION_STATUSES = ["Taken", "Skipped", "Absent"];

const dayStart = (date) => {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
};

const emptyMeals = () => ({
  breakfast: { items: [] },
  lunch: { items: [] },
  snacks: { items: [] },
  dinner: { items: [] },
});

const normalizeMealBlock = (block) => {
  const items = Array.isArray(block?.items) ? block.items : [];
  return {
    items: items
      .map((it) => ({
        name: String(it?.name || "").trim(),
        notes: String(it?.notes || "").trim(),
      }))
      .filter((it) => it.name),
  };
};

/** GET /hostel/mess/menu?hostelId&date */
export const getMessMenu = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const hostelId = toObjectId(req.query.hostelId);
    const date = parseDateOnly(req.query.date) || dayStart(new Date());
    if (!hostelId) return fail(res, 400, "hostelId is required");

    const hostel = await Hostel.findOne({ _id: hostelId, schoolId, ...notDeleted }).lean();
    if (!hostel) return fail(res, 404, "Hostel not found");

    const start = dayStart(date);
    let menu = await HostelMessMenu.findOne({
      schoolId,
      hostelId,
      date: start,
    }).lean();

    if (!menu) {
      menu = {
        schoolId,
        hostelId,
        date: start,
        ...emptyMeals(),
      };
    }

    return ok(res, { data: menu });
  } catch (err) {
    next(err);
  }
};

/** PUT /hostel/mess/menu — upsert */
export const upsertMessMenu = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const hostelId = toObjectId(req.body?.hostelId);
    const date = parseDateOnly(req.body?.date);
    if (!hostelId) return fail(res, 400, "hostelId is required");
    if (!date) return fail(res, 400, "Valid date is required");

    const hostel = await Hostel.findOne({ _id: hostelId, schoolId, ...notDeleted }).lean();
    if (!hostel) return fail(res, 404, "Hostel not found");

    const start = dayStart(date);
    const set = {
      breakfast: normalizeMealBlock(req.body?.breakfast),
      lunch: normalizeMealBlock(req.body?.lunch),
      snacks: normalizeMealBlock(req.body?.snacks),
      dinner: normalizeMealBlock(req.body?.dinner),
      updatedBy: req.user?._id || null,
    };

    const menu = await HostelMessMenu.findOneAndUpdate(
      { schoolId, hostelId, date: start },
      { $set: set, $setOnInsert: { schoolId, hostelId, date: start } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    return ok(res, { data: menu, message: "Mess menu saved" });
  } catch (err) {
    next(err);
  }
};

/**
 * Ensure every active allocation has an active meal plan (all meals on, veg).
 */
const ensureMealPlansForHostel = async (schoolId, hostelId) => {
  const allocations = await HostelAllocation.find({
    schoolId,
    hostelId,
    status: "active",
  })
    .select("_id studentId studentName admissionNumber className section")
    .lean();

  for (const a of allocations) {
    // eslint-disable-next-line no-await-in-loop
    await HostelStudentMealPlan.findOneAndUpdate(
      { schoolId, hostelId, studentId: a.studentId, isActive: true },
      {
        $setOnInsert: {
          schoolId,
          hostelId,
          studentId: a.studentId,
          allocationId: a._id,
          breakfast: true,
          lunch: true,
          snacks: true,
          dinner: true,
          diet: "veg",
          isActive: true,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }

  return allocations;
};

/** GET /hostel/mess/meal-plans?hostelId */
export const listMealPlans = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const hostelId = toObjectId(req.query.hostelId);
    if (!hostelId) return fail(res, 400, "hostelId is required");

    const allocations = await ensureMealPlansForHostel(schoolId, hostelId);
    const plans = await HostelStudentMealPlan.find({
      schoolId,
      hostelId,
      isActive: true,
    })
      .populate("studentId", "name admissionNumber className section")
      .lean();

    const allocByStudent = new Map(
      allocations.map((a) => [String(a.studentId), a]),
    );

    const data = plans.map((p) => {
      const a = allocByStudent.get(String(p.studentId?._id || p.studentId));
      return {
        ...p,
        studentName: p.studentId?.name || a?.studentName || "",
        admissionNumber: p.studentId?.admissionNumber || a?.admissionNumber || "",
        className: p.studentId?.className || a?.className || "",
        section: p.studentId?.section || a?.section || "",
      };
    });

    return ok(res, { data });
  } catch (err) {
    next(err);
  }
};

/** POST /hostel/mess/meal-plans */
export const createMealPlan = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const hostelId = toObjectId(req.body?.hostelId);
    const studentId = toObjectId(req.body?.studentId);
    if (!hostelId || !studentId) {
      return fail(res, 400, "hostelId and studentId are required");
    }

    const allocation = await HostelAllocation.findOne({
      schoolId,
      hostelId,
      studentId,
      status: "active",
    }).lean();
    if (!allocation) {
      return fail(res, 400, "Student is not actively allocated in this hostel");
    }

    const doc = await HostelStudentMealPlan.findOneAndUpdate(
      { schoolId, hostelId, studentId, isActive: true },
      {
        $set: {
          allocationId: allocation._id,
          breakfast: req.body?.breakfast !== false,
          lunch: req.body?.lunch !== false,
          snacks: req.body?.snacks !== false,
          dinner: req.body?.dinner !== false,
          diet: ["veg", "non_veg", "jain"].includes(req.body?.diet)
            ? req.body.diet
            : "veg",
          remarks: String(req.body?.remarks || "").trim(),
          isActive: true,
        },
        $setOnInsert: { schoolId, hostelId, studentId },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    return ok(res, { data: doc, message: "Meal plan saved" });
  } catch (err) {
    next(err);
  }
};

/** PUT /hostel/mess/meal-plans/:id */
export const updateMealPlan = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    if (!id) return fail(res, 400, "Invalid meal plan id");

    const doc = await HostelStudentMealPlan.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Meal plan not found");

    for (const meal of MEAL_TYPES) {
      if (req.body?.[meal] !== undefined) doc[meal] = Boolean(req.body[meal]);
    }
    if (["veg", "non_veg", "jain"].includes(req.body?.diet)) {
      doc.diet = req.body.diet;
    }
    if (req.body?.remarks !== undefined) {
      doc.remarks = String(req.body.remarks || "").trim();
    }
    await doc.save();
    return ok(res, { data: doc, message: "Meal plan updated" });
  } catch (err) {
    next(err);
  }
};

/** GET /hostel/mess/consumption?hostelId&date&mealType */
export const getMealConsumptionRoster = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const hostelId = toObjectId(req.query.hostelId);
    const date = parseDateOnly(req.query.date) || dayStart(new Date());
    const mealType = String(req.query.mealType || "lunch").trim();
    if (!hostelId) return fail(res, 400, "hostelId is required");
    if (!MEAL_TYPES.includes(mealType)) {
      return fail(res, 400, `mealType must be one of: ${MEAL_TYPES.join(", ")}`);
    }

    await ensureMealPlansForHostel(schoolId, hostelId);
    const start = dayStart(date);

    const plans = await HostelStudentMealPlan.find({
      schoolId,
      hostelId,
      isActive: true,
      [mealType]: true,
    })
      .populate("studentId", "name admissionNumber className section")
      .lean();

    const studentIds = plans.map((p) => p.studentId?._id || p.studentId);
    const existing = await HostelMealConsumption.find({
      schoolId,
      hostelId,
      date: start,
      mealType,
      studentId: { $in: studentIds },
    }).lean();
    const byStudent = new Map(existing.map((r) => [String(r.studentId), r]));

    const roster = plans.map((p) => {
      const sid = String(p.studentId?._id || p.studentId);
      const row = byStudent.get(sid);
      return {
        studentId: p.studentId?._id || p.studentId,
        studentName: p.studentId?.name || "",
        admissionNumber: p.studentId?.admissionNumber || "",
        className: p.studentId?.className || "",
        section: p.studentId?.section || "",
        diet: p.diet,
        consumptionId: row?._id || null,
        status: row?.status || null,
        remarks: row?.remarks || "",
      };
    });

    return ok(res, {
      data: { hostelId, date: start, mealType, roster },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /hostel/mess/consumption
 * Body: { hostelId, date, mealType, marks: [{ studentId, status, remarks? }] }
 */
export const bulkMarkMealConsumption = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const hostelId = toObjectId(req.body?.hostelId);
    const date = parseDateOnly(req.body?.date);
    const mealType = String(req.body?.mealType || "").trim();
    const marks = Array.isArray(req.body?.marks) ? req.body.marks : [];

    if (!hostelId) return fail(res, 400, "hostelId is required");
    if (!date) return fail(res, 400, "Valid date is required");
    if (!MEAL_TYPES.includes(mealType)) {
      return fail(res, 400, `mealType must be one of: ${MEAL_TYPES.join(", ")}`);
    }
    if (!marks.length) return fail(res, 400, "marks array is required");

    const start = dayStart(date);
    const results = [];

    for (const mark of marks) {
      const studentId = toObjectId(mark.studentId);
      const status = String(mark.status || "").trim();
      if (!studentId || !CONSUMPTION_STATUSES.includes(status)) continue;

      // eslint-disable-next-line no-await-in-loop
      const doc = await HostelMealConsumption.findOneAndUpdate(
        { schoolId, studentId, date: start, mealType },
        {
          $set: {
            schoolId,
            hostelId,
            studentId,
            date: start,
            mealType,
            status,
            remarks: String(mark.remarks || "").trim(),
            markedBy: req.user?._id || null,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
      results.push(doc);
    }

    return ok(res, {
      data: results,
      message: `Marked ${results.length} meal record(s)`,
    });
  } catch (err) {
    next(err);
  }
};

/** GET /hostel/mess/requirements?hostelId&mealDate */
export const listMessRequirements = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId };
    if (req.query.hostelId) filter.hostelId = toObjectId(req.query.hostelId);
    if (req.query.mealDate) {
      const d = parseDateOnly(req.query.mealDate);
      if (d) filter.mealDate = dayStart(d);
    }
    if (req.query.status) filter.status = String(req.query.status);

    const items = await HostelMessRequirement.find(filter)
      .populate("stockItemId", "name sku baseUnit")
      .sort({ mealDate: -1, createdAt: -1 })
      .limit(300)
      .lean();
    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

/** PUT /hostel/mess/requirements/:id — link stock item / edit qty */
export const updateMessRequirement = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    const doc = await HostelMessRequirement.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Requirement not found");

    if (req.body?.itemName !== undefined) {
      doc.itemName = String(req.body.itemName || "").trim() || doc.itemName;
    }
    if (req.body?.quantity !== undefined) {
      const quantity = Number(req.body.quantity);
      if (!(quantity >= 0)) return fail(res, 400, "quantity must be >= 0");
      doc.quantity = quantity;
    }
    if (req.body?.unit !== undefined) {
      doc.unit = String(req.body.unit || "portion").trim() || "portion";
    }
    if (req.body?.mealType !== undefined && MEAL_TYPES.includes(req.body.mealType)) {
      doc.mealType = req.body.mealType;
    }
    if (req.body?.status !== undefined) {
      if (["draft", "submitted", "fulfilled"].includes(req.body.status)) {
        doc.status = req.body.status;
      }
    }
    if (req.body?.stockItemId !== undefined) {
      doc.stockItemId = toObjectId(req.body.stockItemId) || null;
    }
    if (req.body?.notes !== undefined) {
      doc.notes = String(req.body.notes || "").trim();
    }

    await doc.save();
    const populated = await HostelMessRequirement.findById(doc._id)
      .populate("stockItemId", "name sku baseUnit")
      .lean();
    return ok(res, { data: populated, message: "Requirement updated" });
  } catch (err) {
    next(err);
  }
};

/** POST /hostel/mess/requirements */
export const createMessRequirement = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const hostelId = toObjectId(req.body?.hostelId);
    const mealDate = parseDateOnly(req.body?.mealDate);
    const itemName = String(req.body?.itemName || "").trim();
    const quantity = Number(req.body?.quantity);

    if (!hostelId) return fail(res, 400, "hostelId is required");
    if (!mealDate) return fail(res, 400, "Valid mealDate is required");
    if (!itemName) return fail(res, 400, "itemName is required");
    if (!(quantity >= 0)) return fail(res, 400, "quantity must be >= 0");

    const doc = await HostelMessRequirement.create({
      schoolId,
      hostelId,
      mealDate: dayStart(mealDate),
      mealType: MEAL_TYPES.includes(req.body?.mealType)
        ? req.body.mealType
        : "all",
      itemName,
      quantity,
      unit: String(req.body?.unit || "portion").trim() || "portion",
      status: ["draft", "submitted", "fulfilled"].includes(req.body?.status)
        ? req.body.status
        : "draft",
      stockItemId: toObjectId(req.body?.stockItemId) || null,
      notes: String(req.body?.notes || "").trim(),
      createdBy: req.user?._id || null,
    });

    return ok(res, { data: doc, message: "Requirement created" });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /hostel/mess/requirements/generate
 * Body: { hostelId, mealDate }
 * Creates draft lines from menu items × headcount per meal (1 portion each).
 */
export const generateMessRequirements = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const hostelId = toObjectId(req.body?.hostelId);
    const mealDate = parseDateOnly(req.body?.mealDate);
    if (!hostelId) return fail(res, 400, "hostelId is required");
    if (!mealDate) return fail(res, 400, "Valid mealDate is required");

    const start = dayStart(mealDate);
    await ensureMealPlansForHostel(schoolId, hostelId);

    const menu = await HostelMessMenu.findOne({
      schoolId,
      hostelId,
      date: start,
    }).lean();
    if (!menu) {
      return fail(res, 400, "No mess menu for this date — save a menu first");
    }

    const created = [];
    for (const mealType of MEAL_TYPES) {
      const headcount = await HostelStudentMealPlan.countDocuments({
        schoolId,
        hostelId,
        isActive: true,
        [mealType]: true,
      });
      const items = menu[mealType]?.items || [];
      for (const item of items) {
        // eslint-disable-next-line no-await-in-loop
        const doc = await HostelMessRequirement.create({
          schoolId,
          hostelId,
          mealDate: start,
          mealType,
          itemName: item.name,
          quantity: headcount,
          unit: "portion",
          status: "draft",
          stockItemId: null,
          notes: item.notes || `Auto-generated for ${headcount} student(s)`,
          createdBy: req.user?._id || null,
        });
        created.push(doc);
      }
    }

    return ok(res, {
      data: created,
      message: `Generated ${created.length} draft requirement line(s)`,
    });
  } catch (err) {
    next(err);
  }
};
