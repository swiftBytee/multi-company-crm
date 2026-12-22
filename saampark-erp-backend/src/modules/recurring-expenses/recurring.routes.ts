import { Router } from "express";
import { z } from "zod";
import { RecurringOwnerScope, RecurringScheduleStatus, RenewalFrequency } from "@prisma/client";
import { requireAuth } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import * as recurringController from "./recurring.controller";

const router = Router();

router.use(requireAuth);

router.get("/schedules", recurringController.listSchedules);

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
})), recurringController.createSchedules);

router.post("/occurrences/:id/mark-paid", validateBody(z.object({
  actualAmount: z.coerce.number().positive(),
  paymentMode: z.string().default("UPI"),
  transactionRef: z.string().optional(),
  remarks: z.string().optional(),
  recordInCompanyAccount: z.boolean().default(false),
})), recurringController.createOccurrencesMarkPaid);

router.patch("/schedules/:id", validateBody(z.object({
  title: z.string().min(2).optional(),
  vendorOrPayee: z.string().optional().nullable(),
  referenceOrConsumerNo: z.string().optional().nullable(),
  expectedAmount: z.coerce.number().min(0).optional().nullable(),
  recurrenceUnit: z.nativeEnum(RenewalFrequency).optional(),
  status: z.nativeEnum(RecurringScheduleStatus).optional(),
  reminderEnabled: z.boolean().optional(),
  notes: z.string().optional().nullable(),
})), recurringController.updateSchedules);

router.delete("/schedules/:id", recurringController.deleteSchedules);

export default router;
