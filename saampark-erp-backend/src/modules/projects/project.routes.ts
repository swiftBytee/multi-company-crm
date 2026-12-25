import { Router } from "express";
import { z } from "zod";
import { BillingTaxType, CommissionBasis, PayoutType, ProjectStatus, TaskPriority, TaskStatus, TicketStatus } from "@prisma/client";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { validateBody } from "../../shared/middleware/validate";
import { createMediaUploader } from "../../shared/middleware/upload";
import * as projectController from "./project.controller";
import { complimentaryOfferInputSchema } from "./project.service";

const router = Router();

router.use(requireAuth);

const ticketMediaUploader = createMediaUploader("tickets", 50);

// --- Projects ---
router.get("/", requirePermission("PROJECTS", "canView", { allowClientPortal: true }), projectController.listAll);

router.post("/", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  clientId: z.string().uuid(),
  engagementId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  description: z.string().optional(),
  startDate: z.string().optional(),
  deadlineDate: z.string().optional(),
  grandTotalAmount: z.coerce.number().min(0).default(0),
  milestones: z.array(z.string()).optional(),
})), projectController.create);

// Assign User or Team
router.post("/:id/assign", requireAdminOrSuperAdmin, validateBody(z.object({
  userId: z.string().uuid().optional().nullable(),
  teamId: z.string().uuid().optional().nullable(),
  roleInProj: z.string().min(2),
})), projectController.assign);

// Unassign Anyone Anytime WITH MANDATORY REASON (forfeits pending commission share & preserves audit!)
router.post("/assignments/:assignmentId/unassign", requireAdminOrSuperAdmin, validateBody(z.object({
  reason: z.string().min(5, "A clear reason is required to unassign"),
})), projectController.unassignAssignments);

// Commission Setup (Grand Total default, multi-stakeholder splits)
router.post("/:id/commissions", requireAdminOrSuperAdmin, validateBody(z.object({
  grandTotalBasisAmount: z.coerce.number().positive(),
  allocations: z.array(z.object({
    userId: z.string().uuid(),
    roleLabel: z.string().min(2),
    commissionBasis: z.nativeEnum(CommissionBasis).default(CommissionBasis.GRAND_TOTAL),
    payoutType: z.nativeEnum(PayoutType).default(PayoutType.PERCENTAGE),
    rateValue: z.coerce.number().positive(),
    notes: z.string().optional(),
  })).min(1),
})), projectController.createCommissions);

// Add Milestone to Project
router.post("/:id/milestones", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  title: z.string().min(2),
  dueDate: z.string().optional().nullable(),
})), projectController.createMilestones);

// Toggle / Edit Project Milestone (auto-updates progressPercent!)
router.patch("/milestones/:milestoneId", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  title: z.string().min(2).optional(),
  dueDate: z.string().optional().nullable(),
  isCompleted: z.boolean().optional(),
})), projectController.updateMilestones);

// Delete Project Milestone
router.delete("/milestones/:milestoneId", requireAdminOrSuperAdmin, projectController.deleteMilestones);

// Complete Project -> Enforces 100% Milestone Completion Gate + Triggers Commission Eligibility Check!
router.patch("/:id/status", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  status: z.nativeEnum(ProjectStatus),
  progressPercent: z.coerce.number().int().min(0).max(100).optional(),
  repoOrLiveUrl: z.string().optional().nullable(),
})), projectController.updateStatus);

// Complete Project + Optional Complimentary Free Offers Handover (Domain, Server, SSL, AMC, etc.)
router.post("/:id/complete", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  handoverDate: z.string().optional(),
  repoOrLiveUrl: z.string().optional().nullable(),
  handoverNotes: z.string().optional().nullable(),
  complimentaryOffers: z.array(complimentaryOfferInputSchema).default([]),
})), projectController.complete);

router.post("/:id/complimentary-offers", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  offers: z.array(complimentaryOfferInputSchema).min(1),
})), projectController.createComplimentaryOffers);

router.post("/:id/addons", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  title: z.string().min(2),
  description: z.string().optional().nullable(),
  amount: z.coerce.number().positive(),
  gstRate: z.coerce.number().min(0).max(28).default(18),
  billingType: z.nativeEnum(BillingTaxType).default(BillingTaxType.GST),
})), projectController.createProjectAddon);

