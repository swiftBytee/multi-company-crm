import { Request, Response, NextFunction, Router } from "express";
import { z } from "zod";
import { BillingTaxType } from "@prisma/client";
import { createUploader } from "../../shared/middleware/upload";
import { validateBody } from "../../shared/middleware/validate";
import * as publicController from "./public.controller";
import { cartItemSchema } from "./public.service";

const router = Router();

const proofUploader = createUploader("order-proofs");

// Open CORS for unauthenticated marketing & storefront frontends (e.g. https://saampark.com)

router.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Tenant-Domain, X-Razorpay-Signature");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  if (req.method === "OPTIONS") return res.status(204).end();
  return next();
});

// 1. Overview
router.get("/overview", publicController.listOverview);

// 2. Categories
router.get("/categories", publicController.listCategories);

// 3. Services Catalog
router.get("/services", publicController.listServices);

// 4. Service Detail
router.get("/services/:slugOrId", publicController.getServicesById);

// 5. Service Deliverables
router.get("/services/:slugOrId/deliverables", publicController.getServicesDeliverables);

// 6. Service Payment Methods
router.get("/services/:slugOrId/payment-methods", publicController.getServicesPaymentMethods);

// 7. Branches
router.get("/branches", publicController.listBranches);

// 8 & 9. Team Directory (Zero PII)
router.get("/team", publicController.listTeam);

router.get("/team/:idOrCode", publicController.getTeamById);

// 10. Announcements
router.get("/announcements", publicController.listAnnouncements);

// 11. Portfolio
router.get("/portfolio", publicController.listPortfolio);

// 12. Verification
router.get("/certificates/verify/:certificateNumber", publicController.getCertificatesVerify);

router.get("/verify/:documentNumberOrToken", publicController.getVerifyById);

// 13. Public Enquiries -> Auto-Create CRM Lead
router.post("/enquiries", validateBody(z.object({
  businessName: z.string().min(2),
  primaryContact: z.string().min(1),
  phone: z.string().min(6),
  secondaryPhone: z.string().optional().nullable(),
  whatsappPhone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  interestedCategorySlugOrId: z.string().optional().nullable(),
  estimatedBudget: z.coerce.number().min(0).optional().nullable(),
  message: z.string().optional().nullable(),
  source: z.string().optional(),
})), publicController.createEnquiries);

router.post("/checkout/quote-preview", validateBody(z.object({
  items: z.array(cartItemSchema).min(1).max(20),
  billingType: z.nativeEnum(BillingTaxType).default(BillingTaxType.GST),
  paymentOption: z.enum(["FULL", "SPLIT_50_50"]).default("FULL"),
  state: z.string().optional().nullable(),
  stateCode: z.string().optional().nullable(),
})), publicController.previewCheckoutQuote);

// 15. Create Purchase Order
router.post("/checkout/orders", validateBody(z.object({
  items: z.array(cartItemSchema).min(1).max(20),
  billingType: z.nativeEnum(BillingTaxType).default(BillingTaxType.GST),
  paymentOption: z.enum(["FULL", "SPLIT_50_50"]).default("FULL"),
  customer: z.object({
    fullName: z.string().min(2),
    companyName: z.string().optional().nullable(),
    email: z.string().email(),
    phone: z.string().min(6),
    whatsappPhone: z.string().optional().nullable(),
    gstin: z.string().optional().nullable(),
    billingAddress: z.string().optional().nullable(),
    city: z.string().optional().nullable(),
    state: z.string().optional().nullable(),
    stateCode: z.string().optional().nullable(),
    pincode: z.string().optional().nullable(),
  }),
  notes: z.string().optional().nullable(),
})), publicController.createCheckoutOrders);

// 16a. Submit Manual UPI / Bank Transfer Payment Proof (Sets status = PAYMENT_SUBMITTED for SuperAdmin/Admin Verification!)
router.post("/checkout/submit-payment-proof", proofUploader.single("proofFile"), publicController.createCheckoutSubmitPaymentProof);

// 16b. Verify Razorpay Payment Signature (Marks PAID_PENDING_FULFILLMENT for Admin confirm, or auto-fulfills if PUBLIC_ORDER_AUTO_FULFILL=true!)
router.post("/checkout/verify", validateBody(z.object({
  orderNo: z.string().min(3),
  accessToken: z.string().min(8),
  gatewayOrderId: z.string().optional().nullable(),
  gatewayPaymentId: z.string().optional().nullable(),
  gatewaySignature: z.string().optional().nullable(),
  paymentMode: z.string().default("UPI"),
})), publicController.verifyCheckout);

// 17. Order Status Lookup
router.get("/checkout/orders/:orderNo", publicController.getCheckoutOrders);

export default router;
