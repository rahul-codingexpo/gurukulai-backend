/**
 * Seed demo Stock & Inventory data for Gurukul School Dev Test.
 *
 * Usage (from gurukulai-backend root):
 *   node scripts/seedStockDemo.js
 *
 * Idempotent: removes prior seed-demo stock rows for that school, then recreates.
 * Run this BEFORE seedHostelDemo.js so mess can link stockItemId.
 */
import mongoose from "mongoose";
import dotenv from "dotenv";

import School from "../src/modules/school/school.model.js";
import StockItem from "../src/modules/inventory/stockItem.model.js";
import StockStore from "../src/modules/inventory/stockStore.model.js";
import StockVendor from "../src/modules/inventory/stockVendor.model.js";
import StockBalance from "../src/modules/inventory/stockBalance.model.js";
import StockPurchaseOrder from "../src/modules/inventory/stockPurchaseOrder.model.js";
import StockGrn from "../src/modules/inventory/stockGrn.model.js";
import StockTransaction from "../src/modules/inventory/stockTransaction.model.js";
import InventoryExpense from "../src/modules/inventory/inventoryExpense.model.js";
import { createAndApplyTransaction } from "../src/modules/inventory/stockMovement.service.js";

dotenv.config();

const SEED_TAG = "seed-demo";
const DEMO_VENDOR_NAME = "Demo Supplier Co.";
const DEMO_SKU_PREFIX = "DEMO-";

const DEFAULT_STORES = [
  { name: "Main Store", type: "main" },
  { name: "Hostel Store", type: "hostel" },
  { name: "Mess Store", type: "mess" },
  { name: "Lab Store", type: "lab" },
  { name: "Sports Store", type: "sports" },
];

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

/* ─── Clear prior demo stock ─── */
const oldItems = await StockItem.find({
  schoolId,
  $or: [{ notes: SEED_TAG }, { sku: new RegExp(`^${DEMO_SKU_PREFIX}`) }],
})
  .select("_id")
  .lean();
const oldItemIds = oldItems.map((i) => i._id);

const oldVendors = await StockVendor.find({
  schoolId,
  $or: [{ notes: SEED_TAG }, { name: DEMO_VENDOR_NAME }],
})
  .select("_id")
  .lean();
const oldVendorIds = oldVendors.map((v) => v._id);

const oldPos = await StockPurchaseOrder.find({
  schoolId,
  $or: [{ notes: SEED_TAG }, { vendorId: { $in: oldVendorIds } }],
})
  .select("_id")
  .lean();
const oldPoIds = oldPos.map((p) => p._id);

if (oldItemIds.length || oldPoIds.length || oldVendorIds.length) {
  await StockGrn.deleteMany({
    schoolId,
    $or: [{ notes: SEED_TAG }, { poId: { $in: oldPoIds } }],
  });
  await StockPurchaseOrder.deleteMany({
    schoolId,
    $or: [{ notes: SEED_TAG }, { _id: { $in: oldPoIds } }],
  });
  await StockTransaction.deleteMany({
    schoolId,
    $or: [
      { notes: SEED_TAG },
      { "lines.itemId": { $in: oldItemIds } },
    ],
  });
  if (oldItemIds.length) {
    await StockBalance.deleteMany({ schoolId, itemId: { $in: oldItemIds } });
    await StockItem.deleteMany({ _id: { $in: oldItemIds } });
  }
  if (oldVendorIds.length) {
    await StockVendor.deleteMany({ _id: { $in: oldVendorIds } });
  }
  await InventoryExpense.deleteMany({ schoolId, notes: SEED_TAG });
  console.log("Cleared previous seed-demo stock data.");
}

