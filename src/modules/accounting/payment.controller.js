import Payment from "./payment.model.js";
import FeeInvoice from "./feeInvoice.model.js";
import { notifyFeeInvoiceWhatsApp } from "../../services/whatsapp/index.js";
import { notifyStudentsByIds } from "../notifications/notification.service.js";
import { schoolIdFilter } from "../../utils/branchScope.util.js";
import { writeFeeAudit, diffTrackedFields } from "./feeAudit/feeAudit.service.js";
import { syncPastFeeFromInvoice } from "./pastFees/pastFeeSync.service.js";

const PAYMENT_AUDIT_FIELDS = ["paid", "status", "paidDate", "amount"];

const requireSchool = (req, res) => {
  if (!req.schoolId) {
    res.status(400).json({
      success: false,
      message:
        req.user?.roleId?.name === "SuperAdmin"
          ? "schoolId is required (query or body)"
          : "School context missing",
    });
    return false;
  }
  return true;
};

/** Record a payment against an invoice */
export const recordPayment = async (req, res, next) => {
  try {
    if (!requireSchool(req, res)) return;
    const {
      invoiceId,
      amount,
      method,
      receiptNumber,
      chequeNumber,
      bankRef,
      paymentDate,
      remarks,
    } = req.body || {};
    if (!invoiceId || amount == null || !method) {
      return res.status(400).json({
        success: false,
        message: "invoiceId, amount and method are required",
      });
    }
    const validMethods = ["Cash", "Cheque", "Bank Transfer", "UPI"];
    if (!validMethods.includes(method)) {
      return res.status(400).json({
        success: false,
        message: "method must be one of: " + validMethods.join(", "),
      });
    }
    if (amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Amount must be greater than 0",
      });
    }
    const invoice = await FeeInvoice.findOne({
      _id: invoiceId,
      ...schoolIdFilter(req),
    });
    if (!invoice) {
      return res.status(404).json({ success: false, message: "Invoice not found" });
    }
    if (invoice.status === "Paid") {
      return res.status(400).json({
        success: false,
        message: "Invoice is already fully paid",
      });
    }
    if (invoice.status === "Cancelled") {
      return res.status(400).json({
        success: false,
        message: "Cannot record payment on cancelled invoice",
      });
    }
    const balance = invoice.amount - invoice.paid;
    if (amount > balance) {
      return res.status(400).json({
        success: false,
        message: `Amount exceeds balance of ₹${balance}`,
      });
    }
    const date = paymentDate ? new Date(paymentDate) : new Date();
    const beforePaid = Number(invoice.paid) || 0;
    const beforeStatus = invoice.status;
    const beforePaidDate = invoice.paidDate || null;

    const payment = await Payment.create({
      schoolId: invoice.schoolId,
      invoiceId,
      studentId: invoice.studentId,
      amount: Number(amount),
      method,
      receiptNumber: receiptNumber ? String(receiptNumber).trim() : "",
      chequeNumber: chequeNumber ? String(chequeNumber).trim() : "",
      bankRef: bankRef ? String(bankRef).trim() : "",
      paymentDate: date,
      receivedBy: req.user._id,
      remarks: remarks ? String(remarks).trim() : "",
    });
    invoice.paid += Number(amount);
    const payable = Number(invoice.amount) || 0;
    const paidTotal = Number(invoice.paid) || 0;
    if (payable > 0 && paidTotal >= payable) {
      invoice.status = "Paid";
      invoice.paidDate = new Date();
    } else if (payable > 0 && paidTotal > 0) {
      invoice.status = "Partial";
    }
    await invoice.save();
    // Keep the linked Past Fee record (if any) in sync with this payment.
    await syncPastFeeFromInvoice(invoice, req.user);
    const invPopulated = await FeeInvoice.findById(invoice._id)
      .populate(
        "studentId",
        "name admissionNumber className section rollNumber phone parents",
      )
      .populate("feeTypeId", "name code amount period")
      .lean();

    const beforeSnap = {
      ...(invPopulated || {}),
      paid: beforePaid,
      status: beforeStatus,
      paidDate: beforePaidDate,
    };
    const changes = diffTrackedFields(beforeSnap, invPopulated || {}, PAYMENT_AUDIT_FIELDS);
    if (changes.length) {
      await writeFeeAudit({
        schoolId: invoice.schoolId,
        sourceType: "FeeInvoice",
        sourceId: invoice._id,
        action: "updated",
        before: beforeSnap,
        after: invPopulated,
        changes,
        user: req.user,
      });
    }

    // Re-send invoice template on payment updates so family gets Partial/Paid status.
    notifyFeeInvoiceWhatsApp(invoice._id);
    const remaining = Math.max(
      0,
      Math.round(((Number(invoice.amount) || 0) - (Number(invoice.paid) || 0)) * 100) / 100,
    );
    notifyStudentsByIds({
      schoolId: invoice.schoolId,
      studentIds: [invoice.studentId],
      type: "fee",
      title: remaining <= 0 ? "Fee Payment Received (Paid)" : "Fee Payment Received",
      body: `Paid Rs.${payment.amount} for ${invoice.period || invoice.invoiceNumber}.${remaining > 0 ? ` Remaining balance: Rs.${remaining}.` : ""}`,
      route: "/fees",
      meta: { invoiceId: String(invoice._id), paymentId: String(payment._id) },
      createdBy: req.user?._id,
    });

    res.status(201).json({
      success: true,
      data: {
        payment: await Payment.findById(payment._id).populate("receivedBy", "name"),
        invoice: invPopulated,
      },
    });
  } catch (error) {
    next(error);
  }
};

