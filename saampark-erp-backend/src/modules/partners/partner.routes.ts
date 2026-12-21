import { Router } from "express";
import { z } from "zod";
import { CommissionBasis, EarningStatus, LedgerEntryType, PayoutType, ReferralCommissionStatus, ReferralScope } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { recordAutoExpense } from "../../shared/autoExpense";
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
  status: z.enum(["ELIGIBLE", "APPROVED", "PAID", "CANCELLED"]),
  payoutMode: z.string().optional(),
  payoutReference: z.string().optional(),
  financialAccountId: z.string().uuid().optional().nullable(),
  remarks: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const statusMap: Record<string, EarningStatus> = {
    ELIGIBLE: EarningStatus.ELIGIBLE,
    APPROVED: EarningStatus.APPROVED,
    PAID: EarningStatus.PAID,
    CANCELLED: EarningStatus.CANCELLED,
  };
  const refStatusMap: Record<string, ReferralCommissionStatus> = {
    ELIGIBLE: ReferralCommissionStatus.ELIGIBLE,
    APPROVED: ReferralCommissionStatus.APPROVED,
    PAID: ReferralCommissionStatus.PAID,
    CANCELLED: ReferralCommissionStatus.CANCELLED,
  };

  const updated = await req.tenantDb.$transaction(async (tx) => {
    const existing = await tx.userEarningLedger.findUnique({
      where: { id: req.params.id },
      include: { user: { select: { fullName: true } }, project: { select: { id: true, branchId: true, subBranchId: true, projectCode: true } }, invoice: { select: { branchId: true, subBranchId: true, invoiceNo: true } } },
    });
    if (!existing) throw new Error("Earning ledger row not found");

    const row = await tx.userEarningLedger.update({
      where: { id: existing.id },
      data: {
        status: statusMap[req.body.status],
        approvedById: req.user!.sub,
        ...(req.body.status === "ELIGIBLE" ? { adminVerifiedAt: new Date() } : {}),
        ...(req.body.status === "PAID"
          ? { paidAt: new Date(), payoutMode: req.body.payoutMode || "UPI", payoutReference: req.body.payoutReference || null }
          : {}),
        ...(req.body.remarks ? { remarks: req.body.remarks } : {}),
      },
    });

    if (row.invoiceId && row.sourceType === "REFERRAL") {
      await tx.invoice.update({
        where: { id: row.invoiceId },
        data: { referralCommissionStatus: refStatusMap[req.body.status] },
      });
    }

    // Optional financial account ledger debit on PAID disbursement
    if (req.body.status === "PAID" && existing.status !== EarningStatus.PAID && req.body.financialAccountId) {
      const acc = await tx.financialAccount.findUnique({ where: { id: req.body.financialAccountId } });
      if (acc) {
        const amt = Number(row.earnedAmount);
        const balanceAfter = round2(Number(acc.currentBalance) - amt);
        await tx.financialAccount.update({ where: { id: acc.id }, data: { currentBalance: balanceAfter } });
        await tx.accountTransaction.create({
          data: {
            accountId: acc.id,
            entryType: LedgerEntryType.DEBIT,
            amount: amt,
            balanceAfter,
            referenceType: "UserEarningLedger",
            referenceId: row.id,
            paymentMode: req.body.payoutMode || "UPI",
            transactionRef: req.body.payoutReference || null,
            remarks: `Commission payout to ${existing.user.fullName} (${row.sourceType})`,
          },
        });
      }
    }

    if (req.body.status === "PAID" && existing.status !== EarningStatus.PAID) {
      await recordAutoExpense(tx, {
        branchId: existing.project?.branchId ?? existing.invoice?.branchId ?? null,
        subBranchId: existing.project?.subBranchId ?? existing.invoice?.subBranchId ?? null,
        projectId: existing.project?.id ?? null,
        categoryName: "Developer & Commission Payouts",
        title: `Payout to ${existing.user.fullName} (${existing.roleLabel})`,
        amount: Number(row.earnedAmount),
        paymentMode: req.body.payoutMode || "UPI",
        vendorName: existing.user.fullName,
        notes: `Auto-recorded from ${row.sourceType} commission${existing.project ? ` (${existing.project.projectCode})` : ""}${existing.invoice ? ` (${existing.invoice.invoiceNo})` : ""}${req.body.payoutReference ? ` • Ref: ${req.body.payoutReference}` : ""}`,
        approvedById: req.user!.sub,
      });
    }
    return row;
  });

  return sendSuccess(res, updated, `Earning marked ${req.body.status}`);
}));

export default router;
