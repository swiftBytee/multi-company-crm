import { Router } from "express";
import { z } from "zod";
import { BillingCycleUnit, BillingTaxType, CommissionBasis, EarningSourceType, EarningStatus, EmailPurpose, EngagementStatus, InstallmentScheduleMode, InvoiceIssuanceMode, PayoutType, Prisma, PrismaClient, ProjectStatus, ServiceType, TaskPriority, TaskStatus, TicketStatus } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { addCycles, getFinancialYear, parseFinancialYearRange } from "../../shared/date";
import { recordAutoExpense } from "../../shared/autoExpense";
import { syncEngagementReminders } from "../../core/reminders/reminder.service";
import { dispatchTenantEmail } from "../../shared/mailer";
import { env } from "../../config/env";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { assertBranchAccess, buildBranchOnlyWhere, buildBranchScopeWhere } from "../../shared/middleware/branchScope";
import { validateBody } from "../../shared/middleware/validate";
import { classifyMediaType, createMediaUploader, toPublicUploadUrl } from "../../shared/middleware/upload";
import { FALLBACK_TICKET_ROLE_SLUGS } from "../../config/constants";
import { softDeleteEntity } from "../../core/audit-files/recycleBin.service";

const router = Router();
router.use(requireAuth);

const ticketMediaUploader = createMediaUploader("tickets", 50);

function serializeTicketUploads(files: Express.Multer.File[] | undefined) {
  if (!Array.isArray(files) || files.length === 0) return [];
  return files.map((f) => ({
    url: toPublicUploadUrl("tickets", f.filename),
    fileName: f.originalname,
    mimeType: f.mimetype,
    mediaType: classifyMediaType(f.mimetype),
    sizeBytes: f.size,
  }));
}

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

  const branchWhere = req.user!.linkedClientId ? {} : await buildBranchScopeWhere(req);
  const where = {
    deletedAt: null,
    ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId } : {}),
    ...(parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null) ? { createdAt: parseFinancialYearRange(String(req.query.financialYear))! } : {}),
    ...branchWhere,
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
      assignments: { where: { isActive: true }, include: { user: { select: { id: true, fullName: true, avatarUrl: true } }, team: { select: { id: true, name: true } } } },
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
  await assertBranchAccess(req, req.body.branchId, req.body.subBranchId);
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

  if (project.status === ProjectStatus.COMPLETED) {
    await syncProjectCommissionEligibility(req.tenantDb, project.id);
  }

  return sendSuccess(res, saved, "Project commission allocations configured", 201);
}));

// Helper: Recalculate project progressPercent cleanly from milestones
async function recalcProjectProgressFromMilestones(db: import("@prisma/client").PrismaClient, projectId: string) {
  const milestones = await db.projectMilestone.findMany({ where: { projectId } });
  if (milestones.length === 0) return null;
  const doneCount = milestones.filter((m) => m.isCompleted).length;
  const pct = Math.round((doneCount / milestones.length) * 100);
  const current = await db.project.findUnique({ where: { id: projectId }, select: { status: true } });
  await db.project.update({
    where: { id: projectId },
    data: {
      progressPercent: pct,
      ...(current?.status === ProjectStatus.NOT_STARTED && doneCount > 0 ? { status: ProjectStatus.IN_PROGRESS } : {}),
    },
  });
  return pct;
}

// Add Milestone to Project
router.post("/:id/milestones", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  title: z.string().min(2),
  dueDate: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const project = await req.tenantDb.project.findUnique({
    where: { id: req.params.id },
    include: { milestones: { select: { sortOrder: true } } },
  });
  if (!project || project.deletedAt) throw new AppError(404, "Project not found");
  const maxOrder = project.milestones.reduce((m, r) => Math.max(m, r.sortOrder), 0);
  const created = await req.tenantDb.projectMilestone.create({
    data: {
      projectId: project.id,
      title: req.body.title,
      dueDate: req.body.dueDate ? new Date(req.body.dueDate) : null,
      sortOrder: maxOrder + 1,
    },
  });
  await recalcProjectProgressFromMilestones(req.tenantDb, project.id);
  return sendSuccess(res, created, "Milestone added", 201);
}));

