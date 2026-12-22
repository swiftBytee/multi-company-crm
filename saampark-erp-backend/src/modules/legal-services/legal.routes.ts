import { Router } from "express";
import { z } from "zod";
import { LegalComplianceStatus, RenewalFrequency } from "@prisma/client";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { validateBody } from "../../shared/middleware/validate";
import { createUploader } from "../../shared/middleware/upload";
import * as legalController from "./legal.controller";

const router = Router();

const legalUpload = createUploader("legal");

router.use(requireAuth);

router.get("/categories", legalController.listCategories);

router.post("/categories", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2),
  code: z.string().min(2).transform((v) => v.toUpperCase()),
  defaultServiceId: z.string().uuid().optional().nullable(),
  defaultReminderOffsetsJson: z.array(z.coerce.number().int()).optional(),
  defaultRequiredDocsJson: z.array(z.string()).optional(),
})), legalController.createCategories);

router.get("/records", requirePermission("LEGAL_SERVICES", "canView", { allowClientPortal: true }), legalController.listRecords);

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
})), legalController.createRecords);

router.post("/records/:id/renew", requireAdminOrSuperAdmin, legalUpload.single("file"), legalController.renewRecords);

router.patch("/records/:id", requirePermission("LEGAL_SERVICES", "canEdit"), validateBody(z.object({
  title: z.string().min(2).optional(),
  authorityName: z.string().optional().nullable(),
  registrationOrFileNo: z.string().optional().nullable(),
  dueOrExpiryDate: z.string().optional(),
  renewalFrequency: z.nativeEnum(RenewalFrequency).optional(),
  status: z.nativeEnum(LegalComplianceStatus).optional(),
  assignedToUserId: z.string().uuid().optional().nullable(),
  remarks: z.string().optional().nullable(),
})), legalController.updateRecords);

router.delete("/records/:id", requireAdminOrSuperAdmin, legalController.deleteRecords);

export default router;
