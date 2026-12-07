import StockItem from "./stockItem.model.js";
import StockStore from "./stockStore.model.js";
import StockVendor from "./stockVendor.model.js";
import StockBalance from "./stockBalance.model.js";
import StockPurchaseOrder from "./stockPurchaseOrder.model.js";
import StockGrn from "./stockGrn.model.js";
import StockTransaction from "./stockTransaction.model.js";
import {
  cancelDispatchedTransfer,
  createAndApplyTransaction,
  receiveTransfer,
} from "./stockMovement.service.js";
import {
  fail,
  ok,
  parseDateOnly,
  requireSchool,
  resolveSchoolId,
  roundMoney,
  roundQty,
  toBaseQty,
  toObjectId,
} from "./stock.util.js";

const DEFAULT_STORES = [
  { name: "Main Store", type: "main" },
  { name: "Hostel Store", type: "hostel" },
  { name: "Mess Store", type: "mess" },
  { name: "Lab Store", type: "lab" },
  { name: "Sports Store", type: "sports" },
];

const nextNumber = async (Model, schoolId, prefix, field) => {
  const count = await Model.countDocuments({ schoolId });
  return `${prefix}-${String(count + 1).padStart(5, "0")}`;
};

/* ─── Stores ─── */

export const seedDefaultStores = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const created = [];
    for (const s of DEFAULT_STORES) {
      // eslint-disable-next-line no-await-in-loop
      const doc = await StockStore.findOneAndUpdate(
        { schoolId, name: s.name },
        { $setOnInsert: { schoolId, name: s.name, type: s.type, isActive: true } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
      created.push(doc);
    }
    return ok(res, { data: created, message: "Default stores ready" });
  } catch (err) {
    next(err);
  }
};

export const listStores = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    // auto-seed if empty
    const count = await StockStore.countDocuments({ schoolId });
    if (count === 0) {
      for (const s of DEFAULT_STORES) {
        // eslint-disable-next-line no-await-in-loop
        await StockStore.create({ schoolId, ...s, isActive: true });
      }
    }
    const filter = { schoolId };
    if (req.query.isActive === "true") filter.isActive = true;
    const items = await StockStore.find(filter).sort({ name: 1 }).lean();
    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

export const createStore = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const name = String(req.body?.name || "").trim();
    if (!name) return fail(res, 400, "name is required");
    const doc = await StockStore.create({
      schoolId,
      name,
      type: req.body?.type || "other",
      hostelId: toObjectId(req.body?.hostelId) || null,
      isActive: req.body?.isActive !== false,
      notes: String(req.body?.notes || "").trim(),
    });
    return ok(res, { data: doc, message: "Store created" });
  } catch (err) {
    if (err?.code === 11000) return fail(res, 409, "Store name already exists");
    next(err);
  }
};

export const updateStore = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    const doc = await StockStore.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Store not found");
    if (req.body?.name !== undefined) doc.name = String(req.body.name).trim();
    if (req.body?.type !== undefined) doc.type = req.body.type;
    if (req.body?.hostelId !== undefined) doc.hostelId = toObjectId(req.body.hostelId);
    if (req.body?.isActive !== undefined) doc.isActive = Boolean(req.body.isActive);
    if (req.body?.notes !== undefined) doc.notes = String(req.body.notes || "").trim();
    await doc.save();
    return ok(res, { data: doc, message: "Store updated" });
  } catch (err) {
    if (err?.code === 11000) return fail(res, 409, "Store name already exists");
    next(err);
  }
};

/* ─── Items ─── */

export const listItems = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId };
    if (req.query.isActive === "true") filter.isActive = true;
    if (req.query.category) filter.category = String(req.query.category);
    if (req.query.search) {
      const q = String(req.query.search).trim();
      filter.$or = [
        { name: new RegExp(q, "i") },
        { sku: new RegExp(q, "i") },
      ];
    }
    const items = await StockItem.find(filter).sort({ name: 1 }).limit(500).lean();
    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

