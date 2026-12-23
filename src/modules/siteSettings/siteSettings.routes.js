import express from "express";
import SiteSettings from "./siteSettings.model.js";
import { protect } from "../../middleware/auth.middleware.js";
import { authorize } from "../../middleware/role.middleware.js";

const router = express.Router();

/** Public website settings (used by all routes including login). */
router.get("/public", async (_req, res, next) => {
  try {
    let settings = await SiteSettings.findOne({ key: "global" }).lean();
    if (!settings) {
      settings = await SiteSettings.create({ key: "global", snowfallEnabled: true });
    }
    res.json({
      success: true,
      data: {
        snowfallEnabled: settings.snowfallEnabled !== false,
      },
    });
  } catch (error) {
    next(error);
  }
});

/** SuperAdmin-only toggle for website-wide snowfall. */
router.patch("/snowfall", protect, authorize("SuperAdmin"), async (req, res, next) => {
  try {
    if (typeof req.body?.snowfallEnabled !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "snowfallEnabled (boolean) is required",
      });
    }
    const updated = await SiteSettings.findOneAndUpdate(
      { key: "global" },
      { $set: { snowfallEnabled: req.body.snowfallEnabled } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    ).lean();

    res.json({
      success: true,
      data: {
        snowfallEnabled: updated.snowfallEnabled !== false,
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
