import { Router } from "express";
import { z } from "zod";
import { CrmEntityType, EmailPurpose, LeadStatus } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { generateNumericOtp, generatePortalPassword, hashPassword, sha256Hex } from "../../shared/crypto";
import { env } from "../../config/env";
import { dispatchTenantEmail } from "../../shared/mailer";
import { nextDocumentNumber } from "../../shared/finance";
import { getFinancialYear, parseFinancialYearRange, startOfDayUtc } from "../../shared/date";
import { dispatchMultiChannelMessage } from "../../shared/comms";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { assertBranchAccess, buildBranchScopeWhere } from "../../shared/middleware/branchScope";
import { validateBody } from "../../shared/middleware/validate";
import { logActivity } from "../../core/audit-files/activity.service";
import { softDeleteEntity } from "../../core/audit-files/recycleBin.service";

const router = Router();
router.use(requireAuth);

// --- Tags ---
router.get("/duplicates", asyncHandler(async (req, res) => {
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
}));

router.get("/tags", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.crmTag.findMany({ orderBy: { name: "asc" } }));
}));

router.post("/tags", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(1),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#3b82f6"),
  scope: z.enum(["LEAD", "CLIENT", "ALL"]).default("ALL"),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.crmTag.create({ data: req.body }), "Tag created", 201);
}));

// --- Leads ---
router.get("/leads", requirePermission("LEADS", "canView"), asyncHandler(async (req, res) => {
  const branchWhere = await buildBranchScopeWhere(req);
  const fyRange = parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null);
  const todayUtc = startOfDayUtc(new Date());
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
  const rows = await req.tenantDb.lead.findMany({
    where: {
      deletedAt: null,
      ...branchWhere,
      ...(req.query.status ? { status: String(req.query.status) as LeadStatus } : {}),
      ...(req.query.source ? { source: String(req.query.source) } : {}),
      ...(req.query.ownerId ? { ownerId: String(req.query.ownerId) } : {}),
      ...(fyRange ? { createdAt: { gte: fyRange.gte, lte: fyRange.lte } } : {}),
      ...(req.query.search
        ? {
            OR: [
              { businessName: { contains: String(req.query.search) } },
              { primaryContact: { contains: String(req.query.search) } },
              { phone: { contains: String(req.query.search) } },
              { secondaryPhone: { contains: String(req.query.search) } },
              { email: { contains: String(req.query.search) } },
              { leadCode: { contains: String(req.query.search) } },
            ],
          }
        : {}),
    },
    include: {
      branch: { select: { id: true, name: true, branchCode: true } },
      subBranch: { select: { id: true, name: true, subBranchCode: true } },
      interestedCat: { select: { id: true, name: true } },
      tags: { include: { tag: true } },
      telecaller: { select: { id: true, fullName: true, avatarUrl: true } },
      owner: { select: { id: true, fullName: true, avatarUrl: true } },
      assignedTo: { select: { id: true, fullName: true, avatarUrl: true } },
      referredByUser: { select: { id: true, fullName: true } },
      stageHistory: { include: { changedBy: { select: { id: true, fullName: true, avatarUrl: true } } }, orderBy: { changedAt: "asc" } },
    },
    orderBy: { createdAt: "desc" },
  });
  return sendSuccess(res, rows);
}));

router.get("/leads/:id", asyncHandler(async (req, res) => {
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
}));