// Toggle / Edit Project Milestone (auto-updates progressPercent!)
router.patch("/milestones/:milestoneId", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  title: z.string().min(2).optional(),
  dueDate: z.string().optional().nullable(),
  isCompleted: z.boolean().optional(),
})), asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.projectMilestone.findUnique({ where: { id: req.params.milestoneId } });
  if (!existing) throw new AppError(404, "Milestone not found");
  const updated = await req.tenantDb.projectMilestone.update({
    where: { id: existing.id },
    data: {
      ...(req.body.title !== undefined ? { title: req.body.title } : {}),
      ...(req.body.dueDate !== undefined ? { dueDate: req.body.dueDate ? new Date(req.body.dueDate) : null } : {}),
      ...(req.body.isCompleted !== undefined
        ? { isCompleted: req.body.isCompleted, completedAt: req.body.isCompleted ? new Date() : null }
        : {}),
    },
  });
  const progressPercent = await recalcProjectProgressFromMilestones(req.tenantDb, existing.projectId);
  return sendSuccess(res, { milestone: updated, progressPercent }, "Milestone updated");
}));

// Delete Project Milestone
router.delete("/milestones/:milestoneId", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.projectMilestone.findUnique({ where: { id: req.params.milestoneId } });
  if (!existing) throw new AppError(404, "Milestone not found");
  await req.tenantDb.projectMilestone.delete({ where: { id: existing.id } });
  const progressPercent = await recalcProjectProgressFromMilestones(req.tenantDb, existing.projectId);
  return sendSuccess(res, { deleted: true, progressPercent }, "Milestone removed");
}));

// Complete Project -> Enforces 100% Milestone Completion Gate + Triggers Commission Eligibility Check!
router.patch("/:id/status", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  status: z.nativeEnum(ProjectStatus),
  progressPercent: z.coerce.number().int().min(0).max(100).optional(),
  repoOrLiveUrl: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.project.findUnique({
    where: { id: req.params.id },
    include: { milestones: true },
  });
  if (!existing || existing.deletedAt) throw new AppError(404, "Project not found");

  if (req.body.status === ProjectStatus.COMPLETED && existing.milestones.length > 0) {
    const incomplete = existing.milestones.filter((m) => !m.isCompleted);
    if (incomplete.length > 0) {
      throw new AppError(
        400,
        `Cannot mark project COMPLETED until all milestones are done. Pending: ${incomplete.map((m) => m.title).join(", ")}`,
        "PROJECT_MILESTONES_INCOMPLETE"
      );
    }
  }

  const updated = await req.tenantDb.project.update({
    where: { id: existing.id },
    data: {
      status: req.body.status,
      ...(req.body.progressPercent !== undefined ? { progressPercent: req.body.progressPercent } : {}),
      ...(req.body.repoOrLiveUrl !== undefined ? { repoOrLiveUrl: req.body.repoOrLiveUrl || null } : {}),
      ...(req.body.status === ProjectStatus.COMPLETED ? { completedAt: new Date(), progressPercent: 100 } : {}),
    },
  });

  if (req.body.status === ProjectStatus.COMPLETED) {
    await syncProjectCommissionEligibility(req.tenantDb, updated.id);
  }
  return sendSuccess(res, updated, "Project status updated");
}));

const complimentaryOfferInputSchema = z.object({
  offerType: z.enum(["DOMAIN", "SERVER", "DOMAIN_AND_SERVER", "SSL", "EMAIL_HOSTING", "AMC_MAINTENANCE", "OTHER"]).default("DOMAIN_AND_SERVER"),
  title: z.string().min(2),
  startDate: z.string().optional(),
  durationMonths: z.coerce.number().int().min(1).max(60).default(12),
  domainName: z.string().optional().nullable(),
  registrar: z.string().optional().nullable(),
  serverProvider: z.string().optional().nullable(),
  serverIpOrPanel: z.string().optional().nullable(),
  sslStatus: z.string().optional().nullable(),
  postFreeRenewalPrice: z.coerce.number().min(0).default(0),
  renewalBillingCycle: z.enum(["YEARLY", "HALF_YEARLY", "QUARTERLY", "MONTHLY"]).default("YEARLY"),
  vendorCostPaid: z.coerce.number().min(0).default(0),
  vendorPaymentMode: z.string().optional(),
  notes: z.string().optional().nullable(),
});

type ComplimentaryOfferInput = z.infer<typeof complimentaryOfferInputSchema>;