export const createItem = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const name = String(req.body?.name || "").trim();
    let sku = String(req.body?.sku || "").trim();
    const baseUnit = String(req.body?.baseUnit || "pcs").trim();
    if (!name) return fail(res, 400, "name is required");
    if (!sku) {
      sku = await nextNumber(StockItem, schoolId, "SKU", "sku");
    }

    const doc = await StockItem.create({
      schoolId,
      name,
      sku,
      category: String(req.body?.category || "").trim(),
      subCategory: String(req.body?.subCategory || "").trim(),
      baseUnit,
      conversions: Array.isArray(req.body?.conversions) ? req.body.conversions : [],
      minLevel: Number(req.body?.minLevel) || 0,
      maxLevel: Number(req.body?.maxLevel) || 0,
      reorderLevel: Number(req.body?.reorderLevel) || 0,
      trackBatch: Boolean(req.body?.trackBatch),
      trackExpiry: Boolean(req.body?.trackExpiry),
      isActive: req.body?.isActive !== false,
      notes: String(req.body?.notes || "").trim(),
      createdBy: req.user?._id || null,
    });
    return ok(res, { data: doc, message: "Item created" });
  } catch (err) {
    if (err?.code === 11000) return fail(res, 409, "SKU already exists");
    next(err);
  }
};

export const updateItem = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    const doc = await StockItem.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Item not found");

    const fields = [
      "name", "sku", "category", "subCategory", "baseUnit", "notes",
    ];
    for (const f of fields) {
      if (req.body?.[f] !== undefined) doc[f] = String(req.body[f] || "").trim();
    }
    if (req.body?.conversions !== undefined) doc.conversions = req.body.conversions;
    if (req.body?.minLevel !== undefined) doc.minLevel = Number(req.body.minLevel) || 0;
    if (req.body?.maxLevel !== undefined) doc.maxLevel = Number(req.body.maxLevel) || 0;
    if (req.body?.reorderLevel !== undefined) {
      doc.reorderLevel = Number(req.body.reorderLevel) || 0;
    }
    if (req.body?.trackBatch !== undefined) doc.trackBatch = Boolean(req.body.trackBatch);
    if (req.body?.trackExpiry !== undefined) doc.trackExpiry = Boolean(req.body.trackExpiry);
    if (req.body?.isActive !== undefined) doc.isActive = Boolean(req.body.isActive);
    await doc.save();
    return ok(res, { data: doc, message: "Item updated" });
  } catch (err) {
    if (err?.code === 11000) return fail(res, 409, "SKU already exists");
    next(err);
  }
};

/* ─── Vendors ─── */

export const listVendors = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId };
    if (req.query.isActive === "true") filter.isActive = true;
    const items = await StockVendor.find(filter).sort({ name: 1 }).lean();
    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

export const createVendor = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const name = String(req.body?.name || "").trim();
    if (!name) return fail(res, 400, "name is required");
    const doc = await StockVendor.create({
      schoolId,
      name,
      phone: String(req.body?.phone || "").trim(),
      email: String(req.body?.email || "").trim(),
      gstin: String(req.body?.gstin || "").trim(),
      address: String(req.body?.address || "").trim(),
      isActive: req.body?.isActive !== false,
      notes: String(req.body?.notes || "").trim(),
    });
    return ok(res, { data: doc, message: "Vendor created" });
  } catch (err) {
    next(err);
  }
};

export const updateVendor = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    const doc = await StockVendor.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "Vendor not found");
    for (const f of ["name", "phone", "email", "gstin", "address", "notes"]) {
      if (req.body?.[f] !== undefined) doc[f] = String(req.body[f] || "").trim();
    }
    if (req.body?.isActive !== undefined) doc.isActive = Boolean(req.body.isActive);
    await doc.save();
    return ok(res, { data: doc, message: "Vendor updated" });
  } catch (err) {
    next(err);
  }
};

/* ─── Balances / alerts ─── */

