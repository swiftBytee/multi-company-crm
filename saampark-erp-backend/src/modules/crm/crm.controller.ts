import { EmailPurpose, LeadStatus } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { buildDateRangeFilter, mergeDateRanges, parsePagination, pickOrderBy, sendPaginated } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { generateNumericOtp, generatePortalPassword, hashPassword, sha256Hex } from "../../shared/crypto";
import { env } from "../../config/env";
import { dispatchTenantEmail } from "../../shared/mailer";
import { nextDocumentNumber } from "../../shared/finance";
import { getFinancialYear, parseFinancialYearRange, startOfDayUtc } from "../../shared/date";
import { dispatchMultiChannelMessage } from "../../shared/comms";
import { formatLeadStageTag, syncWhatsappContactWithTags } from "../../core/whatsapp/whatsappPanelSync.service";
import { assertBranchAccess, buildBranchScopeWhere } from "../../shared/middleware/branchScope";
import { logActivity } from "../../core/audit-files/activity.service";
import { softDeleteEntity } from "../../core/audit-files/recycleBin.service";

// --- Tags ---
export const listDuplicates = asyncHandler(async (req, res) => {
  const phone = req.query.phone ? String(req.query.phone).replace(/\D/g, "").slice(-10) : "";
  const gstin = req.query.gstin ? String(req.query.gstin).trim().toUpperCase() : "";
  const email = req.query.email ? String(req.query.email).trim().toLowerCase() : "";
  const excludeId = req.query.excludeId ? String(req.query.excludeId) : "";

  if (phone.length < 7 && gstin.length < 10 && !email.includes("@")) {
    return sendSuccess(res, { leads: [], clients: [] });
  }

  const leadOr: Array<Record<string, unknown>> = [];
  const clientOr: Array<Record<string, unknown>> = [];
  if (phone.length >= 7) {
    leadOr.push({ phone: { contains: phone } }, { whatsappPhone: { contains: phone } });
    clientOr.push({ phone: { contains: phone } }, { whatsappPhone: { contains: phone } });
  }
  if (gstin.length >= 10) {
    leadOr.push({ gstin: { equals: gstin } });
    clientOr.push({ gstin: { equals: gstin } });
  }
  if (email.includes("@")) {
    leadOr.push({ email: { equals: email } });
    clientOr.push({ email: { equals: email } });
  }

  const [leads, clients] = await Promise.all([
    req.tenantDb.lead.findMany({
      where: { deletedAt: null, ...(excludeId ? { id: { not: excludeId } } : {}), OR: leadOr },
      select: { id: true, leadCode: true, businessName: true, phone: true, gstin: true, status: true, owner: { select: { fullName: true } } },
      take: 5,
    }),
    req.tenantDb.client.findMany({
      where: { deletedAt: null, ...(excludeId ? { id: { not: excludeId } } : {}), OR: clientOr },
      select: { id: true, clientCode: true, companyName: true, phone: true, gstin: true },
      take: 5,
    }),
  ]);
  return sendSuccess(res, { leads, clients });
});

export const listTags = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.crmTag.findMany({ orderBy: { name: "asc" } }));
});

export const createTags = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.crmTag.create({ data: req.body }), "Tag created", 201);
});

