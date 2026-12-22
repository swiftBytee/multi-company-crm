import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { slugify } from "../../shared/crypto";

// Service Categories
export const listCategories = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.serviceCategory.findMany({
    include: { _count: { select: { services: true } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  }));
});

export const createCategories = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.serviceCategory.create({
    data: { name: req.body.name, slug: slugify(req.body.name), icon: req.body.icon, sortOrder: req.body.sortOrder },
  }), "Service category created", 201);
});

// Dynamic Deliverable Task Master (Unlimited DM/service task types)
export const listDeliverableTasks = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.deliverableTaskMaster.findMany({
    where: req.query.categoryId ? { categoryId: String(req.query.categoryId) } : {},
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  }));
});

export const createDeliverableTasks = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.deliverableTaskMaster.create({ data: req.body }), "Task master created", 201);
});

export const updateDeliverableTasks = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.deliverableTaskMaster.update({ where: { id: req.params.id }, data: req.body }), "Task master updated");
});

// Services & Plans
export const listAll = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.serviceMaster.findMany({
    where: req.query.categoryId ? { categoryId: String(req.query.categoryId) } : {},
    include: {
      category: { select: { id: true, name: true, slug: true } },
      plans: { include: { deliverableTemplates: { include: { taskMaster: true } }, discountRules: true } },
    },
    orderBy: { name: "asc" },
  }));
});

export const create = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.serviceMaster.create({ data: req.body }), "Service created", 201);
});

export const createPlans = asyncHandler(async (req, res) => {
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
});

export const createDiscounts = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.subscriptionDiscountMaster.create({ data: req.body }), "Discount slab created", 201);
});
