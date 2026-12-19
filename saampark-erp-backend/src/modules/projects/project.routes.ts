import { Router } from "express";
import { z } from "zod";
import { CommissionBasis, EarningSourceType, EarningStatus, EmailPurpose, PayoutType, ProjectStatus, TaskPriority, TaskStatus, TicketStatus } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { getFinancialYear } from "../../shared/date";
import { dispatchTenantEmail } from "../../shared/mailer";
import { env } from "../../config/env";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { validateBody } from "../../shared/middleware/validate";
import { FALLBACK_TICKET_ROLE_SLUGS } from "../../config/constants";

const router = Router();
router.use(requireAuth);

// Helper: Check if all non-cancelled project invoices are 100% paid
export async function syncProjectCommissionEligibility(db: import("@prisma/client").PrismaClient, projectId: string) {
  const project = await db.project.findUnique({ where: { id: projectId } });
  if (!project || project.status !== ProjectStatus.COMPLETED) return;

  let invoices = await db.invoice.findMany({
    where: {
      status: { not: "CANCELLED" },
      deletedAt: null,
      OR: [
        { projectId: project.id },
        ...(project.engagementId ? [{ engagementId: project.engagementId }] : []),
      ],
    },
  });
  // Fallback to client-level invoices only if no direct project/engagement invoice exists yet
  if (invoices.length === 0) {
    invoices = await db.invoice.findMany({
      where: { clientId: project.clientId, status: { not: "CANCELLED" }, deletedAt: null },
    });
  }

  const allPaid = invoices.length > 0 && invoices.every((inv) => Number(inv.balanceDue) <= 0);
  const nextStatus = allPaid ? EarningStatus.ELIGIBLE : EarningStatus.AWAITING_CLIENT_PAYMENT;

  await db.userEarningLedger.updateMany({
    where: {
      projectId,
      sourceType: EarningSourceType.PROJECT,
      status: { in: [EarningStatus.PENDING_COMPLETION, EarningStatus.AWAITING_CLIENT_PAYMENT] },
    },
    data: {
      status: nextStatus,
      projectCompletedAt: project.completedAt ?? new Date(),
      ...(allPaid ? { clientFullPaidAt: new Date() } : {}),
    },
  });
}

// --- Projects ---
router.get("/", requirePermission("PROJECTS", "canView", { allowClientPortal: true }), asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  const userTeams = await req.tenantDb.teamMember.findMany({ where: { userId: req.user!.sub }, select: { teamId: true } });
  const teamIds = userTeams.map((t) => t.teamId);

  const where = {
    deletedAt: null,
    ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId } : {}),
    ...(!isAdmin && !req.user!.linkedClientId
      ? {
          assignments: {
            some: {
              isActive: true,
              OR: [{ userId: req.user!.sub }, ...(teamIds.length ? [{ teamId: { in: teamIds } }] : [])],
            },
          },
        }
      : {}),
  };

  const rows = await req.tenantDb.project.findMany({
    where,
    include: {
      client: { select: { id: true, companyName: true } },
      assignments: { where: { isActive: true }, include: { user: { select: { id: true, fullName: true } }, team: { select: { id: true, name: true } } } },
      milestones: { orderBy: { sortOrder: "asc" } },
      ...(isAdmin ? { commissionAllocations: { include: { user: { select: { id: true, fullName: true } } } } } : {}),
    },
    orderBy: { createdAt: "desc" },
  });
  return sendSuccess(res, rows);
}));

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
})), asyncHandler(async (req, res) => {
  const projectCode = await nextDocumentNumber(req.tenantDb, { docType: "PROJECT", prefix: "PRJ", financialYear: getFinancialYear(), branchId: req.body.branchId });
  const project = await req.tenantDb.project.create({
    data: {
      projectCode,
      branchId: req.body.branchId,
      subBranchId: req.body.subBranchId ?? null,
      clientId: req.body.clientId,
      engagementId: req.body.engagementId ?? null,
      title: req.body.title,
      description: req.body.description,
      startDate: req.body.startDate ? new Date(req.body.startDate) : new Date(),
      deadlineDate: req.body.deadlineDate ? new Date(req.body.deadlineDate) : null,
      milestones: req.body.milestones?.length
        ? { create: req.body.milestones.map((title: string, i: number) => ({ title, sortOrder: i })) }
        : undefined,
    },
    include: { milestones: true },
  });
  return sendSuccess(res, project, "Project created", 201);
}));