async function provisionComplimentaryOffersForProject(
  db: PrismaClient,
  project: { id: string; projectCode: string; title: string; clientId: string; branchId: string; subBranchId: string | null },
  offers: ComplimentaryOfferInput[],
  defaultStartDate: Date,
  actorUserId: string
) {
  if (!offers.length) return [];

  // Resolve a Hosting/Domain/AMC ServiceMaster (or auto-create one cleanly if catalog doesn't have one)
  let hostingService = await db.serviceMaster.findFirst({
    where: {
      isActive: true,
      OR: [
        { category: { slug: { in: ["domain-service", "cloud-service", "maintenance-service", "cloud-and-maintenance-service"] } } },
        { serviceType: ServiceType.SUBSCRIPTION },
      ],
    },
    orderBy: { createdAt: "asc" },
  });

  if (!hostingService) {
    let cat = await db.serviceCategory.findFirst({
      where: { slug: { in: ["domain-service", "cloud-service", "maintenance-service"] } },
    });
    if (!cat) {
      cat = await db.serviceCategory.upsert({
        where: { slug: "cloud-and-maintenance-service" },
        update: {},
        create: { name: "Domain, Server & Maintenance", slug: "cloud-and-maintenance-service", sortOrder: 50 },
      });
    }
    hostingService = await db.serviceMaster.upsert({
      where: { code: "DOM-SRV-AMC" },
      update: {},
      create: {
        categoryId: cat.id,
        name: "Domain & Server Hosting",
        code: "DOM-SRV-AMC",
        serviceType: ServiceType.SUBSCRIPTION,
        hsnSacCode: "998315",
        gstRate: 18,
      },
    });
  }

  const createdEngagements: Array<{ id: string; engagementCode: string; serviceStartDate: Date; serviceEndDate: Date; domainOrServerMeta: Prisma.JsonValue }> = [];
  const fy = getFinancialYear(defaultStartDate);

  for (const offer of offers) {
    const startDt = offer.startDate ? new Date(offer.startDate) : new Date(defaultStartDate);
    const endDt = addCycles(startDt, BillingCycleUnit.MONTHLY, offer.durationMonths);
    const code = await nextDocumentNumber(db, {
      docType: "ENGAGEMENT",
      prefix: "SUB",
      financialYear: fy,
      branchId: project.branchId,
      subBranchId: project.subBranchId,
    });

    const metaPayload: Record<string, unknown> = {
      isComplimentary: true,
      sourceProjectId: project.id,
      sourceProjectCode: project.projectCode,
      sourceProjectTitle: project.title,
      offerType: offer.offerType,
      title: offer.title.trim(),
      freeDurationMonths: offer.durationMonths,
      domainName: offer.domainName?.trim() || null,
      registrar: offer.registrar?.trim() || null,
      serverProvider: offer.serverProvider?.trim() || null,
      serverIpOrPanel: offer.serverIpOrPanel?.trim() || null,
      sslStatus: offer.sslStatus?.trim() || null,
      postFreeRenewalPrice: round2(offer.postFreeRenewalPrice || 0),
      renewalBillingCycle: offer.renewalBillingCycle,
      vendorCostPaid: round2(offer.vendorCostPaid || 0),
      notes: offer.notes?.trim() || null,
    };

    const isFutureStart = startDt.getTime() > Date.now() + 12 * 3600 * 1000;

    const eng = await db.$transaction(async (tx) => {
      const created = await tx.serviceEngagement.create({
        data: {
          engagementCode: code,
          branchId: project.branchId,
          subBranchId: project.subBranchId,
          clientId: project.clientId,
          serviceId: hostingService.id,
          billingType: BillingTaxType.NON_GST,
          billingCycle: BillingCycleUnit.MONTHLY,
          scheduleMode: InstallmentScheduleMode.SUBSCRIPTION_ADVANCE,
          invoiceMode: InvoiceIssuanceMode.CONSOLIDATED,
          totalServiceCycles: offer.durationMonths,
          advanceCyclesPaid: offer.durationMonths,
          unitCyclePrice: 0,
          setupFee: 0,
          discountAmount: 0,
          gstRate: 0,
          totalContractValue: 0,
          serviceStartDate: startDt,
          serviceEndDate: endDt,
          status: isFutureStart ? EngagementStatus.PENDING_START : EngagementStatus.ACTIVE,
          domainOrServerMeta: metaPayload as Prisma.InputJsonValue,
        },
      });

      await tx.serviceCycle.create({
        data: {
          engagementId: created.id,
          cycleNumber: 1,
          cycleLabel: `Complimentary ${offer.durationMonths}M Term (${startDt.toLocaleString("en-IN", { month: "short", year: "numeric" })})`,
          periodStart: startDt,
          periodEnd: endDt,
          status: "IN_PROGRESS",
        },
      });

      if (offer.vendorCostPaid && offer.vendorCostPaid > 0) {
        await recordAutoExpense(tx, {
          branchId: project.branchId,
          subBranchId: project.subBranchId,
          projectId: project.id,
          categoryName: "Domain & Server Hosting",
          title: `Complimentary Offer Vendor Cost: ${offer.title.trim()}${offer.domainName ? ` (${offer.domainName.trim()})` : ""} — ${project.projectCode}`,
          amount: offer.vendorCostPaid,
          expenseDate: startDt,
          paymentMode: offer.vendorPaymentMode || "BANK_TRANSFER",
          vendorName: offer.registrar || offer.serverProvider || "Hosting / Domain Vendor",
          notes: `Vendor purchase cost for complimentary ${offer.durationMonths}-month offer on ${project.projectCode} (${created.engagementCode})`,
          approvedById: actorUserId,
        });
      }

      return created;
    });

    await syncEngagementReminders(db, eng.id);
    createdEngagements.push({
      id: eng.id,
      engagementCode: eng.engagementCode,
      serviceStartDate: eng.serviceStartDate,
      serviceEndDate: eng.serviceEndDate,
      domainOrServerMeta: eng.domainOrServerMeta,
    });
  }

  return createdEngagements;
}

