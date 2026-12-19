import { Router } from "express";
import { z } from "zod";
import { CommissionBasis, EarningStatus, PayoutType, ReferralScope } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { nextDocumentNumber } from "../../shared/finance";
import { getFinancialYear } from "../../shared/date";
import { requireAuth, requireAdminOrSuperAdmin, requireSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";

const router = Router();
router.use(requireAuth);

router.get("/", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.partnerProfile.findMany({
    include: { user: { select: { id: true, fullName: true, email: true, phone: true } } },
    orderBy: { createdAt: "desc" },
  }));
}));

router.post("/", requireAdminOrSuperAdmin, validateBody(z.object({
  userId: z.string().uuid(),
  branchId: z.string().uuid().optional().nullable(),
  companyOrAgencyName: z.string().optional(),
  defaultBasis: z.nativeEnum(CommissionBasis).default(CommissionBasis.GRAND_TOTAL),
  defaultPayoutType: z.nativeEnum(PayoutType).default(PayoutType.PERCENTAGE),
  defaultRateValue: z.coerce.number().min(0).default(0),
  defaultScope: z.nativeEnum(ReferralScope).default(ReferralScope.FIRST_INVOICE_ONLY),
  panNumber: z.string().optional(),
  gstin: z.string().optional(),
  bankName: z.string().optional(),
  accountHolderName: z.string().optional(),
  bankAccountNo: z.string().optional(),
  bankIfsc: z.string().optional(),
  upiId: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const partnerCode = await nextDocumentNumber(req.tenantDb, { docType: "PARTNER", prefix: "PRT", financialYear: getFinancialYear(), branchId: req.body.branchId });
  const partner = await req.tenantDb.partnerProfile.upsert({
    where: { userId: req.body.userId },
    update: req.body,
    create: { ...req.body, partnerCode },
  });
  return sendSuccess(res, partner, "Partner / Referrer profile saved", 201);
}));

// Partner/User Referral Dashboard (works for dedicated Partners AND any user who refers deals!)
router.get("/my-referrals", asyncHandler(async (req, res) => {
  const userId = req.user!.sub;
  const [referredLeads, referredClients, referredInvoices, referralEarnings] = await Promise.all([
    req.tenantDb.lead.findMany({ where: { referredByUserId: userId, deletedAt: null }, select: { id: true, leadCode: true, businessName: true, status: true } }),
    req.tenantDb.client.findMany({ where: { referredByUserId: userId, deletedAt: null }, select: { id: true, clientCode: true, companyName: true } }),
    req.tenantDb.invoice.findMany({ where: { referredByUserId: userId, deletedAt: null }, select: { id: true, invoiceNo: true, grandTotal: true, balanceDue: true, status: true, referralCommissionAmount: true, referralCommissionStatus: true } }),
    req.tenantDb.userEarningLedger.findMany({ where: { userId, sourceType: "REFERRAL" }, orderBy: { createdAt: "desc" } }),
  ]);
  return sendSuccess(res, { referredLeads, referredClients, referredInvoices, referralEarnings });
}));

// Super Admin approves / marks PAID any UserEarningLedger payout (Project, Recurring DM, or Referral)
router.get("/earnings", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.userEarningLedger.findMany({
    include: {
      user: { select: { id: true, fullName: true, email: true } },
      project: { select: { projectCode: true, title: true } },
      invoice: { select: { invoiceNo: true, status: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  }));
}));

router.post("/earnings/:id/payout", requireSuperAdmin, validateBody(z.object({
  status: z.enum(["APPROVED", "PAID"]),
  payoutMode: z.string().optional(),
  payoutReference: z.string().optional(),
  remarks: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const updated = await req.tenantDb.userEarningLedger.update({
    where: { id: req.params.id },
    data: {
      status: req.body.status === "PAID" ? EarningStatus.PAID : EarningStatus.APPROVED,
      approvedById: req.user!.sub,
      ...(req.body.status === "PAID" ? { paidAt: new Date(), payoutMode: req.body.payoutMode, payoutReference: req.body.payoutReference } : {}),
      remarks: req.body.remarks,
    },
  });
  if (updated.invoiceId && updated.sourceType === "REFERRAL") {
    await req.tenantDb.invoice.update({
      where: { id: updated.invoiceId },
      data: { referralCommissionStatus: req.body.status === "PAID" ? "PAID" : "APPROVED" },
    });
  }
  return sendSuccess(res, updated, `Earning marked ${req.body.status}`);
}));

export default router;