// Assign User or Team
router.post("/:id/assign", requireAdminOrSuperAdmin, validateBody(z.object({
  userId: z.string().uuid().optional().nullable(),
  teamId: z.string().uuid().optional().nullable(),
  roleInProj: z.string().min(2),
})), asyncHandler(async (req, res) => {
  if (!req.body.userId && !req.body.teamId) throw new AppError(400, "Provide userId or teamId");
  const assignment = await req.tenantDb.projectAssignment.create({
    data: {
      projectId: req.params.id,
      userId: req.body.userId ?? null,
      teamId: req.body.teamId ?? null,
      roleInProj: req.body.roleInProj,
      assignedById: req.user!.sub,
    },
    include: { user: { select: { email: true, fullName: true } }, project: { select: { projectCode: true, branchId: true } } },
  });
  if (assignment.user?.email) {
    await dispatchTenantEmail(req.tenantDb, {
      branchId: assignment.project.branchId,
      to: assignment.user.email,
      recipientName: assignment.user.fullName,
      subject: `Assigned to Project ${assignment.project.projectCode}`,
      html: `<p>You have been assigned to project <b>${assignment.project.projectCode}</b> as <b>${req.body.roleInProj}</b>.</p>`,
      templateCode: "PROJECT_ASSIGNED",
      entityType: "Project",
      entityId: req.params.id,
      sentByUserId: req.user!.sub,
    });
  }
  return sendSuccess(res, assignment, "Assigned to project", 201);
}));

// Unassign Anyone Anytime WITH MANDATORY REASON (forfeits pending commission share & preserves audit!)
router.post("/assignments/:assignmentId/unassign", requireAdminOrSuperAdmin, validateBody(z.object({
  reason: z.string().min(5, "A clear reason is required to unassign"),
})), asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.projectAssignment.findUnique({
    where: { id: req.params.assignmentId },
    include: { user: true, project: true },
  });
  if (!existing) throw new AppError(404, "Assignment not found");

  const updated = await req.tenantDb.$transaction(async (tx) => {
    const u = await tx.projectAssignment.update({
      where: { id: existing.id },
      data: {
        isActive: false,
        unassignedById: req.user!.sub,
        unassignedAt: new Date(),
        unassignedReason: req.body.reason,
      },
    });
    if (existing.userId) {
      const allocs = await tx.projectCommissionAllocation.findMany({
        where: { projectId: existing.projectId, userId: existing.userId, isActive: true },
      });
      for (const a of allocs) {
        await tx.projectCommissionAllocation.update({
          where: { id: a.id },
          data: { isActive: false, unassignedAt: new Date(), unassignedReason: req.body.reason },
        });
        await tx.userEarningLedger.updateMany({
          where: { projectAllocationId: a.id, status: { in: ["PENDING_COMPLETION", "AWAITING_CLIENT_PAYMENT"] } },
          data: { status: EarningStatus.FORFEITED_UNASSIGNED, remarks: req.body.reason },
        });
      }
    }
    return u;
  });

  if (existing.user?.email) {
    await dispatchTenantEmail(req.tenantDb, {
      branchId: existing.project.branchId,
      to: existing.user.email,
      recipientName: existing.user.fullName,
      subject: `Removed from Project ${existing.project.projectCode}`,
      html: `<p>You were unassigned from <b>${existing.project.projectCode}</b>.</p><p>Reason: ${req.body.reason}</p>`,
      templateCode: "PROJECT_UNASSIGNED",
      entityType: "Project",
      entityId: existing.projectId,
      sentByUserId: req.user!.sub,
    });
  }

  return sendSuccess(res, updated, "Unassigned with audit reason recorded");
}));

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
})), asyncHandler(async (req, res) => {
  const project = await req.tenantDb.project.findUnique({ where: { id: req.params.id } });
  if (!project) throw new AppError(404, "Project not found");

  const saved = await req.tenantDb.$transaction(async (tx) => {
    const out = [];
    for (const a of req.body.allocations) {
      const projected =
        a.payoutType === PayoutType.PERCENTAGE
          ? round2((req.body.grandTotalBasisAmount * a.rateValue) / 100)
          : round2(a.rateValue);

      const alloc = await tx.projectCommissionAllocation.create({
        data: {
          projectId: project.id,
          userId: a.userId,
          roleLabel: a.roleLabel,
          commissionBasis: a.commissionBasis,
          payoutType: a.payoutType,
          rateValue: a.rateValue,
          projectedAmount: projected,
          notes: a.notes,
        },
      });
      await tx.userEarningLedger.create({
        data: {
          userId: a.userId,
          sourceType: EarningSourceType.PROJECT,
          projectId: project.id,
          projectAllocationId: alloc.id,
          roleLabel: a.roleLabel,
          grandTotalBasisAmount: req.body.grandTotalBasisAmount,
          rateApplied: a.rateValue,
          earnedAmount: projected,
          status: EarningStatus.PENDING_COMPLETION,
        },
      });
      out.push(alloc);
    }
    return out;
  });

  return sendSuccess(res, saved, "Project commission allocations configured", 201);
}));