// Complete Project + Optional Complimentary Free Offers Handover (Domain, Server, SSL, AMC, etc.)
router.post("/:id/complete", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  handoverDate: z.string().optional(),
  repoOrLiveUrl: z.string().optional().nullable(),
  handoverNotes: z.string().optional().nullable(),
  complimentaryOffers: z.array(complimentaryOfferInputSchema).default([]),
})), asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.project.findUnique({
    where: { id: req.params.id },
    include: { milestones: true },
  });
  if (!existing || existing.deletedAt) throw new AppError(404, "Project not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);

  if (existing.milestones.length > 0) {
    const incomplete = existing.milestones.filter((m) => !m.isCompleted);
    if (incomplete.length > 0) {
      throw new AppError(
        400,
        `Cannot mark project COMPLETED until all milestones are done. Pending: ${incomplete.map((m) => m.title).join(", ")}`,
        "PROJECT_MILESTONES_INCOMPLETE"
      );
    }
  }

  const handoverDt = req.body.handoverDate ? new Date(req.body.handoverDate) : new Date();
  const nextDescription = req.body.handoverNotes
    ? `${existing.description ? existing.description + "\n\n" : ""}Handover Notes (${handoverDt.toISOString().slice(0, 10)}): ${req.body.handoverNotes}`
    : existing.description;

  const updated = await req.tenantDb.project.update({
    where: { id: existing.id },
    data: {
      status: ProjectStatus.COMPLETED,
      progressPercent: 100,
      completedAt: handoverDt,
      ...(req.body.repoOrLiveUrl !== undefined ? { repoOrLiveUrl: req.body.repoOrLiveUrl || null } : {}),
      ...(nextDescription !== undefined ? { description: nextDescription } : {}),
    },
  });

  await syncProjectCommissionEligibility(req.tenantDb, updated.id);

  const complimentaryEngagements = await provisionComplimentaryOffersForProject(
    req.tenantDb,
    updated,
    req.body.complimentaryOffers ?? [],
    handoverDt,
    req.user!.sub
  );

  return sendSuccess(
    res,
    { project: updated, complimentaryEngagements },
    complimentaryEngagements.length > 0
      ? `Project completed & ${complimentaryEngagements.length} complimentary offer(s) registered with 60-day renewal alerts!`
      : "Project marked COMPLETED & commissions synced"
  );
}));

