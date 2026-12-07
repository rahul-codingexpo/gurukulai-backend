import StockBalance from "./stockBalance.model.js";
import StockTransaction from "./stockTransaction.model.js";
import { roundMoney, roundQty } from "./stock.util.js";

const batchKey = (batchNo) => String(batchNo || "").trim();

/**
 * Apply a signed qty change to a balance row (moving average on positive IN).
 * deltaQty > 0 increases; < 0 decreases.
 */
export const applyBalanceDelta = async ({
  schoolId,
  storeId,
  itemId,
  batchNo = "",
  expiryDate = null,
  deltaQty,
  rate = 0,
  session,
}) => {
  const qty = roundQty(deltaQty);
  if (!qty) return null;

  const filter = {
    schoolId,
    storeId,
    itemId,
    batchNo: batchKey(batchNo),
  };

  let bal = await StockBalance.findOne(filter).session(session || null);
  if (!bal) {
    if (qty < 0) {
      throw new Error("Insufficient stock");
    }
    bal = new StockBalance({
      schoolId,
      storeId,
      itemId,
      batchNo: batchKey(batchNo),
      expiryDate: expiryDate || null,
      qty: 0,
      avgRate: 0,
    });
  }

  if (qty > 0) {
    const newQty = roundQty(bal.qty + qty);
    const incomingRate = Number(rate) || 0;
    if (incomingRate > 0 && newQty > 0) {
      bal.avgRate = roundMoney(
        (bal.qty * bal.avgRate + qty * incomingRate) / newQty,
      );
    }
    bal.qty = newQty;
    if (expiryDate) bal.expiryDate = expiryDate;
  } else {
    const next = roundQty(bal.qty + qty);
    if (next < -0.0001) {
      throw new Error("Insufficient stock");
    }
    bal.qty = Math.max(0, next);
  }

  await bal.save(session ? { session } : undefined);
  return bal;
};

/**
 * Create a stock transaction and apply balance movements.
 * For TRANSFER with status Dispatched: only deduct fromStore.
 * For TRANSFER Received / confirm: add to toStore.
 */
