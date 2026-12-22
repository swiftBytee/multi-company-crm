import { Router } from "express";
import { z } from "zod";
import { BillingCycleUnit, BillingTaxType, DeliverableFrequency, DeliverableItemStatus, EngagementStatus, InstallmentScheduleMode, InvoiceIssuanceMode, PayoutType } from "@prisma/client";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { validateBody } from "../../shared/middleware/validate";
import { createMediaUploader } from "../../shared/middleware/upload";
import * as engagementController from "./engagement.controller";

const router = Router();

router.use(requireAuth);

const deliverableProofUploader = createMediaUploader("deliverables", 50);

router.get("/", requirePermission("SUBSCRIPTIONS", "canView", { allowClientPortal: true }), engagementController.listAll);

// Digital Marketing / Recurring Worker Screen: "My Assigned Deliverables"
router.get("/my-deliverables", engagementController.listMyDeliverables);

// Full Client Recurring Progress Detail Page endpoint (all cycles, deliverables, assignees, proof logs, installments & invoices)
router.get("/:id", requirePermission("SUBSCRIPTIONS", "canView", { allowClientPortal: true }), engagementController.getById);

// Create ServiceEngagement with decoupled SUBSCRIPTION_ADVANCE / EQUAL_EMI / CUSTOM_SPLIT schedules
router.post("/", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  clientId: z.string().uuid(),
  serviceId: z.string().uuid(),
  planId: z.string().uuid().optional().nullable(),
  billingType: z.nativeEnum(BillingTaxType).default(BillingTaxType.GST),
  billingCycle: z.nativeEnum(BillingCycleUnit).default(BillingCycleUnit.MONTHLY),
  scheduleMode: z.nativeEnum(InstallmentScheduleMode),
  invoiceMode: z.nativeEnum(InvoiceIssuanceMode).default(InvoiceIssuanceMode.PER_INSTALLMENT),
  totalServiceCycles: z.coerce.number().int().positive().default(12),
  advanceCyclesPaid: z.coerce.number().int().min(0).default(0),
  unitCyclePrice: z.coerce.number().min(0),
  setupFee: z.coerce.number().min(0).default(0),
  discountAmount: z.coerce.number().min(0).default(0),
  gstRate: z.coerce.number().min(0).max(28).default(18),
  serviceStartDate: z.string(),
  downPaymentNow: z.coerce.number().min(0).default(0),
  emiCount: z.coerce.number().int().positive().optional(),
  defaultAssignedUserId: z.string().uuid().optional().nullable(),
  defaultAssignedTeamId: z.string().uuid().optional().nullable(),
  customSplits: z.array(z.object({
    label: z.string(),
    dueDate: z.string(),
    amount: z.coerce.number().positive(),
    isPaidNow: z.boolean().default(false),
  })).optional(),
  deliverablesOverride: z.array(z.object({
    taskMasterId: z.string().uuid().optional().nullable(),
    title: z.string().min(2),
    targetCount: z.coerce.number().int().positive(),
    unitLabel: z.string().default("Nos"),
    frequency: z.nativeEnum(DeliverableFrequency).default(DeliverableFrequency.PER_CYCLE),
    instructions: z.string().optional().nullable(),
    assignedToUserId: z.string().uuid().optional().nullable(),
    assignedTeamId: z.string().uuid().optional().nullable(),
  })).optional(),
  commissions: z.array(z.object({
    userId: z.string().uuid(),
    roleLabel: z.string().min(2),
    payoutType: z.nativeEnum(PayoutType).default(PayoutType.PERCENTAGE),
    rateValue: z.coerce.number().min(0),
  })).optional(),
  domainOrServerMeta: z.record(z.unknown()).optional(),
})), engagementController.create);

// Roll-forward partial payment shortfall or record installment payment
router.post("/installments/:id/record-payment", requireAdminOrSuperAdmin, validateBody(z.object({
  amountPaid: z.coerce.number().positive(),
  rollShortfallToNext: z.boolean().default(true),
  notes: z.string().optional(),
})), engagementController.createInstallmentsRecordPayment);

router.post("/deliverables/:id/log", deliverableProofUploader.array("proofFiles", 5), engagementController.createDeliverablesLog);

// Undo / Delete a Deliverable Proof Log (decrements completedCount cleanly)
router.delete("/deliverable-logs/:logId", engagementController.deleteDeliverableLogs);