router.post("/leads", requirePermission("LEADS", "canCreate"), validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  entityType: z.nativeEnum(CrmEntityType).default(CrmEntityType.ORGANIZATION),
  businessName: z.string().min(2),
  businessVertical: z.string().optional(),
  primaryContact: z.string().min(1),
  secondaryContact: z.string().optional(),
  managerName: z.string().optional(),
  phone: z.string().min(6),
  secondaryPhone: z.string().optional(),
  whatsappPhone: z.string().optional(),
  email: z.string().email().optional().nullable(),
  website: z.string().optional(),
  gstin: z.string().optional(),
  address: z.string().optional(),
  postOffice: z.string().optional(),
  policeStation: z.string().optional(),
  district: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional(),
  source: z.string().optional(),
  referrerName: z.string().optional(),
  isReferred: z.boolean().default(false),
  referredByUserId: z.string().uuid().optional().nullable(),
  interestedCatId: z.string().uuid().optional().nullable(),
  estimatedBudget: z.coerce.number().optional(),
  telecallerId: z.string().uuid().optional().nullable(),
  ownerId: z.string().uuid().optional().nullable(),
  assignedToId: z.string().uuid().optional().nullable(),
  reminderDate: z.string().optional().nullable(),
  reminderTime: z.string().optional(),
  reminderNotes: z.string().optional(),
  tagIds: z.array(z.string().uuid()).optional(),
})), asyncHandler(async (req, res) => {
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

  return sendSuccess(res, lead, "Lead created", 201);
}));

// Request 6-digit Client Email OTP before Admin manually marks Lead as WON
router.post("/leads/:id/request-won-otp", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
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
}));

// Update Lead Stage (records FULL stage history incl. loop-backs; WON requires Client Email OTP)
router.post("/leads/:id/stage", requirePermission("LEADS", "canEdit"), validateBody(z.object({
  toStatus: z.nativeEnum(LeadStatus),
  remarks: z.string().optional(),
  clientOtp: z.string().length(6).optional(),
})), asyncHandler(async (req, res) => {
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
  return sendSuccess(res, { lead: updated, stageHistory: history }, `Lead moved to ${req.body.toStatus}`);
}));

router.post("/leads/:id/request-unlock", validateBody(z.object({
  reason: z.string().min(3),
})), asyncHandler(async (req, res) => {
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
}));

router.post("/leads/:id/lock", requireAdminOrSuperAdmin, validateBody(z.object({ reason: z.string().optional() })), asyncHandler(async (req, res) => {
  const lead = await req.tenantDb.lead.update({
    where: { id: req.params.id },
    data: { isLocked: true, lockedReason: req.body.reason || "Locked by Admin", lockedById: req.user!.sub, lockedAt: new Date() },
  });
  return sendSuccess(res, lead, "Lead locked");
}));

router.post("/leads/:id/unlock", requireAdminOrSuperAdmin, validateBody(z.object({
  reason: z.string().optional(),
  nextReminderDate: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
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
}));

router.post("/leads/:id/convert", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const lead = await req.tenantDb.lead.findUnique({ where: { id: req.params.id } });
  if (!lead || lead.deletedAt) throw new AppError(404, "Lead not found");
  await assertBranchAccess(req, lead.branchId, lead.subBranchId);
  if (lead.convertedClientId) throw new AppError(400, "Lead already converted to client");

  const clientCode = await nextDocumentNumber(req.tenantDb, { docType: "CLIENT", prefix: "CL", financialYear: getFinancialYear(), branchId: lead.branchId });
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
        email: lead.email,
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
  const settings = await req.tenantDb.companyGeneralSetting.findFirst();
  const coName = settings?.companyName || "Saampark";
  void dispatchMultiChannelMessage(req.tenantDb, {
    branchId: client.branchId, subBranchId: client.subBranchId, purpose: EmailPurpose.DEFAULT,
    toEmail: client.email, toPhone: client.whatsappPhone || client.phone, recipientName: client.primaryContact,
    subject: `Welcome to ${coName} — Account Activated (${client.clientCode})`,
    htmlBody: `<p>Dear ${client.primaryContact},</p><p>Welcome to <strong>${coName}</strong>! Your organization <strong>${client.companyName}</strong> has been onboarded with Client Code <b>${client.clientCode}</b>.</p>`,
    textBody: `Welcome to ${coName}, ${client.primaryContact}! Your client account for ${client.companyName} (${client.clientCode}) is now active.`,
    templateCode: "CLIENT_WELCOME", entityType: "Client", entityId: client.id, sentByUserId: req.user!.sub,
  });
  return sendSuccess(res, client, "Lead converted to client, quotations synced & welcome sent", 201);
}));

