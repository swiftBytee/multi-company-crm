import { ReminderStatus, ReminderTriggerKind, ReminderType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { buildDateRangeFilter, parsePagination, pickOrderBy, sendPaginated } from "../../shared/pagination";
import { recordAndSendReminder, upsertReminderTracker } from "./reminder.service";
import { AppError } from "../../shared/errors";

export const listAll = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "targetDate", defaultSortOrder: "asc" });
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  const dateRange = buildDateRangeFilter(p);
  const baseWhere = isAdmin ? {} : { ownerUserId: req.user!.sub };
  const where = {
    ...baseWhere,
    ...(req.query.reminderType ? { reminderType: String(req.query.reminderType) as ReminderType } : {}),
    ...(req.query.status ? { status: String(req.query.status) as ReminderStatus } : {}),
    ...(dateRange ? { targetDate: dateRange } : {}),
    ...(p.search ? { title: { contains: p.search } } : {}),
  };
  const orderBy = pickOrderBy(p, ["targetDate", "title", "status", "totalSentCount"], [{ targetDate: "asc" }, { totalSentCount: "desc" }]);
  const [rows, total, totalAll, activeCount, sums] = await Promise.all([
    req.tenantDb.reminderTracker.findMany({ where, include: { _count: { select: { dispatchLogs: true } } }, orderBy, skip: p.skip, take: p.take }),
    req.tenantDb.reminderTracker.count({ where }),
    req.tenantDb.reminderTracker.count({ where: baseWhere }),
    req.tenantDb.reminderTracker.count({ where: { ...baseWhere, status: ReminderStatus.ACTIVE } }),
    req.tenantDb.reminderTracker.aggregate({ where: baseWhere, _sum: { totalSentCount: true, failedCount: true } }),
  ]);
  return sendPaginated(res, rows, total, p, {
    summary: { totalAll, activeCount, totalSent: Number(sums._sum.totalSentCount || 0), failedTotal: Number(sums._sum.failedCount || 0) },
  });
});

export const create = asyncHandler(async (req, res) => {
  const tracker = await upsertReminderTracker(req.tenantDb, {
    ...req.body,
    targetDate: new Date(req.body.targetDate),
    ownerUserId: req.body.isPersonal ? req.user!.sub : null,
  });
  return sendSuccess(res, tracker, "Reminder tracker created", 201);
});

export const getLogsById = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 20 });
  const where = { reminderTrackerId: req.params.id };
  const [rows, total] = await Promise.all([
    req.tenantDb.reminderDispatchLog.findMany({ where, orderBy: { sentAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.reminderDispatchLog.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createSendNow = asyncHandler(async (req, res) => {
  const log = await recordAndSendReminder(req.tenantDb, {
    trackerId: req.params.id,
    channel: req.body.channel,
    recipientAddress: req.body.recipientAddress,
    subject: req.body.subject,
    htmlBody: `<p>${req.body.message}</p>`,
    triggerKind: ReminderTriggerKind.MANUAL_RESEND,
    sentByUserId: req.user!.sub,
  });
  if (!log) throw new AppError(404, "Reminder tracker not found");
  return sendSuccess(res, log, "Manual reminder dispatched & count incremented");
});

export const updateStatus = asyncHandler(async (req, res) => {
  const updated = await req.tenantDb.reminderTracker.update({
    where: { id: req.params.id },
    data: {
      status: req.body.status,
      snoozedUntil: req.body.snoozedUntil ? new Date(req.body.snoozedUntil) : null,
      ...(req.body.status === "ACKNOWLEDGED" ? { acknowledgedById: req.user!.sub, acknowledgedAt: new Date() } : {}),
    },
  });
  return sendSuccess(res, updated, "Reminder updated");
});
