import { z } from "zod";
import { BillingTaxType, DiscountType, EarningSourceType, EarningStatus, EmailPurpose, InvoiceSourceType, InvoiceStatus, PayoutType, ProjectAddonStatus, ProjectStatus, TaskPriority, TaskStatus, TicketStatus, VerifiableDocType } from "@prisma/client";
import { buildVerifyUrl, registerPublicQrDocument } from "../../shared/qr";
import { dispatchMultiChannelMessage } from "../../shared/comms";
import { syncInvoiceReminders } from "../../core/reminders/reminder.service";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { buildDateRangeFilter, buildPaginationMeta, mergeDateRanges, paginateArray, parsePagination, pickOrderBy, sendPaginated } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { computeLineTax, nextDocumentNumber, round2 } from "../../shared/finance";
import { getFinancialYear, parseFinancialYearRange } from "../../shared/date";
import { dispatchTenantEmail } from "../../shared/mailer";
import { env } from "../../config/env";
import { assertBranchAccess, buildBranchOnlyWhere, buildBranchScopeWhere } from "../../shared/middleware/branchScope";
import { FALLBACK_TICKET_ROLE_SLUGS } from "../../config/constants";
import { softDeleteEntity } from "../../core/audit-files/recycleBin.service";
import { getUnifiedTasksFeed, serializeTicketUploads, syncProjectCommissionEligibility, recalcProjectProgressFromMilestones, provisionComplimentaryOffersForProject } from "./project.service";

// --- Projects ---
export const listAll = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "createdAt" });
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  const userTeams = await req.tenantDb.teamMember.findMany({ where: { userId: req.user!.sub }, select: { teamId: true } });
  const teamIds = userTeams.map((t) => t.teamId);

  const branchWhere = req.user!.linkedClientId ? {} : await buildBranchScopeWhere(req);
  const fyRange = parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null);
  const dateRange = mergeDateRanges(fyRange, buildDateRangeFilter(p));

  const baseWhere = {
    deletedAt: null,
    ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId } : {}),
    ...(fyRange ? { createdAt: fyRange } : {}),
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

  const where = {
    ...baseWhere,
    ...(dateRange ? { createdAt: dateRange } : {}),
    ...(req.query.status ? { status: String(req.query.status) as ProjectStatus } : {}),
    ...(p.search
      ? {
          OR: [
            { projectCode: { contains: p.search } },
            { title: { contains: p.search } },
            { client: { companyName: { contains: p.search } } },
          ],
        }
      : {}),
  };

  const orderBy = pickOrderBy(p, ["createdAt", "title", "progressPercent", "deadlineDate", "status"], { createdAt: "desc" });
  const nowDt = new Date();
  const [rows, total, totalAll, completedCount, overdueCount, avgAgg] = await Promise.all([
    req.tenantDb.project.findMany({
      where,
      include: {
        client: { select: { id: true, companyName: true } },
        assignments: { where: { isActive: true }, include: { user: { select: { id: true, fullName: true, avatarUrl: true } }, team: { select: { id: true, name: true } } } },
        milestones: { orderBy: { sortOrder: "asc" } },
        ...(isAdmin ? { commissionAllocations: { include: { user: { select: { id: true, fullName: true } } } } } : {}),
      },
      orderBy,
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.project.count({ where }),
    req.tenantDb.project.count({ where: baseWhere }),
    req.tenantDb.project.count({ where: { ...baseWhere, status: ProjectStatus.COMPLETED } }),
    req.tenantDb.project.count({ where: { ...baseWhere, status: { not: ProjectStatus.COMPLETED }, deadlineDate: { lt: nowDt } } }),
    req.tenantDb.project.aggregate({ where: baseWhere, _avg: { progressPercent: true } }),
  ]);

  const activeCount = Math.max(0, totalAll - completedCount);
  const avgProgress = Math.round(Number(avgAgg._avg.progressPercent || 0));
  return sendPaginated(res, rows, total, p, {
    summary: { totalAll, activeCount, completedCount, overdueCount, avgProgress },
  });
});

