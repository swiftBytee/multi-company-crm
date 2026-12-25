import { Router } from "express";
import { z } from "zod";
import { BillingTaxType, CommissionBasis, DiscountType, FinancialAccountType, InvoiceSourceType, PayoutType, ReferralCommissionStatus, ReferralScope } from "@prisma/client";
import { requireAuth, requireAdminOrSuperAdmin, requireSuperAdmin } from "../../shared/middleware/auth";
import { createUploader } from "../../shared/middleware/upload";
import { requirePermission } from "../../shared/middleware/rbac";
import { validateBody } from "../../shared/middleware/validate";
import * as billingController from "./billing.controller";
import { receiptSplitRowSchema } from "./billing.service";

const router = Router();

const expenseBillUploader = createUploader("expenses");

router.use(requireAuth);

// --- Multi-Source Billable Entities for a Client (Projects, DM/Subscriptions, Quotations, Legal, Tasks) ---
router.get("/billable-sources/:clientId", billingController.getBillableSources);

// --- Invoices (GST vs Non-GST + Multi-Source + Billing-Side Referral Controls) ---
router.get("/invoices", requirePermission("INVOICES", "canView", { allowClientPortal: true }), billingController.listInvoices);

router.get("/invoices/:id", billingController.getInvoicesById);

router.post("/invoices/:id/cancel", requireAdminOrSuperAdmin, validateBody(z.object({ reason: z.string().min(3) })), billingController.cancelInvoices);

router.patch("/invoices/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  sourceType: z.nativeEnum(InvoiceSourceType).optional(),
  billingType: z.nativeEnum(BillingTaxType).optional(),
  branchId: z.string().uuid().optional(),
  subBranchId: z.string().uuid().optional().nullable(),
  billingProfileId: z.string().uuid().optional(),
  clientId: z.string().uuid().optional(),
  primaryCategoryId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  engagementId: z.string().uuid().optional().nullable(),
  quotationId: z.string().uuid().optional().nullable(),
  legalRecordId: z.string().uuid().optional().nullable(),
  dueDate: z.string().optional(),
  showDueDate: z.boolean().optional(),
  sendImmediately: z.boolean().optional(),
  discountType: z.nativeEnum(DiscountType).optional(),
  discountValue: z.coerce.number().min(0).optional(),
  notes: z.string().optional().nullable(),
  isReferred: z.boolean().optional(),
  referredByUserId: z.string().uuid().optional().nullable(),
  externalReferrerName: z.string().optional().nullable(),
  externalReferrerPhone: z.string().optional().nullable(),
  referralScope: z.nativeEnum(ReferralScope).optional(),
  referralBasis: z.nativeEnum(CommissionBasis).optional(),
  referralCommissionType: z.nativeEnum(PayoutType).optional().nullable(),
  referralCommissionRate: z.coerce.number().min(0).optional().nullable(),
  referralNotes: z.string().optional().nullable(),
  paymentSplits: z.array(z.object({
    label: z.string().min(1),
    dueDate: z.string().min(8),
    amount: z.coerce.number().positive(),
    notes: z.string().optional().nullable(),
  })).optional(),
  items: z.array(z.object({
    itemType: z.enum(["SERVICE", "PROJECT", "DIGITAL_MARKETING", "LEGAL", "CUSTOM"]).default("CUSTOM"),
    serviceId: z.string().uuid().optional().nullable(),
    deliverableTaskId: z.string().uuid().optional().nullable(),
    description: z.string().min(1),
    hsnSacCode: z.string().optional().nullable(),
    unitLabel: z.string().default("Nos"),
    quantity: z.coerce.number().int().positive().default(1),
    unitRate: z.coerce.number().min(0),
    discountAmount: z.coerce.number().min(0).default(0),
    gstRate: z.coerce.number().min(0).max(28).default(18),
  })).min(1).optional(),
})), billingController.updateInvoices);

router.post("/invoices/:id/settle", requireAdminOrSuperAdmin, validateBody(z.object({
  action: z.enum(["SETTLE_DISCOUNT", "EXTEND_DUE_DATE", "SEND_REMINDER"]),
  settlementDiscountAmount: z.coerce.number().min(0).optional(),
  newDueDate: z.string().optional(),
  notes: z.string().optional(),
})), billingController.settleInvoices);

router.post("/invoices/:id/send", requireAdminOrSuperAdmin, validateBody(z.object({
  toEmail: z.string().email().optional(),
  customMessage: z.string().optional(),
})), billingController.sendInvoices);

router.post("/receipts/:id/reverse", requireSuperAdmin, validateBody(z.object({
  reason: z.string().min(3),
})), billingController.createReceiptsReverse);

router.get("/receipts", requirePermission("ACCOUNTS", "canView", { allowClientPortal: true }), billingController.listReceipts);