// Add New Deliverable Commitment to Engagement (Single Cycle or All Unverified Cycles!)
router.post("/:id/deliverables", requireAdminOrSuperAdmin, validateBody(z.object({
  cycleId: z.string().uuid().optional().nullable(),
  applyToScope: z.enum(["SINGLE_CYCLE", "ALL_UNVERIFIED_CYCLES"]).default("SINGLE_CYCLE"),
  taskMasterId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  targetCount: z.coerce.number().int().positive(),
  unitLabel: z.string().min(1).default("Nos"),
  assignedToUserId: z.string().uuid().optional().nullable(),
  assignedTeamId: z.string().uuid().optional().nullable(),
  dueDate: z.string().optional().nullable(),
  instructions: z.string().optional().nullable(),
})), engagementController.createDeliverables);

// Edit Deliverable Commitment (Title, Target, Unit, Due Date, Instructions, Status, Assignee)
router.patch("/deliverables/:id", validateBody(z.object({
  title: z.string().min(2).optional(),
  targetCount: z.coerce.number().int().positive().optional(),
  unitLabel: z.string().min(1).optional(),
  status: z.nativeEnum(DeliverableItemStatus).optional(),
  dueDate: z.string().optional().nullable(),
  instructions: z.string().optional().nullable(),
  assignedToUserId: z.string().uuid().optional().nullable(),
  assignedTeamId: z.string().uuid().optional().nullable(),
})), engagementController.updateDeliverables);

// Delete Deliverable Commitment from an Open Cycle
router.delete("/deliverables/:id", requireAdminOrSuperAdmin, engagementController.deleteDeliverables);

// Assign or Reassign a Single Deliverable Task to a Staff User or Team Pod
router.patch("/deliverables/:id/assign", requireAdminOrSuperAdmin, validateBody(z.object({
  assignedToUserId: z.string().uuid().optional().nullable(),
  assignedTeamId: z.string().uuid().optional().nullable(),
  instructions: z.string().optional().nullable(),
})), engagementController.updateDeliverablesAssign);

// Bulk-Assign All Deliverables in an Engagement (or Specific Cycle) to a Staff User / Team Pod
router.patch("/:id/assign", requireAdminOrSuperAdmin, validateBody(z.object({
  cycleId: z.string().uuid().optional().nullable(),
  assignedToUserId: z.string().uuid().optional().nullable(),
  assignedTeamId: z.string().uuid().optional().nullable(),
})), engagementController.updateAssign);

// Admin "Verify & Mark Eligible" button — STRICTLY BLOCKED until 100% of Cycle Deliverables are COMPLETED!
router.post("/cycles/:cycleId/verify-commission", requireAdminOrSuperAdmin, validateBody(z.object({
  remarks: z.string().optional(),
})), engagementController.createCyclesVerifyCommission);

// Admin Unverify / Reopen Cycle (resets wrongly verified cycles cleanly if commissions not yet PAID)
router.post("/cycles/:cycleId/unverify-commission", requireAdminOrSuperAdmin, validateBody(z.object({
  reason: z.string().min(3).optional(),
})), engagementController.createCyclesUnverifyCommission);

router.patch("/:id/start-date", requireAdminOrSuperAdmin, validateBody(z.object({
  serviceStartDate: z.string().min(8),
  activateNow: z.boolean().optional(),
})), engagementController.updateStartDate);

router.patch("/:id/status", requireAdminOrSuperAdmin, validateBody(z.object({
  status: z.nativeEnum(EngagementStatus),
})), engagementController.updateStatus);

// Update Domain / Server / Complimentary Offer Metadata on an Engagement
router.patch("/:id/domain-server-meta", requireAdminOrSuperAdmin, validateBody(z.object({
  offerType: z.string().optional(),
  title: z.string().optional(),
  domainName: z.string().optional().nullable(),
  registrar: z.string().optional().nullable(),
  serverProvider: z.string().optional().nullable(),
  serverIpOrPanel: z.string().optional().nullable(),
  sslStatus: z.string().optional().nullable(),
  postFreeRenewalPrice: z.coerce.number().min(0).optional(),
  renewalBillingCycle: z.enum(["YEARLY", "HALF_YEARLY", "QUARTERLY", "MONTHLY"]).optional(),
  isComplimentary: z.boolean().optional(),
  notes: z.string().optional().nullable(),
})), engagementController.updateDomainServerMeta);

router.post("/:id/renew", requireAdminOrSuperAdmin, validateBody(z.object({
  serviceStartDate: z.string().optional(),
  totalServiceCycles: z.coerce.number().int().positive().optional(),
  unitCyclePrice: z.coerce.number().min(0).optional(),
  billingCycle: z.nativeEnum(BillingCycleUnit).optional(),
  billingType: z.nativeEnum(BillingTaxType).optional(),
})), engagementController.renew);

router.post("/deliverables/:id/carry-forward", requireAdminOrSuperAdmin, validateBody(z.object({
  reason: z.string().optional(),
})), engagementController.createDeliverablesCarryForward);

export default router;