// Complete Project -> Triggers Commission Eligibility Check (waits for 100% client full payment!)
router.patch("/:id/status", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  status: z.nativeEnum(ProjectStatus),
  progressPercent: z.coerce.number().int().min(0).max(100).optional(),
  repoOrLiveUrl: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const updated = await req.tenantDb.project.update({
    where: { id: req.params.id },
    data: {
      status: req.body.status,
      ...(req.body.progressPercent !== undefined ? { progressPercent: req.body.progressPercent } : {}),
      ...(req.body.repoOrLiveUrl !== undefined ? { repoOrLiveUrl: req.body.repoOrLiveUrl } : {}),
      ...(req.body.status === ProjectStatus.COMPLETED ? { completedAt: new Date(), progressPercent: 100 } : {}),
    },
  });

  if (req.body.status === ProjectStatus.COMPLETED) {
    await syncProjectCommissionEligibility(req.tenantDb, updated.id);
  }
  return sendSuccess(res, updated, "Project status updated");
}));

// Worker "My Earnings" Dashboard
router.get("/my-earnings", asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.userEarningLedger.findMany({
    where: { userId: req.user!.sub },
    include: {
      project: { select: { id: true, projectCode: true, title: true, status: true } },
      engagement: { select: { id: true, engagementCode: true } },
      invoice: { select: { id: true, invoiceNo: true, status: true, balanceDue: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return sendSuccess(res, rows);
}));

// --- Tasks ---
router.get("/tasks", requirePermission("TASKS", "canView"), asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  return sendSuccess(res, await req.tenantDb.task.findMany({
    where: {
      ...(req.query.projectId ? { projectId: String(req.query.projectId) } : {}),
      ...(isAdmin ? {} : { assignedToId: req.user!.sub }),
    },
    include: { project: { select: { projectCode: true, title: true } }, assignedTo: { select: { fullName: true } } },
    orderBy: { dueDate: "asc" },
  }));
}));

router.post("/tasks", requirePermission("TASKS", "canCreate"), validateBody(z.object({
  branchId: z.string().uuid(),
  projectId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  description: z.string().optional(),
  priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
  assignedToId: z.string().uuid().optional().nullable(),
  dueDate: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const task = await req.tenantDb.task.create({
    data: { ...req.body, dueDate: req.body.dueDate ? new Date(req.body.dueDate) : null, createdById: req.user!.sub },
  });
  return sendSuccess(res, task, "Task created", 201);
}));

router.patch("/tasks/:id/status", requirePermission("TASKS", "canEdit"), validateBody(z.object({ status: z.nativeEnum(TaskStatus) })), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.task.update({
    where: { id: req.params.id },
    data: { status: req.body.status, completedAt: req.body.status === "DONE" ? new Date() : null },
  }));
}));

// --- Project-Scoped Client Support Tickets + Unassigned Broadcast ---
router.get("/tickets", requirePermission("SUPPORT", "canView", { allowClientPortal: true }), asyncHandler(async (req, res) => {
  const where = {
    ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId } : {}),
    ...(req.query.projectId ? { projectId: String(req.query.projectId) } : {}),
  };
  return sendSuccess(res, await req.tenantDb.supportTicket.findMany({
    where,
    include: {
      client: { select: { companyName: true } },
      project: { select: { projectCode: true, title: true } },
      messages: { where: req.user!.linkedClientId ? { isInternalNote: false } : {}, orderBy: { createdAt: "asc" } },
    },
    orderBy: { createdAt: "desc" },
  }));
}));