export const listStockBalances = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId, qty: { $gt: 0 } };
    if (req.query.includeZero === "true" || req.query.out === "true") delete filter.qty;
    if (req.query.storeId) filter.storeId = toObjectId(req.query.storeId);
    if (req.query.itemId) filter.itemId = toObjectId(req.query.itemId);

    let items = await StockBalance.find(filter)
      .populate("itemId", "name sku category baseUnit minLevel reorderLevel trackBatch trackExpiry")
      .populate("storeId", "name type")
      .lean();

    if (req.query.low === "true") {
      items = items.filter((b) => {
        const min = Number(b.itemId?.minLevel || b.itemId?.reorderLevel || 0);
        return min > 0 && b.qty > 0 && b.qty <= min;
      });
    }
    if (req.query.out === "true") {
      items = items.filter((b) => !(b.qty > 0));
    }
    if (req.query.expirySoon === "true") {
      const in30 = new Date();
      in30.setUTCDate(in30.getUTCDate() + 30);
      items = items.filter(
        (b) => b.expiryDate && new Date(b.expiryDate) <= in30,
      );
    }

    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

export const getStockAlerts = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;

    const [itemsCount, balances, expirySoon] = await Promise.all([
      StockItem.countDocuments({ schoolId, isActive: true }),
      StockBalance.find({ schoolId })
        .populate("itemId", "name sku minLevel reorderLevel")
        .populate("storeId", "name")
        .lean(),
      StockBalance.find({
        schoolId,
        expiryDate: {
          $ne: null,
          $lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
        qty: { $gt: 0 },
      })
        .populate("itemId", "name sku")
        .populate("storeId", "name")
        .lean(),
    ]);

    const low = [];
    const out = [];
    let valuation = 0;

    // aggregate qty by item for level checks
    const byItem = new Map();
    for (const b of balances) {
      valuation += roundMoney((b.qty || 0) * (b.avgRate || 0));
      const id = String(b.itemId?._id || b.itemId);
      if (!byItem.has(id)) {
        byItem.set(id, { item: b.itemId, qty: 0 });
      }
      byItem.get(id).qty += b.qty || 0;
    }

    for (const { item, qty } of byItem.values()) {
      if (!item) continue;
      const min = Number(item.minLevel || 0);
      const reorder = Number(item.reorderLevel || 0);
      if (!(qty > 0)) out.push({ item, qty });
      else if ((min > 0 && qty <= min) || (reorder > 0 && qty <= reorder)) {
        low.push({ item, qty, minLevel: min, reorderLevel: reorder });
      }
    }

    return ok(res, {
      data: {
        itemsCount,
        valuation: roundMoney(valuation),
        lowStock: low,
        outOfStock: out,
        expirySoon,
        reorderSuggestions: low,
      },
    });
  } catch (err) {
    next(err);
  }
};

/* ─── Purchase orders ─── */

export const listPurchaseOrders = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId };
    if (req.query.status) filter.status = String(req.query.status);
    const items = await StockPurchaseOrder.find(filter)
      .populate("vendorId", "name phone")
      .populate("storeId", "name")
      .populate("lines.itemId", "name sku baseUnit")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

export const createPurchaseOrder = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const vendorId = toObjectId(req.body?.vendorId);
    const storeId = toObjectId(req.body?.storeId);
    const lines = Array.isArray(req.body?.lines) ? req.body.lines : [];
    if (!vendorId || !storeId) return fail(res, 400, "vendorId and storeId are required");
    if (!lines.length) return fail(res, 400, "lines are required");

    const poNumber =
      String(req.body?.poNumber || "").trim() ||
      (await nextNumber(StockPurchaseOrder, schoolId, "PO", "poNumber"));

    const doc = await StockPurchaseOrder.create({
      schoolId,
      vendorId,
      storeId,
      poNumber,
      status: "Draft",
      lines: lines.map((l) => ({
        itemId: toObjectId(l.itemId),
        qty: Number(l.qty) || 0,
        rate: Number(l.rate) || 0,
        gstPercent: Number(l.gstPercent) || 0,
        receivedQty: 0,
      })),
      notes: String(req.body?.notes || "").trim(),
      createdBy: req.user?._id || null,
    });

    const populated = await StockPurchaseOrder.findById(doc._id)
      .populate("vendorId", "name")
      .populate("storeId", "name")
      .populate("lines.itemId", "name sku")
      .lean();
    return ok(res, { data: populated, message: "Purchase order created" });
  } catch (err) {
    if (err?.code === 11000) return fail(res, 409, "PO number already exists");
    next(err);
  }
};

