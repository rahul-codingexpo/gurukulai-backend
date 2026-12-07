/**
 * One-time repair: sync every PastFeeRecord with its linked legacy fee invoice,
 * so past dues whose invoice was already paid become Paid (balance 0).
 *
 * Usage (from gurukulai-backend root):
 *   node scripts/syncPastFeeFromInvoices.js --dry-run   # preview only
 *   node scripts/syncPastFeeFromInvoices.js             # apply
 */
import mongoose from "mongoose";
import dotenv from "dotenv";

import FeeInvoice from "../src/modules/accounting/feeInvoice.model.js";
import PastFeeRecord from "../src/modules/accounting/pastFees/pastFeeRecord.model.js";
import { syncPastFeeFromInvoice } from "../src/modules/accounting/pastFees/pastFeeSync.service.js";

dotenv.config();

const dryRun = process.argv.includes("--dry-run");

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error("MONGO_URI is not set in .env");
  process.exit(1);
}

async function main() {
  await mongoose.connect(uri);
  console.log(`Connected. Mode: ${dryRun ? "DRY RUN (no writes)" : "APPLY"}`);

  const invoices = new Map();

  const legacyInvoices = await FeeInvoice.find({
    isLegacyDue: true,
    pastFeeRecordId: { $ne: null },
  });
  legacyInvoices.forEach((inv) => invoices.set(String(inv._id), inv));

  const linkedRecords = await PastFeeRecord.find({ invoiceId: { $ne: null } }).select("invoiceId");
  const missingIds = linkedRecords
    .map((r) => String(r.invoiceId))
    .filter((id) => !invoices.has(id));
  if (missingIds.length) {
    const extra = await FeeInvoice.find({ _id: { $in: missingIds } });
    extra.forEach((inv) => {
      if (inv.isLegacyDue && inv.pastFeeRecordId) invoices.set(String(inv._id), inv);
    });
  }

  // Inactive (deleted/cancelled) invoices first, so an active invoice wins for a record.
  const isInactive = (inv) => inv.isDeleted === true || inv.status === "Cancelled";
  const ordered = [...invoices.values()].sort((a, b) => Number(isInactive(b)) - Number(isInactive(a)));

  let changedCount = 0;
  for (const inv of ordered) {
    const { record, changed, changes } = await syncPastFeeFromInvoice(inv, null, { dryRun });
    if (!changed) continue;
    changedCount += 1;
    const desc = changes.map((c) => `${c.field}: ${c.oldValue} -> ${c.newValue}`).join(", ");
    console.log(
      `${dryRun ? "[would update]" : "[updated]"} ${record.studentName} (${record.admissionNumber}) invoice ${inv.invoiceNumber || inv._id} -> ${desc}`,
    );
  }

  console.log(`Done. Checked ${ordered.length} legacy invoice(s); ${changedCount} record(s) ${dryRun ? "would change" : "updated"}.`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