/* ─── Stores ─── */
const storesByType = {};
for (const s of DEFAULT_STORES) {
  const doc = await StockStore.findOneAndUpdate(
    { schoolId, name: s.name },
    {
      $setOnInsert: {
        schoolId,
        name: s.name,
        type: s.type,
        isActive: true,
        notes: SEED_TAG,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  storesByType[s.type] = doc;
}
const mainStore = storesByType.main;
const messStore = storesByType.mess;
console.log(`Stores ready: ${Object.keys(storesByType).length}`);

/* ─── Items ─── */
const itemDefs = [
  {
    name: "Rice 25kg",
    sku: "DEMO-RICE",
    category: "Mess",
    baseUnit: "kg",
    minLevel: 20,
    reorderLevel: 40,
    trackBatch: false,
    trackExpiry: false,
  },
  {
    name: "Toor Dal",
    sku: "DEMO-DAL",
    category: "Mess",
    baseUnit: "kg",
    minLevel: 10,
    reorderLevel: 20,
    trackBatch: false,
    trackExpiry: false,
  },
  {
    name: "Cooking Oil",
    sku: "DEMO-OIL",
    category: "Mess",
    baseUnit: "ltr",
    minLevel: 5,
    reorderLevel: 10,
    trackBatch: true,
    trackExpiry: true,
  },
  {
    name: "Notebook A4",
    sku: "DEMO-NOTEBOOK",
    category: "Stationery",
    baseUnit: "pcs",
    minLevel: 50,
    reorderLevel: 100,
    trackBatch: false,
    trackExpiry: false,
  },
  {
    name: "Football",
    sku: "DEMO-FOOTBALL",
    category: "Sports",
    baseUnit: "pcs",
    minLevel: 2,
    reorderLevel: 5,
    trackBatch: false,
    trackExpiry: false,
  },
];

const itemsBySku = {};
for (const def of itemDefs) {
  const doc = await StockItem.create({
    schoolId,
    ...def,
    maxLevel: 0,
    isActive: true,
    notes: SEED_TAG,
  });
  itemsBySku[def.sku] = doc;
}
console.log(`Items: ${Object.keys(itemsBySku).length}`);

/* ─── Vendor ─── */
const vendor = await StockVendor.create({
  schoolId,
  name: DEMO_VENDOR_NAME,
  phone: "9876543210",
  email: "demo.supplier@example.com",
  gstin: "27AAAAA0000A1Z5",
  address: "Demo Industrial Area",
  isActive: true,
  notes: SEED_TAG,
});
console.log(`Vendor: ${vendor.name}`);

/* ─── PO (Approved) ─── */
const rice = itemsBySku["DEMO-RICE"];
const dal = itemsBySku["DEMO-DAL"];
const oil = itemsBySku["DEMO-OIL"];
const notebook = itemsBySku["DEMO-NOTEBOOK"];

const po = await StockPurchaseOrder.create({
  schoolId,
  vendorId: vendor._id,
  storeId: mainStore._id,
  poNumber: "DEMO-PO-00001",
  status: "Approved",
  approvedAt: new Date(),
  notes: SEED_TAG,
  lines: [
    { itemId: rice._id, qty: 100, rate: 45, gstPercent: 5, receivedQty: 0 },
    { itemId: dal._id, qty: 40, rate: 120, gstPercent: 5, receivedQty: 0 },
    { itemId: oil._id, qty: 20, rate: 160, gstPercent: 12, receivedQty: 0 },
    { itemId: notebook._id, qty: 200, rate: 25, gstPercent: 0, receivedQty: 0 },
  ],
});
console.log(`PO: ${po.poNumber} (${po.status})`);

/* ─── GRN 1: partial rice (50 of 100) + full dal ─── */
const expiryOil = new Date();
expiryOil.setUTCMonth(expiryOil.getUTCMonth() + 6);
expiryOil.setUTCHours(0, 0, 0, 0);

const grn1Lines = [
  {
    itemId: rice._id,
    poLineId: po.lines[0]._id,
    orderedQty: 100,
    receivedQty: 50,
    rate: 45,
    batchNo: "",
    expiryDate: null,
  },
  {
    itemId: dal._id,
    poLineId: po.lines[1]._id,
    orderedQty: 40,
    receivedQty: 40,
    rate: 120,
    batchNo: "",
    expiryDate: null,
  },
];

const txnGrn1 = await createAndApplyTransaction({
  schoolId,
  type: "IN",
  status: "Posted",
  toStoreId: mainStore._id,
  lines: grn1Lines.map((l) => ({
    itemId: l.itemId,
    qty: l.receivedQty,
    rate: l.rate,
    batchNo: l.batchNo,
    expiryDate: l.expiryDate,
  })),
  purpose: "GRN",
  refType: "StockPurchaseOrder",
  refId: po._id,
  notes: SEED_TAG,
});

await StockGrn.create({
  schoolId,
  poId: po._id,
  storeId: mainStore._id,
  grnNumber: "DEMO-GRN-00001",
  status: "Posted",
  lines: grn1Lines,
  notes: SEED_TAG,
  postedAt: new Date(),
  transactionId: txnGrn1._id,
});

po.lines[0].receivedQty = 50;
po.lines[1].receivedQty = 40;
po.status = "Partial";
await po.save();
console.log("GRN-00001 posted (partial rice + full dal)");

/* ─── GRN 2: remaining rice + oil (batch) + notebooks ─── */
const grn2Lines = [
  {
    itemId: rice._id,
    poLineId: po.lines[0]._id,
    orderedQty: 100,
    receivedQty: 50,
    rate: 45,
    batchNo: "",
    expiryDate: null,
  },
  {
    itemId: oil._id,
    poLineId: po.lines[2]._id,
    orderedQty: 20,
    receivedQty: 20,
    rate: 160,
    batchNo: "OIL-BATCH-01",
    expiryDate: expiryOil,
  },
  {
    itemId: notebook._id,
    poLineId: po.lines[3]._id,
    orderedQty: 200,
    receivedQty: 200,
    rate: 25,
    batchNo: "",
    expiryDate: null,
  },
];

const txnGrn2 = await createAndApplyTransaction({
  schoolId,
  type: "IN",
  status: "Posted",
  toStoreId: mainStore._id,
  lines: grn2Lines.map((l) => ({
    itemId: l.itemId,
    qty: l.receivedQty,
    rate: l.rate,
    batchNo: l.batchNo,
    expiryDate: l.expiryDate,
  })),
  purpose: "GRN",
  refType: "StockPurchaseOrder",
  refId: po._id,
  notes: SEED_TAG,
});

await StockGrn.create({
  schoolId,
  poId: po._id,
  storeId: mainStore._id,
  grnNumber: "DEMO-GRN-00002",
  status: "Posted",
  lines: grn2Lines,
  notes: SEED_TAG,
  postedAt: new Date(),
  transactionId: txnGrn2._id,
});

po.lines[0].receivedQty = 100;
po.lines[2].receivedQty = 20;
po.lines[3].receivedQty = 200;
po.status = "Received";
await po.save();
console.log("GRN-00002 posted (remaining lines) → PO Received");

/* ─── Manual IN: Football into Sports store ─── */
const football = itemsBySku["DEMO-FOOTBALL"];
const sportsStore = storesByType.sports;
await createAndApplyTransaction({
  schoolId,
  type: "IN",
  status: "Posted",
  toStoreId: sportsStore._id,
  lines: [{ itemId: football._id, qty: 8, rate: 450, batchNo: "" }],
  purpose: "Manual demo stock-in",
  notes: SEED_TAG,
});
console.log("Manual IN: 8 Footballs → Sports Store");

/* ─── ISSUE: 10 kg rice from Main for Mess ─── */
await createAndApplyTransaction({
  schoolId,
  type: "ISSUE",
  status: "Posted",
  fromStoreId: mainStore._id,
  lines: [{ itemId: rice._id, qty: 10, rate: 0, batchNo: "" }],
  purpose: "Mess kitchen issue",
  notes: SEED_TAG,
});
console.log("ISSUE: 10 kg Rice from Main (purpose Mess)");

/* ─── TRANSFER Dispatched: 15 kg dal Main → Mess (Receive in UI) ─── */
const transferTxn = await createAndApplyTransaction({
  schoolId,
  type: "TRANSFER",
  status: "Dispatched",
  fromStoreId: mainStore._id,
  toStoreId: messStore._id,
  lines: [{ itemId: dal._id, qty: 15, rate: 0, batchNo: "" }],
  purpose: "Transfer to Mess Store",
  notes: SEED_TAG,
});
console.log(
  `TRANSFER Dispatched: 15 kg Dal Main→Mess (txn ${transferTxn._id}) — Receive in UI`,
);

/* ─── Expense ─── */
const today = new Date();
today.setUTCHours(0, 0, 0, 0);
await InventoryExpense.create({
  schoolId,
  expenseType: "Transport",
  date: today,
  amount: 750,
  personName: "Demo Driver",
  notes: SEED_TAG,
});
console.log("Expense: Transport ₹750");

const balances = await StockBalance.find({ schoolId, itemId: { $in: Object.values(itemsBySku).map((i) => i._id) } }).lean();
const valuation = balances.reduce((s, b) => s + (b.qty || 0) * (b.avgRate || 0), 0);

console.log("\n--- Stock seed summary ---");
console.log(`School: ${school.name}`);
console.log(`Items: ${itemDefs.map((d) => d.sku).join(", ")}`);
console.log(`Vendor: ${DEMO_VENDOR_NAME}`);
console.log(`PO: DEMO-PO-00001 → Received | GRNs: 2`);
console.log(`Balance rows: ${balances.length} | Approx value: ₹${valuation.toFixed(0)}`);
console.log(`Pending transfer to receive: ${transferTxn._id}`);
console.log("Done. Open Stock & Inventory in the UI.");

await mongoose.disconnect();
process.exit(0);