export const approvePurchaseOrder = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    const doc = await StockPurchaseOrder.findOne({ _id: id, schoolId });
    if (!doc) return fail(res, 404, "PO not found");
    if (!["Draft", "Ordered"].includes(doc.status)) {
      return fail(res, 400, `Cannot approve PO in status ${doc.status}`);
    }
    doc.status = "Approved";
    doc.approvedBy = req.user?._id || null;
    doc.approvedAt = new Date();
    await doc.save();
    return ok(res, { data: doc, message: "PO approved" });
  } catch (err) {
    next(err);
  }
};

/* ─── GRN ─── */

export const listGrns = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId };
    if (req.query.poId) filter.poId = toObjectId(req.query.poId);
    const items = await StockGrn.find(filter)
      .populate("poId", "poNumber status")
      .populate("storeId", "name")
      .populate("lines.itemId", "name sku")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

export const createGrn = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const storeId = toObjectId(req.body?.storeId);
    const poId = toObjectId(req.body?.poId);
    const lines = Array.isArray(req.body?.lines) ? req.body.lines : [];
    if (!storeId) return fail(res, 400, "storeId is required");
    if (!lines.length) return fail(res, 400, "lines are required");

    let po = null;
    if (poId) {
      po = await StockPurchaseOrder.findOne({ _id: poId, schoolId });
      if (!po) return fail(res, 404, "PO not found");
      if (!["Approved", "Ordered", "Partial"].includes(po.status)) {
        return fail(res, 400, `PO status ${po.status} cannot receive GRN`);
      }
    }

    const grnNumber =
      String(req.body?.grnNumber || "").trim() ||
      (await nextNumber(StockGrn, schoolId, "GRN", "grnNumber"));

    const normalizedLines = [];
    for (const l of lines) {
      const itemId = toObjectId(l.itemId);
      const receivedQty = roundQty(Number(l.receivedQty) || 0);
      if (!itemId || !(receivedQty > 0)) continue;
      const item = await StockItem.findOne({ _id: itemId, schoolId }).lean();
      if (!item) return fail(res, 400, "Invalid item in GRN lines");
      if (item.trackBatch && !String(l.batchNo || "").trim()) {
        return fail(res, 400, `Batch required for ${item.name}`);
      }
      if (item.trackExpiry && !l.expiryDate) {
        return fail(res, 400, `Expiry required for ${item.name}`);
      }
      normalizedLines.push({
        itemId,
        poLineId: toObjectId(l.poLineId),
        orderedQty: Number(l.orderedQty) || 0,
        receivedQty,
        rate: Number(l.rate) || 0,
        batchNo: String(l.batchNo || "").trim(),
        expiryDate: parseDateOnly(l.expiryDate),
      });
    }
    if (!normalizedLines.length) return fail(res, 400, "No valid GRN lines");

    const txn = await createAndApplyTransaction({
      schoolId,
      type: "IN",
      status: "Posted",
      toStoreId: storeId,
      lines: normalizedLines.map((l) => ({
        itemId: l.itemId,
        qty: l.receivedQty,
        rate: l.rate,
        batchNo: l.batchNo,
        expiryDate: l.expiryDate,
      })),
      purpose: "GRN",
      refType: po ? "StockPurchaseOrder" : "StockGrn",
      refId: po?._id || null,
      notes: String(req.body?.notes || "").trim(),
      createdBy: req.user?._id || null,
    });

    const grn = await StockGrn.create({
      schoolId,
      poId: po?._id || null,
      storeId,
      grnNumber,
      status: "Posted",
      lines: normalizedLines,
      notes: String(req.body?.notes || "").trim(),
      postedBy: req.user?._id || null,
      postedAt: new Date(),
      transactionId: txn._id,
    });

    if (po) {
      for (const gl of normalizedLines) {
        const line = po.lines.id(gl.poLineId) ||
          po.lines.find((x) => String(x.itemId) === String(gl.itemId));
        if (line) {
          line.receivedQty = roundQty((line.receivedQty || 0) + gl.receivedQty);
        }
      }
      const allReceived = po.lines.every(
        (l) => (l.receivedQty || 0) >= (l.qty || 0) - 0.0001,
      );
      const anyReceived = po.lines.some((l) => (l.receivedQty || 0) > 0);
      po.status = allReceived ? "Received" : anyReceived ? "Partial" : po.status;
      await po.save();
    }

    const populated = await StockGrn.findById(grn._id)
      .populate("storeId", "name")
      .populate("lines.itemId", "name sku")
      .lean();
    return ok(res, { data: populated, message: "GRN posted — stock updated" });
  } catch (err) {
    if (err?.code === 11000) return fail(res, 409, "GRN number already exists");
    return fail(res, 400, err.message || "GRN failed");
  }
};