/** List payments with optional filters */
export const getPayments = async (req, res, next) => {
  try {
    if (!requireSchool(req, res)) return;
    const { invoiceId, studentId, method, fromDate, toDate, page = 1, limit = 20 } =
      req.query;
    const filter = { ...schoolIdFilter(req) };
    if (invoiceId) filter.invoiceId = invoiceId;
    if (studentId) filter.studentId = studentId;
    if (method) filter.method = method;
    if (fromDate || toDate) {
      filter.paymentDate = {};
      if (fromDate) filter.paymentDate.$gte = new Date(fromDate);
      if (toDate) filter.paymentDate.$lte = new Date(toDate);
    }
    const skip = (Math.max(1, parseInt(page, 10)) - 1) * Math.max(1, parseInt(limit, 10));
    const total = await Payment.countDocuments(filter);
    const payments = await Payment.find(filter)
      .populate("invoiceId", "invoiceNumber amount paid status")
      .populate("studentId", "name className section rollNumber")
      .populate("receivedBy", "name")
      .sort({ paymentDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(Math.min(100, Math.max(1, parseInt(limit, 10))))
      .lean();
    res.json({
      success: true,
      data: {
        payments,
        pagination: {
          total,
          page: Math.max(1, parseInt(page, 10)),
          limit: Math.max(1, parseInt(limit, 10)),
          totalPages: Math.ceil(total / Math.max(1, parseInt(limit, 10))),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

/** Get all payments for an invoice */
export const getPaymentsByInvoiceId = async (req, res, next) => {
  try {
    if (!requireSchool(req, res)) return;
    const invoice = await FeeInvoice.findOne({
      _id: req.params.invoiceId,
      ...schoolIdFilter(req),
    });
    if (!invoice) {
      return res.status(404).json({ success: false, message: "Invoice not found" });
    }
    const payments = await Payment.find({
      invoiceId: req.params.invoiceId,
      ...schoolIdFilter(req),
    })
      .populate("receivedBy", "name")
      .sort({ paymentDate: 1, createdAt: 1 })
      .lean();
    res.json({ success: true, data: payments });
  } catch (error) {
    next(error);
  }
};