// --- Leads ---
export const listLeads = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "createdAt" });
  const branchWhere = await buildBranchScopeWhere(req);
  const fyRange = parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null);
  const dateRange = mergeDateRanges(fyRange, buildDateRangeFilter(p));
  const todayUtc = startOfDayUtc(new Date());
  const tomorrowUtc = new Date(todayUtc.getTime() + 86400000);

  await req.tenantDb.lead.updateMany({
    where: {
      deletedAt: null,
      isLocked: false,
      status: { notIn: ["WON", "LOST"] },
      reminderDate: { lt: todayUtc },
      OR: [{ unlockedAt: null }, { unlockedAt: { lt: todayUtc } }],
    },
    data: { isLocked: true, lockedReason: "Overdue: Follow-up date exceeded.", lockedAt: new Date() },
  });

  const lockFilter = String(req.query.lockFilter || "").toUpperCase();
  const isLockedQuery =
    req.query.isLocked === "true" || lockFilter === "LOCKED"
      ? true
      : req.query.isLocked === "false" || lockFilter === "OPEN"
        ? false
        : undefined;
  const memberId = req.query.memberId ? String(req.query.memberId) : "";
  const reminderFilter = String(req.query.reminderFilter || "").toUpperCase();

  const andClauses: Array<Record<string, unknown>> = [];
  if (memberId) {
    andClauses.push({ OR: [{ ownerId: memberId }, { assignedToId: memberId }, { telecallerId: memberId }] });
  }
  if (reminderFilter === "OVERDUE") {
    andClauses.push({ reminderDate: { lt: todayUtc } });
  } else if (reminderFilter === "TODAY") {
    andClauses.push({ reminderDate: { gte: todayUtc, lt: tomorrowUtc } });
  } else if (reminderFilter === "UPCOMING") {
    andClauses.push({ reminderDate: { gte: tomorrowUtc } });
  }
  if (p.search) {
    andClauses.push({
      OR: [
        { businessName: { contains: p.search } },
        { primaryContact: { contains: p.search } },
        { phone: { contains: p.search } },
        { secondaryPhone: { contains: p.search } },
        { whatsappPhone: { contains: p.search } },
        { email: { contains: p.search } },
        { gstin: { contains: p.search } },
        { leadCode: { contains: p.search } },
        { city: { contains: p.search } },
        { district: { contains: p.search } },
        { source: { contains: p.search } },
      ],
    });
  }

  const customerType = String(req.query.customerType || "ALL").toUpperCase();
  const baseScopeAllCustomers = { deletedAt: null, ...branchWhere, ...(fyRange ? { createdAt: { gte: fyRange.gte, lte: fyRange.lte } } : {}) };
  const customerTypeClause = customerType === "EXISTING" ? { isExistingCustomer: true } : customerType === "NEW" ? { isExistingCustomer: false } : {};
  const baseScopeWhere = { ...baseScopeAllCustomers, ...customerTypeClause };

  const where = {
    deletedAt: null,
    ...branchWhere,
    ...customerTypeClause,
    ...(req.query.status ? { status: String(req.query.status) as LeadStatus } : {}),
    ...(req.query.source ? { source: String(req.query.source) } : {}),
    ...(req.query.ownerId ? { ownerId: String(req.query.ownerId) } : {}),
    ...(isLockedQuery !== undefined ? { isLocked: isLockedQuery } : {}),
    ...(dateRange ? { createdAt: dateRange } : {}),
    ...(andClauses.length ? { AND: andClauses } : {}),
  };

  const orderBy = pickOrderBy(p, ["createdAt", "businessName", "status", "reminderDate", "leadCode"], { createdAt: "desc" });

  const searchAndDateWhere = {
    ...baseScopeWhere,
    ...(req.query.ownerId ? { ownerId: String(req.query.ownerId) } : {}),
    ...(dateRange ? { createdAt: dateRange } : {}),
    ...(p.search
      ? {
          OR: [
            { businessName: { contains: p.search } },
            { primaryContact: { contains: p.search } },
            { phone: { contains: p.search } },
            { secondaryPhone: { contains: p.search } },
            { whatsappPhone: { contains: p.search } },
            { email: { contains: p.search } },
            { gstin: { contains: p.search } },
            { leadCode: { contains: p.search } },
            { city: { contains: p.search } },
            { district: { contains: p.search } },
            { source: { contains: p.search } },
          ],
        }
      : {}),
  };

  const [rows, total, facetRows, newCustomerCount, existingCustomerCount] = await Promise.all([
    req.tenantDb.lead.findMany({
      where,
      include: {
        branch: { select: { id: true, name: true, branchCode: true } },
        subBranch: { select: { id: true, name: true, subBranchCode: true } },
        existingClient: { select: { id: true, clientCode: true, companyName: true } },
        interestedCat: { select: { id: true, name: true } },
        tags: { include: { tag: true } },
        telecaller: { select: { id: true, fullName: true, avatarUrl: true } },
        owner: { select: { id: true, fullName: true, avatarUrl: true } },
        assignedTo: { select: { id: true, fullName: true, avatarUrl: true } },
        referredByUser: { select: { id: true, fullName: true } },
        stageHistory: { include: { changedBy: { select: { id: true, fullName: true, avatarUrl: true } } }, orderBy: { changedAt: "asc" } },
      },
      orderBy,
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.lead.count({ where }),
    req.tenantDb.lead.findMany({
      where: searchAndDateWhere,
      select: { status: true, source: true, isLocked: true, ownerId: true, assignedToId: true, telecallerId: true, reminderDate: true },
    }),
    req.tenantDb.lead.count({ where: { ...baseScopeAllCustomers, isExistingCustomer: false } }),
    req.tenantDb.lead.count({ where: { ...baseScopeAllCustomers, isExistingCustomer: true } }),
  ]);

  const statusFilterStr = req.query.status ? String(req.query.status) : "";
  const sourceFilterStr = req.query.source ? String(req.query.source) : "";

  const matchesLock = (r: (typeof facetRows)[number]) =>
    isLockedQuery === undefined ? true : r.isLocked === isLockedQuery;
  const matchesMember = (r: (typeof facetRows)[number]) =>
    !memberId ? true : r.ownerId === memberId || r.assignedToId === memberId || r.telecallerId === memberId;
  const matchesStage = (r: (typeof facetRows)[number]) =>
    !statusFilterStr ? true : r.status === statusFilterStr;
  const matchesSource = (r: (typeof facetRows)[number]) =>
    !sourceFilterStr ? true : r.source === sourceFilterStr;
  const matchesReminder = (r: (typeof facetRows)[number]) => {
    if (!reminderFilter) return true;
    if (!r.reminderDate) return false;
    const t = r.reminderDate.getTime();
    if (reminderFilter === "OVERDUE") return t < todayUtc.getTime();
    if (reminderFilter === "TODAY") return t >= todayUtc.getTime() && t < tomorrowUtc.getTime();
    if (reminderFilter === "UPCOMING") return t >= tomorrowUtc.getTime();
    return true;
  };

  // Cross-filtered facet counts: each dropdown updates based on ALL OTHER active filters (and search/date)!
  // Kanban columns use byKanbanStage (ALL active filters applied) so 0-lead columns ALWAYS display 0!
  const byStage: Record<string, number> = {};
  const byKanbanStage: Record<string, number> = {};
  const bySource: Record<string, number> = {};
  const byMember: Record<string, number> = {};
  const byReminder = { OVERDUE: 0, TODAY: 0, UPCOMING: 0 };
  let lockedCount = 0;
  let openCount = 0;
  let statusTotal = 0;
  let memberTotal = 0;
  let stageTotal = 0;
  let sourceTotal = 0;
  let filteredTotal = 0;

  for (const r of facetRows) {
    const okLock = matchesLock(r);
    const okMem = matchesMember(r);
    const okStage = matchesStage(r);
    const okSrc = matchesSource(r);
    const okRem = matchesReminder(r);

    // 1. Exact match across ALL active filters (for Kanban columns + overall filtered total)
    if (okLock && okMem && okStage && okSrc && okRem) {
      filteredTotal += 1;
      byKanbanStage[r.status] = (byKanbanStage[r.status] || 0) + 1;
    }
    // 2. Lock/Status dropdown facet (all filters except lockFilter)
    if (okMem && okStage && okSrc && okRem) {
      statusTotal += 1;
      if (r.isLocked) lockedCount += 1;
      else openCount += 1;
    }
    // 3. Team Member dropdown facet (all filters except memberId)
    if (okLock && okStage && okSrc && okRem) {
      memberTotal += 1;
      const memberSet = new Set<string>();
      if (r.ownerId) memberSet.add(r.ownerId);
      if (r.assignedToId) memberSet.add(r.assignedToId);
      if (r.telecallerId) memberSet.add(r.telecallerId);
      for (const uid of memberSet) byMember[uid] = (byMember[uid] || 0) + 1;
    }
    // 4. Stage dropdown facet (all filters except status)
    if (okLock && okMem && okSrc && okRem) {
      stageTotal += 1;
      byStage[r.status] = (byStage[r.status] || 0) + 1;
    }
    // 5. Source dropdown facet (all filters except source)
    if (okLock && okMem && okStage && okRem) {
      sourceTotal += 1;
      if (r.source) bySource[r.source] = (bySource[r.source] || 0) + 1;
    }
    // 6. Reminder dropdown facet (all filters except reminderFilter)
    if (okLock && okMem && okStage && okSrc && r.reminderDate) {
      const t = r.reminderDate.getTime();
      if (t < todayUtc.getTime()) byReminder.OVERDUE += 1;
      else if (t < tomorrowUtc.getTime()) byReminder.TODAY += 1;
      else byReminder.UPCOMING += 1;
    }
  }

  return sendPaginated(res, rows, total, p, {
    summary: {
      totalAll: facetRows.length,
      filteredTotal,
      statusTotal,
      openCount,
      lockedCount,
      memberTotal,
      stageTotal,
      sourceTotal,
      reminderTotal: byReminder.OVERDUE + byReminder.TODAY + byReminder.UPCOMING,
      newCustomerCount,
      existingCustomerCount,
      byStage,
      byKanbanStage,
      bySource,
      byMember,
      byReminder,
    },
  });
});

