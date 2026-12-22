import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import * as clientLeadsController from "./clientLeads.controller";

const router = Router();

router.use(requireAuth);

router.get("/access-status", clientLeadsController.listAccessStatus);

router.get("/", clientLeadsController.listAll);

router.post("/", validateBody(z.object({
  leadName: z.string().min(2),
  companyName: z.string().optional().nullable(),
  phone: z.string().min(6),
  email: z.string().email().optional().nullable().or(z.literal("")),
  source: z.string().optional().nullable(),
  stage: z.string().default("NEW"),
  estimatedBudget: z.coerce.number().min(0).optional().nullable(),
  followUpDate: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
})), clientLeadsController.create);

router.patch("/:id", validateBody(z.object({
  leadName: z.string().min(2).optional(),
  companyName: z.string().optional().nullable(),
  phone: z.string().min(6).optional(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  source: z.string().optional().nullable(),
  stage: z.string().optional(),
  estimatedBudget: z.coerce.number().min(0).optional().nullable(),
  followUpDate: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
})), clientLeadsController.updateById);

router.delete("/:id", clientLeadsController.deleteById);

export default router;
