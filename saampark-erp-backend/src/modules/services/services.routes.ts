import { Router } from "express";
import { z } from "zod";
import { BillingCycleUnit, DeliverableFrequency, DiscountType, ServiceType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { slugify } from "../../shared/crypto";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";

const router = Router();
router.use(requireAuth);

// Service Categories
router.get("/categories", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.serviceCategory.findMany({
    include: { _count: { select: { services: true } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  }));
}));

router.post("/categories", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2),
  icon: z.string().optional(),
  sortOrder: z.coerce.number().int().default(0),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.serviceCategory.create({
    data: { name: req.body.name, slug: slugify(req.body.name), icon: req.body.icon, sortOrder: req.body.sortOrder },
  }), "Service category created", 201);
}));

// Dynamic Deliverable Task Master (Unlimited DM/service task types)
router.get("/deliverable-tasks", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.deliverableTaskMaster.findMany({
    where: req.query.categoryId ? { categoryId: String(req.query.categoryId) } : {},
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  }));
}));

router.post("/deliverable-tasks", requireAdminOrSuperAdmin, validateBody(z.object({
  categoryId: z.string().uuid().optional().nullable(),
  code: z.string().min(2).transform((v) => v.toUpperCase().trim()),
  name: z.string().min(2),
  description: z.string().optional(),
  defaultUnitLabel: z.string().default("Nos"),
  requiresProofUrl: z.boolean().default(true),
  defaultEstimatedMinutes: z.coerce.number().int().positive().optional(),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.deliverableTaskMaster.create({ data: req.body }), "Task master created", 201);
}));

router.patch("/deliverable-tasks/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2).optional(),
  description: z.string().optional().nullable(),
  defaultUnitLabel: z.string().optional(),
  requiresProofUrl: z.boolean().optional(),
  defaultEstimatedMinutes: z.coerce.number().int().positive().optional().nullable(),
  isActive: z.boolean().optional(),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.deliverableTaskMaster.update({ where: { id: req.params.id }, data: req.body }), "Task master updated");
}));

// Services & Plans
router.get("/", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.serviceMaster.findMany({
    where: req.query.categoryId ? { categoryId: String(req.query.categoryId) } : {},
    include: {
      category: { select: { id: true, name: true, slug: true } },
      plans: { include: { deliverableTemplates: { include: { taskMaster: true } }, discountRules: true } },
    },
    orderBy: { name: "asc" },
  }));
}));

router.post("/", requireAdminOrSuperAdmin, validateBody(z.object({
  categoryId: z.string().uuid(),
  name: z.string().min(2),
  code: z.string().min(2).transform((v) => v.toUpperCase()),
  serviceType: z.nativeEnum(ServiceType),
  description: z.string().optional(),
  hsnSacCode: z.string().optional(),
  gstRate: z.coerce.number().min(0).max(28).default(18),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.serviceMaster.create({ data: req.body }), "Service created", 201);
}));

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
})), asyncHandler(async (req, res) => {
  const { deliverableTemplates, ...planData } = req.body;
  const plan = await req.tenantDb.servicePlan.create({
    data: {
      serviceId: req.params.serviceId,
      ...planData,
      deliverableTemplates: deliverableTemplates?.length ? { create: deliverableTemplates } : undefined,
    },
    include: { deliverableTemplates: { include: { taskMaster: true } } },
  });
  return sendSuccess(res, plan, "Service plan created", 201);
}));

router.post("/discounts", requireAdminOrSuperAdmin, validateBody(z.object({
  planId: z.string().uuid().optional().nullable(),
  minCycles: z.coerce.number().int().positive(),
  maxCycles: z.coerce.number().int().positive().optional().nullable(),
  discountType: z.nativeEnum(DiscountType).default(DiscountType.PERCENTAGE),
  discountValue: z.coerce.number().positive(),
  label: z.string().optional(),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.subscriptionDiscountMaster.create({ data: req.body }), "Discount slab created", 201);
}));

export default router;