export const getLeadsById = asyncHandler(async (req, res) => {
  const lead = await req.tenantDb.lead.findUnique({
    where: { id: req.params.id },
    include: {
      tags: { include: { tag: true } },
      telecaller: { select: { id: true, fullName: true, email: true } },
      owner: { select: { id: true, fullName: true, email: true } },
      assignedTo: { select: { id: true, fullName: true, email: true } },
      stageHistory: { include: { changedBy: { select: { id: true, fullName: true } } }, orderBy: { changedAt: "asc" } },
      quotations: { orderBy: { createdAt: "desc" } },
      visits: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!lead || lead.deletedAt) throw new AppError(404, "Lead not found");
  await assertBranchAccess(req, lead.branchId, lead.subBranchId);
  return sendSuccess(res, lead);
});

export const createLeads = asyncHandler(async (req, res) => {
  const { tagIds, reminderDate, ...data } = req.body;
  await assertBranchAccess(req, data.branchId, data.subBranchId);
  const leadCode = await nextDocumentNumber(req.tenantDb, { docType: "LEAD", prefix: "LD", financialYear: getFinancialYear(), branchId: data.branchId });

  const lead = await req.tenantDb.$transaction(async (tx) => {
    const created = await tx.lead.create({
      data: {
        ...data,
        leadCode,
        reminderDate: reminderDate ? new Date(reminderDate) : null,
        status: LeadStatus.NEW,
        tags: tagIds?.length ? { create: tagIds.map((tagId: string) => ({ tagId })) } : undefined,
      },
    });
    await tx.leadStageHistory.create({
      data: {
        leadId: created.id,
        fromStatus: null,
        toStatus: LeadStatus.NEW,
        changedById: req.user!.sub,
        remarks: "Lead created",
      },
    });
    return created;
  });

  await logActivity(req.tenantDb, {
    userId: req.user!.sub,
    moduleCode: "LEADS",
    action: "CREATE",
    entityType: "Lead",
    entityId: lead.id,
    description: `Created lead ${lead.leadCode} (${lead.businessName})`,
  });

  void syncWhatsappContactWithTags({
    phone: lead.whatsappPhone || lead.phone,
    name: lead.primaryContact || lead.businessName,
    email: lead.email,
    company: lead.businessName,
    addTags: [formatLeadStageTag(lead.status)],
    removeTagNamesOrPrefixes: ["Lead: "],
  });

  return sendSuccess(res, lead, "Lead created", 201);
});

// Request 6-digit Client Email OTP before Admin manually marks Lead as WON
export const createLeadsRequestWonOtp = asyncHandler(async (req, res) => {
  const lead = await req.tenantDb.lead.findUnique({ where: { id: req.params.id } });
  if (!lead) throw new AppError(404, "Lead not found");
  if (!lead.email) throw new AppError(400, "Lead email is required to send WON verification OTP");

  const otp = generateNumericOtp(6);
  const otpHash = sha256Hex(otp);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await req.tenantDb.clientActionOtp.create({
    data: {
      purpose: "LEAD_MARK_WON",
      entityType: "Lead",
      entityId: lead.id,
      sentToEmail: lead.email,
      otpHash,
      requestedByAdminId: req.user!.sub,
      expiresAt,
    },
  });

  await dispatchTenantEmail(req.tenantDb, {
    branchId: lead.branchId,
    subBranchId: lead.subBranchId,
    purpose: EmailPurpose.SALES_QUOTATION,
    to: lead.email,
    recipientName: lead.primaryContact,
    subject: `Order Confirmation OTP for ${lead.businessName}`,
    html: `<p>Dear ${lead.primaryContact},</p><p>Your 6-digit confirmation OTP to mark your deal as <strong>WON</strong> is:</p><h2>${otp}</h2><p>Valid for 10 minutes. Share this only if you confirm the order.</p>`,
    templateCode: "LEAD_WON_OTP",
    entityType: "Lead",
    entityId: lead.id,
    sentByUserId: req.user!.sub,
  });

  return sendSuccess(res, { sentToEmail: lead.email, expiresAt }, "Verification OTP emailed to client");
});

// Update Lead Stage (records FULL stage history incl. loop-backs; WON requires Client Email OTP)
export const createLeadsStage = asyncHandler(async (req, res) => {
  const lead = await req.tenantDb.lead.findUnique({ where: { id: req.params.id } });
  if (!lead || lead.deletedAt) throw new AppError(404, "Lead not found");
  const isSuperOrAdmin = Boolean(req.user!.isSuperAdmin || req.user!.activeRoleSlug === "super-admin");
  if (lead.isLocked && !isSuperOrAdmin) {
    throw new AppError(403, `Lead is locked: ${lead.lockedReason || "Unlock required"}`, "LEAD_LOCKED");
  }

  if (req.body.toStatus === LeadStatus.WON) {
    if (!req.body.clientOtp) {
      throw new AppError(400, "Client email OTP is required to manually mark a lead as WON", "OTP_REQUIRED");
    }
    const otpRec = await req.tenantDb.clientActionOtp.findFirst({
      where: {
        entityType: "Lead",
        entityId: lead.id,
        purpose: "LEAD_MARK_WON",
        verifiedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!otpRec) throw new AppError(400, "No active OTP found. Request a new OTP first.", "OTP_EXPIRED");
    if (otpRec.attemptsCount >= 5) throw new AppError(429, "Too many OTP attempts", "OTP_LOCKED");
    if (otpRec.otpHash !== sha256Hex(req.body.clientOtp)) {
      await req.tenantDb.clientActionOtp.update({ where: { id: otpRec.id }, data: { attemptsCount: { increment: 1 } } });
      throw new AppError(400, "Invalid verification OTP", "OTP_INVALID");
    }
    await req.tenantDb.clientActionOtp.update({ where: { id: otpRec.id }, data: { verifiedAt: new Date() } });
  }

  const lastHistory = await req.tenantDb.leadStageHistory.findFirst({
    where: { leadId: lead.id },
    orderBy: { changedAt: "desc" },
  });
  const durationMinutes = lastHistory ? Math.max(0, Math.round((Date.now() - lastHistory.changedAt.getTime()) / 60000)) : null;

  const updated = await req.tenantDb.$transaction(async (tx) => {
    const l = await tx.lead.update({
      where: { id: lead.id },
      data: {
        status: req.body.toStatus,
        ...(req.body.toStatus === LeadStatus.WON
          ? { isLocked: true, lockedReason: "Won: Verified with client email OTP", lockedById: req.user!.sub, lockedAt: new Date() }
          : lead.isLocked && isSuperOrAdmin
            ? { isLocked: false, lockedReason: null, unlockedById: req.user!.sub, unlockedAt: new Date() }
            : {}),
      },
    });
    await tx.leadStageHistory.create({
      data: {
        leadId: lead.id,
        fromStatus: lead.status,
        toStatus: req.body.toStatus,
        changedById: req.user!.sub,
        remarks: req.body.remarks,
        durationMinutes,
      },
    });
    return l;
  });

  if (lead.email) {
    await dispatchTenantEmail(req.tenantDb, {
      branchId: lead.branchId,
      subBranchId: lead.subBranchId,
      purpose: EmailPurpose.SALES_QUOTATION,
      to: lead.email,
      recipientName: lead.primaryContact,
      subject: `Status Update: ${lead.businessName} -> ${req.body.toStatus}`,
      html: `<p>Dear ${lead.primaryContact},</p><p>Your enquiry status has moved from <b>${lead.status}</b> to <b>${req.body.toStatus}</b>.</p>${req.body.remarks ? `<p>Remarks: ${req.body.remarks}</p>` : ""}`,
      templateCode: "LEAD_STAGE_CHANGED",
      entityType: "Lead",
      entityId: lead.id,
      sentByUserId: req.user!.sub,
    });
  }

  const history = await req.tenantDb.leadStageHistory.findMany({ where: { leadId: lead.id }, orderBy: { changedAt: "asc" } });
  void syncWhatsappContactWithTags({
    phone: updated.whatsappPhone || updated.phone,
    name: updated.primaryContact || updated.businessName,
    email: updated.email,
    company: updated.businessName,
    addTags: [formatLeadStageTag(updated.status)],
    removeTagNamesOrPrefixes: ["Lead: "],
  });
  return sendSuccess(res, { lead: updated, stageHistory: history }, `Lead moved to ${req.body.toStatus}`);
});

export const unlockLeadsRequest = asyncHandler(async (req, res) => {
  const lead = await req.tenantDb.lead.findUnique({ where: { id: req.params.id } });
  if (!lead || lead.deletedAt) throw new AppError(404, "Lead not found");
  if (!lead.isLocked) throw new AppError(400, "Lead is not locked");
  const existingPending = await req.tenantDb.approvalRequest.findFirst({
    where: { entityType: "Lead", entityId: lead.id, actionCode: "LEAD_UNLOCK", status: "PENDING" },
  });
  if (existingPending) return sendSuccess(res, existingPending, "Unlock permission request is already pending approval");
  const approval = await req.tenantDb.approvalRequest.create({
    data: {
      actionCode: "LEAD_UNLOCK",
      entityType: "Lead",
      entityId: lead.id,
      requestedById: req.user!.sub,
      requestSummary: `Unlock overdue lead ${lead.leadCode} (${lead.businessName}): ${req.body.reason}`,
    },
  });
  return sendSuccess(res, approval, "Unlock permission requested — queued in Approvals", 201);
});

export const lockLeads = asyncHandler(async (req, res) => {
  const lead = await req.tenantDb.lead.update({
    where: { id: req.params.id },
    data: { isLocked: true, lockedReason: req.body.reason || "Locked by Admin", lockedById: req.user!.sub, lockedAt: new Date() },
  });
  return sendSuccess(res, lead, "Lead locked");
});

export const unlockLeads = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.lead.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Lead not found");
  const todayUtc = startOfDayUtc(new Date());
  const nextRem = req.body.nextReminderDate
    ? new Date(req.body.nextReminderDate)
    : existing.reminderDate && existing.reminderDate < todayUtc
      ? todayUtc
      : existing.reminderDate;

  const lead = await req.tenantDb.lead.update({
    where: { id: req.params.id },
    data: {
      isLocked: false,
      lockedReason: null,
      unlockedById: req.user!.sub,
      unlockedAt: new Date(),
      ...(nextRem ? { reminderDate: nextRem } : {}),
    },
  });
  await req.tenantDb.approvalRequest.updateMany({
    where: { entityType: "Lead", entityId: lead.id, actionCode: "LEAD_UNLOCK", status: "PENDING" },
    data: { status: "APPROVED", reviewedById: req.user!.sub, reviewedAt: new Date(), reviewerRemarks: req.body.reason || "Direct unlock" },
  });
  await logActivity(req.tenantDb, {
    userId: req.user!.sub,
    moduleCode: "LEADS",
    action: "UNLOCK",
    entityType: "Lead",
    entityId: lead.id,
    description: `Unlocked lead ${lead.leadCode}: ${req.body.reason || "SuperAdmin/Admin unlock"}`,
  });
  return sendSuccess(res, lead, "Lead unlocked");
});

export const convertLeads = asyncHandler(async (req, res) => {
  const lead = await req.tenantDb.lead.findUnique({ where: { id: req.params.id } });
  if (!lead || lead.deletedAt) throw new AppError(404, "Lead not found");
  await assertBranchAccess(req, lead.branchId, lead.subBranchId);
  if (lead.convertedClientId) throw new AppError(400, "Lead already converted to client");

  const clientCode = await nextDocumentNumber(req.tenantDb, { docType: "CLIENT", prefix: "CL", financialYear: getFinancialYear(), branchId: lead.branchId });
  const convEmail = lead.email ? lead.email.trim().toLowerCase() : null;
  const convPortalPass = convEmail ? generatePortalPassword(10) : null;
  const client = await req.tenantDb.$transaction(async (tx) => {
    const c = await tx.client.create({
      data: {
        clientCode,
        branchId: lead.branchId,
        subBranchId: lead.subBranchId,
        entityType: lead.entityType,
        companyName: lead.businessName,
        primaryContact: lead.primaryContact,
        secondaryContact: lead.secondaryContact,
        phone: lead.phone,
        secondaryPhone: lead.secondaryPhone,
        whatsappPhone: lead.whatsappPhone,
        email: convEmail,
        portalEnabled: Boolean(convEmail),
        ...(convPortalPass ? { portalPasswordHash: hashPassword(convPortalPass) } : {}),
        website: lead.website,
        gstin: lead.gstin,
        billingAddress: lead.address,
        postOffice: lead.postOffice,
        policeStation: lead.policeStation,
        district: lead.district,
        city: lead.city,
        state: lead.state,
        pincode: lead.pincode,
        country: lead.country,
        latitude: lead.latitude,
        longitude: lead.longitude,
        isReferred: lead.isReferred,
        referredByUserId: lead.referredByUserId,
      },
    });
    await tx.lead.update({ where: { id: lead.id }, data: { convertedClientId: c.id } });
    // Close Lead -> Client -> Quotation & Field Visit circle so existing lead quotes become billable immediately!
    await tx.quotation.updateMany({
      where: { leadId: lead.id, clientId: null },
      data: { clientId: c.id },
    });
    await tx.clientVisit.updateMany({
      where: { leadId: lead.id, clientId: null },
      data: { clientId: c.id },
    });
    return c;
  });
  if (convEmail) {
    await req.tenantDb.tenantUserRef.upsert({
      where: { masterUserId: `client:${client.id}` },
      update: { fullName: client.primaryContact || client.companyName, email: convEmail, phone: client.phone, linkedClientId: client.id, isActive: true },
      create: { masterUserId: `client:${client.id}`, fullName: client.primaryContact || client.companyName, email: convEmail, phone: client.phone, linkedClientId: client.id, isSuperAdmin: false, isActive: true },
    });
  }
  const settings = await req.tenantDb.companyGeneralSetting.findFirst();
  const coName = settings?.companyName || "Saampark";
  const portalUrl = `https://${req.tenantDomain}/client-login`;
  const credHtml = convPortalPass && convEmail ? `<p><b>Client Portal:</b> <a href="${portalUrl}">${portalUrl}</a> | <b>Email:</b> ${convEmail} | <b>Password:</b> <code>${convPortalPass}</code></p>` : "";
  const credText = convPortalPass && convEmail ? ` Portal: ${portalUrl} | Email: ${convEmail} | Password: ${convPortalPass}` : "";
  void dispatchMultiChannelMessage(req.tenantDb, {
    branchId: client.branchId, subBranchId: client.subBranchId, purpose: EmailPurpose.DEFAULT,
    toEmail: client.email, toPhone: client.whatsappPhone || client.phone, recipientName: client.primaryContact,
    subject: `Welcome to ${coName} — Client Portal Activated (${client.clientCode})`,
    htmlBody: `<p>Dear ${client.primaryContact},</p><p>Welcome to <strong>${coName}</strong>! Your organization <strong>${client.companyName}</strong> has been onboarded with Client Code <b>${client.clientCode}</b>.</p>${credHtml}`,
    textBody: `Welcome to ${coName}, ${client.primaryContact}! Your client account for ${client.companyName} (${client.clientCode}) is now active.${credText}`,
    templateCode: "CLIENT_WELCOME", entityType: "Client", entityId: client.id, sentByUserId: req.user!.sub,
  });
  void syncWhatsappContactWithTags({
    phone: client.whatsappPhone || client.phone,
    name: client.primaryContact || client.companyName,
    email: client.email,
    company: client.companyName,
    addTags: [{ name: "Client", color: "#10b981" }],
    removeTagNamesOrPrefixes: ["Lead: "],
  });
  return sendSuccess(res, client, "Lead converted to client, quotations synced & welcome sent", 201);
});

export const updateLeads = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.lead.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Lead not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);
  if (existing.isLocked) throw new AppError(403, `Lead is locked: ${existing.lockedReason || "Unlock required"}`, "LEAD_LOCKED");
  const { reminderDate, tagIds, ...rest } = req.body;
  const updated = await req.tenantDb.lead.update({
    where: { id: existing.id },
    data: {
      ...rest,
      ...(reminderDate !== undefined ? { reminderDate: reminderDate ? new Date(reminderDate) : null } : {}),
    },
  });
  void tagIds;
  void syncWhatsappContactWithTags({
    phone: updated.whatsappPhone || updated.phone,
    name: updated.primaryContact || updated.businessName,
    email: updated.email,
    company: updated.businessName,
    addTags: updated.convertedClientId ? [{ name: "Client", color: "#10b981" }] : [formatLeadStageTag(updated.status)],
    removeTagNamesOrPrefixes: ["Lead: "],
  });
  return sendSuccess(res, updated, "Lead updated");
});