router.patch("/leads/:id", requirePermission("LEADS", "canEdit"), validateBody(z.object({
  entityType: z.nativeEnum(CrmEntityType).optional(),
  businessName: z.string().min(2).optional(),
  businessVertical: z.string().optional().nullable(),
  primaryContact: z.string().min(1).optional(),
  secondaryContact: z.string().optional().nullable(),
  phone: z.string().min(6).optional(),
  secondaryPhone: z.string().optional().nullable(),
  whatsappPhone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  website: z.string().optional().nullable(),
  gstin: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  postOffice: z.string().optional().nullable(),
  policeStation: z.string().optional().nullable(),
  district: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  pincode: z.string().optional().nullable(),
  source: z.string().optional().nullable(),
  referrerName: z.string().optional().nullable(),
  isReferred: z.boolean().optional(),
  referredByUserId: z.string().uuid().optional().nullable(),
  interestedCatId: z.string().uuid().optional().nullable(),
  estimatedBudget: z.coerce.number().min(0).optional().nullable(),
  telecallerId: z.string().uuid().optional().nullable(),
  ownerId: z.string().uuid().optional().nullable(),
  assignedToId: z.string().uuid().optional().nullable(),
  reminderDate: z.string().optional().nullable(),
  reminderTime: z.string().optional().nullable(),
  reminderNotes: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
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
  return sendSuccess(res, updated, "Lead updated");
}));

router.delete("/leads/:id", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const lead = await req.tenantDb.lead.findUnique({ where: { id: req.params.id } });
  if (!lead) throw new AppError(404, "Lead not found");
  return sendSuccess(res, await softDeleteEntity(req.tenantDb, {
    moduleCode: "LEADS",
    entityType: "Lead",
    entityId: lead.id,
    displayTitle: `${lead.leadCode} - ${lead.businessName}`,
    deletedById: req.user!.sub,
  }));
}));

// --- Clients ---
router.get("/clients", requirePermission("CLIENTS", "canView", { allowClientPortal: true }), asyncHandler(async (req, res) => {
  const branchWhere = req.user!.linkedClientId ? {} : await buildBranchScopeWhere(req);
  const where = {
    deletedAt: null,
    ...(req.user!.linkedClientId ? { id: req.user!.linkedClientId } : {}),
    ...branchWhere,
  };
  return sendSuccess(res, await req.tenantDb.client.findMany({
    where,
    include: {
      tags: { include: { tag: true } },
      referredByUser: { select: { id: true, fullName: true } },
      _count: { select: { projects: true, engagements: true, invoices: true, tickets: true, legalRecords: true } },
    },
    orderBy: { createdAt: "desc" },
  }));
}));

router.post("/clients", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  entityType: z.nativeEnum(CrmEntityType).default(CrmEntityType.ORGANIZATION),
  clientGroup: z.string().optional(),
  companyName: z.string().min(2),
  primaryContact: z.string().min(1),
  designation: z.string().optional().nullable(),
  proprietorName: z.string().optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  hasPrivateLeadsAccess: z.boolean().default(false),
  phone: z.string().min(6),
  whatsappPhone: z.string().optional(),
  email: z.string().email().optional().nullable(),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  billingAddress: z.string().optional(),
  postOffice: z.string().optional(),
  policeStation: z.string().optional(),
  district: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  stateCode: z.string().optional(),
  pincode: z.string().optional(),
  isReferred: z.boolean().default(false),
  referredByUserId: z.string().uuid().optional().nullable(),
  externalReferrerName: z.string().optional(),
  externalReferrerPhone: z.string().optional(),
})), asyncHandler(async (req, res) => {
  await assertBranchAccess(req, req.body.branchId, req.body.subBranchId);
  const clientCode = await nextDocumentNumber(req.tenantDb, { docType: "CLIENT", prefix: "CL", financialYear: getFinancialYear(), branchId: req.body.branchId });
  const { dateOfBirth, ...restClient } = req.body;
  const client = await req.tenantDb.client.create({
    data: { ...restClient, clientCode, ...(dateOfBirth ? { dateOfBirth: new Date(dateOfBirth) } : {}) },
  });
  const settings = await req.tenantDb.companyGeneralSetting.findFirst();
  const coName = settings?.companyName || "Saampark";
  void dispatchMultiChannelMessage(req.tenantDb, {
    branchId: client.branchId, subBranchId: client.subBranchId, purpose: EmailPurpose.DEFAULT,
    toEmail: client.email, toPhone: client.whatsappPhone || client.phone, recipientName: client.primaryContact,
    subject: `Welcome to ${coName} — Account Activated (${client.clientCode})`,
    htmlBody: `<p>Dear ${client.primaryContact},</p><p>Welcome to <strong>${coName}</strong>! Your client profile for <strong>${client.companyName}</strong> has been created with Client ID <b>${client.clientCode}</b>.</p>`,
    textBody: `Welcome to ${coName}, ${client.primaryContact}! Your client account for ${client.companyName} (${client.clientCode}) has been created.`,
    templateCode: "CLIENT_WELCOME", entityType: "Client", entityId: client.id, sentByUserId: req.user!.sub,
  });
  return sendSuccess(res, client, "Client created & welcome message dispatched", 201);
}));

