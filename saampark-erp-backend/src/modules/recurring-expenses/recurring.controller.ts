import { LedgerEntryType, RecurringOccurrenceStatus, RecurringOwnerScope, RecurringScheduleStatus, ReminderChannel, ReminderType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { paginateArray, parsePagination, sendPaginated } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { addCycles, getFinancialYear } from "../../shared/date";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { recordAutoExpense } from "../../shared/autoExpense";
import { upsertReminderTracker } from "../../core/reminders/reminder.service";

export const listSchedules = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "createdAt" });
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  const scopeFilter = req.query.ownerScope ? (String(req.query.ownerScope) as RecurringOwnerScope) : undefined;
  const filterTab = String(req.query.filterTab || "").toUpperCase();

  const allRows = await req.tenantDb.recurringExpenseSchedule.findMany({
    where: {
      ...(scopeFilter ? { ownerScope: scopeFilter } : {}),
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

  const now = new Date();
  const todayMid = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const daysUntil = (dt?: Date | null) => {
    if (!dt) return null;
    const d = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
    return Math.round((d - todayMid) / 86400000);
  };
  const toMonthly = (amt: number, unit: string) =>
    unit === "QUARTERLY" ? amt / 3 : unit === "HALF_YEARLY" ? amt / 6 : unit === "YEARLY" ? amt / 12 : amt;

  let overdueCount = 0;
  let dueSoonCount = 0;
  let pendingDueAmount = 0;
  let activeCount = 0;
  let monthlyBurn = 0;
  let totalCyclesPaid = 0;
  let personalCount = 0;
  let companyCount = 0;
  let pausedCount = 0;

  const annotated = allRows.map((s) => {
    const nextOcc = s.occurrences.find((o) => o.status !== "PAID" && o.status !== "SKIPPED") ?? null;
    const dLeft = s.status === "ACTIVE" && nextOcc ? daysUntil(nextOcc.dueDate) : null;
    const isOverdue = dLeft !== null && dLeft < 0;
    const isDueSoon = dLeft !== null && dLeft >= 0 && dLeft <= 7;
    if (isOverdue) { overdueCount += 1; pendingDueAmount += Number(s.expectedAmount || 0); }
    if (isDueSoon) { dueSoonCount += 1; pendingDueAmount += Number(s.expectedAmount || 0); }
    if (s.status === "ACTIVE") { activeCount += 1; monthlyBurn += toMonthly(Number(s.expectedAmount || 0), s.recurrenceUnit); }
    else pausedCount += 1;
    totalCyclesPaid += s.completedCycles;
    if (s.ownerScope === "PERSONAL_OWN") personalCount += 1;
    else companyCount += 1;
    return { row: s, isOverdue, isDueSoon };
  });

  const q = p.search.toLowerCase();
  const filtered = annotated
    .filter(({ row, isOverdue, isDueSoon }) => {
      if (filterTab === "DUE" && !(isOverdue || isDueSoon)) return false;
      if (filterTab === "PERSONAL" && row.ownerScope !== "PERSONAL_OWN") return false;
      if (filterTab === "COMPANY" && row.ownerScope === "PERSONAL_OWN") return false;
      if (filterTab === "PAUSED" && row.status === "ACTIVE") return false;
      if (q) {
        const hay = `${row.title} ${row.scheduleCode} ${row.vendorOrPayee || ""} ${row.referenceOrConsumerNo || ""} ${row.ownerScope}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map((x) => x.row);

  const { items, total } = paginateArray(filtered, p);
  return sendPaginated(res, items, total, p, {
    summary: {
      totalAll: allRows.length,
      overdueCount,
      dueSoonCount,
      pendingDueCount: overdueCount + dueSoonCount,
      pendingDueAmount: Math.round(pendingDueAmount),
      activeCount,
      monthlyBurn: Math.round(monthlyBurn),
      totalCyclesPaid,
      personalCount,
      companyCount,
      pausedCount,
    },
  });
});

export const createSchedules = asyncHandler(async (req, res) => {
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
});

export const createOccurrencesMarkPaid = asyncHandler(async (req, res) => {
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
});

export const updateSchedules = asyncHandler(async (req, res) => {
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
});

export const deleteSchedules = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.recurringExpenseSchedule.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new AppError(404, "Recurring schedule not found");
  if (existing.ownerScope === "PERSONAL_OWN" && existing.ownerUserId !== req.user!.sub) {
    throw new AppError(403, "Private personal bill schedule");
  }
  await req.tenantDb.recurringExpenseSchedule.delete({ where: { id: existing.id } });
  return sendSuccess(res, { deleted: true }, "Recurring schedule removed");
});