export const deleteLeads = asyncHandler(async (req, res) => {
  const lead = await req.tenantDb.lead.findUnique({ where: { id: req.params.id } });
  if (!lead) throw new AppError(404, "Lead not found");
  return sendSuccess(res, await softDeleteEntity(req.tenantDb, {
    moduleCode: "LEADS",
    entityType: "Lead",
    entityId: lead.id,
    displayTitle: `${lead.leadCode} - ${lead.businessName}`,
    deletedById: req.user!.sub,
  }));
});

// --- Clients ---
export const listClients = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "createdAt" });
  const branchWhere = req.user!.linkedClientId ? {} : await buildBranchScopeWhere(req);
  const dateRange = buildDateRangeFilter(p);
  const where = {
    deletedAt: null,
    ...(req.user!.linkedClientId ? { id: req.user!.linkedClientId } : {}),
    ...branchWhere,
    ...(dateRange ? { createdAt: dateRange } : {}),
    ...(p.search
      ? {
          OR: [
            { companyName: { contains: p.search } },
            { clientCode: { contains: p.search } },
            { primaryContact: { contains: p.search } },
            { phone: { contains: p.search } },
            { email: { contains: p.search } },
            { gstin: { contains: p.search } },
            { city: { contains: p.search } },
            { state: { contains: p.search } },
          ],
        }
      : {}),
  };
  const orderBy = pickOrderBy(p, ["createdAt", "companyName", "clientCode", "phone", "gstin"], { createdAt: "desc" });
  const [rows, total] = await Promise.all([
    req.tenantDb.client.findMany({
      where,
      include: {
        tags: { include: { tag: true } },
        referredByUser: { select: { id: true, fullName: true } },
        _count: { select: { projects: true, engagements: true, invoices: true, tickets: true, legalRecords: true } },
      },
      orderBy,
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.client.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createClients = asyncHandler(async (req, res) => {
  await assertBranchAccess(req, req.body.branchId, req.body.subBranchId);
  const clientCode = await nextDocumentNumber(req.tenantDb, { docType: "CLIENT", prefix: "CL", financialYear: getFinancialYear(), branchId: req.body.branchId });
  const { dateOfBirth, ...restClient } = req.body;
  const normalizedEmail = restClient.email ? String(restClient.email).trim().toLowerCase() : null;
  const generatedPortalPass = normalizedEmail ? generatePortalPassword(10) : null;
  const portalEnabled = Boolean(normalizedEmail);

  const client = await req.tenantDb.client.create({
    data: {
      ...restClient,
      email: normalizedEmail,
      clientCode,
      portalEnabled,
      ...(generatedPortalPass ? { portalPasswordHash: hashPassword(generatedPortalPass) } : {}),
      ...(dateOfBirth ? { dateOfBirth: new Date(dateOfBirth) } : {}),
    },
  });
  if (portalEnabled && normalizedEmail) {
    await req.tenantDb.tenantUserRef.upsert({
      where: { masterUserId: `client:${client.id}` },
      update: { fullName: client.primaryContact || client.companyName, email: normalizedEmail, phone: client.phone, linkedClientId: client.id, isActive: true },
      create: { masterUserId: `client:${client.id}`, fullName: client.primaryContact || client.companyName, email: normalizedEmail, phone: client.phone, linkedClientId: client.id, isSuperAdmin: false, isActive: true },
    });
  }
  const settings = await req.tenantDb.companyGeneralSetting.findFirst();
  const coName = settings?.companyName || "Saampark";
  const portalUrl = `https://${req.tenantDomain}/client-login`;
  const credHtml = generatedPortalPass && normalizedEmail ? `<p><b>Client Portal:</b> <a href="${portalUrl}">${portalUrl}</a><br/><b>Email:</b> ${normalizedEmail}<br/><b>Password:</b> <code>${generatedPortalPass}</code></p>` : "";
  const credText = generatedPortalPass && normalizedEmail ? ` Client Portal: ${portalUrl} | Email: ${normalizedEmail} | Password: ${generatedPortalPass}` : "";
  void dispatchMultiChannelMessage(req.tenantDb, {
    branchId: client.branchId, subBranchId: client.subBranchId, purpose: EmailPurpose.DEFAULT,
    toEmail: client.email, toPhone: client.whatsappPhone || client.phone, recipientName: client.primaryContact,
    subject: `Welcome to ${coName} — Client Portal Activated (${client.clientCode})`,
    htmlBody: `<p>Dear ${client.primaryContact},</p><p>Welcome to <strong>${coName}</strong>! Your client profile for <strong>${client.companyName}</strong> has been created with Client ID <b>${client.clientCode}</b>.</p>${credHtml}`,
    textBody: `Welcome to ${coName}, ${client.primaryContact}! Your client account for ${client.companyName} (${client.clientCode}) is active.${credText}`,
    templateCode: "CLIENT_WELCOME", entityType: "Client", entityId: client.id, sentByUserId: req.user!.sub,
  });
  void syncWhatsappContactWithTags({
    phone: client.whatsappPhone || client.phone,
    name: client.primaryContact || client.companyName,
    email: client.email,
    company: client.companyName,
    addTags: [{ name: "Client", color: "#10b981" }],
    removeTagNamesOrPrefixes: ["Lead: "],
  });
  return sendSuccess(res, client, "Client created & welcome message dispatched", 201);
});

export const getClientsById = asyncHandler(async (req, res) => {
  const c = await req.tenantDb.client.findUnique({
    where: { id: req.params.id },
    include: { branch: true, subBranch: true, contacts: true, referredByUser: { select: { id: true, fullName: true } } },
  });
  if (!c || c.deletedAt) throw new AppError(404, "Client not found");
  if (req.user!.linkedClientId && req.user!.linkedClientId !== c.id) throw new AppError(403, "Access denied");
  if (!req.user!.linkedClientId) await assertBranchAccess(req, c.branchId, c.subBranchId);
  return sendSuccess(res, c);
});

export const deleteClients = asyncHandler(async (req, res) => {
  const c = await req.tenantDb.client.findUnique({ where: { id: req.params.id } });
  if (!c) throw new AppError(404, "Client not found");
  return sendSuccess(res, await softDeleteEntity(req.tenantDb, {
    moduleCode: "CLIENTS",
    entityType: "Client",
    entityId: c.id,
    displayTitle: `${c.clientCode} - ${c.companyName}`,
    deletedById: req.user!.sub,
  }));
});

export const updateClients = asyncHandler(async (req, res) => {
  const { dateOfBirth, ...restPatch } = req.body;
  return sendSuccess(
    res,
    await req.tenantDb.client.update({
      where: { id: req.params.id },
      data: { ...restPatch, ...(dateOfBirth !== undefined ? { dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null } : {}) },
    }),
    "Client updated"
  );
});

// Provision / Reset Direct Client Portal Login Credentials
export const createClientsPortalCredentials = asyncHandler(async (req, res) => {
  const client = await req.tenantDb.client.findUnique({ where: { id: req.params.id } });
  if (!client || client.deletedAt) throw new AppError(404, "Client not found");
  await assertBranchAccess(req, client.branchId, client.subBranchId);

  const loginEmail = (req.body.email || client.email || "").trim().toLowerCase();
  if (!loginEmail) {
    throw new AppError(400, "Client email is required to create portal login credentials");
  }

  const plainPassword = req.body.password || generatePortalPassword(10);
  const passwordHash = hashPassword(plainPassword);

  const updated = await req.tenantDb.client.update({
    where: { id: client.id },
    data: {
      email: loginEmail,
      portalEnabled: req.body.portalEnabled,
      portalPasswordHash: passwordHash,
    },
  });

  const masterKey = `client:${client.id}`;
  await req.tenantDb.tenantUserRef.upsert({
    where: { masterUserId: masterKey },
    update: {
      fullName: client.primaryContact || client.companyName,
      email: loginEmail,
      phone: client.phone,
      linkedClientId: client.id,
      isActive: req.body.portalEnabled,
    },
    create: {
      masterUserId: masterKey,
      fullName: client.primaryContact || client.companyName,
      email: loginEmail,
      phone: client.phone,
      linkedClientId: client.id,
      isSuperAdmin: false,
      isActive: req.body.portalEnabled,
    },
  });

  const loginUrl = `${env.ERP_FRONTEND_URL.replace(/\/+$/, "")}/client-login`;
  let emailed = false;
  if (req.body.sendEmail && req.body.portalEnabled) {
    try {
      const m = await dispatchTenantEmail(req.tenantDb, {
        branchId: client.branchId,
        subBranchId: client.subBranchId,
        purpose: EmailPurpose.DEFAULT,
        to: loginEmail,
        recipientName: client.primaryContact || client.companyName,
        subject: `Your Client Portal Login Credentials — ${client.companyName}`,
        html: `<p>Dear ${client.primaryContact || client.companyName},</p><p>Your dedicated 360° Client Portal access is now active. Track projects, deliverables, invoices, support tickets, and certificates anytime:</p><ul><li><strong>Portal URL:</strong> <a href="${loginUrl}">${loginUrl}</a></li><li><strong>Login Email:</strong> <code>${loginEmail}</code></li><li><strong>Password:</strong> <code>${plainPassword}</code></li></ul>`,
        templateCode: "CLIENT_PORTAL_CREDENTIALS",
        entityType: "Client",
        entityId: client.id,
        sentByUserId: req.user!.sub,
      });
      emailed = Boolean(m.sent);
    } catch {
      emailed = false;
    }
  }

  return sendSuccess(res, {
    clientId: updated.id,
    companyName: updated.companyName,
    email: loginEmail,
    password: plainPassword,
    portalEnabled: updated.portalEnabled,
    loginUrl,
    emailed,
  }, "Client portal login credentials provisioned");
});

export const bulkAdvanceLeadStages = asyncHandler(async (req, res) => {
  const { leadIds, stages, remarks, reminderDate, reminderTime, clientOtp } = req.body as {
    leadIds: string[]; stages: LeadStatus[]; remarks?: string; reminderDate?: string | null; reminderTime?: string | null; clientOtp?: string;
  };
  const finalStage = stages[stages.length - 1];
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  if (finalStage === LeadStatus.WON && leadIds.length > 1) throw new AppError(400, "Moving to WON requires individual Client Email OTP verification per lead.");

  const results: Array<{ id: string; leadCode: string; status: LeadStatus }> = [];
  for (const leadId of leadIds) {
    const lead = await req.tenantDb.lead.findUnique({ where: { id: leadId } });
    if (!lead || lead.deletedAt) continue;
    await assertBranchAccess(req, lead.branchId, lead.subBranchId);
    if (lead.isLocked && !isAdmin) throw new AppError(423, `Lead ${lead.leadCode} is locked. Request Admin unlock first.`);
    if (finalStage === LeadStatus.WON) {
      if (!clientOtp || clientOtp.length !== 6) throw new AppError(400, "6-digit Client Email OTP is required to move a lead to WON");
      const otpRow = await req.tenantDb.clientActionOtp.findFirst({
        where: { entityType: "Lead", entityId: lead.id, purpose: "LEAD_MARK_WON", otpHash: sha256Hex(clientOtp), verifiedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
      });
      if (!otpRow) throw new AppError(400, "Invalid or expired Client Email OTP");
      await req.tenantDb.clientActionOtp.update({ where: { id: otpRow.id }, data: { verifiedAt: new Date() } });
    }
    const updated = await req.tenantDb.$transaction(async (tx) => {
      let prev: LeadStatus = lead.status;
      for (const nextSt of stages) {
        if (nextSt === prev) continue;
        await tx.leadStageHistory.create({ data: { leadId: lead.id, fromStatus: prev, toStatus: nextSt, changedById: req.user!.sub, remarks: remarks ? `[Multi-Stage] ${remarks}` : `Multi-stage progression (${stages.join(" → ")})` } });
        prev = nextSt;
      }
      return tx.lead.update({
        where: { id: lead.id },
        data: {
          status: finalStage,
          ...(reminderDate !== undefined ? { reminderDate: reminderDate ? new Date(reminderDate) : null } : {}),
          ...(reminderTime !== undefined ? { reminderTime: reminderTime || null } : {}),
          ...(finalStage === LeadStatus.WON ? { isLocked: true, lockedReason: "Lead WON — locked for audit" } : {}),
        },
      });
    });
    void syncWhatsappContactWithTags({ phone: updated.whatsappPhone || updated.phone, name: updated.primaryContact || updated.businessName, email: updated.email, company: updated.businessName, addTags: [formatLeadStageTag(updated.status)], removeTagNamesOrPrefixes: ["Lead: "] });
    results.push({ id: updated.id, leadCode: updated.leadCode, status: updated.status });
  }
  return sendSuccess(res, { count: results.length, leads: results }, `Advanced ${results.length} lead(s) across ${stages.length} stage(s) to ${finalStage}`);
});

export const toggleClientPortalStatus = asyncHandler(async (req, res) => {
  const client = await req.tenantDb.client.findUnique({ where: { id: req.params.id } });
  if (!client || client.deletedAt) throw new AppError(404, "Client not found");
  await assertBranchAccess(req, client.branchId, client.subBranchId);
  const nextEnabled = Boolean(req.body.portalEnabled);
  let generatedPassword: string | null = null;
  if (nextEnabled && !client.email) throw new AppError(400, "Add a valid email to this client before activating their Client Portal.");
  const updateData: Record<string, unknown> = { portalEnabled: nextEnabled };
  if (nextEnabled && !client.portalPasswordHash) {
    generatedPassword = generatePortalPassword(10);
    updateData.portalPasswordHash = hashPassword(generatedPassword);
  }
  const updated = await req.tenantDb.client.update({ where: { id: client.id }, data: updateData });
  const masterKey = `client:${client.id}`;
  if (nextEnabled && updated.email) {
    await req.tenantDb.tenantUserRef.upsert({
      where: { masterUserId: masterKey },
      update: { fullName: updated.primaryContact || updated.companyName, email: updated.email.toLowerCase(), phone: updated.phone, linkedClientId: updated.id, isActive: true },
      create: { masterUserId: masterKey, fullName: updated.primaryContact || updated.companyName, email: updated.email.toLowerCase(), phone: updated.phone, linkedClientId: updated.id, isSuperAdmin: false, isActive: true },
    });
  } else {
    await req.tenantDb.tenantUserRef.updateMany({ where: { masterUserId: masterKey }, data: { isActive: false } });
  }
  if (nextEnabled && generatedPassword && updated.email) {
    const portalUrl = `https://${req.tenantDomain}/client-login`;
    void dispatchMultiChannelMessage(req.tenantDb, {
      branchId: updated.branchId, subBranchId: updated.subBranchId, purpose: EmailPurpose.DEFAULT,
      toEmail: updated.email, toPhone: updated.whatsappPhone || updated.phone, recipientName: updated.primaryContact,
      subject: `Your Client 360° Portal is Active — Login Credentials`,
      htmlBody: `<p>Dear ${updated.primaryContact},</p><p>Your Client Portal is now active.</p><p><b>Portal URL:</b> <a href="${portalUrl}">${portalUrl}</a><br/><b>Email:</b> ${updated.email}<br/><b>Password:</b> <code>${generatedPassword}</code></p>`,
      textBody: `Client Portal Active! URL: ${portalUrl} | Email: ${updated.email} | Password: ${generatedPassword}`,
      templateCode: "CLIENT_PORTAL_ACTIVATED", entityType: "Client", entityId: updated.id, sentByUserId: req.user!.sub,
    });
  }
  return sendSuccess(res, { client: updated, portalEnabled: nextEnabled, generatedPassword }, nextEnabled ? "Client portal activated" : "Client portal deactivated");
});