/* ─── Transactions ─── */

export const listTransactions = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const filter = { schoolId };
    if (req.query.type) filter.type = String(req.query.type);
    if (req.query.status) filter.status = String(req.query.status);
    const items = await StockTransaction.find(filter)
      .populate("fromStoreId", "name")
      .populate("toStoreId", "name")
      .populate("lines.itemId", "name sku baseUnit")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return ok(res, { data: items });
  } catch (err) {
    next(err);
  }
};

export const createTransaction = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const type = String(req.body?.type || "").trim().toUpperCase();
    const linesIn = Array.isArray(req.body?.lines) ? req.body.lines : [];
    if (!["IN", "ISSUE", "TRANSFER", "RETURN", "DAMAGE", "ADJUST"].includes(type)) {
      return fail(res, 400, "Invalid transaction type");
    }
    if (!linesIn.length) return fail(res, 400, "lines are required");

    const lines = [];
    for (const l of linesIn) {
      const itemId = toObjectId(l.itemId);
      if (!itemId) continue;
      const item = await StockItem.findOne({ _id: itemId, schoolId });
      if (!item) return fail(res, 400, "Invalid item");
      let qty = Number(l.qty) || 0;
      if (l.unit) {
        try {
          qty = toBaseQty(item, qty, l.unit);
        } catch (e) {
          return fail(res, 400, e.message);
        }
      }
      lines.push({
        itemId,
        qty: Math.abs(qty),
        signedQty: type === "ADJUST" ? Number(l.signedQty ?? l.qty) || 0 : undefined,
        rate: Number(l.rate) || 0,
        batchNo: String(l.batchNo || "").trim(),
        expiryDate: parseDateOnly(l.expiryDate),
      });
    }

    // Phase 1: two-step transfer (Dispatched → Received) unless confirmReceive: true
    const confirmReceive = req.body?.confirmReceive === true;
    let status = "Posted";
    if (type === "TRANSFER") {
      status = confirmReceive ? "Posted" : "Dispatched";
    }

    const txn = await createAndApplyTransaction({
      schoolId,
      type,
      status,
      fromStoreId: toObjectId(req.body?.fromStoreId),
      toStoreId: toObjectId(req.body?.toStoreId),
      lines,
      purpose: String(req.body?.purpose || "").trim(),
      issuedBy: String(req.body?.issuedBy || "").trim(),
      receivedBy: String(req.body?.receivedBy || "").trim(),
      department: String(req.body?.department || "").trim(),
      hostelId: toObjectId(req.body?.hostelId),
      notes: String(req.body?.notes || "").trim(),
      createdBy: req.user?._id || null,
    });

    return ok(res, { data: txn, message: "Transaction posted" });
  } catch (err) {
    return fail(res, 400, err.message || "Transaction failed");
  }
};

export const receiveTransferTxn = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    const txn = await receiveTransfer({
      schoolId,
      transactionId: id,
      receivedBy: String(req.body?.receivedBy || "").trim(),
    });
    return ok(res, { data: txn, message: "Transfer received" });
  } catch (err) {
    return fail(res, 400, err.message || "Receive failed");
  }
};

export const cancelTransferTxn = async (req, res, next) => {
  try {
    const schoolId = resolveSchoolId(req);
    if (!requireSchool(res, schoolId)) return;
    const id = toObjectId(req.params.id);
    const txn = await cancelDispatchedTransfer({ schoolId, transactionId: id });
    return ok(res, { data: txn, message: "Transfer cancelled" });
  } catch (err) {
    return fail(res, 400, err.message || "Cancel failed");
  }
};
