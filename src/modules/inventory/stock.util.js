import mongoose from "mongoose";

export const roleNameOf = (req) => req.user?.roleId?.name;

export const resolveSchoolId = (req) => {
  const role = roleNameOf(req);
  if (role === "SuperAdmin") {
    return (
      req.query.schoolId ||
      req.body?.schoolId ||
      req.params?.schoolId ||
      null
    );
  }
  return req.user?.schoolId?._id || req.user?.schoolId || null;
};

export const requireSchool = (res, schoolId) => {
  if (!schoolId) {
    res.status(400).json({ success: false, message: "schoolId is required" });
    return false;
  }
  return true;
};

export const toObjectId = (value) => {
  if (!value) return null;
  const raw = value._id || value;
  if (raw instanceof mongoose.Types.ObjectId) return raw;
  const str = String(raw);
  if (!mongoose.Types.ObjectId.isValid(str)) return null;
  return new mongoose.Types.ObjectId(str);
};

export const ok = (res, payload = {}) => res.json({ success: true, ...payload });

export const fail = (res, status, message, extra) =>
  res.status(status).json({ success: false, message, ...(extra || {}) });

export const roundQty = (n) => Math.round(Number(n) * 1000) / 1000;
export const roundMoney = (n) => Math.round(Number(n) * 100) / 100;

export const parseDateOnly = (value) => {
  if (!value) return null;
  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const dt = new Date(`${s}T00:00:00.000Z`);
    if (Number.isNaN(dt.getTime())) return null;
    return dt;
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCHours(0, 0, 0, 0);
  return d;
};

/** Convert qty from a unit to base unit using item.conversions. */
export const toBaseQty = (item, qty, unit) => {
  const q = Number(qty) || 0;
  const u = String(unit || item.baseUnit || "").trim();
  if (!u || u === item.baseUnit) return roundQty(q);
  const conv = (item.conversions || []).find(
    (c) => String(c.unit).toLowerCase() === u.toLowerCase(),
  );
  if (!conv || !(Number(conv.factor) > 0)) {
    throw new Error(`Unknown unit "${u}" for item ${item.name || item.sku}`);
  }
  return roundQty(q * Number(conv.factor));
};