router.patch("/addons/:addonId", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  title: z.string().min(2).optional(),
  description: z.string().optional().nullable(),
  amount: z.coerce.number().positive().optional(),
  gstRate: z.coerce.number().min(0).max(28).optional(),
  billingType: z.nativeEnum(BillingTaxType).optional(),
})), projectController.updateProjectAddon);

router.delete("/addons/:addonId", requirePermission("PROJECTS", "canEdit"), projectController.deleteProjectAddon);

router.post("/addons/:addonId/invoice", requirePermission("INVOICES", "canCreate"), validateBody(z.object({
  billingType: z.nativeEnum(BillingTaxType).optional(),
  dueDate: z.string().optional(),
  showDueDate: z.boolean().default(true),
  sendImmediately: z.boolean().default(false),
})), projectController.generateProjectAddonInvoice);

// Worker "My Earnings" Dashboard
router.get("/my-earnings", projectController.listMyEarnings);

// --- Tasks & Unified My-Day Deadlines ---
router.get("/tasks/unified", requirePermission("TASKS", "canView"), projectController.listUnifiedTasks);

router.get("/tasks", requirePermission("TASKS", "canView"), projectController.listTasks);

router.post("/tasks", requirePermission("TASKS", "canCreate"), validateBody(z.object({
  branchId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional().nullable(),
  engagementId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  description: z.string().optional().nullable(),
  priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
  assignedToId: z.string().uuid().optional().nullable(),
  dueDate: z.string().optional().nullable(),
})), projectController.createTasks);

router.patch("/tasks/:id", requirePermission("TASKS", "canEdit"), validateBody(z.object({
  title: z.string().min(2).optional(),
  description: z.string().optional().nullable(),
  priority: z.nativeEnum(TaskPriority).optional(),
  status: z.nativeEnum(TaskStatus).optional(),
  assignedToId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  engagementId: z.string().uuid().optional().nullable(),
  dueDate: z.string().optional().nullable(),
})), projectController.updateTasks);

router.patch("/tasks/:id/status", requirePermission("TASKS", "canEdit"), validateBody(z.object({ status: z.nativeEnum(TaskStatus) })), projectController.updateTasksStatus);

router.delete("/tasks/:id", requirePermission("TASKS", "canDelete"), projectController.deleteTasks);

// --- Project-Scoped Client Support Tickets + Unassigned Broadcast ---
router.get("/tickets", requirePermission("SUPPORT", "canView", { allowClientPortal: true }), projectController.listTickets);

router.post("/tickets", requirePermission("SUPPORT", "canCreate", { allowClientPortal: true }), ticketMediaUploader.array("attachments", 6), projectController.createTickets);

router.post("/tickets/:id/messages", ticketMediaUploader.array("attachments", 6), projectController.createTicketsMessages);

router.patch("/tickets/:id/status", requirePermission("SUPPORT", "canEdit"), validateBody(z.object({ status: z.nativeEnum(TicketStatus) })), projectController.updateTicketsStatus);

router.patch("/tickets/:id/assign", requirePermission("SUPPORT", "canEdit"), validateBody(z.object({
  assignedToId: z.string().uuid().nullable(),
})), projectController.updateTicketsAssign);

router.post("/tickets/:id/reopen", validateBody(z.object({
  reason: z.string().min(2).optional(),
})), projectController.reopenTickets);

// Full Dedicated Project Workspace Page endpoint (placed after /my-earnings, /tasks, /tickets)
router.get("/:id", requirePermission("PROJECTS", "canView", { allowClientPortal: true }), projectController.getById);

router.patch("/:id", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  title: z.string().min(2).optional(),
  description: z.string().optional().nullable(),
  startDate: z.string().optional().nullable(),
  deadlineDate: z.string().optional().nullable(),
  repoOrLiveUrl: z.string().optional().nullable(),
})), projectController.updateById);

router.delete("/:id", requireAdminOrSuperAdmin, projectController.deleteById);

export default router;
