import { Router } from "express";
import { z } from "zod";
import { BillingCycleUnit, DeliverableFrequency, DiscountType, ServiceDeliveryTarget, ServiceType } from "@prisma/client";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import * as servicesController from "./services.controller";

const router = Router();

router.use(requireAuth);

// Service Categories
router.get("/categories", servicesController.listCategories);

router.post("/categories", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2),
  icon: z.string().optional(),
  sortOrder: z.coerce.number().int().default(0),
})), servicesController.createCategories);

// Dynamic Deliverable Task Master (Unlimited DM/service task types)
router.get("/deliverable-tasks", servicesController.listDeliverableTasks);

router.post("/deliverable-tasks", requireAdminOrSuperAdmin, validateBody(z.object({
  categoryId: z.string().uuid().optional().nullable(),
  code: z.string().min(2).transform((v) => v.toUpperCase().trim()),
  name: z.string().min(2),
  description: z.string().optional(),
  defaultUnitLabel: z.string().default("Nos"),
  requiresProofUrl: z.boolean().default(true),
  defaultEstimatedMinutes: z.coerce.number().int().positive().optional(),
})), servicesController.createDeliverableTasks);

router.patch("/deliverable-tasks/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2).optional(),
  description: z.string().optional().nullable(),
  defaultUnitLabel: z.string().optional(),
  requiresProofUrl: z.boolean().optional(),
  defaultEstimatedMinutes: z.coerce.number().int().positive().optional().nullable(),
  isActive: z.boolean().optional(),
})), servicesController.updateDeliverableTasks);

// Services & Plans
router.get("/", servicesController.listAll);

router.post("/", requireAdminOrSuperAdmin, validateBody(z.object({
  categoryId: z.string().uuid(),
  name: z.string().min(2),
  code: z.string().min(2).transform((v) => v.toUpperCase()),
  serviceType: z.nativeEnum(ServiceType),
  deliveryTarget: z.nativeEnum(ServiceDeliveryTarget).optional(),
  slug: z.string().optional().nullable(),
  shortDescription: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  thumbnailUrl: z.string().optional().nullable(),
  deliveryDays: z.coerce.number().int().positive().optional().nullable(),
  isPublishedOnWeb: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  hsnSacCode: z.string().optional(),
  gstRate: z.coerce.number().min(0).max(28).default(18),
})), servicesController.create);

router.post("/:serviceId/plans", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2),
  billingCycle: z.nativeEnum(BillingCycleUnit).default(BillingCycleUnit.MONTHLY),
  defaultDurationCount: z.coerce.number().int().positive().default(12),
  basePrice: z.coerce.number().min(0),
  setupFee: z.coerce.number().min(0).default(0),
  featuresJson: z.array(z.string()).optional(),
  deliverableTemplates: z.array(z.object({
    taskMasterId: z.string().uuid(),
    customTitle: z.string().optional(),
    targetCount: z.coerce.number().int().positive(),
    unitLabel: z.string().default("Nos"),
    frequency: z.nativeEnum(DeliverableFrequency).default(DeliverableFrequency.PER_CYCLE),
    instructions: z.string().optional(),
  })).optional(),
})), servicesController.createPlans);

router.post("/discounts", requireAdminOrSuperAdmin, validateBody(z.object({
  planId: z.string().uuid().optional().nullable(),
  minCycles: z.coerce.number().int().positive(),
  maxCycles: z.coerce.number().int().positive().optional().nullable(),
  discountType: z.nativeEnum(DiscountType).default(DiscountType.PERCENTAGE),
  discountValue: z.coerce.number().positive(),
  label: z.string().optional(),
})), servicesController.createDiscounts);

export default router;