router.post("/invoices", requirePermission("INVOICES", "canCreate"), validateBody(z.object({
  sourceType: z.nativeEnum(InvoiceSourceType).default(InvoiceSourceType.DIRECT),
  billingType: z.nativeEnum(BillingTaxType),
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  billingProfileId: z.string().uuid(),
  clientId: z.string().uuid().optional().nullable(),
  instantClient: z.object({
    companyName: z.string().min(2),
    primaryContact: z.string().min(1),
    phone: z.string().min(6),
    whatsappPhone: z.string().optional().nullable(),
    email: z.string().email().optional().nullable(),
    dateOfBirth: z.string().optional().nullable(),
    gstin: z.string().optional().nullable(),
    billingAddress: z.string().optional().nullable(),
    city: z.string().optional().nullable(),
    state: z.string().optional().nullable(),
    stateCode: z.string().optional().nullable(),
    pincode: z.string().optional().nullable(),
  }).optional().nullable(),
  engagementId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  projectAddonId: z.string().uuid().optional().nullable(),
  quotationId: z.string().uuid().optional().nullable(),
  legalRecordId: z.string().uuid().optional().nullable(),
  legalRenewalId: z.string().uuid().optional().nullable(),
  primaryCategoryId: z.string().uuid().optional().nullable(),
  installmentIds: z.array(z.string().uuid()).optional(),
  autoProvisionDelivery: z.boolean().default(true),
  serviceStartDate: z.string().optional().nullable(),
  deliveryAssigneeUserId: z.string().uuid().optional().nullable(),
  deliveryAssigneeTeamId: z.string().uuid().optional().nullable(),
  paymentSplits: z.array(z.object({
    label: z.string().min(1),
    dueDate: z.string().min(8),
    amount: z.coerce.number().positive(),
    notes: z.string().optional(),
  })).optional(),
  dueDate: z.string(),
  showDueDate: z.boolean().default(true),
  sendImmediately: z.boolean().default(false),
  discountType: z.nativeEnum(DiscountType).default(DiscountType.FLAT),
  discountValue: z.coerce.number().min(0).default(0),
  notes: z.string().optional(),
  // Billing-Side Referral Controls
  isReferred: z.boolean().default(false),
  referredByUserId: z.string().uuid().optional().nullable(),
  externalReferrerName: z.string().optional().nullable(),
  externalReferrerPhone: z.string().optional().nullable(),
  referralScope: z.nativeEnum(ReferralScope).default(ReferralScope.FIRST_INVOICE_ONLY),
  referralBasis: z.nativeEnum(CommissionBasis).default(CommissionBasis.GRAND_TOTAL),
  referralCommissionType: z.nativeEnum(PayoutType).optional().nullable(),
  referralCommissionRate: z.coerce.number().min(0).optional().nullable(),
  referralNotes: z.string().optional(),
  items: z.array(z.object({
    itemType: z.enum(["SERVICE", "PROJECT", "DIGITAL_MARKETING", "LEGAL", "CUSTOM"]).default("CUSTOM"),
    serviceId: z.string().uuid().optional().nullable(),
    deliverableTaskId: z.string().uuid().optional().nullable(),
    description: z.string().min(1),
    hsnSacCode: z.string().optional(),
    quantity: z.coerce.number().int().positive().default(1),
    unitRate: z.coerce.number().min(0),
    discountAmount: z.coerce.number().min(0).default(0),
    gstRate: z.coerce.number().min(0).max(28).default(18),
  })).min(1),
})), billingController.createInvoices);

// Manage/Update Referral Attribution on an Existing Invoice
router.patch("/invoices/:id/referral", requireAdminOrSuperAdmin, validateBody(z.object({
  isReferred: z.boolean(),
  referredByUserId: z.string().uuid().optional().nullable(),
  externalReferrerName: z.string().optional().nullable(),
  referralCommissionType: z.nativeEnum(PayoutType).optional().nullable(),
  referralCommissionRate: z.coerce.number().min(0).optional().nullable(),
  referralCommissionStatus: z.nativeEnum(ReferralCommissionStatus).optional(),
  referralNotes: z.string().optional(),
})), billingController.updateInvoicesReferral);

router.post("/receipts", requireAdminOrSuperAdmin, validateBody(z.object({
  invoiceId: z.string().uuid(),
  // Multi-row split payment support
  splits: z.array(receiptSplitRowSchema).min(1).optional(),
  // Single-row backward-compatible fields
  amount: z.coerce.number().positive().optional(),
  paymentMode: z.string().min(2).optional(),
  transactionId: z.string().optional(),
  chequeNo: z.string().optional(),
  bankName: z.string().optional(),
  financialAccountId: z.string().uuid().optional().nullable(),
  notes: z.string().optional(),
})), billingController.createReceipts);

// --- Financial Accounts & Ledger (ACCOUNTS permission — separate from EXPENSES) ---
router.get("/accounts", requirePermission("ACCOUNTS", "canView"), billingController.listAccounts);

router.post("/accounts", requirePermission("ACCOUNTS", "canCreate"), validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  accountName: z.string().min(2),
  accountType: z.nativeEnum(FinancialAccountType).default(FinancialAccountType.BANK),
  bankName: z.string().optional(),
  accountNumber: z.string().optional(),
  ifscCode: z.string().optional(),
  upiId: z.string().optional(),
  openingBalance: z.coerce.number().default(0),
})), billingController.createAccounts);

// --- Expense Categories (Company vs Personal Zero-Preload Scopes) & Expenses ---
router.get("/expense-categories", billingController.listExpenseCategories);

router.post("/expense-categories", validateBody(z.object({
  name: z.string().min(2),
  isPersonal: z.boolean().default(false),
})), billingController.createExpenseCategories);

router.get("/expenses", requirePermission("EXPENSES", "canView"), billingController.listExpenses);

router.post("/expenses", requirePermission("EXPENSES", "canCreate"), expenseBillUploader.single("billFile"), billingController.createExpenses);

router.patch("/expenses/:id", requirePermission("EXPENSES", "canEdit"), validateBody(z.object({
  title: z.string().min(2).optional(),
  amount: z.coerce.number().positive().optional(),
  gstInputAmount: z.coerce.number().min(0).optional(),
  expenseDate: z.string().optional(),
  paymentMode: z.string().min(2).optional(),
  vendorName: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
})), billingController.updateExpenses);

router.delete("/expenses/:id", requirePermission("EXPENSES", "canDelete"), billingController.deleteExpenses);

export default router;
