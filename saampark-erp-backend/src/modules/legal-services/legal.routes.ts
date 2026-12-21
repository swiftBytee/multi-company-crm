import { Router } from "express";
import { z } from "zod";
import { LegalComplianceStatus, ReminderChannel, ReminderType, RenewalFrequency } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { addCycles, getFinancialYear, parseFinancialYearRange } from "../../shared/date";
import { nextDocumentNumber } from "../../shared/finance";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { assertBranchAccess, buildBranchScopeWhere } from "../../shared/middleware/branchScope";
import { validateBody } from "../../shared/middleware/validate";
import { upsertReminderTracker } from "../../core/reminders/reminder.service";
import { createUploader, toPublicUploadUrl } from "../../shared/middleware/upload";
import { softDeleteEntity } from "../../core/audit-files/recycleBin.service";

const router = Router();
const legalUpload = createUploader("legal");
router.use(requireAuth);

router.get("/categories", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.legalDocCategory.findMany({ include: { defaultService: true }, orderBy: { name: "asc" } }));
}));

router.post("/categories", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2),
  code: z.string().min(2).transform((v) => v.toUpperCase()),
  defaultServiceId: z.string().uuid().optional().nullable(),
  defaultReminderOffsetsJson: z.array(z.coerce.number().int()).optional(),
  defaultRequiredDocsJson: z.array(z.string()).optional(),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.legalDocCategory.create({ data: req.body }), "Legal service category created", 201);
}));

router.get("/records", requirePermission("LEGAL_SERVICES", "canView", { allowClientPortal: true }), asyncHandler(async (req, res) => {
  const branchWhere = req.user!.linkedClientId ? {} : await buildBranchScopeWhere(req);
  const where = {
    deletedAt: null,
    ...branchWhere,
    ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId, clientPortalVisible: true } : {}),
    ...(req.query.clientId ? { clientId: String(req.query.clientId) } : {}),
    ...(req.query.status ? { status: String(req.query.status) as LegalComplianceStatus } : {}),
    ...(parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null) ? { dueOrExpiryDate: parseFinancialYearRange(String(req.query.financialYear))! } : {}),
  };
  return sendSuccess(res, await req.tenantDb.legalComplianceRecord.findMany({
    where,
    include: {
      client: { select: { id: true, companyName: true, phone: true, email: true } },
      category: { select: { id: true, name: true, code: true } },
      assignedTo: { select: { id: true, fullName: true } },
      renewalHistory: { orderBy: { renewedOrFiledDate: "desc" }, take: 5 },
    },
    orderBy: { dueOrExpiryDate: "asc" },
  }));
}));

