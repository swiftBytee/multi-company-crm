import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import * as approvalController from "./approval.controller";

const router = Router();

router.use(requireAuth);

router.get("/rules", approvalController.listRules);

router.patch("/rules/:id", requireSuperAdmin, validateBody(z.object({
  label: z.string().min(2).optional(),
  requiresSuperAdmin: z.boolean().optional(),
  thresholdAmount: z.coerce.number().min(0).optional().nullable(),
  isActive: z.boolean().optional(),
})), approvalController.updateRules);

router.get("/requests", approvalController.listRequests);

router.get("/requests/:id", approvalController.getRequestById);

router.post("/requests/:id/decision", requireSuperAdmin, validateBody(z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  reviewerRemarks: z.string().optional(),
})), approvalController.decisionRequests);

export default router;
