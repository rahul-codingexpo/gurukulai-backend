import PastFeeRecord from "./pastFeeRecord.model.js";
import { writeFeeAudit, diffTrackedFields } from "../feeAudit/feeAudit.service.js";

const roundMoney = (n) => Math.round(Number(n || 0) * 100) / 100;

const TRACKED = ["paidAmount", "balance", "invoiceId"];

/**
 * Keep a PastFeeRecord in sync with its linked legacy invoice.
 * The linked invoice is the source of truth once a past due has been billed.
 *
 * - Deleted / Cancelled invoice  -> clear record.invoiceId (past due is billable again)
 * - Otherwise                    -> paidAmount / balance follow invoice.paid / invoice balance
 *
 * Returns { record, changed, changes }. Pass { dryRun: true } to compute without saving.
 */
export async function syncPastFeeFromInvoice(invoice, user, { dryRun = false } = {}) {
  if (!invoice || !invoice.isLegacyDue || !invoice.pastFeeRecordId) {
    return { record: null, changed: false, changes: [] };
  }

  const record = await PastFeeRecord.findById(invoice.pastFeeRecordId);
  if (!record) return { record: null, changed: false, changes: [] };

  const before = record.toObject();
  const invoiceIdStr = String(invoice._id);
  const inactive = invoice.isDeleted === true || invoice.status === "Cancelled";

  if (inactive) {
    if (String(record.invoiceId || "") === invoiceIdStr) {
      record.invoiceId = null;
    }
  } else {
    const due = roundMoney(record.dueAmount);
    const invoiceBalance = Math.max(
      0,
      roundMoney((Number(invoice.amount) || 0) - (Number(invoice.paid) || 0)),
    );
    record.paidAmount = Math.min(due, roundMoney(invoice.paid));
    record.balance = Math.min(due, invoiceBalance);
    record.invoiceId = invoice._id;
  }

  const after = record.toObject();
  const changes = diffTrackedFields(before, after, TRACKED);
  if (!changes.length) return { record, changed: false, changes: [] };

  if (!dryRun) {
    await record.save();
    await writeFeeAudit({
      schoolId: record.schoolId,
      sourceType: "PastFeeRecord",
      sourceId: record._id,
      action: "updated",
      before,
      after,
      changes,
      user,
    });
  }

  return { record, changed: true, changes };
}
