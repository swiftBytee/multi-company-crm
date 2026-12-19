import { Router } from "express";
import { z } from "zod";
import { ReminderChannel, ReminderStatus, ReminderTriggerKind, ReminderType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { requireAuth } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { recordAndSendReminder, upsertReminderTracker } from "./reminder.service";
import { AppError } from "../../shared/errors";

const router = Router();
router.use(requireAuth);

router.get("/", asyncHandler(async (req, res) => {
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
}));

router.post("/", validateBody(z.object({
  reminderType: z.nativeEnum(ReminderType).default(ReminderType.CUSTOM),
  customTypeLabel: z.string().optional(),
  entityType: z.string().default("Custom"),
  entityId: z.string().default(() => `custom-${Date.now()}`),
  title: z.string().min(2),
  targetDate: z.string(),
  channels: z.array(z.nativeEnum(ReminderChannel)).default([ReminderChannel.EMAIL]),
  scheduleOffsets: z.array(z.coerce.number().int()).default([7, 3, 1, 0]),
  overdueRepeatDays: z.coerce.number().int().positive().optional().nullable(),
  maxReminders: z.coerce.number().int().positive().optional().nullable(),
  isPersonal: z.boolean().default(true),
})), asyncHandler(async (req, res) => {
  const tracker = await upsertReminderTracker(req.tenantDb, {
    ...req.body,
    targetDate: new Date(req.body.targetDate),
    ownerUserId: req.body.isPersonal ? req.user!.sub : null,
  });
  return sendSuccess(res, tracker, "Reminder tracker created", 201);
}));

router.get("/:id/logs", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.reminderDispatchLog.findMany({
    where: { reminderTrackerId: req.params.id },
    orderBy: { sentAt: "desc" },
  }));
}));

router.post("/:id/send-now", validateBody(z.object({
  channel: z.nativeEnum(ReminderChannel).default(ReminderChannel.EMAIL),
  recipientAddress: z.string().min(3),
  subject: z.string().min(2),
  message: z.string().min(2),
})), asyncHandler(async (req, res) => {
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
}));

router.patch("/:id/status", validateBody(z.object({
  status: z.nativeEnum(ReminderStatus),
  snoozedUntil: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const updated = await req.tenantDb.reminderTracker.update({
    where: { id: req.params.id },
    data: {
      status: req.body.status,
      snoozedUntil: req.body.snoozedUntil ? new Date(req.body.snoozedUntil) : null,
      ...(req.body.status === "ACKNOWLEDGED" ? { acknowledgedById: req.user!.sub, acknowledgedAt: new Date() } : {}),
    },
  });
  return sendSuccess(res, updated, "Reminder updated");
}));

export default router;
