import { Router } from "express";
import { z } from "zod";
import {
  LedgerEntryType, RecurringOccurrenceStatus, RecurringOwnerScope,
  RecurringScheduleStatus, ReminderChannel, ReminderType, RenewalFrequency,
} from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { addCycles, getFinancialYear } from "../../shared/date";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { recordAutoExpense } from "../../shared/autoExpense";
import { requireAuth } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { upsertReminderTracker } from "../../core/reminders/reminder.service";

const router = Router();
router.use(requireAuth);

router.get("/schedules", asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  const scopeFilter = req.query.ownerScope ? (String(req.query.ownerScope) as RecurringOwnerScope) : undefined;

  const rows = await req.tenantDb.recurringExpenseSchedule.findMany({
    where: {
      ...(scopeFilter ? { ownerScope: scopeFilter } : {}),
      // Strict privacy: PERSONAL_OWN bills are visible ONLY to their creator/owner
      OR: [
        { ownerScope: RecurringOwnerScope.PERSONAL_OWN, ownerUserId: req.user!.sub },
        ...(isAdmin ? [{ ownerScope: { not: RecurringOwnerScope.PERSONAL_OWN } }] : []),
      ],
    },
    include: {
      category: true,
      occurrences: { orderBy: { dueDate: "asc" }, take: 6 },
    },
    orderBy: { createdAt: "desc" },
  });
  return sendSuccess(res, rows);
}));

