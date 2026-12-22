import { Router } from "express";
import { z } from "zod";
import { ReminderChannel, ReminderStatus, ReminderType } from "@prisma/client";
import { requireAuth } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import * as reminderController from "./reminder.controller";

const router = Router();

router.use(requireAuth);

router.get("/", reminderController.listAll);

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
})), reminderController.create);

router.get("/:id/logs", reminderController.getLogsById);

router.post("/:id/send-now", validateBody(z.object({
  channel: z.nativeEnum(ReminderChannel).default(ReminderChannel.EMAIL),
  recipientAddress: z.string().min(3),
  subject: z.string().min(2),
  message: z.string().min(2),
})), reminderController.createSendNow);

router.patch("/:id/status", validateBody(z.object({
  status: z.nativeEnum(ReminderStatus),
  snoozedUntil: z.string().optional().nullable(),
})), reminderController.updateStatus);

export default router;