// Add Complimentary Free Domain / Server / AMC Offer to an Already-Created or Completed Project
router.post("/:id/complimentary-offers", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  offers: z.array(complimentaryOfferInputSchema).min(1),
})), asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.project.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Project not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);

  const created = await provisionComplimentaryOffersForProject(
    req.tenantDb,
    existing,
    req.body.offers,
    existing.completedAt ?? new Date(),
    req.user!.sub
  );

  return sendSuccess(res, created, `${created.length} complimentary offer(s) registered & renewal reminders scheduled`, 201);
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
  const branchOnlyWhere = await buildBranchOnlyWhere(req);
  const fyRange = parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null);

  return sendSuccess(res, await req.tenantDb.task.findMany({
    where: {
      ...branchOnlyWhere,
      ...(req.query.projectId ? { projectId: String(req.query.projectId) } : {}),
      ...(req.query.engagementId ? { engagementId: String(req.query.engagementId) } : {}),
      ...(req.query.assignedToId ? { assignedToId: String(req.query.assignedToId) } : {}),
      ...(req.query.status ? { status: String(req.query.status) as TaskStatus } : {}),
      ...(req.query.priority ? { priority: String(req.query.priority) as TaskPriority } : {}),
      ...(fyRange ? { createdAt: fyRange } : {}),
      ...(isAdmin ? {} : { assignedToId: req.user!.sub }),
    },
    include: {
      branch: { select: { id: true, name: true, branchCode: true } },
      project: { select: { id: true, projectCode: true, title: true } },
      engagement: { select: { id: true, engagementCode: true, service: { select: { name: true } } } },
      assignedTo: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
      createdBy: { select: { id: true, fullName: true, avatarUrl: true } },
    },
    orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
  }));
}));

router.post("/tasks", requirePermission("TASKS", "canCreate"), validateBody(z.object({
  branchId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional().nullable(),
  engagementId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  description: z.string().optional().nullable(),
  priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
  assignedToId: z.string().uuid().optional().nullable(),
  dueDate: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  let branchId: string | undefined = req.body.branchId;
  if (!branchId) {
    const hq = await req.tenantDb.branch.findFirst({ where: { isActive: true }, orderBy: [{ isHeadOffice: "desc" }, { createdAt: "asc" }], select: { id: true } });
    branchId = hq?.id;
  }
  if (!branchId) throw new AppError(400, "Branch is required to create a task");

  const task = await req.tenantDb.task.create({
    data: {
      branchId,
      projectId: req.body.projectId ?? null,
      engagementId: req.body.engagementId ?? null,
      title: req.body.title,
      description: req.body.description ?? null,
      priority: req.body.priority,
      assignedToId: req.body.assignedToId ?? null,
      dueDate: req.body.dueDate ? new Date(req.body.dueDate) : null,
      createdById: req.user!.sub,
    },
    include: {
      project: { select: { id: true, projectCode: true, title: true } },
      engagement: { select: { id: true, engagementCode: true } },
      assignedTo: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
    },
  });
  return sendSuccess(res, task, "Task created", 201);
}));

router.patch("/tasks/:id", requirePermission("TASKS", "canEdit"), validateBody(z.object({
  title: z.string().min(2).optional(),
  description: z.string().optional().nullable(),
  priority: z.nativeEnum(TaskPriority).optional(),
  status: z.nativeEnum(TaskStatus).optional(),
  assignedToId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  engagementId: z.string().uuid().optional().nullable(),
  dueDate: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const { dueDate, status, ...rest } = req.body;
  const updated = await req.tenantDb.task.update({
    where: { id: req.params.id },
    data: {
      ...rest,
      ...(status ? { status, completedAt: status === "DONE" ? new Date() : null } : {}),
      ...(dueDate !== undefined ? { dueDate: dueDate ? new Date(dueDate) : null } : {}),
    },
  });
  return sendSuccess(res, updated, "Task updated");
}));

router.patch("/tasks/:id/status", requirePermission("TASKS", "canEdit"), validateBody(z.object({ status: z.nativeEnum(TaskStatus) })), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.task.update({
    where: { id: req.params.id },
    data: { status: req.body.status, completedAt: req.body.status === "DONE" ? new Date() : null },
  }));
}));

router.delete("/tasks/:id", requirePermission("TASKS", "canDelete"), asyncHandler(async (req, res) => {
  await req.tenantDb.task.delete({ where: { id: req.params.id } });
  return sendSuccess(res, { deleted: true }, "Task deleted");
}));