router.post("/tickets", requirePermission("SUPPORT", "canCreate", { allowClientPortal: true }), validateBody(z.object({
  clientId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional().nullable(),
  subject: z.string().min(3),
  description: z.string().min(5),
  priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
})), asyncHandler(async (req, res) => {
  const clientId = req.user!.linkedClientId ?? req.body.clientId;
  if (!clientId) throw new AppError(400, "clientId is required");
  const client = await req.tenantDb.client.findUnique({ where: { id: clientId } });
  if (!client) throw new AppError(404, "Client not found");

  const ticketNo = await nextDocumentNumber(req.tenantDb, { docType: "TICKET", prefix: "TKT", financialYear: getFinancialYear(), branchId: client.branchId });
  const ticket = await req.tenantDb.supportTicket.create({
    data: {
      ticketNo,
      branchId: client.branchId,
      clientId: client.id,
      projectId: req.body.projectId ?? null,
      subject: req.body.subject,
      description: req.body.description,
      priority: req.body.priority,
    },
  });

  // Resolve ALL emails associated with this project
  const emails = new Set<string>();
  let isUnassignedAlert = false;
  if (ticket.projectId) {
    const assigns = await req.tenantDb.projectAssignment.findMany({
      where: { projectId: ticket.projectId, isActive: true },
      include: { user: true, team: { include: { members: { include: { user: true } } } } },
    });
    for (const a of assigns) {
      if (a.user?.email) emails.add(a.user.email);
      for (const m of a.team?.members ?? []) {
        if (m.user.email) emails.add(m.user.email);
      }
    }
  }

  // Fallback broadcast: if project unassigned, query Group API for exact FALLBACK_TICKET_ROLE_SLUGS
  if (emails.size === 0) {
    isUnassignedAlert = true;
    const companyId = req.tenantInfo?.id;
    if (companyId && companyId !== "dev-local-tech") {
      try {
        const resp = await fetch(`${env.GROUP_API_URL}/api/users/internal/by-role-slugs`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-internal-sso-secret": env.INTERNAL_SSO_SECRET,
          },
          body: JSON.stringify({ companyId, roleSlugs: [...FALLBACK_TICKET_ROLE_SLUGS] }),
        });
        if (resp.ok) {
          const json = (await resp.json()) as { success?: boolean; data?: Array<{ email?: string }> };
          for (const u of json.data ?? []) {
            if (u.email) emails.add(u.email);
          }
        }
      } catch {
        // Fallback below if Group API is temporarily unreachable
      }
    }
    if (emails.size === 0) {
      const fallbackUsers = await req.tenantDb.tenantUserRef.findMany({ where: { isActive: true, linkedClientId: null } });
      for (const u of fallbackUsers) {
        if (u.email) emails.add(u.email);
      }
    }
  }

  for (const to of emails) {
    await dispatchTenantEmail(req.tenantDb, {
      branchId: ticket.branchId,
      purpose: EmailPurpose.SUPPORT,
      to,
      subject: `${isUnassignedAlert ? "[UNASSIGNED ALERT] " : ""}Ticket ${ticket.ticketNo}: ${ticket.subject}`,
      html: `<p>Client <b>${client.companyName}</b> raised ticket <b>${ticket.ticketNo}</b>.</p><p>${ticket.description}</p>`,
      templateCode: isUnassignedAlert ? "TICKET_UNASSIGNED_ALERT" : "TICKET_CREATED",
      entityType: "SupportTicket",
      entityId: ticket.id,
      sentByUserId: req.user!.sub,
    });
  }

  return sendSuccess(res, { ticket, notifiedCount: emails.size, unassignedBroadcast: isUnassignedAlert }, "Ticket raised & team notified", 201);
}));

router.post("/tickets/:id/messages", validateBody(z.object({
  message: z.string().min(1),
  isInternalNote: z.boolean().default(false),
})), asyncHandler(async (req, res) => {
  const msg = await req.tenantDb.supportTicketMessage.create({
    data: {
      ticketId: req.params.id,
      senderType: req.user!.linkedClientId ? "CLIENT" : "STAFF",
      senderUserId: req.user!.sub,
      senderName: req.user!.fullName,
      message: req.body.message,
      isInternalNote: req.user!.linkedClientId ? false : req.body.isInternalNote,
    },
  });
  return sendSuccess(res, msg, "Reply posted", 201);
}));

router.patch("/tickets/:id/status", requirePermission("SUPPORT", "canEdit"), validateBody(z.object({ status: z.nativeEnum(TicketStatus) })), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.supportTicket.update({
    where: { id: req.params.id },
    data: { status: req.body.status, resolvedAt: req.body.status === "RESOLVED" ? new Date() : null },
  }));
}));

export default router;
