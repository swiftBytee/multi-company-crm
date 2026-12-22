import { ReminderStatus, ReminderTriggerKind, ReminderType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { recordAndSendReminder, upsertReminderTracker } from "./reminder.service";
import { AppError } from "../../shared/errors";

export const listAll = asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  const rows = await req.tenantDb.reminderTracker.findMany({
    where: {
      ...(req.query.reminderType ? { reminderType: String(req.query.reminderType) as ReminderType } : {}),
      ...(req.query.status ? { status: String(req.query.status) as ReminderStatus } : {}),
      ...(isAdmin ? {} : { ownerUserId: req.user!.sub }),
    },
    include: { _count: { select: { dispatchLogs: true } } },
    orderBy: [{ targetDate: "asc" }, { totalSentCount: "desc" }],
  });
  return sendSuccess(res, rows);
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
  return sendSuccess(res, await req.tenantDb.reminderDispatchLog.findMany({
    where: { reminderTrackerId: req.params.id },
    orderBy: { sentAt: "desc" },
  }));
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