// --- Project-Scoped Client Support Tickets + Unassigned Broadcast ---
router.get("/tickets", requirePermission("SUPPORT", "canView", { allowClientPortal: true }), asyncHandler(async (req, res) => {
  const branchOnlyWhere = req.user!.linkedClientId ? {} : await buildBranchOnlyWhere(req);
  const where = {
    ...branchOnlyWhere,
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

router.post(
  "/tickets",
  requirePermission("SUPPORT", "canCreate", { allowClientPortal: true }),
  ticketMediaUploader.array("attachments", 6),
  asyncHandler(async (req, res) => {
    const parsed = z.object({
      clientId: z.string().uuid().optional(),
      projectId: z.string().uuid().optional().nullable().or(z.literal("")),
      subject: z.string().min(3, "Subject must be at least 3 characters"),
      description: z.string().min(3, "Description is required"),
      priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
    }).parse(req.body);

    const clientId = req.user!.linkedClientId ?? parsed.clientId;
    if (!clientId) throw new AppError(400, "clientId is required");
    const client = await req.tenantDb.client.findUnique({ where: { id: clientId } });
    if (!client) throw new AppError(404, "Client not found");

    const uploadedMedia = serializeTicketUploads(req.files as Express.Multer.File[] | undefined);
    const ticketNo = await nextDocumentNumber(req.tenantDb, { docType: "TICKET", prefix: "TKT", financialYear: getFinancialYear(), branchId: client.branchId });

    const ticket = await req.tenantDb.$transaction(async (tx) => {
      const created = await tx.supportTicket.create({
        data: {
          ticketNo,
          branchId: client.branchId,
          clientId: client.id,
          projectId: parsed.projectId || null,
          subject: parsed.subject,
          description: parsed.description,
          priority: parsed.priority,
        },
      });
      if (uploadedMedia.length > 0) {
        await tx.supportTicketMessage.create({
          data: {
            ticketId: created.id,
            senderType: req.user!.linkedClientId ? "CLIENT" : "STAFF",
            senderUserId: req.user!.sub,
            senderName: req.user!.fullName,
            message: parsed.description,
            attachmentsJson: uploadedMedia,
            isInternalNote: false,
          },
        });
      }
      return created;
    });

  // Resolve ALL emails associated with this project
  const emails = new Set<string>();
  let isUnassignedAlert = false;
  if (ticket.projectId) {
    const assigns = await req.tenantDb.projectAssignment.findMany({
      where: { projectId: ticket.projectId },
      include: {
        user: { select: { id: true, fullName: true, email: true, isActive: true, employeeProfile: { select: { employmentStatus: true } } } },
        team: { include: { members: { include: { user: { select: { id: true, fullName: true, email: true, isActive: true, employeeProfile: { select: { employmentStatus: true } } } } } } } },
      },
      orderBy: { assignedAt: "desc" },
    });
    const exitedNames: string[] = [];
    let primaryActiveUserId: string | null = null;
    for (const a of assigns) {
      if (a.user) {
        const stillEmployed = a.user.isActive && (!a.user.employeeProfile || a.user.employeeProfile.employmentStatus === "ACTIVE");
        if (a.isActive && stillEmployed) {
          if (!primaryActiveUserId) primaryActiveUserId = a.user.id;
          if (a.user.email) emails.add(a.user.email);
        } else if (!stillEmployed) {
          exitedNames.push(a.user.fullName);
        }
      }
      if (a.isActive && a.team) {
        for (const m of a.team.members) {
          const ok = m.user.isActive && (!m.user.employeeProfile || m.user.employeeProfile.employmentStatus === "ACTIVE");
          if (ok) {
            if (!primaryActiveUserId) primaryActiveUserId = m.user.id;
            if (m.user.email) emails.add(m.user.email);
          } else {
            exitedNames.push(m.user.fullName);
          }
        }
      }
    }
    if (primaryActiveUserId) {
      await req.tenantDb.supportTicket.update({ where: { id: ticket.id }, data: { assignedToId: primaryActiveUserId } });
    } else if (exitedNames.length > 0) {
      isUnassignedAlert = true;
      const uniqExited = Array.from(new Set(exitedNames)).join(", ");
      await req.tenantDb.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          senderType: "STAFF",
          senderName: "System Escalation",
          message: `ESCALATION: Original project assignee(s) [${uniqExited}] have left the company. Ticket routed to Branch Admin, Project Monitor & Super Admin for immediate reassignment.`,
          isInternalNote: true,
        },
      });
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

  return sendSuccess(res, { ticket, notifiedCount: emails.size, unassignedBroadcast: isUnassignedAlert, attachmentsCount: uploadedMedia.length }, "Ticket raised & team notified", 201);
  })
);

router.post(
  "/tickets/:id/messages",
  ticketMediaUploader.array("attachments", 6),
  asyncHandler(async (req, res) => {
    const rawMsg = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const isInternalNote = req.body?.isInternalNote === true || req.body?.isInternalNote === "true";
    const uploadedMedia = serializeTicketUploads(req.files as Express.Multer.File[] | undefined);

    if (!rawMsg && uploadedMedia.length === 0) {
      throw new AppError(400, "Enter a message or attach an image, audio, or video file", "EMPTY_REPLY");
    }

    const msg = await req.tenantDb.supportTicketMessage.create({
      data: {
        ticketId: req.params.id,
        senderType: req.user!.linkedClientId ? "CLIENT" : "STAFF",
        senderUserId: req.user!.sub,
        senderName: req.user!.fullName,
        message: rawMsg || `Attached ${uploadedMedia.length} media file(s)`,
        attachmentsJson: uploadedMedia.length > 0 ? uploadedMedia : undefined,
        isInternalNote: req.user!.linkedClientId ? false : isInternalNote,
      },
    });
    return sendSuccess(res, msg, "Reply posted", 201);
  })
);

router.patch("/tickets/:id/status", requirePermission("SUPPORT", "canEdit"), validateBody(z.object({ status: z.nativeEnum(TicketStatus) })), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.supportTicket.update({
    where: { id: req.params.id },
    data: { status: req.body.status, resolvedAt: req.body.status === "RESOLVED" ? new Date() : null },
  }));
}));

