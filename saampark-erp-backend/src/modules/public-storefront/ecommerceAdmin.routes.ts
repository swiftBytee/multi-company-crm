import { Router } from "express";
import { z } from "zod";
import { BillingTaxType, ServiceDeliveryTarget } from "@prisma/client";
import { requireAuth } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { createUploader } from "../../shared/middleware/upload";
import { validateBody } from "../../shared/middleware/validate";
import * as ecommerceAdminController from "./ecommerceAdmin.controller";

const router = Router();

const serviceImgUploader = createUploader("services");

router.use(requireAuth);

// --- 1. E-Commerce Hub Live Summary KPIs ---
router.get("/summary", requirePermission("ECOMMERCE", "canView"), ecommerceAdminController.listSummary);

// --- 2. List All E-Commerce Orders ---
router.get("/orders", requirePermission("ECOMMERCE", "canView"), ecommerceAdminController.listOrders);

// --- 3. Single Order Detail ---
router.get("/orders/:id", requirePermission("ECOMMERCE", "canView"), ecommerceAdminController.getOrdersById);

// --- 4. Simulate / Log Storefront Order (Test Complete Circle Directly From ERP) ---
router.post("/orders/manual", requirePermission("ECOMMERCE", "canCreate"), validateBody(z.object({
  branchId: z.string().uuid().optional().nullable(),
  items: z.array(z.object({
    serviceId: z.string().min(1),
    planId: z.string().uuid().optional().nullable(),
    quantity: z.coerce.number().int().min(1).max(36).default(1),
  })).min(1),
  billingType: z.nativeEnum(BillingTaxType).default(BillingTaxType.GST),
  paymentOption: z.enum(["FULL", "SPLIT_50_50"]).default("FULL"),
  customerName: z.string().min(2),
  companyName: z.string().optional().nullable(),
  email: z.string().email(),
  phone: z.string().min(6),
  gstin: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  paymentMode: z.string().default("UPI"),
  paymentReference: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
})), ecommerceAdminController.createOrdersManual);

// --- 5. VERIFY PAYMENT & CONFIRM COMPLETE-CIRCLE FULFILLMENT (SuperAdmin or Authorized ECOMMERCE Staff!) ---
router.post("/orders/:id/confirm", requirePermission("ECOMMERCE", "canEdit"), validateBody(z.object({
  branchId: z.string().uuid().optional().nullable(),
  subBranchId: z.string().uuid().optional().nullable(),
  financialAccountId: z.string().uuid().optional().nullable(),
  assignedToUserId: z.string().uuid().optional().nullable(),
  assignedTeamId: z.string().uuid().optional().nullable(),
  paymentMode: z.string().default("UPI"),
  paymentReference: z.string().min(2, "Payment UTR / Gateway Ref is required"),
  amountReceived: z.coerce.number().positive(),
  deliveryTargetOverrides: z.record(z.string(), z.nativeEnum(ServiceDeliveryTarget)).optional(),
  adminNotes: z.string().optional().nullable(),
  sendClientEmail: z.boolean().default(true),
})), ecommerceAdminController.confirmOrders);

// --- 6. Reject Payment Proof ---
router.post("/orders/:id/reject", requirePermission("ECOMMERCE", "canEdit"), validateBody(z.object({
  reason: z.string().min(3),
})), ecommerceAdminController.rejectOrders);

// --- 7. Cancel Unfulfilled Order ---
router.post("/orders/:id/cancel", requirePermission("ECOMMERCE", "canDelete"), ecommerceAdminController.cancelOrders);

// --- 8. Storefront Catalog Management (List + Update + Cover Upload) ---
router.get("/catalog", requirePermission("ECOMMERCE", "canView"), ecommerceAdminController.listCatalog);

router.patch("/catalog/:serviceId", requirePermission("ECOMMERCE", "canEdit"), validateBody(z.object({
  slug: z.string().optional().nullable(),
  deliveryTarget: z.nativeEnum(ServiceDeliveryTarget).optional(),
  shortDescription: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  deliveryDays: z.coerce.number().int().positive().optional().nullable(),
  hsnSacCode: z.string().optional().nullable(),
  gstRate: z.coerce.number().min(0).max(28).optional(),
  isPublishedOnWeb: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
})), ecommerceAdminController.updateCatalog);

router.post("/catalog/:serviceId/thumbnail", requirePermission("ECOMMERCE", "canEdit"), serviceImgUploader.single("file"), ecommerceAdminController.createCatalogThumbnail);

// --- 9. Public Website Enquiries Feed ---
router.get("/enquiries", requirePermission("ECOMMERCE", "canView"), ecommerceAdminController.listEnquiries);

export default router;