export const create = asyncHandler(async (req, res) => {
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
});

// Assign User or Team
export const assign = asyncHandler(async (req, res) => {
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
});

// Unassign Anyone Anytime WITH MANDATORY REASON (forfeits pending commission share & preserves audit!)
export const unassignAssignments = asyncHandler(async (req, res) => {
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
});

// Commission Setup (Grand Total default, multi-stakeholder splits)
export const createCommissions = asyncHandler(async (req, res) => {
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
});

// Add Milestone to Project
export const createMilestones = asyncHandler(async (req, res) => {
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
});

// Toggle / Edit Project Milestone (auto-updates progressPercent!)
export const updateMilestones = asyncHandler(async (req, res) => {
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
});

// Delete Project Milestone
export const deleteMilestones = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.projectMilestone.findUnique({ where: { id: req.params.milestoneId } });
  if (!existing) throw new AppError(404, "Milestone not found");
  await req.tenantDb.projectMilestone.delete({ where: { id: existing.id } });
  const progressPercent = await recalcProjectProgressFromMilestones(req.tenantDb, existing.projectId);
  return sendSuccess(res, { deleted: true, progressPercent }, "Milestone removed");
});

// Complete Project -> Enforces 100% Milestone Completion Gate + Triggers Commission Eligibility Check!
export const updateStatus = asyncHandler(async (req, res) => {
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
});

// Complete Project + Optional Complimentary Free Offers Handover (Domain, Server, SSL, AMC, etc.)
export const complete = asyncHandler(async (req, res) => {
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
});

// Add Complimentary Free Domain / Server / AMC Offer to an Already-Created or Completed Project
export const createComplimentaryOffers = asyncHandler(async (req, res) => {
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
});