router.post("/records", requireAdminOrSuperAdmin, validateBody(z.object({
  clientId: z.string().uuid(),
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  categoryId: z.string().uuid(),
  serviceId: z.string().uuid().optional().nullable(),
  engagementId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  authorityName: z.string().optional(),
  registrationOrFileNo: z.string().optional(),
  filingPeriod: z.string().optional(),
  issueDate: z.string().optional().nullable(),
  dueOrExpiryDate: z.string(),
  renewalFrequency: z.nativeEnum(RenewalFrequency).default(RenewalFrequency.YEARLY),
  customIntervalDays: z.coerce.number().int().positive().optional().nullable(),
  requiredDocsJson: z.array(z.record(z.unknown())).optional(),
  reminderEnabled: z.boolean().default(true),
  reminderOffsetsJson: z.array(z.coerce.number().int()).default([60, 30, 15, 7, 3, 1, 0]),
  overdueRepeatDays: z.coerce.number().int().positive().optional().nullable(),
  notifyClient: z.boolean().default(true),
  notifyAssignedStaff: z.boolean().default(true),
  clientPortalVisible: z.boolean().default(true),
  assignedToUserId: z.string().uuid().optional().nullable(),
  remarks: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const b = req.body;
  await assertBranchAccess(req, b.branchId, b.subBranchId);
  const recordCode = await nextDocumentNumber(req.tenantDb, { docType: "LEGAL", prefix: "LGL", financialYear: getFinancialYear(), branchId: b.branchId });

  const record = await req.tenantDb.legalComplianceRecord.create({
    data: {
      ...b,
      recordCode,
      issueDate: b.issueDate ? new Date(b.issueDate) : null,
      dueOrExpiryDate: new Date(b.dueOrExpiryDate),
    },
  });

  if (b.reminderEnabled) {
    await upsertReminderTracker(req.tenantDb, {
      reminderType: ReminderType.LEGAL_COMPLIANCE_EXPIRY,
      entityType: "LegalComplianceRecord",
      entityId: record.id,
      branchId: record.branchId,
      subBranchId: record.subBranchId,
      ownerUserId: record.assignedToUserId,
      title: `${record.title} (${record.recordCode})`,
      targetDate: record.dueOrExpiryDate,
      channels: [ReminderChannel.EMAIL, ReminderChannel.IN_APP],
      scheduleOffsets: b.reminderOffsetsJson,
      overdueRepeatDays: b.overdueRepeatDays ?? 3,
    });
  }

  return sendSuccess(res, record, "Client legal compliance service record created", 201);
}));

router.post("/records/:id/renew", requireAdminOrSuperAdmin, legalUpload.single("file"), asyncHandler(async (req, res) => {
  const rec = await req.tenantDb.legalComplianceRecord.findUnique({ where: { id: req.params.id } });
  if (!rec) throw new AppError(404, "Compliance record not found");

  const renewedDate = req.body.renewedOrFiledDate ? new Date(String(req.body.renewedOrFiledDate)) : new Date();
  const nextExpiry = req.body.newExpiryDate
    ? new Date(String(req.body.newExpiryDate))
    : rec.renewalFrequency !== "ONE_TIME"
      ? addCycles(rec.dueOrExpiryDate, rec.renewalFrequency, 1, rec.customIntervalDays)
      : null;

  const fileUrl = req.file ? toPublicUploadUrl("legal", req.file.filename) : rec.currentFileUrl;

  const result = await req.tenantDb.$transaction(async (tx) => {
    const hist = await tx.legalRenewalHistory.create({
      data: {
        legalRecordId: rec.id,
        previousDueOrExpiryDate: rec.dueOrExpiryDate,
        renewedOrFiledDate: renewedDate,
        newExpiryDate: nextExpiry,
        acknowledgmentNo: req.body.acknowledgmentNo || null,
        govtFeePaid: req.body.govtFeePaid ? Number(req.body.govtFeePaid) : 0,
        serviceFeeCharged: req.body.serviceFeeCharged ? Number(req.body.serviceFeeCharged) : 0,
        linkedInvoiceId: req.body.linkedInvoiceId || null,
        fileUrl,
        renewedById: req.user!.sub,
        remarks: req.body.remarks || null,
      },
    });
    const updated = await tx.legalComplianceRecord.update({
      where: { id: rec.id },
      data: {
        status: nextExpiry ? LegalComplianceStatus.RENEWED : LegalComplianceStatus.FILED_COMPLETED,
        dueOrExpiryDate: nextExpiry ?? rec.dueOrExpiryDate,
        currentFileUrl: fileUrl,
        lastRenewedAt: renewedDate,
      },
    });
    return { history: hist, record: updated };
  });

  if (nextExpiry && rec.reminderEnabled) {
    await upsertReminderTracker(req.tenantDb, {
      reminderType: ReminderType.LEGAL_COMPLIANCE_EXPIRY,
      entityType: "LegalComplianceRecord",
      entityId: rec.id,
      branchId: rec.branchId,
      subBranchId: rec.subBranchId,
      ownerUserId: rec.assignedToUserId,
      title: `${rec.title} (${rec.recordCode})`,
      targetDate: nextExpiry,
      channels: [ReminderChannel.EMAIL, ReminderChannel.IN_APP],
      scheduleOffsets: Array.isArray(rec.reminderOffsetsJson) ? (rec.reminderOffsetsJson as number[]) : [30, 15, 7, 1, 0],
      overdueRepeatDays: rec.overdueRepeatDays ?? 3,
    });
  }

  return sendSuccess(res, result, "Renewal/filing logged & next reminder scheduled");
}));

router.patch("/records/:id", requirePermission("LEGAL_SERVICES", "canEdit"), validateBody(z.object({
  title: z.string().min(2).optional(),
  authorityName: z.string().optional().nullable(),
  registrationOrFileNo: z.string().optional().nullable(),
  dueOrExpiryDate: z.string().optional(),
  renewalFrequency: z.nativeEnum(RenewalFrequency).optional(),
  status: z.nativeEnum(LegalComplianceStatus).optional(),
  assignedToUserId: z.string().uuid().optional().nullable(),
  remarks: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.legalComplianceRecord.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Compliance record not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);

  const { dueOrExpiryDate, ...rest } = req.body;
  const updated = await req.tenantDb.legalComplianceRecord.update({
    where: { id: existing.id },
    data: { ...rest, ...(dueOrExpiryDate ? { dueOrExpiryDate: new Date(dueOrExpiryDate) } : {}) },
  });

  if (updated.reminderEnabled && updated.dueOrExpiryDate) {
    await upsertReminderTracker(req.tenantDb, {
      reminderType: ReminderType.LEGAL_COMPLIANCE_EXPIRY,
      entityType: "LegalComplianceRecord",
      entityId: updated.id,
      branchId: updated.branchId,
      subBranchId: updated.subBranchId,
      ownerUserId: updated.assignedToUserId,
      title: `${updated.title} (${updated.recordCode})`,
      targetDate: updated.dueOrExpiryDate,
      channels: [ReminderChannel.EMAIL, ReminderChannel.IN_APP],
      scheduleOffsets: Array.isArray(updated.reminderOffsetsJson) ? (updated.reminderOffsetsJson as number[]) : [30, 15, 7, 1, 0],
      overdueRepeatDays: updated.overdueRepeatDays ?? 3,
    });
  }
  return sendSuccess(res, updated, "Legal compliance record updated");
}));

router.delete("/records/:id", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.legalComplianceRecord.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Compliance record not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);
  await req.tenantDb.reminderTracker.updateMany({ where: { entityType: "LegalComplianceRecord", entityId: existing.id, status: "ACTIVE" }, data: { status: "EXPIRED" } });
  return sendSuccess(
    res,
    await softDeleteEntity(req.tenantDb, { moduleCode: "LEGAL_SERVICES", entityType: "LegalComplianceRecord", entityId: existing.id, displayTitle: `${existing.recordCode} — ${existing.title}`, deletedById: req.user!.sub }),
    "Legal record moved to Recycle Bin"
  );
}));

export default router;
