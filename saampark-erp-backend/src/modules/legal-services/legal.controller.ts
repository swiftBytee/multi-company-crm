import { LegalComplianceStatus, ReminderChannel, ReminderType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { addCycles, getFinancialYear, parseFinancialYearRange } from "../../shared/date";
import { nextDocumentNumber } from "../../shared/finance";
import { assertBranchAccess, buildBranchScopeWhere } from "../../shared/middleware/branchScope";
import { upsertReminderTracker } from "../../core/reminders/reminder.service";
import { toPublicUploadUrl } from "../../shared/middleware/upload";
import { softDeleteEntity } from "../../core/audit-files/recycleBin.service";

export const listCategories = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.legalDocCategory.findMany({ include: { defaultService: true }, orderBy: { name: "asc" } }));
});

export const createCategories = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.legalDocCategory.create({ data: req.body }), "Legal service category created", 201);
});

export const listRecords = asyncHandler(async (req, res) => {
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
});

export const createRecords = asyncHandler(async (req, res) => {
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
});

export const renewRecords = asyncHandler(async (req, res) => {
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
});

export const updateRecords = asyncHandler(async (req, res) => {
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
});

export const deleteRecords = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.legalComplianceRecord.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Compliance record not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);
  await req.tenantDb.reminderTracker.updateMany({ where: { entityType: "LegalComplianceRecord", entityId: existing.id, status: "ACTIVE" }, data: { status: "EXPIRED" } });
  return sendSuccess(
    res,
    await softDeleteEntity(req.tenantDb, { moduleCode: "LEGAL_SERVICES", entityType: "LegalComplianceRecord", entityId: existing.id, displayTitle: `${existing.recordCode} — ${existing.title}`, deletedById: req.user!.sub }),
    "Legal record moved to Recycle Bin"
  );
});