export const createAndApplyTransaction = async ({
  schoolId,
  type,
  status = "Posted",
  fromStoreId = null,
  toStoreId = null,
  lines = [],
  purpose = "",
  issuedBy = "",
  receivedBy = "",
  department = "",
  hostelId = null,
  refType = "",
  refId = null,
  notes = "",
  createdBy = null,
}) => {
  if (!Array.isArray(lines) || !lines.length) {
    throw new Error("lines are required");
  }

  const normalized = lines.map((l) => ({
    itemId: l.itemId,
    qty: roundQty(Math.abs(Number(l.qty) || 0)),
    rate: Number(l.rate) || 0,
    batchNo: batchKey(l.batchNo),
    expiryDate: l.expiryDate || null,
  }));

  if (normalized.some((l) => !(l.qty > 0))) {
    throw new Error("Each line qty must be > 0");
  }

  const txn = await StockTransaction.create({
    schoolId,
    type,
    status,
    fromStoreId,
    toStoreId,
    lines: normalized,
    purpose,
    issuedBy,
    receivedBy,
    department,
    hostelId,
    refType,
    refId,
    notes,
    createdBy,
  });

  try {
    if (type === "IN" || type === "RETURN") {
      const storeId = toStoreId || fromStoreId;
      if (!storeId) throw new Error("storeId required for stock in");
      for (const line of normalized) {
        // eslint-disable-next-line no-await-in-loop
        await applyBalanceDelta({
          schoolId,
          storeId,
          itemId: line.itemId,
          batchNo: line.batchNo,
          expiryDate: line.expiryDate,
          deltaQty: line.qty,
          rate: line.rate,
        });
      }
    } else if (type === "ISSUE" || type === "DAMAGE") {
      if (!fromStoreId) throw new Error("fromStoreId required");
      for (const line of normalized) {
        // eslint-disable-next-line no-await-in-loop
        await applyBalanceDelta({
          schoolId,
          storeId: fromStoreId,
          itemId: line.itemId,
          batchNo: line.batchNo,
          expiryDate: line.expiryDate,
          deltaQty: -line.qty,
          rate: line.rate,
        });
      }
    } else if (type === "ADJUST") {
      // qty in line is absolute target delta (positive or use signed via notes) — treat as set delta from payload.signedQty
      const storeId = toStoreId || fromStoreId;
      if (!storeId) throw new Error("storeId required for adjust");
      for (const line of lines) {
        const delta = roundQty(Number(line.signedQty ?? line.qty) || 0);
        if (!delta) continue;
        // eslint-disable-next-line no-await-in-loop
        await applyBalanceDelta({
          schoolId,
          storeId,
          itemId: line.itemId,
          batchNo: batchKey(line.batchNo),
          expiryDate: line.expiryDate || null,
          deltaQty: delta,
          rate: Number(line.rate) || 0,
        });
      }
    } else if (type === "TRANSFER") {
      if (!fromStoreId || !toStoreId) {
        throw new Error("fromStoreId and toStoreId required for transfer");
      }
      if (status === "Dispatched" || status === "Posted") {
        for (const line of normalized) {
          // eslint-disable-next-line no-await-in-loop
          await applyBalanceDelta({
            schoolId,
            storeId: fromStoreId,
            itemId: line.itemId,
            batchNo: line.batchNo,
            expiryDate: line.expiryDate,
            deltaQty: -line.qty,
            rate: line.rate,
          });
        }
        if (status === "Posted") {
          // instant transfer: also credit destination
          for (const line of normalized) {
            // eslint-disable-next-line no-await-in-loop
            await applyBalanceDelta({
              schoolId,
              storeId: toStoreId,
              itemId: line.itemId,
              batchNo: line.batchNo,
              expiryDate: line.expiryDate,
              deltaQty: line.qty,
              rate: line.rate,
            });
          }
          txn.status = "Received";
          await txn.save();
        } else {
          txn.status = "Dispatched";
          await txn.save();
        }
      }
    }
  } catch (err) {
    await StockTransaction.deleteOne({ _id: txn._id });
    throw err;
  }

  return txn;
};

/** Confirm a Dispatched transfer — credit destination. */
export const receiveTransfer = async ({ schoolId, transactionId, receivedBy = "" }) => {
  const txn = await StockTransaction.findOne({
    _id: transactionId,
    schoolId,
    type: "TRANSFER",
  });
  if (!txn) throw new Error("Transfer not found");
  if (txn.status !== "Dispatched") {
    throw new Error(`Transfer is ${txn.status}, expected Dispatched`);
  }

  for (const line of txn.lines) {
    // eslint-disable-next-line no-await-in-loop
    await applyBalanceDelta({
      schoolId,
      storeId: txn.toStoreId,
      itemId: line.itemId,
      batchNo: line.batchNo,
      expiryDate: line.expiryDate,
      deltaQty: line.qty,
      rate: line.rate,
    });
  }

  txn.status = "Received";
  if (receivedBy) txn.receivedBy = receivedBy;
  await txn.save();
  return txn;
};

/** Cancel Dispatched transfer — reverse source deduction. */
export const cancelDispatchedTransfer = async ({ schoolId, transactionId }) => {
  const txn = await StockTransaction.findOne({
    _id: transactionId,
    schoolId,
    type: "TRANSFER",
  });
  if (!txn) throw new Error("Transfer not found");
  if (txn.status !== "Dispatched") {
    throw new Error("Only Dispatched transfers can be cancelled");
  }

  for (const line of txn.lines) {
    // eslint-disable-next-line no-await-in-loop
    await applyBalanceDelta({
      schoolId,
      storeId: txn.fromStoreId,
      itemId: line.itemId,
      batchNo: line.batchNo,
      expiryDate: line.expiryDate,
      deltaQty: line.qty,
      rate: line.rate,
    });
  }

  txn.status = "Cancelled";
  await txn.save();
  return txn;
};