router.patch("/tickets/:id/assign", requirePermission("SUPPORT", "canEdit"), validateBody(z.object({
  assignedToId: z.string().uuid().nullable(),
})), asyncHandler(async (req, res) => {
  const updated = await req.tenantDb.supportTicket.update({
    where: { id: req.params.id },
    data: { assignedToId: req.body.assignedToId },
    include: { assignedTo: { select: { id: true, fullName: true, email: true } }, client: { select: { companyName: true } } },
  });
  if (updated.assignedTo?.email) {
    await dispatchTenantEmail(req.tenantDb, {
      branchId: updated.branchId,
      purpose: EmailPurpose.SUPPORT,
      to: updated.assignedTo.email,
      recipientName: updated.assignedTo.fullName,
      subject: `Ticket Assigned: ${updated.ticketNo} — ${updated.subject}`,
      html: `<p>Ticket <strong>${updated.ticketNo}</strong> (${updated.client.companyName}) has been assigned to you.</p><p>Subject: ${updated.subject}</p>`,
      templateCode: "TICKET_ASSIGNED",
      entityType: "SupportTicket",
      entityId: updated.id,
      sentByUserId: req.user!.sub,
    });
  }
  return sendSuccess(res, updated, updated.assignedTo ? `Assigned to ${updated.assignedTo.fullName}` : "Ticket unassigned");
}));

router.post("/tickets/:id/reopen", validateBody(z.object({
  reason: z.string().min(2).optional(),
})), asyncHandler(async (req, res) => {
  const ticket = await req.tenantDb.supportTicket.findUnique({ where: { id: req.params.id } });
  if (!ticket) throw new AppError(404, "Ticket not found");
  if (req.user!.linkedClientId && ticket.clientId !== req.user!.linkedClientId) throw new AppError(403, "Access denied");
  const updated = await req.tenantDb.$transaction(async (tx) => {
    const u = await tx.supportTicket.update({ where: { id: ticket.id }, data: { status: TicketStatus.OPEN, resolvedAt: null } });
    await tx.supportTicketMessage.create({
      data: { ticketId: ticket.id, senderType: req.user!.linkedClientId ? "CLIENT" : "STAFF", senderUserId: req.user!.sub, senderName: req.user!.fullName, message: req.body.reason ? `Reopened ticket: ${req.body.reason}` : "Ticket reopened for follow-up." },
    });
    return u;
  });
  return sendSuccess(res, updated, "Ticket reopened");
}));