router.post("/schedules", validateBody(z.object({
  ownerScope: z.nativeEnum(RecurringOwnerScope).default(RecurringOwnerScope.PERSONAL_OWN),
  branchId: z.string().uuid().optional().nullable(),
  subBranchId: z.string().uuid().optional().nullable(),
  categoryId: z.string().uuid().optional().nullable(),
  customCategoryLabel: z.string().optional(),
  title: z.string().min(2),
  vendorOrPayee: z.string().optional(),
  referenceOrConsumerNo: z.string().optional(),
  isVariableAmount: z.boolean().default(false),
  expectedAmount: z.coerce.number().min(0).optional().nullable(),
  recurrenceUnit: z.nativeEnum(RenewalFrequency).default(RenewalFrequency.MONTHLY),
  customIntervalDays: z.coerce.number().int().positive().optional().nullable(),
  dueDayOfMonth: z.coerce.number().int().min(1).max(31).optional().nullable(),
  startDate: z.string(),
  totalCycles: z.coerce.number().int().positive().optional().nullable(),
  autoPayEnabled: z.boolean().default(false),
  linkedAccountId: z.string().uuid().optional().nullable(),
  reminderEnabled: z.boolean().default(true),
  reminderOffsetsJson: z.array(z.coerce.number().int()).default([7, 3, 1, 0]),
  overdueRepeatDays: z.coerce.number().int().positive().optional().nullable(),
  notes: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const b = req.body;
  const scheduleCode = await nextDocumentNumber(req.tenantDb, { docType: "REC_EXP", prefix: "REC", financialYear: getFinancialYear(), branchId: b.branchId });
  const firstDue = new Date(b.startDate);

  const schedule = await req.tenantDb.recurringExpenseSchedule.create({
    data: {
      ...b,
      scheduleCode,
      startDate: firstDue,
      ownerUserId: b.ownerScope === "PERSONAL_OWN" ? req.user!.sub : null,
      createdById: req.user!.sub,
    },
  });

  const occ = await req.tenantDb.recurringExpenseOccurrence.create({
    data: {
      scheduleId: schedule.id,
      cycleNo: 1,
      dueDate: firstDue,
      expectedAmount: b.expectedAmount ?? null,
      status: RecurringOccurrenceStatus.UPCOMING,
    },
  });

  if (b.reminderEnabled) {
    await upsertReminderTracker(req.tenantDb, {
      reminderType: ReminderType.RECURRING_EXPENSE_BILL,
      entityType: "RecurringExpenseOccurrence",
      entityId: occ.id,
      branchId: schedule.branchId,
      subBranchId: schedule.subBranchId,
      ownerUserId: schedule.ownerScope === "PERSONAL_OWN" ? req.user!.sub : null,
      title: `${schedule.title} (Cycle #1)`,
      targetDate: occ.dueDate,
      channels: [ReminderChannel.EMAIL, ReminderChannel.IN_APP],
      scheduleOffsets: b.reminderOffsetsJson,
      overdueRepeatDays: b.overdueRepeatDays ?? null,
    });
  }

  return sendSuccess(res, { schedule, nextOccurrence: occ }, "Custom recurring schedule created", 201);
}));

router.post("/occurrences/:id/mark-paid", validateBody(z.object({
  actualAmount: z.coerce.number().positive(),
  paymentMode: z.string().default("UPI"),
  transactionRef: z.string().optional(),
  remarks: z.string().optional(),
  recordInCompanyAccount: z.boolean().default(false),
})), asyncHandler(async (req, res) => {
  const occ = await req.tenantDb.recurringExpenseOccurrence.findUnique({ where: { id: req.params.id }, include: { schedule: { include: { category: true } } } });
  if (!occ) throw new AppError(404, "Occurrence not found");
  const sch = occ.schedule;
  if (sch.ownerScope === "PERSONAL_OWN" && sch.ownerUserId !== req.user!.sub) {
    throw new AppError(403, "Private personal bill schedule");
  }

  const nextCompleted = sch.completedCycles + 1;
  const isFinished = sch.totalCycles !== null && nextCompleted >= sch.totalCycles;
  const nextDue = !isFinished && sch.recurrenceUnit !== "ONE_TIME" ? addCycles(occ.dueDate, sch.recurrenceUnit, 1, sch.customIntervalDays) : null;

  const result = await req.tenantDb.$transaction(async (tx) => {
    let linkedAccountTxnId: string | null = null;
    if (req.body.recordInCompanyAccount && sch.linkedAccountId && sch.ownerScope !== "PERSONAL_OWN") {
      const acc = await tx.financialAccount.findUnique({ where: { id: sch.linkedAccountId } });
      if (acc) {
        const balanceAfter = round2(Number(acc.currentBalance) - req.body.actualAmount);
        await tx.financialAccount.update({ where: { id: acc.id }, data: { currentBalance: balanceAfter } });
        const txn = await tx.accountTransaction.create({
          data: {
            accountId: acc.id,
            entryType: LedgerEntryType.DEBIT,
            amount: req.body.actualAmount,
            balanceAfter,
            referenceType: "RecurringExpenseOccurrence",
            referenceId: occ.id,
            paymentMode: req.body.paymentMode,
            transactionRef: req.body.transactionRef ?? null,
            remarks: `${sch.title} (Cycle #${occ.cycleNo})`,
          },
        });
        linkedAccountTxnId = txn.id;
      }
    }

    const paidOcc = await tx.recurringExpenseOccurrence.update({
      where: { id: occ.id },
      data: {
        status: RecurringOccurrenceStatus.PAID,
        actualAmount: req.body.actualAmount,
        paidAt: new Date(),
        paymentMode: req.body.paymentMode,
        transactionRef: req.body.transactionRef ?? null,
        linkedAccountTxnId,
        remarks: req.body.remarks,
      },
    });

    await tx.recurringExpenseSchedule.update({
      where: { id: sch.id },
      data: {
        completedCycles: nextCompleted,
        status: isFinished ? RecurringScheduleStatus.COMPLETED : sch.status,
      },
    });

    await tx.reminderTracker.updateMany({
      where: { reminderType: ReminderType.RECURRING_EXPENSE_BILL, entityId: occ.id },
      data: { status: "COMPLETED" },
    });

    const nextOcc = nextDue
      ? await tx.recurringExpenseOccurrence.create({
          data: { scheduleId: sch.id, cycleNo: occ.cycleNo + 1, dueDate: nextDue, expectedAmount: sch.expectedAmount },
        })
      : null;

    if (sch.ownerScope !== "PERSONAL_OWN") {
      await recordAutoExpense(tx, {
        branchId: sch.branchId ?? null,
        subBranchId: sch.subBranchId ?? null,
        categoryName: sch.category?.name || "Recurring Bills & Subscriptions",
        title: `Recurring Bill: ${sch.title} (Cycle #${occ.cycleNo})`,
        amount: req.body.actualAmount,
        paymentMode: req.body.paymentMode || "UPI",
        vendorName: sch.vendorOrPayee ?? null,
        notes: `Auto-recorded from Recurring Schedule ${sch.scheduleCode}${req.body.transactionRef ? ` • Ref: ${req.body.transactionRef}` : ""}`,
        approvedById: req.user!.sub,
      });
    }
    return { paidOcc, nextOcc };
  });

  if (result.nextOcc && sch.reminderEnabled) {
    await upsertReminderTracker(req.tenantDb, {
      reminderType: ReminderType.RECURRING_EXPENSE_BILL,
      entityType: "RecurringExpenseOccurrence",
      entityId: result.nextOcc.id,
      branchId: sch.branchId,
      subBranchId: sch.subBranchId,
      ownerUserId: sch.ownerScope === "PERSONAL_OWN" ? req.user!.sub : null,
      title: `${sch.title} (Cycle #${result.nextOcc.cycleNo})`,
      targetDate: result.nextOcc.dueDate,
      channels: [ReminderChannel.EMAIL, ReminderChannel.IN_APP],
      scheduleOffsets: Array.isArray(sch.reminderOffsetsJson) ? (sch.reminderOffsetsJson as number[]) : [7, 3, 1, 0],
      overdueRepeatDays: sch.overdueRepeatDays,
    });
  }

  return sendSuccess(res, result, "Marked paid & next bill cycle scheduled");
}));

router.patch("/schedules/:id", validateBody(z.object({
  title: z.string().min(2).optional(),
  vendorOrPayee: z.string().optional().nullable(),
  referenceOrConsumerNo: z.string().optional().nullable(),
  expectedAmount: z.coerce.number().min(0).optional().nullable(),
  recurrenceUnit: z.nativeEnum(RenewalFrequency).optional(),
  status: z.nativeEnum(RecurringScheduleStatus).optional(),
  reminderEnabled: z.boolean().optional(),
  notes: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.recurringExpenseSchedule.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new AppError(404, "Recurring schedule not found");
  if (existing.ownerScope === "PERSONAL_OWN" && existing.ownerUserId !== req.user!.sub) {
    throw new AppError(403, "Private personal bill schedule");
  }
  const updated = await req.tenantDb.recurringExpenseSchedule.update({
    where: { id: existing.id },
    data: req.body,
  });
  return sendSuccess(res, updated, "Recurring schedule updated");
}));

router.delete("/schedules/:id", asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.recurringExpenseSchedule.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new AppError(404, "Recurring schedule not found");
  if (existing.ownerScope === "PERSONAL_OWN" && existing.ownerUserId !== req.user!.sub) {
    throw new AppError(403, "Private personal bill schedule");
  }
  await req.tenantDb.recurringExpenseSchedule.delete({ where: { id: existing.id } });
  return sendSuccess(res, { deleted: true }, "Recurring schedule removed");
}));

export default router;