// Worker "My Earnings" Dashboard
export const listMyEarnings = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const where = { userId: req.user!.sub };
  const [rows, total] = await Promise.all([
    req.tenantDb.userEarningLedger.findMany({
      where,
      include: {
        project: { select: { id: true, projectCode: true, title: true, status: true } },
        engagement: { select: { id: true, engagementCode: true } },
        invoice: { select: { id: true, invoiceNo: true, status: true, balanceDue: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.userEarningLedger.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

// --- Unified "My Day / All Deadlines" Aggregator (Tasks + Leads + Projects + Milestones + DM Deliverables + Legal + Tickets) ---
export const listUnifiedTasks = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  const [branchOnlyWhere, branchScopeWhere] = await Promise.all([
    buildBranchOnlyWhere(req),
    buildBranchScopeWhere(req),
  ]);
  const feed = await getUnifiedTasksFeed(req.tenantDb, {
    userId: req.user!.sub,
    isAdmin,
    filterAssignedToId: req.query.assignedToId ? String(req.query.assignedToId) : null,
    branchOnlyWhere,
    branchScopeWhere,
    sourceFilter: req.query.source ? String(req.query.source) : null,
  });

  const horizon = String(req.query.horizon || "ALL").toUpperCase();
  const q = p.search.toLowerCase();
  const filtered = feed.items.filter((it) => {
    if (horizon === "TODAY" && !it.isToday) return false;
    if (horizon === "OVERDUE" && !it.isOverdue) return false;
    if (horizon === "UPCOMING" && (it.isOverdue || it.isToday || !it.dueDate)) return false;
    if (p.month && (!it.dueDate || !it.dueDate.startsWith(p.month))) return false;
    if (p.dateFrom && (!it.dueDate || it.dueDate < p.dateFrom)) return false;
    if (p.dateTo && (!it.dueDate || it.dueDate > p.dateTo)) return false;
    if (q) {
      const hay = `${it.code} ${it.title} ${it.subtitle} ${it.source} ${it.priority} ${it.status} ${it.assignee?.fullName || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const { items, total } = paginateArray(filtered, p);
  return sendSuccess(
    res,
    { todayIso: feed.todayIso, summary: feed.summary, items },
    "Success",
    200,
    buildPaginationMeta(total, p)
  );
});

// --- Tasks ---
export const listTasks = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "dueDate", defaultSortOrder: "asc" });
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  const branchOnlyWhere = await buildBranchOnlyWhere(req);
  const fyRange = parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null);
  const dateRange = buildDateRangeFilter(p);
  const view = String(req.query.view || "").toUpperCase();

  const baseWhere = {
    ...branchOnlyWhere,
    ...(req.query.projectId ? { projectId: String(req.query.projectId) } : {}),
    ...(req.query.engagementId ? { engagementId: String(req.query.engagementId) } : {}),
    ...(req.query.assignedToId ? { assignedToId: String(req.query.assignedToId) } : {}),
    ...(fyRange ? { createdAt: fyRange } : {}),
    ...(isAdmin ? {} : { assignedToId: req.user!.sub }),
  };

  const statusFilter = req.query.status
    ? { status: String(req.query.status) as TaskStatus }
    : view === "DONE"
      ? { status: TaskStatus.DONE }
      : view === "OPEN"
        ? { status: { not: TaskStatus.DONE } }
        : {};

  const where = {
    ...baseWhere,
    ...statusFilter,
    ...(req.query.priority ? { priority: String(req.query.priority) as TaskPriority } : {}),
    ...(dateRange ? { dueDate: dateRange } : {}),
    ...(p.search
      ? {
          OR: [
            { title: { contains: p.search } },
            { description: { contains: p.search } },
            { project: { title: { contains: p.search } } },
            { project: { projectCode: { contains: p.search } } },
            { assignedTo: { fullName: { contains: p.search } } },
          ],
        }
      : {}),
  };

  const orderBy = pickOrderBy(p, ["dueDate", "createdAt", "title", "priority", "status"], [{ dueDate: "asc" }, { createdAt: "desc" }]);
  const [rows, total, totalAll, doneCount] = await Promise.all([
    req.tenantDb.task.findMany({
      where,
      include: {
        branch: { select: { id: true, name: true, branchCode: true } },
        project: { select: { id: true, projectCode: true, title: true } },
        engagement: { select: { id: true, engagementCode: true, service: { select: { name: true } } } },
        assignedTo: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
        createdBy: { select: { id: true, fullName: true, avatarUrl: true } },
      },
      orderBy,
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.task.count({ where }),
    req.tenantDb.task.count({ where: baseWhere }),
    req.tenantDb.task.count({ where: { ...baseWhere, status: TaskStatus.DONE } }),
  ]);
  return sendPaginated(res, rows, total, p, {
    summary: { totalAll, doneCount, openCount: Math.max(0, totalAll - doneCount) },
  });
});

export const createTasks = asyncHandler(async (req, res) => {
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
});

export const updateTasks = asyncHandler(async (req, res) => {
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
});

export const updateTasksStatus = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.task.update({
    where: { id: req.params.id },
    data: { status: req.body.status, completedAt: req.body.status === "DONE" ? new Date() : null },
  }));
});

export const deleteTasks = asyncHandler(async (req, res) => {
  await req.tenantDb.task.delete({ where: { id: req.params.id } });
  return sendSuccess(res, { deleted: true }, "Task deleted");
});

// --- Project-Scoped Client Support Tickets + Unassigned Broadcast ---
export const listTickets = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "createdAt" });
  const branchOnlyWhere = req.user!.linkedClientId ? {} : await buildBranchOnlyWhere(req);
  const dateRange = buildDateRangeFilter(p);
  const where = {
    ...branchOnlyWhere,
    ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId } : {}),
    ...(req.query.projectId ? { projectId: String(req.query.projectId) } : {}),
    ...(req.query.status ? { status: String(req.query.status) as TicketStatus } : {}),
    ...(req.query.priority ? { priority: String(req.query.priority) as TaskPriority } : {}),
    ...(dateRange ? { createdAt: dateRange } : {}),
    ...(p.search
      ? {
          OR: [
            { ticketNo: { contains: p.search } },
            { subject: { contains: p.search } },
            { description: { contains: p.search } },
            { client: { companyName: { contains: p.search } } },
            { project: { projectCode: { contains: p.search } } },
          ],
        }
      : {}),
  };
  const orderBy = pickOrderBy(p, ["createdAt", "ticketNo", "priority", "status"], { createdAt: "desc" });
  const [rows, total] = await Promise.all([
    req.tenantDb.supportTicket.findMany({
      where,
      include: {
        client: { select: { companyName: true } },
        project: { select: { projectCode: true, title: true } },
        messages: { where: req.user!.linkedClientId ? { isInternalNote: false } : {}, orderBy: { createdAt: "asc" } },
      },
      orderBy,
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.supportTicket.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createTickets = asyncHandler(async (req, res) => {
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
  });

export const createTicketsMessages = asyncHandler(async (req, res) => {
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
  });

export const updateTicketsStatus = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.supportTicket.update({
    where: { id: req.params.id },
    data: { status: req.body.status, resolvedAt: req.body.status === "RESOLVED" ? new Date() : null },
  }));
});

export const updateTicketsAssign = asyncHandler(async (req, res) => {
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
});

export const reopenTickets = asyncHandler(async (req, res) => {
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
});

// Full Dedicated Project Workspace Page endpoint (placed after /my-earnings, /tasks, /tickets)
export const getById = asyncHandler(async (req, res) => {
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

  const [expenses, addons] = await Promise.all([
    req.tenantDb.expense.findMany({ where: { projectId: project.id, deletedAt: null }, include: { category: { select: { name: true } } }, orderBy: { expenseDate: "desc" } }),
    req.tenantDb.projectAddon.findMany({ where: { projectId: project.id }, include: { invoice: { select: { id: true, invoiceNo: true, status: true, grandTotal: true, amountPaid: true, balanceDue: true, billingType: true } }, createdBy: { select: { id: true, fullName: true } } }, orderBy: { createdAt: "desc" } }),
  ]);
  return sendSuccess(res, { ...project, invoices, complimentaryEngagements, expenses, addons });
});

export const updateById = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.project.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Project not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);
  const { startDate, deadlineDate, ...rest } = req.body;
  const updated = await req.tenantDb.project.update({
    where: { id: existing.id },
    data: { ...rest, ...(startDate !== undefined ? { startDate: startDate ? new Date(startDate) : null } : {}), ...(deadlineDate !== undefined ? { deadlineDate: deadlineDate ? new Date(deadlineDate) : null } : {}) },
  });
  return sendSuccess(res, updated, "Project updated");
});

export const deleteById = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.project.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Project not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);
  return sendSuccess(
    res,
    await softDeleteEntity(req.tenantDb, { moduleCode: "PROJECTS", entityType: "Project", entityId: existing.id, displayTitle: `${existing.projectCode} — ${existing.title}`, deletedById: req.user!.sub }),
    "Project moved to Recycle Bin"
  );
});

export const createProjectAddon = asyncHandler(async (req, res) => {
  const project = await req.tenantDb.project.findUnique({ where: { id: req.params.id } });
  if (!project || project.deletedAt) throw new AppError(404, "Project not found");
  await assertBranchAccess(req, project.branchId, project.subBranchId);
  const addon = await req.tenantDb.projectAddon.create({
    data: {
      projectId: project.id,
      title: String(req.body.title).trim(),
      description: req.body.description ? String(req.body.description).trim() : null,
      amount: Number(req.body.amount),
      gstRate: req.body.billingType === BillingTaxType.NON_GST ? 0 : Number(req.body.gstRate ?? 18),
      billingType: req.body.billingType || BillingTaxType.GST,
      status: ProjectAddonStatus.PENDING,
      createdById: req.user!.sub,
    },
    include: { createdBy: { select: { id: true, fullName: true } } },
  });
  return sendSuccess(res, addon, "Project add-on created", 201);
});

export const updateProjectAddon = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.projectAddon.findUnique({ where: { id: req.params.addonId }, include: { project: true } });
  if (!existing) throw new AppError(404, "Project add-on not found");
  await assertBranchAccess(req, existing.project.branchId, existing.project.subBranchId);
  if (existing.invoiceId) throw new AppError(400, "Cannot edit an add-on after its invoice has been generated.");
  const nextBillingType = (req.body.billingType || existing.billingType) as BillingTaxType;
  const updated = await req.tenantDb.projectAddon.update({
    where: { id: existing.id },
    data: {
      ...(req.body.title !== undefined ? { title: String(req.body.title).trim() } : {}),
      ...(req.body.description !== undefined ? { description: req.body.description ? String(req.body.description).trim() : null } : {}),
      ...(req.body.amount !== undefined ? { amount: Number(req.body.amount) } : {}),
      ...(req.body.billingType !== undefined ? { billingType: nextBillingType } : {}),
      ...(req.body.gstRate !== undefined || req.body.billingType !== undefined ? { gstRate: nextBillingType === BillingTaxType.NON_GST ? 0 : Number(req.body.gstRate ?? existing.gstRate) } : {}),
    },
  });
  return sendSuccess(res, updated, "Project add-on updated");
});

export const deleteProjectAddon = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.projectAddon.findUnique({ where: { id: req.params.addonId }, include: { project: true } });
  if (!existing) throw new AppError(404, "Project add-on not found");
  await assertBranchAccess(req, existing.project.branchId, existing.project.subBranchId);
  if (existing.invoiceId) throw new AppError(400, "Cannot delete an add-on that already has a linked invoice.");
  await req.tenantDb.projectAddon.delete({ where: { id: existing.id } });
  return sendSuccess(res, { deleted: true }, "Project add-on deleted");
});

export const generateProjectAddonInvoice = asyncHandler(async (req, res) => {
  const addon = await req.tenantDb.projectAddon.findUnique({ where: { id: req.params.addonId }, include: { project: { include: { client: true } } } });
  if (!addon) throw new AppError(404, "Project add-on not found");
  if (addon.invoiceId) throw new AppError(400, "An invoice has already been generated for this add-on.");
  await assertBranchAccess(req, addon.project.branchId, addon.project.subBranchId);

  const billingType = (req.body.billingType || addon.billingType || BillingTaxType.GST) as BillingTaxType;
  const profile =
    (await req.tenantDb.billingDesignProfile.findFirst({
      where: { OR: [{ branchId: addon.project.branchId }, { branchId: null }] },
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
    })) ||
    (await req.tenantDb.billingDesignProfile.findFirst({ orderBy: { updatedAt: "desc" } }));
  if (!profile) throw new AppError(400, "No Billing Design Profile configured. Create one in Settings -> Billing Studio first.");

  const gstRate = billingType === BillingTaxType.NON_GST ? 0 : Number(addon.gstRate || 0);
  const line = computeLineTax({ billingType, quantity: 1, unitRate: Number(addon.amount), discountAmount: 0, gstRate, issuerStateCode: profile.stateCode, placeOfSupplyStateCode: addon.project.client.stateCode });
  const rawTotal = line.taxableAmount + line.cgstAmount + line.sgstAmount + line.igstAmount;
  const grandTotal = Math.round(rawTotal);
  const roundOffAmount = round2(grandTotal - rawTotal);

  const prefix = billingType === BillingTaxType.GST ? profile.gstInvoicePrefix : profile.nonGstInvoicePrefix;
  const docTypeKey = billingType === BillingTaxType.GST ? "GST_INVOICE" : "NON_GST_INVOICE";
  const invoiceNo = await nextDocumentNumber(req.tenantDb, { docType: docTypeKey, prefix, financialYear: getFinancialYear(), branchId: addon.project.branchId, subBranchId: addon.project.subBranchId });
  const dueDate = req.body.dueDate ? new Date(req.body.dueDate) : new Date(Date.now() + 7 * 86400000);
  const showDueDate = req.body.showDueDate !== false;

  const created = await req.tenantDb.$transaction(async (tx) => {
    const inv = await tx.invoice.create({
      data: {
        sourceType: InvoiceSourceType.PROJECT, billingType, invoiceNo, branchId: addon.project.branchId, subBranchId: addon.project.subBranchId, billingProfileId: profile.id, clientId: addon.project.clientId, projectId: addon.project.id, dueDate, showDueDate, placeOfSupplyStateCode: addon.project.client.stateCode ?? profile.stateCode, subtotal: line.taxableAmount, discountType: DiscountType.FLAT, discountValue: 0, discountAmount: 0, cgstAmount: line.cgstAmount, sgstAmount: line.sgstAmount, igstAmount: line.igstAmount, roundOffAmount, grandTotal, amountPaid: 0, balanceDue: grandTotal, status: InvoiceStatus.UNPAID,
        notes: `Project Add-on (${addon.project.projectCode}): ${addon.title}${addon.description ? ` — ${addon.description}` : ""}`,
        items: { create: [{ itemType: "PROJECT", description: `${addon.project.projectCode} Add-on: ${addon.title}`, hsnSacCode: billingType === BillingTaxType.NON_GST ? null : "998314", unitLabel: "Add-on", quantity: 1, unitRate: Number(addon.amount), discountAmount: 0, taxableAmount: line.taxableAmount, gstRate, cgstAmount: line.cgstAmount, sgstAmount: line.sgstAmount, igstAmount: line.igstAmount, totalAmount: line.totalAmount }] },
      },
      include: { items: true },
    });
    await tx.projectAddon.update({ where: { id: addon.id }, data: { invoiceId: inv.id, status: ProjectAddonStatus.INVOICED } });
    await registerPublicQrDocument(tx, { docType: billingType === BillingTaxType.GST ? VerifiableDocType.GST_INVOICE : VerifiableDocType.NON_GST_INVOICE, entityId: inv.id, branchId: inv.branchId, documentNumber: inv.invoiceNo, holderName: addon.project.client.companyName, issuedDate: inv.invoiceDate, verifyToken: inv.publicVerifyToken, statusLabel: "UNPAID", metaSummaryJson: { billingType: inv.billingType, grandTotal: Number(inv.grandTotal), balanceDue: Number(inv.balanceDue) } });
    return inv;
  });

  await syncInvoiceReminders(req.tenantDb, created.id);
  const verifyUrl = await buildVerifyUrl(req.tenantDb, docTypeKey, created.invoiceNo, created.publicVerifyToken);
  if (req.body.sendImmediately) {
    void dispatchMultiChannelMessage(req.tenantDb, {
      branchId: created.branchId, subBranchId: created.subBranchId, purpose: EmailPurpose.BILLING_INVOICE,
      toEmail: addon.project.client.email, toPhone: addon.project.client.whatsappPhone || addon.project.client.phone, recipientName: addon.project.client.primaryContact || addon.project.client.companyName,
      subject: `Add-on Invoice ${created.invoiceNo} — ₹${Number(created.grandTotal).toLocaleString("en-IN")}`,
      htmlBody: `<p>Dear ${addon.project.client.primaryContact || addon.project.client.companyName},</p><p>Invoice <b>${created.invoiceNo}</b> has been issued for project add-on <b>${addon.title}</b> (${addon.project.projectCode}) totaling <b>₹${Number(created.grandTotal).toLocaleString("en-IN")}</b>.</p><p><a href="${verifyUrl}">View &amp; Verify Invoice Online</a></p>`,
      textBody: `Add-on Invoice ${created.invoiceNo} (${addon.title}) for ₹${Number(created.grandTotal).toLocaleString("en-IN")}. View: ${verifyUrl}`,
      templateCode: "INVOICE_DISPATCH", entityType: "Invoice", entityId: created.id, sentByUserId: req.user!.sub,
    });
  }
  return sendSuccess(res, { invoice: created, verifyUrl }, `Add-on invoice ${created.invoiceNo} generated`, 201);
});