// Full Dedicated Project Workspace Page endpoint (placed after /my-earnings, /tasks, /tickets)
router.get("/:id", requirePermission("PROJECTS", "canView", { allowClientPortal: true }), asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  const project = await req.tenantDb.project.findUnique({
    where: { id: req.params.id },
    include: {
      client: { select: { id: true, clientCode: true, companyName: true, primaryContact: true, phone: true, email: true } },
      branch: { select: { id: true, branchCode: true, name: true } },
      engagement: { select: { id: true, engagementCode: true, totalContractValue: true, status: true } },
      milestones: { orderBy: { sortOrder: "asc" } },
      assignments: {
        include: {
          user: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
          team: { select: { id: true, name: true } },
          unassignedBy: { select: { id: true, fullName: true, avatarUrl: true } },
        },
        orderBy: [{ isActive: "desc" }, { assignedAt: "desc" }],
      },
      tasks: {
        include: { assignedTo: { select: { id: true, fullName: true, email: true, avatarUrl: true } }, createdBy: { select: { id: true, fullName: true } } },
        orderBy: [{ status: "asc" }, { dueDate: "asc" }],
      },
      tickets: {
        select: { id: true, ticketNo: true, subject: true, priority: true, status: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      },
      ...(isAdmin
        ? {
            commissionAllocations: {
              include: { user: { select: { id: true, fullName: true, email: true } } },
              orderBy: { createdAt: "desc" },
            },
            earnings: {
              include: {
                user: { select: { id: true, fullName: true, email: true } },
                invoice: { select: { id: true, invoiceNo: true, status: true, balanceDue: true } },
              },
              orderBy: { createdAt: "desc" },
            },
          }
        : {}),
    },
  });

  if (!project || project.deletedAt) throw new AppError(404, "Project not found");
  if (req.user!.linkedClientId && project.clientId !== req.user!.linkedClientId) {
    throw new AppError(403, "Access denied to this project");
  }
  if (!req.user!.linkedClientId) await assertBranchAccess(req, project.branchId, project.subBranchId);

  // Non-admin staff must be assigned directly or via team pod
  if (!isAdmin && !req.user!.linkedClientId) {
    const userTeams = await req.tenantDb.teamMember.findMany({ where: { userId: req.user!.sub }, select: { teamId: true } });
    const teamIds = new Set(userTeams.map((t) => t.teamId));
    const hasAccess = project.assignments.some(
      (a) => a.isActive && (a.userId === req.user!.sub || (a.teamId ? teamIds.has(a.teamId) : false))
    );
    if (!hasAccess) throw new AppError(403, "You are not assigned to this project");
  }

  const invoices = await req.tenantDb.invoice.findMany({
    where: {
      deletedAt: null,
      OR: [
        { projectId: project.id },
        ...(project.engagementId ? [{ engagementId: project.engagementId }] : []),
      ],
    },
    select: {
      id: true,
      invoiceNo: true,
      billingType: true,
      grandTotal: true,
      amountPaid: true,
      balanceDue: true,
      status: true,
      invoiceDate: true,
    },
    orderBy: { invoiceDate: "desc" },
  });

  const clientRetainers = await req.tenantDb.serviceEngagement.findMany({
    where: { clientId: project.clientId, deletedAt: null },
    select: {
      id: true,
      engagementCode: true,
      status: true,
      unitCyclePrice: true,
      totalContractValue: true,
      serviceStartDate: true,
      serviceEndDate: true,
      domainOrServerMeta: true,
      service: { select: { name: true } },
    },
    orderBy: { serviceEndDate: "asc" },
  });
  const complimentaryEngagements = clientRetainers.filter((e) => {
    const m = e.domainOrServerMeta && typeof e.domainOrServerMeta === "object"
      ? (e.domainOrServerMeta as Record<string, unknown>)
      : null;
    return m?.sourceProjectId === project.id || e.id === project.engagementId;
  });

  const expenses = await req.tenantDb.expense.findMany({
    where: { projectId: project.id, deletedAt: null },
    include: { category: { select: { name: true } } },
    orderBy: { expenseDate: "desc" },
  });
  return sendSuccess(res, { ...project, invoices, complimentaryEngagements, expenses });
}));

router.patch("/:id", requirePermission("PROJECTS", "canEdit"), validateBody(z.object({
  title: z.string().min(2).optional(),
  description: z.string().optional().nullable(),
  startDate: z.string().optional().nullable(),
  deadlineDate: z.string().optional().nullable(),
  repoOrLiveUrl: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.project.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Project not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);
  const { startDate, deadlineDate, ...rest } = req.body;
  const updated = await req.tenantDb.project.update({
    where: { id: existing.id },
    data: { ...rest, ...(startDate !== undefined ? { startDate: startDate ? new Date(startDate) : null } : {}), ...(deadlineDate !== undefined ? { deadlineDate: deadlineDate ? new Date(deadlineDate) : null } : {}) },
  });
  return sendSuccess(res, updated, "Project updated");
}));

router.delete("/:id", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.project.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Project not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);
  return sendSuccess(
    res,
    await softDeleteEntity(req.tenantDb, { moduleCode: "PROJECTS", entityType: "Project", entityId: existing.id, displayTitle: `${existing.projectCode} — ${existing.title}`, deletedById: req.user!.sub }),
    "Project moved to Recycle Bin"
  );
}));

export default router;
