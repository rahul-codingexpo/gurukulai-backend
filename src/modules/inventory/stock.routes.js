import express from "express";
import { protect } from "../../middleware/auth.middleware.js";
import { authorize } from "../../middleware/role.middleware.js";
import {
  seedDefaultStores,
  listStores,
  createStore,
  updateStore,
  listItems,
  createItem,
  updateItem,
  listVendors,
  createVendor,
  updateVendor,
  listStockBalances,
  getStockAlerts,
  listPurchaseOrders,
  createPurchaseOrder,
  approvePurchaseOrder,
  listGrns,
  createGrn,
  listTransactions,
  createTransaction,
  receiveTransferTxn,
  cancelTransferTxn,
} from "./stock.controller.js";

const router = express.Router();

const readAuth = [protect, authorize("SuperAdmin", "Admin", "Principal")];
const writeAuth = [protect, authorize("Admin", "Principal")];

router.post("/stores/seed", ...writeAuth, seedDefaultStores);
router.get("/stores", ...readAuth, listStores);
router.post("/stores", ...writeAuth, createStore);
router.put("/stores/:id", ...writeAuth, updateStore);

router.get("/items", ...readAuth, listItems);
router.post("/items", ...writeAuth, createItem);
router.put("/items/:id", ...writeAuth, updateItem);

router.get("/vendors", ...readAuth, listVendors);
router.post("/vendors", ...writeAuth, createVendor);
router.put("/vendors/:id", ...writeAuth, updateVendor);

router.get("/stock", ...readAuth, listStockBalances);
router.get("/stock/alerts", ...readAuth, getStockAlerts);

router.get("/purchase-orders", ...readAuth, listPurchaseOrders);
router.post("/purchase-orders", ...writeAuth, createPurchaseOrder);
router.put("/purchase-orders/:id/approve", ...writeAuth, approvePurchaseOrder);

router.get("/grns", ...readAuth, listGrns);
router.post("/grns", ...writeAuth, createGrn);

router.get("/transactions", ...readAuth, listTransactions);
router.post("/transactions", ...writeAuth, createTransaction);
router.post("/transactions/:id/receive", ...writeAuth, receiveTransferTxn);
router.post("/transactions/:id/cancel", ...writeAuth, cancelTransferTxn);

export default router;