router.get("/clients/:id", asyncHandler(async (req, res) => {
  const c = await req.tenantDb.client.findUnique({
    where: { id: req.params.id },
    include: { branch: true, subBranch: true, contacts: true, referredByUser: { select: { id: true, fullName: true } } },
  });
  if (!c || c.deletedAt) throw new AppError(404, "Client not found");
  if (req.user!.linkedClientId && req.user!.linkedClientId !== c.id) throw new AppError(403, "Access denied");
  if (!req.user!.linkedClientId) await assertBranchAccess(req, c.branchId, c.subBranchId);
  return sendSuccess(res, c);
}));

router.delete("/clients/:id", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const c = await req.tenantDb.client.findUnique({ where: { id: req.params.id } });
  if (!c) throw new AppError(404, "Client not found");
  return sendSuccess(res, await softDeleteEntity(req.tenantDb, {
    moduleCode: "CLIENTS",
    entityType: "Client",
    entityId: c.id,
    displayTitle: `${c.clientCode} - ${c.companyName}`,
    deletedById: req.user!.sub,
  }));
}));

router.patch("/clients/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid().optional(),
  subBranchId: z.string().uuid().optional().nullable(),
  entityType: z.nativeEnum(CrmEntityType).optional(),
  clientGroup: z.string().optional().nullable(),
  companyName: z.string().min(2).optional(),
  primaryContact: z.string().min(1).optional(),
  designation: z.string().optional().nullable(),
  proprietorName: z.string().optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  hasPrivateLeadsAccess: z.boolean().optional(),
  phone: z.string().min(6).optional(),
  whatsappPhone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  gstin: z.string().optional().nullable(),
  pan: z.string().optional().nullable(),
  billingAddress: z.string().optional().nullable(),
  postOffice: z.string().optional().nullable(),
  policeStation: z.string().optional().nullable(),
  district: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  stateCode: z.string().optional().nullable(),
  pincode: z.string().optional().nullable(),
  isReferred: z.boolean().optional(),
  referredByUserId: z.string().uuid().optional().nullable(),
  externalReferrerName: z.string().optional().nullable(),
  externalReferrerPhone: z.string().optional().nullable(),
  disableOnlinePayment: z.boolean().optional(),
})), asyncHandler(async (req, res) => {
  const { dateOfBirth, ...restPatch } = req.body;
  return sendSuccess(
    res,
    await req.tenantDb.client.update({
      where: { id: req.params.id },
      data: { ...restPatch, ...(dateOfBirth !== undefined ? { dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null } : {}) },
    }),
    "Client updated"
  );
}));

// Provision / Reset Direct Client Portal Login Credentials
router.post("/clients/:id/portal-credentials", requireAdminOrSuperAdmin, validateBody(z.object({
  email: z.string().email().optional(),
  password: z.string().min(6).optional(),
  portalEnabled: z.boolean().default(true),
  sendEmail: z.boolean().default(true),
})), asyncHandler(async (req, res) => {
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
}));

export default router;
