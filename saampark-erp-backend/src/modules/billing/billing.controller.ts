import { z } from "zod";
import { BillingCycleUnit, BillingTaxType, CommissionBasis, DiscountType, EarningSourceType, EmailPurpose, EngagementStatus, EarningStatus, ExpenseApprovalStatus, InstallmentScheduleMode, InstallmentStatus, InvoiceSourceType, InvoiceStatus, LedgerEntryType, PayoutType, Prisma, ProjectAddonStatus, QuotationStatus, ReferralCommissionStatus, ReferralScope, RenewalFrequency, ServiceType, VerifiableDocType } from "@prisma/client";
import { generatePortalPassword, hashPassword } from "../../shared/crypto";
import { syncWhatsappContactWithTags } from "../../core/whatsapp/whatsappPanelSync.service";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { buildDateRangeFilter, mergeDateRanges, parsePagination, pickOrderBy, sendPaginated } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { applyHeaderDiscount, computeLineTax, nextDocumentNumber, round2 } from "../../shared/finance";
import { addCycles, getFinancialYear, parseFinancialYearRange } from "../../shared/date";
import { dispatchMultiChannelMessage } from "../../shared/comms";
import { buildVerifyUrl, generateQrDataUrl, registerPublicQrDocument } from "../../shared/qr";
import { dispatchTenantEmail } from "../../shared/mailer";
import { toPublicUploadUrl } from "../../shared/middleware/upload";
import { softDeleteEntity } from "../../core/audit-files/recycleBin.service";
import { syncEngagementReminders, syncInvoiceReminders } from "../../core/reminders/reminder.service";
import { assertBranchAccess, buildBranchOnlyWhere, buildBranchScopeWhere } from "../../shared/middleware/branchScope";
import { syncProjectCommissionEligibility } from "../projects/project.service";
import { InvoicePaymentSplit, allocatePaidToSplits, PROJECT_CATEGORY_SLUGS, SUBSCRIPTION_DM_CATEGORY_SLUGS, LEGAL_CATEGORY_SLUGS, PROJECT_KEYWORD_RE, DM_KEYWORD_RE, LEGAL_KEYWORD_RE, receiptSplitRowSchema } from "./billing.service";

// --- Multi-Source Billable Entities for a Client (Projects, DM/Subscriptions, Quotations, Legal, Tasks) ---
export const getBillableSources = asyncHandler(async (req, res) => {
  const clientId = req.params.clientId;
  if (req.user!.linkedClientId && req.user!.linkedClientId !== clientId) {
    throw new AppError(403, "Access denied");
  }

  const [projects, engagements, quotations, legalRecords, services, deliverableTasks] = await Promise.all([
    req.tenantDb.project.findMany({
      where: { clientId, deletedAt: null },
      include: {
        milestones: { orderBy: { sortOrder: "asc" } },
        engagement: { select: { id: true, totalContractValue: true, unitCyclePrice: true, billingType: true, gstRate: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    req.tenantDb.serviceEngagement.findMany({
      where: { clientId, deletedAt: null },
      include: {
        service: { select: { id: true, name: true, hsnSacCode: true, gstRate: true } },
        plan: { select: { id: true, name: true } },
        installments: { orderBy: { installmentNo: "asc" } },
        serviceCycles: {
          include: { deliverables: true },
          orderBy: { cycleNumber: "asc" },
          take: 12,
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    req.tenantDb.quotation.findMany({
      where: { clientId, deletedAt: null, status: { not: "REJECTED" } },
      include: {
        items: { include: { service: { select: { id: true, name: true, hsnSacCode: true } } } },
      },
      orderBy: { createdAt: "desc" },
    }),
    req.tenantDb.legalComplianceRecord.findMany({
      where: { clientId, deletedAt: null },
      include: {
        category: { select: { id: true, name: true, code: true } },
        service: { select: { id: true, name: true, hsnSacCode: true, gstRate: true } },
        renewalHistory: { orderBy: { renewedOrFiledDate: "desc" }, take: 3 },
      },
      orderBy: { dueOrExpiryDate: "asc" },
    }),
    req.tenantDb.serviceMaster.findMany({
      where: { isActive: true },
      include: { category: { select: { id: true, name: true, slug: true } }, plans: true },
      orderBy: { name: "asc" },
    }),
    req.tenantDb.deliverableTaskMaster.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  return sendSuccess(res, {
    projects,
    engagements,
    quotations,
    legalRecords,
    services,
    deliverableTasks,
  });
});

// --- Invoices (GST vs Non-GST + Multi-Source + Billing-Side Referral Controls) ---
export const listInvoices = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "createdAt" });
  const branchWhere = req.user!.linkedClientId ? {} : await buildBranchScopeWhere(req);
  const fyRange = parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null);
  const dateRange = mergeDateRanges(fyRange, buildDateRangeFilter(p));
  const nowUtc = new Date();
  const todayStart = new Date(Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), nowUtc.getUTCDate()));

  const filterTab = String(req.query.filterTab || "").toUpperCase();
  const paymentPlan = String(req.query.paymentPlan || "").toUpperCase();
  const sourceType = req.query.sourceType ? String(req.query.sourceType) as InvoiceSourceType : undefined;

  const baseScopeWhere = {
    deletedAt: null,
    ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId } : {}),
    ...branchWhere,
    ...(fyRange ? { invoiceDate: fyRange } : {}),
  };

  const andClauses: Array<Record<string, unknown>> = [];
  if (filterTab === "EMI" || paymentPlan === "EMI") {
    andClauses.push({
      OR: [
        { paymentScheduleJson: { not: Prisma.JsonNull } },
        { installments: { some: {} } },
      ],
    });
  } else if (paymentPlan === "FULL") {
    andClauses.push({
      paymentScheduleJson: { equals: Prisma.JsonNull },
      installments: { none: {} },
    });
  }
  if (filterTab === "OVERDUE" || req.query.overdueOnly === "true") {
    andClauses.push({
      status: { not: InvoiceStatus.CANCELLED },
      balanceDue: { gt: 0 },
      OR: [{ status: InvoiceStatus.OVERDUE }, { dueDate: { lt: todayStart } }],
    });
  }
  if (p.search) {
    andClauses.push({
      OR: [
        { invoiceNo: { contains: p.search } },
        { notes: { contains: p.search } },
        { client: { companyName: { contains: p.search } } },
        { client: { clientCode: { contains: p.search } } },
        { client: { phone: { contains: p.search } } },
        { project: { projectCode: { contains: p.search } } },
        { project: { title: { contains: p.search } } },
        { engagement: { engagementCode: { contains: p.search } } },
      ],
    });
  }

  const where = {
    deletedAt: null,
    ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId } : {}),
    ...branchWhere,
    ...(req.query.billingType
      ? { billingType: String(req.query.billingType) as BillingTaxType }
      : filterTab === "GST"
        ? { billingType: BillingTaxType.GST }
        : filterTab === "NON_GST"
          ? { billingType: BillingTaxType.NON_GST }
          : {}),
    ...(req.query.clientId ? { clientId: String(req.query.clientId) } : {}),
    ...(req.query.isReferred === "true" || filterTab === "REFERRED" ? { isReferred: true } : {}),
    ...(req.query.status ? { status: String(req.query.status) as InvoiceStatus } : {}),
    ...(sourceType ? { sourceType } : {}),
    ...(req.query.primaryCategoryId ? { primaryCategoryId: String(req.query.primaryCategoryId) } : {}),
    ...(dateRange ? { invoiceDate: dateRange } : {}),
    ...(andClauses.length ? { AND: andClauses } : {}),
  };

  const orderBy = pickOrderBy(p, ["createdAt", "invoiceDate", "dueDate", "invoiceNo", "grandTotal", "balanceDue", "status"], { createdAt: "desc" });

  const [rows, total, kpiAgg, allCount, gstCount, nonGstCount, referredCount, emiCount, overdueAgg] = await Promise.all([
    req.tenantDb.invoice.findMany({
      where,
      include: {
        branch: { select: { id: true, branchCode: true, name: true } },
        subBranch: { select: { id: true, subBranchCode: true, name: true } },
        client: { select: { id: true, clientCode: true, companyName: true, primaryContact: true, designation: true, proprietorName: true, dateOfBirth: true, phone: true, email: true, gstin: true } },
        primaryCategory: { select: { id: true, name: true, slug: true } },
        billingProfile: { select: { id: true, profileName: true, gstLayoutStyle: true, nonGstLayoutStyle: true } },
        referredByUser: { select: { id: true, fullName: true, email: true } },
        project: { select: { id: true, projectCode: true, title: true } },
        engagement: {
          select: {
            id: true,
            engagementCode: true,
            scheduleMode: true,
            totalServiceCycles: true,
            advanceCyclesPaid: true,
            service: { select: { name: true } },
            plan: { select: { name: true } },
          },
        },
        quotation: { select: { id: true, quotationNo: true } },
        legalRecord: { select: { id: true, recordCode: true, title: true } },
        installments: { orderBy: { installmentNo: "asc" } },
        items: true,
        receipts: { orderBy: { paidAt: "desc" } },
      },
      orderBy,
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.invoice.count({ where }),
    req.tenantDb.invoice.aggregate({
      where: { ...baseScopeWhere, status: { not: InvoiceStatus.CANCELLED } },
      _sum: { grandTotal: true, amountPaid: true, balanceDue: true },
    }),
    req.tenantDb.invoice.count({ where: baseScopeWhere }),
    req.tenantDb.invoice.count({ where: { ...baseScopeWhere, billingType: BillingTaxType.GST } }),
    req.tenantDb.invoice.count({ where: { ...baseScopeWhere, billingType: BillingTaxType.NON_GST } }),
    req.tenantDb.invoice.count({ where: { ...baseScopeWhere, isReferred: true } }),
    req.tenantDb.invoice.count({
      where: {
        ...baseScopeWhere,
        OR: [{ paymentScheduleJson: { not: Prisma.JsonNull } }, { installments: { some: {} } }],
      },
    }),
    req.tenantDb.invoice.aggregate({
      where: {
        ...baseScopeWhere,
        status: { not: InvoiceStatus.CANCELLED },
        balanceDue: { gt: 0 },
        OR: [{ status: InvoiceStatus.OVERDUE }, { dueDate: { lt: todayStart } }],
      },
      _count: { _all: true },
      _sum: { balanceDue: true },
    }),
  ]);

  const totalInvoiced = Math.round(Number(kpiAgg._sum.grandTotal || 0));
  const totalCollected = Math.round(Number(kpiAgg._sum.amountPaid || 0));
  const totalReceivable = Math.round(Number(kpiAgg._sum.balanceDue || 0));
  const overdueDueNowTotal = Math.round(Number(overdueAgg._sum.balanceDue || 0));

  return sendPaginated(res, rows, total, p, {
    summary: {
      allCount,
      gstCount,
      nonGstCount,
      referredCount,
      emiCount,
      overdueCount: overdueAgg._count._all,
      totalInvoiced,
      totalCollected,
      totalReceivable,
      overdueDueNowTotal,
      futureEmiTotal: Math.max(0, totalReceivable - overdueDueNowTotal),
    },
  });
});

export const getInvoicesById = asyncHandler(async (req, res) => {
  const inv = await req.tenantDb.invoice.findUnique({
    where: { id: req.params.id },
    include: {
      client: true,
      branch: true,
      subBranch: true,
      billingProfile: true,
      referredByUser: { select: { id: true, fullName: true, email: true } },
      project: { select: { id: true, projectCode: true, title: true, engagement: { select: { service: { select: { name: true, category: { select: { name: true } } } } } } } },
      engagement: {
        select: {
          id: true,
          engagementCode: true,
          scheduleMode: true,
          totalServiceCycles: true,
          advanceCyclesPaid: true,
          unitCyclePrice: true,
          totalContractValue: true,
          service: { select: { name: true, category: { select: { name: true } } } },
          plan: { select: { name: true } },
          installments: { orderBy: { installmentNo: "asc" } },
        },
      },
      quotation: { select: { id: true, quotationNo: true } },
      legalRecord: { select: { id: true, recordCode: true, title: true, category: { select: { name: true } } } },
      primaryCategory: { select: { id: true, name: true, slug: true } },
      installments: { orderBy: { installmentNo: "asc" } },
      items: {
        include: {
          service: { select: { id: true, name: true, category: { select: { name: true } } } },
          deliverableTask: { select: { id: true, code: true, name: true, defaultUnitLabel: true } },
        },
      },
      receipts: {
        include: {
          collectedBy: { select: { id: true, fullName: true, email: true } },
        },
        orderBy: { paidAt: "desc" },
      },
      referralEarnings: {
        include: {
          user: { select: { id: true, fullName: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!inv || inv.deletedAt) throw new AppError(404, "Invoice not found");
  if (req.user!.linkedClientId && inv.clientId !== req.user!.linkedClientId) throw new AppError(403, "Access denied");
  if (!req.user!.linkedClientId) await assertBranchAccess(req, inv.branchId, inv.subBranchId);

  const receiptIds = inv.receipts.map((r) => r.id);
  const accountTransactions = receiptIds.length
    ? await req.tenantDb.accountTransaction.findMany({
        where: { referenceType: "PaymentReceipt", referenceId: { in: receiptIds } },
        include: { account: { select: { id: true, accountName: true, accountType: true } } },
        orderBy: { transactionDate: "desc" },
      })
    : [];

  const docTypeKey = inv.billingType === BillingTaxType.GST ? "GST_INVOICE" : "NON_GST_INVOICE";
  const verifyUrl = await buildVerifyUrl(req.tenantDb, docTypeKey, inv.invoiceNo, inv.publicVerifyToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  return sendSuccess(res, { ...inv, accountTransactions, verifyUrl, qrDataUrl });
});

export const cancelInvoices = asyncHandler(async (req, res) => {
  const inv = await req.tenantDb.invoice.findUnique({ where: { id: req.params.id } });
  if (!inv || inv.deletedAt) throw new AppError(404, "Invoice not found");
  if (inv.status === InvoiceStatus.CANCELLED) throw new AppError(400, "Invoice already cancelled");

  if (!req.user!.isSuperAdmin) {
    const approval = await req.tenantDb.approvalRequest.create({
      data: {
        actionCode: "INVOICE_CANCEL",
        entityType: "Invoice",
        entityId: inv.id,
        requestedById: req.user!.sub,
        requestSummary: `Cancel ${inv.invoiceNo}: ${req.body.reason}`,
      },
    });
    return sendSuccess(res, { queuedForApproval: true, approval }, "Cancellation queued for Super Admin approval");
  }

  const updated = await req.tenantDb.$transaction(async (tx) => {
    const u = await tx.invoice.update({
      where: { id: inv.id },
      data: { status: InvoiceStatus.CANCELLED, referralCommissionStatus: ReferralCommissionStatus.CANCELLED, notes: `${inv.notes ? inv.notes + " | " : ""}Cancelled: ${req.body.reason}` },
    });
    await tx.userEarningLedger.updateMany({ where: { invoiceId: inv.id }, data: { status: EarningStatus.CANCELLED } });
    await tx.publicQrDocument.updateMany({ where: { verifyToken: inv.publicVerifyToken }, data: { isValid: false, statusLabel: "CANCELLED" } });
    // Release unpaid subscription installments so they can be re-billed cleanly
    await tx.paymentInstallment.updateMany({
      where: { invoiceId: inv.id, status: { not: InstallmentStatus.PAID } },
      data: { invoiceId: null },
    });
    return u;
  });
  await syncInvoiceReminders(req.tenantDb, updated.id);
  return sendSuccess(res, updated, "Invoice cancelled");
});

export const updateInvoices = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.invoice.findUnique({
    where: { id: req.params.id },
    include: { client: true, billingProfile: true, items: true },
  });
  if (!existing || existing.deletedAt) throw new AppError(404, "Invoice not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);
  if (existing.status === InvoiceStatus.CANCELLED) throw new AppError(400, "Cannot edit a cancelled invoice");
  if (Number(existing.amountPaid) > 0) {
    throw new AppError(400, "Invoice is locked for editing once any payment has been recorded", "INVOICE_EDIT_LOCKED");
  }

  const b = req.body;
  const effBranchId = b.branchId ?? existing.branchId;
  const effSubBranchId = b.subBranchId !== undefined ? b.subBranchId : existing.subBranchId;
  await assertBranchAccess(req, effBranchId, effSubBranchId);

  const effBillingType: BillingTaxType = b.billingType ?? existing.billingType;
  const effProfileId = b.billingProfileId ?? existing.billingProfileId;
  const effClientId = b.clientId ?? existing.clientId;
  const [effProfile, effClient] = await Promise.all([
    effProfileId === existing.billingProfileId
      ? Promise.resolve(existing.billingProfile)
      : req.tenantDb.billingDesignProfile.findUnique({ where: { id: effProfileId } }),
    effClientId === existing.clientId
      ? Promise.resolve(existing.client)
      : req.tenantDb.client.findUnique({ where: { id: effClientId } }),
  ]);
  if (!effProfile) throw new AppError(404, "Billing design profile not found");
  if (!effClient) throw new AppError(404, "Client not found");

  const effDiscType: DiscountType = b.discountType ?? existing.discountType;
  const effDiscVal = b.discountValue !== undefined ? Number(b.discountValue) : Number(existing.discountValue);

  const sourceItems = Array.isArray(b.items)
    ? b.items
    : existing.items.map((it) => ({
        itemType: it.itemType,
        serviceId: it.serviceId,
        deliverableTaskId: it.deliverableTaskId,
        description: it.description,
        hsnSacCode: it.hsnSacCode,
        unitLabel: it.unitLabel || "Nos",
        quantity: it.quantity,
        unitRate: Number(it.unitRate),
        discountAmount: Number(it.discountAmount),
        gstRate: Number(it.gstRate),
      }));

  let subtotal = 0, cgstAmount = 0, sgstAmount = 0, igstAmount = 0;
  const computedItems = sourceItems.map((it: {
    itemType?: string; serviceId?: string | null; deliverableTaskId?: string | null;
    description: string; hsnSacCode?: string | null; unitLabel?: string;
    quantity: number; unitRate: number; discountAmount: number; gstRate: number;
  }) => {
    const tax = computeLineTax({
      billingType: effBillingType,
      quantity: it.quantity,
      unitRate: it.unitRate,
      discountAmount: it.discountAmount || 0,
      gstRate: it.gstRate,
      issuerStateCode: effProfile.stateCode,
      placeOfSupplyStateCode: effClient.stateCode ?? effProfile.stateCode,
    });
    subtotal = round2(subtotal + tax.taxableAmount);
    cgstAmount = round2(cgstAmount + tax.cgstAmount);
    sgstAmount = round2(sgstAmount + tax.sgstAmount);
    igstAmount = round2(igstAmount + tax.igstAmount);
    return {
      itemType: it.itemType || "CUSTOM",
      serviceId: it.serviceId ?? null,
      deliverableTaskId: it.deliverableTaskId ?? null,
      description: it.description,
      hsnSacCode: effBillingType === BillingTaxType.NON_GST ? null : (it.hsnSacCode ?? null),
      unitLabel: it.unitLabel || "Nos",
      quantity: it.quantity,
      unitRate: it.unitRate,
      discountAmount: it.discountAmount || 0,
      taxableAmount: tax.taxableAmount,
      gstRate: tax.gstRate,
      cgstAmount: tax.cgstAmount,
      sgstAmount: tax.sgstAmount,
      igstAmount: tax.igstAmount,
      totalAmount: tax.totalAmount,
    };
  });

  const discountAmount = applyHeaderDiscount(subtotal, effDiscType, effDiscVal);
  const rawTotal = Math.max(0, subtotal - discountAmount + cgstAmount + sgstAmount + igstAmount);
  const grandTotal = Math.round(rawTotal);
  if (grandTotal <= 0) {
    throw new AppError(400, "Invoice Grand Total must be greater than ₹0", "ZERO_TOTAL_INVOICE");
  }
  const roundOffAmount = round2(grandTotal - rawTotal);
  const balanceDue = grandTotal;

  // Validate & rebuild paymentScheduleJson if paymentSplits provided
  let nextScheduleJson: Prisma.InputJsonValue | typeof Prisma.JsonNull | undefined = undefined;
  if (Array.isArray(b.paymentSplits)) {
    if (b.paymentSplits.length === 0) {
      nextScheduleJson = Prisma.JsonNull;
    } else {
      const splitSum = round2(b.paymentSplits.reduce((s: number, sp: { amount: number }) => s + Number(sp.amount || 0), 0));
      if (Math.abs(splitSum - grandTotal) > 1) {
        throw new AppError(
          400,
          `Split billing total (₹${splitSum.toFixed(2)}) must match invoice Grand Total (₹${grandTotal.toFixed(2)})`,
          "SPLIT_TOTAL_MISMATCH"
        );
      }
      const rebuilt = b.paymentSplits.map((sp: { label: string; dueDate: string; amount: number; notes?: string | null }, idx: number) => ({
        installmentNo: idx + 1,
        label: sp.label,
        dueDate: sp.dueDate,
        amount: round2(Number(sp.amount)),
        paidAmount: 0,
        status: "UNPAID" as const,
        notes: sp.notes ?? null,
      }));
      nextScheduleJson = rebuilt as unknown as Prisma.InputJsonValue;
    }
  }

  // Recompute referral attribution
  const effIsReferred = b.isReferred !== undefined ? Boolean(b.isReferred) : existing.isReferred;
  const effRefUserId = effIsReferred ? (b.referredByUserId !== undefined ? b.referredByUserId : existing.referredByUserId) : null;
  const effExtRefName = effIsReferred && !effRefUserId ? (b.externalReferrerName !== undefined ? b.externalReferrerName : existing.externalReferrerName) : null;
  const effExtRefPhone = effIsReferred && !effRefUserId ? (b.externalReferrerPhone !== undefined ? b.externalReferrerPhone : existing.externalReferrerPhone) : null;
  const effRefScope: ReferralScope = b.referralScope ?? existing.referralScope;
  const effRefBasis: CommissionBasis = b.referralBasis ?? existing.referralBasis;
  const effRefType: PayoutType | null = effIsReferred ? (b.referralCommissionType !== undefined ? b.referralCommissionType : existing.referralCommissionType) : null;
  const effRefRate: number | null = effIsReferred ? (b.referralCommissionRate !== undefined ? (b.referralCommissionRate ?? null) : (existing.referralCommissionRate !== null ? Number(existing.referralCommissionRate) : null)) : null;

  let refAmount: number | null = null;
  let refStatus: ReferralCommissionStatus = ReferralCommissionStatus.NOT_APPLICABLE;
  if (effIsReferred && effRefType && effRefRate && effRefRate > 0) {
    const basisAmt = effRefBasis === CommissionBasis.PRE_GST_BASE ? Math.max(0, subtotal - discountAmount) : grandTotal;
    refAmount = effRefType === PayoutType.PERCENTAGE ? round2((basisAmt * effRefRate) / 100) : round2(effRefRate);
    refStatus = ReferralCommissionStatus.PENDING_PAYMENT;
  }

  const nextDueDate = b.dueDate ? new Date(b.dueDate) : existing.dueDate;
  const nextStatus = nextDueDate.getTime() < Date.now() - 86400000 ? InvoiceStatus.OVERDUE : InvoiceStatus.UNPAID;

  const updated = await req.tenantDb.$transaction(async (tx) => {
    await tx.invoiceItem.deleteMany({ where: { invoiceId: existing.id } });
    const u = await tx.invoice.update({
      where: { id: existing.id },
      data: {
        sourceType: b.sourceType ?? existing.sourceType,
        billingType: effBillingType,
        branchId: effBranchId,
        subBranchId: effSubBranchId ?? null,
        billingProfileId: effProfileId,
        clientId: effClientId,
        primaryCategoryId: b.primaryCategoryId !== undefined ? b.primaryCategoryId : existing.primaryCategoryId,
        projectId: b.projectId !== undefined ? b.projectId : existing.projectId,
        engagementId: b.engagementId !== undefined ? b.engagementId : existing.engagementId,
        quotationId: b.quotationId !== undefined ? b.quotationId : existing.quotationId,
        legalRecordId: b.legalRecordId !== undefined ? b.legalRecordId : existing.legalRecordId,
        dueDate: nextDueDate,
        ...(b.showDueDate !== undefined ? { showDueDate: Boolean(b.showDueDate) } : {}),
        placeOfSupplyStateCode: effClient.stateCode ?? effProfile.stateCode,
        discountType: effDiscType,
        discountValue: effDiscVal,
        discountAmount,
        subtotal,
        cgstAmount,
        sgstAmount,
        igstAmount,
        roundOffAmount,
        grandTotal,
        balanceDue,
        status: nextStatus,
        isReferred: effIsReferred,
        referredByUserId: effRefUserId,
        externalReferrerName: effExtRefName,
        externalReferrerPhone: effExtRefPhone,
        referralScope: effRefScope,
        referralBasis: effRefBasis,
        referralCommissionType: effRefType,
        referralCommissionRate: effRefRate,
        referralCommissionAmount: refAmount,
        referralCommissionStatus: refStatus,
        referralNotes: b.referralNotes !== undefined ? b.referralNotes : existing.referralNotes,
        ...(nextScheduleJson !== undefined ? { paymentScheduleJson: nextScheduleJson } : {}),
        ...(b.notes !== undefined ? { notes: b.notes } : {}),
        items: { create: computedItems as never },
      },
      include: { items: true },
    });

    // Keep unpaid referral earning ledger row in sync
    await tx.userEarningLedger.deleteMany({
      where: { invoiceId: existing.id, sourceType: EarningSourceType.REFERRAL, status: EarningStatus.AWAITING_CLIENT_PAYMENT },
    });
    if (effIsReferred && effRefUserId && refAmount && refAmount > 0) {
      await tx.userEarningLedger.create({
        data: {
          userId: effRefUserId,
          sourceType: EarningSourceType.REFERRAL,
          invoiceId: u.id,
          roleLabel: "Referral / Partner",
          grandTotalBasisAmount: effRefBasis === CommissionBasis.PRE_GST_BASE ? Math.max(0, subtotal - discountAmount) : grandTotal,
          rateApplied: effRefRate ?? 0,
          earnedAmount: refAmount,
          status: EarningStatus.AWAITING_CLIENT_PAYMENT,
          remarks: `Invoice ${u.invoiceNo}`,
        },
      });
    }

    await tx.publicQrDocument.updateMany({
      where: { verifyToken: existing.publicVerifyToken },
      data: {
        docType: effBillingType === BillingTaxType.GST ? VerifiableDocType.GST_INVOICE : VerifiableDocType.NON_GST_INVOICE,
        holderName: effClient.companyName,
        statusLabel: nextStatus,
        metaSummaryJson: { billingType: u.billingType, grandTotal: Number(u.grandTotal), balanceDue: Number(u.balanceDue) },
      },
    });
    return u;
  });

  await syncInvoiceReminders(req.tenantDb, updated.id);
  if (req.body.sendImmediately) {
    const updatedClient = await req.tenantDb.client.findUnique({ where: { id: updated.clientId } });
    const verifyUrl = await buildVerifyUrl(req.tenantDb, updated.billingType === BillingTaxType.GST ? "GST_INVOICE" : "NON_GST_INVOICE", updated.invoiceNo, updated.publicVerifyToken);
    void dispatchMultiChannelMessage(req.tenantDb, {
      branchId: updated.branchId, subBranchId: updated.subBranchId, purpose: EmailPurpose.BILLING_INVOICE,
      toEmail: updatedClient?.email, toPhone: updatedClient?.whatsappPhone || updatedClient?.phone, recipientName: updatedClient?.primaryContact || updatedClient?.companyName,
      subject: `Updated Invoice ${updated.invoiceNo} — ₹${Number(updated.grandTotal).toLocaleString("en-IN")}`,
      htmlBody: `<p>Dear ${updatedClient?.primaryContact || updatedClient?.companyName || "Client"},</p><p>Please find your updated invoice <b>${updated.invoiceNo}</b> for <b>₹${Number(updated.grandTotal).toLocaleString("en-IN")}</b>.</p><p><a href="${verifyUrl}">View &amp; Verify Invoice Online</a></p>`,
      textBody: `Updated Invoice ${updated.invoiceNo} for ₹${Number(updated.grandTotal).toLocaleString("en-IN")}. View online: ${verifyUrl}`,
      templateCode: "INVOICE_DISPATCH", entityType: "Invoice", entityId: updated.id, sentByUserId: req.user!.sub,
    });
  }
  return sendSuccess(res, updated, "Invoice fully updated");
});

export const settleInvoices = asyncHandler(async (req, res) => {
  const inv = await req.tenantDb.invoice.findUnique({ where: { id: req.params.id }, include: { client: true } });
  if (!inv || inv.deletedAt) throw new AppError(404, "Invoice not found");
  await assertBranchAccess(req, inv.branchId, inv.subBranchId);
  if (inv.status === InvoiceStatus.CANCELLED) throw new AppError(400, "Cannot settle a cancelled invoice");

  if (req.body.action === "SEND_REMINDER") {
    const docTypeKey = inv.billingType === BillingTaxType.GST ? "GST_INVOICE" : "NON_GST_INVOICE";
    const verifyUrl = await buildVerifyUrl(req.tenantDb, docTypeKey, inv.invoiceNo, inv.publicVerifyToken);
    const sent = await dispatchMultiChannelMessage(req.tenantDb, {
      branchId: inv.branchId, subBranchId: inv.subBranchId, purpose: EmailPurpose.BILLING_INVOICE,
      toEmail: inv.client.email, toPhone: inv.client.whatsappPhone || inv.client.phone,
      recipientName: inv.client.primaryContact || inv.client.companyName,
      subject: `Overdue Payment Reminder: ${inv.invoiceNo} (Due: ₹${Number(inv.balanceDue).toLocaleString("en-IN")})`,
      htmlBody: `<p>Dear ${inv.client.primaryContact || inv.client.companyName},</p><p>Invoice <strong>${inv.invoiceNo}</strong> has an overdue balance of <b style="color:#dc2626;">₹${Number(inv.balanceDue).toLocaleString("en-IN")}</b> (Due Date: ${String(inv.dueDate).slice(0, 10)}).</p>${req.body.notes ? `<p>Note: ${req.body.notes}</p>` : ""}<p><a href="${verifyUrl}">Verify Invoice Online</a></p>`,
      textBody: `Overdue Reminder: Invoice ${inv.invoiceNo} has a pending balance of Rs.${Number(inv.balanceDue).toLocaleString("en-IN")} (Due ${String(inv.dueDate).slice(0, 10)}). Please arrange settlement.`,
      templateCode: "INVOICE_OVERDUE_REMINDER", entityType: "Invoice", entityId: inv.id, sentByUserId: req.user!.sub,
    });
    return sendSuccess(res, sent, "Overdue reminder dispatched to client");
  }

  if (req.body.action === "EXTEND_DUE_DATE") {
    if (!req.body.newDueDate) throw new AppError(400, "newDueDate is required");
    const nextDueDate = new Date(req.body.newDueDate);
    const nextStatus = Number(inv.amountPaid) > 0 ? InvoiceStatus.PARTIALLY_PAID : InvoiceStatus.UNPAID;
    const updated = await req.tenantDb.invoice.update({
      where: { id: inv.id },
      data: { dueDate: nextDueDate, status: nextStatus, settlementNotes: req.body.notes || `Due date extended to ${req.body.newDueDate}` },
    });
    await syncInvoiceReminders(req.tenantDb, inv.id);
    return sendSuccess(res, updated, `Due date extended to ${req.body.newDueDate}`);
  }

  const waiveAmt = req.body.settlementDiscountAmount !== undefined ? round2(req.body.settlementDiscountAmount) : round2(Number(inv.balanceDue));
  if (waiveAmt <= 0 || waiveAmt > Number(inv.balanceDue) + 0.01) {
    throw new AppError(400, `Settlement waiver must be between ₹1 and balance due ₹${Number(inv.balanceDue).toFixed(2)}`);
  }
  const nextDue = round2(Math.max(0, Number(inv.balanceDue) - waiveAmt));
  const nextStatus = nextDue <= 0.01 ? InvoiceStatus.PAID : inv.status;
  const updated = await req.tenantDb.$transaction(async (tx) => {
    const u = await tx.invoice.update({
      where: { id: inv.id },
      data: {
        settlementDiscountAmount: round2(Number(inv.settlementDiscountAmount || 0) + waiveAmt),
        settlementNotes: req.body.notes || `Settled with ₹${waiveAmt} waiver by ${req.user!.fullName}`,
        balanceDue: nextDue,
        status: nextStatus,
      },
    });
    await tx.publicQrDocument.updateMany({
      where: { verifyToken: inv.publicVerifyToken },
      data: { statusLabel: nextStatus, metaSummaryJson: { billingType: inv.billingType, grandTotal: Number(inv.grandTotal), balanceDue: nextDue } },
    });
    return u;
  });
  await syncInvoiceReminders(req.tenantDb, inv.id);
  return sendSuccess(res, updated, nextDue <= 0.01 ? "Invoice settled & marked PAID" : `Waived ₹${waiveAmt} (Remaining due: ₹${nextDue})`);
});

export const sendInvoices = asyncHandler(async (req, res) => {
  const inv = await req.tenantDb.invoice.findUnique({ where: { id: req.params.id }, include: { client: true } });
  if (!inv || inv.deletedAt) throw new AppError(404, "Invoice not found");
  await assertBranchAccess(req, inv.branchId, inv.subBranchId);

  const toEmail = req.body.toEmail || inv.client.email;
  if (!toEmail) throw new AppError(400, "No email address on client — enter a recipient email");

  const docTypeKey = inv.billingType === BillingTaxType.GST ? "GST_INVOICE" : "NON_GST_INVOICE";
  const verifyUrl = await buildVerifyUrl(req.tenantDb, docTypeKey, inv.invoiceNo, inv.publicVerifyToken);

  const splits = Array.isArray(inv.paymentScheduleJson)
    ? (inv.paymentScheduleJson as Array<{ installmentNo: number; label: string; dueDate: string; amount: number; status: string }>)
    : [];
  const splitHtml = splits.length > 1
    ? `<p><b>Payment Schedule (${splits.length} Milestones):</b></p><ul>${splits.map((s) => `<li>${s.label}: ₹${Number(s.amount).toLocaleString("en-IN")} (Due ${s.dueDate}) — ${s.status}</li>`).join("")}</ul>`
    : "";

  const mail = await dispatchTenantEmail(req.tenantDb, {
    branchId: inv.branchId,
    subBranchId: inv.subBranchId,
    purpose: EmailPurpose.BILLING_INVOICE,
    to: toEmail,
    recipientName: inv.client.primaryContact || inv.client.companyName,
    subject: `${inv.billingType === "GST" ? "Tax Invoice" : "Invoice"} ${inv.invoiceNo} — ₹${Number(inv.grandTotal).toLocaleString("en-IN")} (${inv.status})`,
    html: `<p>Dear ${inv.client.primaryContact || inv.client.companyName},</p>${req.body.customMessage ? `<p>${req.body.customMessage}</p>` : ""}<p>Please find your invoice summary for <strong>${inv.invoiceNo}</strong>:</p><ul><li><b>Grand Total:</b> ₹${Number(inv.grandTotal).toLocaleString("en-IN")}</li><li><b>Amount Paid:</b> ₹${Number(inv.amountPaid).toLocaleString("en-IN")}</li><li><b>Balance Due:</b> ₹${Number(inv.balanceDue).toLocaleString("en-IN")}</li><li><b>Due Date:</b> ${String(inv.dueDate).slice(0, 10)}</li></ul>${splitHtml}<p><a href="${verifyUrl}">Verify Invoice Authenticity Online</a></p>`,
    templateCode: "INVOICE_SENT",
    entityType: "Invoice",
    entityId: inv.id,
    sentByUserId: req.user!.sub,
  });

  return sendSuccess(res, { mail, sentTo: toEmail, verifyUrl }, `Invoice emailed to ${toEmail}`);
});

export const createReceiptsReverse = asyncHandler(async (req, res) => {
  const receipt = await req.tenantDb.paymentReceipt.findUnique({
    where: { id: req.params.id },
    include: { invoice: { include: { installments: { orderBy: { installmentNo: "asc" } } } } },
  });
  if (!receipt) throw new AppError(404, "Payment receipt not found");

  const inv = receipt.invoice;
  const revAmt = round2(Number(receipt.amount));
  const nextPaid = round2(Math.max(0, Number(inv.amountPaid) - revAmt));
  const nextDue = round2(Math.max(0, Number(inv.grandTotal) - nextPaid));
  const nextStatus =
    nextPaid <= 0.01 ? InvoiceStatus.UNPAID : nextDue <= 0.01 ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID;

  await req.tenantDb.$transaction(async (tx) => {
    const txns = await tx.accountTransaction.findMany({ where: { referenceType: "PaymentReceipt", referenceId: receipt.id } });
    for (const at of txns) {
      const acc = await tx.financialAccount.findUnique({ where: { id: at.accountId } });
      if (acc) {
        const nextBal = round2(Number(acc.currentBalance) - Number(at.amount));
        await tx.financialAccount.update({ where: { id: acc.id }, data: { currentBalance: nextBal } });
        await tx.accountTransaction.create({
          data: { accountId: acc.id, entryType: LedgerEntryType.DEBIT, amount: Number(at.amount), balanceAfter: nextBal, referenceType: "PaymentReceiptReversal", referenceId: receipt.id, paymentMode: receipt.paymentMode, remarks: `Reversed ${receipt.receiptNo}: ${req.body.reason}` },
        });
      }
    }

    let nextScheduleJson: Prisma.InputJsonValue | typeof Prisma.JsonNull | undefined = undefined;
    if (Array.isArray(inv.paymentScheduleJson) && inv.paymentScheduleJson.length > 0) {
      let pool = nextPaid;
      const rebuilt = (inv.paymentScheduleJson as Array<{ installmentNo: number; label: string; dueDate: string; amount: number; notes?: string }>).map((row) => {
        const amt = round2(Number(row.amount || 0));
        const paid = round2(Math.min(amt, pool));
        pool = round2(Math.max(0, pool - paid));
        return { ...row, paidAmount: paid, status: paid >= amt - 0.01 ? "PAID" : paid > 0 ? "PARTIAL" : "UNPAID" };
      });
      nextScheduleJson = rebuilt as unknown as Prisma.InputJsonValue;
    }

    if (inv.installments.length > 0) {
      let pool = nextPaid;
      for (const inst of inv.installments) {
        const tot = round2(Number(inst.totalAmount));
        const paid = round2(Math.min(tot, pool));
        pool = round2(Math.max(0, pool - paid));
        await tx.paymentInstallment.update({
          where: { id: inst.id },
          data: { paidAmount: paid, status: paid >= tot - 0.01 ? InstallmentStatus.PAID : paid > 0 ? InstallmentStatus.PARTIAL : InstallmentStatus.DUE, paidAt: paid >= tot - 0.01 ? inst.paidAt : null },
        });
      }
    }

    await tx.paymentReceipt.delete({ where: { id: receipt.id } });
    await tx.publicQrDocument.updateMany({ where: { verifyToken: receipt.publicVerifyToken }, data: { isValid: false, statusLabel: `REVERSED: ${req.body.reason}` } });
    await tx.invoice.update({
      where: { id: inv.id },
      data: {
        amountPaid: nextPaid,
        balanceDue: nextDue,
        status: nextStatus,
        ...(nextScheduleJson !== undefined ? { paymentScheduleJson: nextScheduleJson } : {}),
        notes: `${inv.notes ? inv.notes + " | " : ""}Reversed ${receipt.receiptNo} (₹${revAmt}): ${req.body.reason}`,
      },
    });
    await tx.publicQrDocument.updateMany({
      where: { verifyToken: inv.publicVerifyToken },
      data: { statusLabel: nextStatus, metaSummaryJson: { billingType: inv.billingType, grandTotal: Number(inv.grandTotal), balanceDue: nextDue } },
    });
  });

  await syncInvoiceReminders(req.tenantDb, inv.id);
  if (inv.engagementId) await syncEngagementReminders(req.tenantDb, inv.engagementId);

  return sendSuccess(res, { reversed: true, nextPaid, nextDue, nextStatus }, `Receipt ${receipt.receiptNo} reversed cleanly`);
});

export const listReceipts = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "paidAt" });
  const branchOnlyWhere = req.user!.linkedClientId ? {} : await buildBranchOnlyWhere(req);
  const fyRange = parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null);
  const dateRange = mergeDateRanges(fyRange, buildDateRangeFilter(p));
  const billingType = req.query.billingType ? String(req.query.billingType) as BillingTaxType : undefined;

  const where = {
    ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId } : {}),
    ...branchOnlyWhere,
    ...(req.query.invoiceId ? { invoiceId: String(req.query.invoiceId) } : {}),
    ...(req.query.paymentMode ? { paymentMode: String(req.query.paymentMode) } : {}),
    ...(billingType ? { invoice: { billingType } } : {}),
    ...(dateRange ? { paidAt: dateRange } : {}),
    ...(p.search
      ? {
          OR: [
            { receiptNo: { contains: p.search } },
            { transactionId: { contains: p.search } },
            { paymentMode: { contains: p.search } },
            { client: { companyName: { contains: p.search } } },
            { invoice: { invoiceNo: { contains: p.search } } },
          ],
        }
      : {}),
  };
  const orderBy = pickOrderBy(p, ["paidAt", "receiptNo", "amount", "paymentMode"], { paidAt: "desc" });
  const [rows, total] = await Promise.all([
    req.tenantDb.paymentReceipt.findMany({
      where,
      include: {
        client: { select: { id: true, companyName: true } },
        invoice: { select: { id: true, invoiceNo: true, billingType: true } },
        collectedBy: { select: { id: true, fullName: true } },
      },
      orderBy,
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.paymentReceipt.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createInvoices = asyncHandler(async (req, res) => {
  const b = req.body;
  await assertBranchAccess(req, b.branchId, b.subBranchId);
  const profile = await req.tenantDb.billingDesignProfile.findUnique({ where: { id: b.billingProfileId } });
  if (!profile) throw new AppError(404, "Billing design profile not found");

  let resolvedClientId: string = b.clientId || "";
  let instantCreatedClient: { id: string; clientCode: string; companyName: string; portalPassword: string | null } | null = null;
  let client = resolvedClientId ? await req.tenantDb.client.findUnique({ where: { id: resolvedClientId } }) : null;

  if (!client && b.instantClient) {
    const ic = b.instantClient;
    const normEmail = ic.email ? String(ic.email).trim().toLowerCase() : null;
    const portalPass = normEmail ? generatePortalPassword(10) : null;
    const newClientCode = await nextDocumentNumber(req.tenantDb, { docType: "CLIENT", prefix: "CL", financialYear: getFinancialYear(), branchId: b.branchId });
    client = await req.tenantDb.client.create({
      data: {
        clientCode: newClientCode,
        branchId: b.branchId,
        subBranchId: b.subBranchId ?? null,
        companyName: String(ic.companyName).trim(),
        primaryContact: String(ic.primaryContact).trim(),
        phone: String(ic.phone).trim(),
        whatsappPhone: ic.whatsappPhone ? String(ic.whatsappPhone).trim() : String(ic.phone).trim(),
        email: normEmail,
        dateOfBirth: ic.dateOfBirth ? new Date(ic.dateOfBirth) : null,
        gstin: ic.gstin ? String(ic.gstin).trim().toUpperCase() : null,
        billingAddress: ic.billingAddress ? String(ic.billingAddress).trim() : null,
        city: ic.city ? String(ic.city).trim() : null,
        state: ic.state ? String(ic.state).trim() : null,
        stateCode: ic.stateCode ? String(ic.stateCode).trim() : null,
        pincode: ic.pincode ? String(ic.pincode).trim() : null,
        portalEnabled: Boolean(normEmail),
        ...(portalPass ? { portalPasswordHash: hashPassword(portalPass) } : {}),
      },
    });
    resolvedClientId = client.id;
    instantCreatedClient = { id: client.id, clientCode: client.clientCode, companyName: client.companyName, portalPassword: portalPass };
    if (normEmail) {
      await req.tenantDb.tenantUserRef.upsert({
        where: { masterUserId: `client:${client.id}` },
        update: { fullName: client.primaryContact || client.companyName, email: normEmail, phone: client.phone, linkedClientId: client.id, isActive: true },
        create: { masterUserId: `client:${client.id}`, fullName: client.primaryContact || client.companyName, email: normEmail, phone: client.phone, linkedClientId: client.id, isSuperAdmin: false, isActive: true },
      });
    }
    const settings = await req.tenantDb.companyGeneralSetting.findFirst({ select: { companyName: true } });
    const coName = settings?.companyName || "Saampark";
    const portalUrl = `https://${req.tenantDomain}/client-login`;
    const credHtml = portalPass && normEmail ? `<p><b>Client Portal:</b> <a href="${portalUrl}">${portalUrl}</a><br/><b>Email:</b> ${normEmail}<br/><b>Password:</b> <code>${portalPass}</code></p>` : "";
    const credText = portalPass && normEmail ? ` Client Portal: ${portalUrl} | Email: ${normEmail} | Password: ${portalPass}` : "";
    void dispatchMultiChannelMessage(req.tenantDb, {
      branchId: client.branchId, subBranchId: client.subBranchId, purpose: EmailPurpose.DEFAULT,
      toEmail: client.email, toPhone: client.whatsappPhone || client.phone, recipientName: client.primaryContact,
      subject: `Welcome to ${coName} — Account & Client Portal Activated (${client.clientCode})`,
      htmlBody: `<p>Dear ${client.primaryContact},</p><p>Warm greetings from <strong>${coName}</strong>! Your client profile for <strong>${client.companyName}</strong> (${client.clientCode}) is now active.</p>${credHtml}`,
      textBody: `Welcome to ${coName}, ${client.primaryContact}! Your client account (${client.clientCode}) is active.${credText}`,
      templateCode: "INSTANT_BILLING_CLIENT_WELCOME", entityType: "Client", entityId: client.id, sentByUserId: req.user!.sub,
    });
    void syncWhatsappContactWithTags({ phone: client.whatsappPhone || client.phone, name: client.primaryContact || client.companyName, email: client.email, company: client.companyName, addTags: [{ name: "Client", color: "#10b981" }], removeTagNamesOrPrefixes: ["Lead: "] });
  }
  if (!client) throw new AppError(404, "Select an existing client or enter Instant Client details");
  b.clientId = client.id;

  let subtotal = 0, cgst = 0, sgst = 0, igst = 0;
  const computedItems = b.items.map((it: {
    itemType?: string; serviceId?: string | null; deliverableTaskId?: string | null;
    description: string; hsnSacCode?: string | null; unitLabel?: string;
    quantity: number; unitRate: number; discountAmount: number; gstRate: number;
  }) => {
    const line = computeLineTax({
      billingType: b.billingType,
      quantity: it.quantity,
      unitRate: it.unitRate,
      discountAmount: it.discountAmount,
      gstRate: it.gstRate,
      issuerStateCode: profile.stateCode,
      placeOfSupplyStateCode: client.stateCode,
    });
    subtotal = round2(subtotal + line.taxableAmount);
    cgst = round2(cgst + line.cgstAmount);
    sgst = round2(sgst + line.sgstAmount);
    igst = round2(igst + line.igstAmount);
    return { ...it, hsnSacCode: b.billingType === BillingTaxType.NON_GST ? null : (it.hsnSacCode ?? null), unitLabel: it.unitLabel || "Nos", ...line };
  });

  const discountAmount = applyHeaderDiscount(subtotal, b.discountType, b.discountValue);
  const rawTotal = subtotal - discountAmount + cgst + sgst + igst;
  const grandTotal = Math.round(rawTotal);
  if (grandTotal <= 0) throw new AppError(400, "Invoice Grand Total must be greater than ₹0", "ZERO_TOTAL_INVOICE");
  const roundOffAmount = round2(grandTotal - rawTotal);

  const prefix = b.billingType === BillingTaxType.GST ? profile.gstInvoicePrefix : profile.nonGstInvoicePrefix;
  const docTypeKey = b.billingType === BillingTaxType.GST ? "GST_INVOICE" : "NON_GST_INVOICE";
  const invoiceNo = await nextDocumentNumber(req.tenantDb, {
    docType: docTypeKey, prefix, financialYear: getFinancialYear(), branchId: b.branchId, subBranchId: b.subBranchId,
  });

  let refAmount: number | null = null;
  let refStatus: ReferralCommissionStatus = ReferralCommissionStatus.NOT_APPLICABLE;
  if (b.isReferred && b.referralCommissionType && b.referralCommissionRate) {
    const basisAmt = b.referralBasis === CommissionBasis.PRE_GST_BASE ? subtotal - discountAmount : grandTotal;
    refAmount = b.referralCommissionType === PayoutType.PERCENTAGE
      ? round2((basisAmt * b.referralCommissionRate) / 100)
      : round2(b.referralCommissionRate);
    refStatus = ReferralCommissionStatus.PENDING_PAYMENT;
  }

  // Prepare optional custom split billing schedule on the invoice
  let paymentScheduleJson: InvoicePaymentSplit[] | undefined;
  if (Array.isArray(b.paymentSplits) && b.paymentSplits.length > 0) {
    const splitSum = round2(b.paymentSplits.reduce((s: number, sp: { amount: number }) => s + Number(sp.amount || 0), 0));
    if (Math.abs(splitSum - grandTotal) > 1) {
      throw new AppError(
        400,
        `Split billing total (₹${splitSum.toFixed(2)}) must match invoice Grand Total (₹${grandTotal.toFixed(2)})`,
        "SPLIT_TOTAL_MISMATCH"
      );
    }
    paymentScheduleJson = b.paymentSplits.map((sp: { label: string; dueDate: string; amount: number; notes?: string }, idx: number) => ({
      installmentNo: idx + 1,
      label: sp.label,
      dueDate: sp.dueDate,
      amount: round2(Number(sp.amount)),
      paidAmount: 0,
      status: "UNPAID" as const,
      notes: sp.notes ?? null,
    }));
  }

  // Classify billed line items for automatic delivery provisioning (Project / DM Subscription / Legal)
  const serviceIds = Array.from(new Set(computedItems.map((it: { serviceId?: string | null }) => it.serviceId).filter(Boolean))) as string[];
  const serviceRows = serviceIds.length
    ? await req.tenantDb.serviceMaster.findMany({
        where: { id: { in: serviceIds } },
        include: { category: { select: { slug: true, name: true } } },
      })
    : [];
  const serviceById = new Map(serviceRows.map((s) => [s.id, s]));

  const projectLines: typeof computedItems = [];
  const dmLines: typeof computedItems = [];
  const legalLines: typeof computedItems = [];

  for (const it of computedItems) {
    const srv = it.serviceId ? serviceById.get(it.serviceId) : undefined;
    const catSlug = srv?.category?.slug || "";
    const desc = String(it.description || "");
    if (it.itemType === "PROJECT" || PROJECT_CATEGORY_SLUGS.has(catSlug) || (!srv && !it.deliverableTaskId && PROJECT_KEYWORD_RE.test(desc))) {
      projectLines.push(it);
    } else if (
      it.itemType === "DIGITAL_MARKETING" ||
      Boolean(it.deliverableTaskId) ||
      SUBSCRIPTION_DM_CATEGORY_SLUGS.has(catSlug) ||
      srv?.serviceType === ServiceType.SUBSCRIPTION ||
      (!srv && DM_KEYWORD_RE.test(desc))
    ) {
      dmLines.push(it);
    } else if (it.itemType === "LEGAL" || LEGAL_CATEGORY_SLUGS.has(catSlug) || (!srv && LEGAL_KEYWORD_RE.test(desc))) {
      legalLines.push(it);
    }
  }

  // Pre-generate document numbers outside interactive transaction lock if auto-provisioning
  const fy = getFinancialYear();
  const shouldAutoProject = Boolean(b.autoProvisionDelivery && !b.projectId && projectLines.length > 0);
  const shouldAutoEngagement = Boolean(b.autoProvisionDelivery && !b.engagementId && dmLines.length > 0);
  const shouldAutoLegal = Boolean(b.autoProvisionDelivery && !b.legalRecordId && legalLines.length > 0);

  const [autoProjectCode, autoEngagementCode, autoLegalCode, fallbackDmService, fallbackLegalCat] = await Promise.all([
    shouldAutoProject ? nextDocumentNumber(req.tenantDb, { docType: "PROJECT", prefix: "PRJ", financialYear: fy, branchId: b.branchId }) : Promise.resolve(null),
    shouldAutoEngagement ? nextDocumentNumber(req.tenantDb, { docType: "ENGAGEMENT", prefix: "ENG", financialYear: fy, branchId: b.branchId }) : Promise.resolve(null),
    shouldAutoLegal ? nextDocumentNumber(req.tenantDb, { docType: "LEGAL_RECORD", prefix: "LGL", financialYear: fy, branchId: b.branchId }) : Promise.resolve(null),
    shouldAutoEngagement
      ? req.tenantDb.serviceMaster.findFirst({ where: { isActive: true, OR: [{ category: { slug: "digital-marketing" } }, { serviceType: ServiceType.SUBSCRIPTION }] } })
      : Promise.resolve(null),
    shouldAutoLegal
      ? req.tenantDb.legalDocCategory.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" } })
      : Promise.resolve(null),
  ]);

  const { inv: created, autoCreated } = await req.tenantDb.$transaction(async (tx) => {
    let resolvedProjectId: string | null = b.projectId ?? null;
    let resolvedEngagementId: string | null = b.engagementId ?? null;
    let resolvedLegalId: string | null = b.legalRecordId ?? null;
    let resolvedSourceType: InvoiceSourceType = b.sourceType;
    const autoCreatedSummary: {
      project?: { id: string; projectCode: string; title: string };
      engagement?: { id: string; engagementCode: string; serviceName: string };
      legalRecord?: { id: string; recordCode: string; title: string };
    } = {};

    // 1. Auto-create Digital Marketing / Subscription Engagement (loads real ServicePlan deliverables + multi-month cycles!)
    if (shouldAutoEngagement && autoEngagementCode) {
      const firstDm = dmLines[0];
      const dmSrvId = firstDm.serviceId || fallbackDmService?.id;
      if (dmSrvId) {
        const startDt = b.serviceStartDate ? new Date(b.serviceStartDate) : new Date();
        const isFutureStart = startDt.getTime() > Date.now() + 12 * 3600 * 1000;
        const dmContractVal = round2(dmLines.reduce((s: number, it: { totalAmount: number }) => s + Number(it.totalAmount), 0));
        const dmTaxable = round2(dmLines.reduce((s: number, it: { taxableAmount: number }) => s + Number(it.taxableAmount), 0));

        // Try to match an active ServicePlan (with deliverable templates like 3 Reels, 2 YT Shorts) for this service
        const matchingPlan = await tx.servicePlan.findFirst({
          where: { serviceId: dmSrvId, isActive: true },
          include: {
            deliverableTemplates: {
              include: { taskMaster: true },
              orderBy: { sortOrder: "asc" },
            },
          },
          orderBy: { createdAt: "asc" },
        });

        const inferredCycles =
          dmLines.length === 1 && !firstDm.deliverableTaskId && Number(firstDm.quantity) > 1 && Number(firstDm.quantity) <= 24
            ? Number(firstDm.quantity)
            : 1;
        const endDt = addCycles(startDt, BillingCycleUnit.MONTHLY, inferredCycles);
        const perCycleBase = round2((dmTaxable || dmContractVal) / inferredCycles);

        const eng = await tx.serviceEngagement.create({
          data: {
            engagementCode: autoEngagementCode,
            branchId: b.branchId,
            subBranchId: b.subBranchId ?? null,
            clientId: b.clientId,
            serviceId: dmSrvId,
            planId: matchingPlan?.id ?? null,
            billingType: b.billingType,
            billingCycle: BillingCycleUnit.MONTHLY,
            scheduleMode: InstallmentScheduleMode.SUBSCRIPTION_ADVANCE,
            totalServiceCycles: inferredCycles,
            advanceCyclesPaid: 0,
            unitCyclePrice: perCycleBase,
            gstRate: b.billingType === BillingTaxType.GST ? Number(firstDm.gstRate || 18) : 0,
            totalContractValue: dmContractVal,
            serviceStartDate: startDt,
            serviceEndDate: endDt,
            paymentClearTargetDate: new Date(b.dueDate),
            status: isFutureStart ? EngagementStatus.PENDING_START : EngagementStatus.ACTIVE,
          },
        });

        // Build deliverable blueprint: use explicit DM task lines if billed individually, else load plan deliverableTemplates!
        const explicitTaskLines = dmLines.filter((dl: { deliverableTaskId?: string | null }) => Boolean(dl.deliverableTaskId));
        const blueprint =
          explicitTaskLines.length > 0
            ? explicitTaskLines.map((dl: { deliverableTaskId?: string | null; description: string; quantity: number }) => ({
                taskMasterId: dl.deliverableTaskId ?? null,
                title: dl.description,
                targetCount: Math.max(1, Number(dl.quantity || 1)),
                unitLabel: "Nos",
                instructions: null as string | null,
              }))
            : matchingPlan && matchingPlan.deliverableTemplates.length > 0
              ? matchingPlan.deliverableTemplates.map((tpl) => ({
                  taskMasterId: tpl.taskMasterId,
                  title: tpl.customTitle || tpl.taskMaster.name,
                  targetCount: tpl.targetCount,
                  unitLabel: tpl.unitLabel || tpl.taskMaster.defaultUnitLabel || "Nos",
                  instructions: tpl.instructions ?? null,
                }))
              : dmLines.map((dl: { deliverableTaskId?: string | null; description: string; quantity: number }) => ({
                  taskMasterId: dl.deliverableTaskId ?? null,
                  title: dl.description,
                  targetCount: inferredCycles > 1 ? 1 : Math.max(1, Number(dl.quantity || 1)),
                  unitLabel: "Nos",
                  instructions: null as string | null,
                }));

        for (let idx = 0; idx < blueprint.length; idx++) {
          const bp = blueprint[idx];
          await tx.engagementDeliverableConfig.create({
            data: {
              engagementId: eng.id,
              taskMasterId: bp.taskMasterId,
              title: bp.title,
              targetCount: bp.targetCount,
              unitLabel: bp.unitLabel,
              instructions: bp.instructions,
              sortOrder: idx,
            },
          });
        }

        for (let c = 1; c <= inferredCycles; c++) {
          const cStart = addCycles(startDt, BillingCycleUnit.MONTHLY, c - 1);
          const cEnd = addCycles(startDt, BillingCycleUnit.MONTHLY, c);
          const cycle = await tx.serviceCycle.create({
            data: {
              engagementId: eng.id,
              cycleNumber: c,
              cycleLabel: `Month ${c} (${cStart.toLocaleString("en-IN", { month: "short", year: "numeric" })})`,
              periodStart: cStart,
              periodEnd: cEnd,
              status: c === 1 ? "IN_PROGRESS" : "UPCOMING",
            },
          });
          await tx.cycleCommissionVerification.create({ data: { cycleId: cycle.id, isVerified: false } });
          for (const bp of blueprint) {
            await tx.cycleDeliverable.create({
              data: {
                cycleId: cycle.id,
                taskMasterId: bp.taskMasterId,
                title: bp.title,
                targetCount: bp.targetCount,
                unitLabel: bp.unitLabel,
                instructions: bp.instructions,
                assignedToUserId: b.deliveryAssigneeUserId ?? null,
                assignedTeamId: b.deliveryAssigneeTeamId ?? null,
                dueDate: cEnd,
              },
            });
          }
        }

        resolvedEngagementId = eng.id;
        if (resolvedSourceType === InvoiceSourceType.DIRECT) resolvedSourceType = InvoiceSourceType.SUBSCRIPTION_DM;
        autoCreatedSummary.engagement = {
          id: eng.id,
          engagementCode: eng.engagementCode,
          serviceName: firstDm.description,
        };
      }
    }

    // 2. Auto-create Project (Website / Software / Mobile App)
    if (shouldAutoProject && autoProjectCode) {
      const firstProj = projectLines[0];
      const projectTitle = projectLines.length === 1
        ? firstProj.description
        : `${client.companyName} — ${firstProj.description}`;
      const proj = await tx.project.create({
        data: {
          projectCode: autoProjectCode,
          branchId: b.branchId,
          subBranchId: b.subBranchId ?? null,
          clientId: b.clientId,
          title: projectTitle.slice(0, 180),
          description: `Auto-created from Invoice ${invoiceNo}`,
          startDate: new Date(),
          deadlineDate: new Date(b.dueDate),
          milestones: {
            create: projectLines.map((pl: { description: string }, idx: number) => ({
              title: pl.description.slice(0, 140),
              sortOrder: idx + 1,
            })),
          },
        },
      });
      if (b.deliveryAssigneeUserId || b.deliveryAssigneeTeamId) {
        await tx.projectAssignment.create({
          data: {
            projectId: proj.id,
            userId: b.deliveryAssigneeUserId ?? null,
            teamId: b.deliveryAssigneeTeamId ?? null,
            roleInProj: "Delivery Owner",
            assignedById: req.user!.sub,
          },
        });
      }
      resolvedProjectId = proj.id;
      if (resolvedSourceType === InvoiceSourceType.DIRECT) resolvedSourceType = InvoiceSourceType.PROJECT;
      autoCreatedSummary.project = { id: proj.id, projectCode: proj.projectCode, title: proj.title };
    }

    // 3. Auto-create Client Legal & Compliance Record
    if (shouldAutoLegal && autoLegalCode && fallbackLegalCat) {
      const firstLegal = legalLines[0];
      const nextYear = new Date();
      nextYear.setFullYear(nextYear.getFullYear() + 1);
      const legal = await tx.legalComplianceRecord.create({
        data: {
          recordCode: autoLegalCode,
          clientId: b.clientId,
          branchId: b.branchId,
          subBranchId: b.subBranchId ?? null,
          categoryId: fallbackLegalCat.id,
          serviceId: firstLegal.serviceId ?? null,
          title: firstLegal.description.slice(0, 180),
          dueOrExpiryDate: nextYear,
          renewalFrequency: RenewalFrequency.YEARLY,
          assignedToUserId: b.deliveryAssigneeUserId ?? null,
          remarks: `Auto-created from Invoice ${invoiceNo}`,
        },
      });
      resolvedLegalId = legal.id;
      if (resolvedSourceType === InvoiceSourceType.DIRECT) resolvedSourceType = InvoiceSourceType.LEGAL_SERVICE;
      autoCreatedSummary.legalRecord = { id: legal.id, recordCode: legal.recordCode, title: legal.title };
    }

    const inv = await tx.invoice.create({
      data: {
        sourceType: resolvedSourceType,
        billingType: b.billingType,
        invoiceNo,
        branchId: b.branchId,
        subBranchId: b.subBranchId ?? null,
        billingProfileId: b.billingProfileId,
        clientId: b.clientId,
        engagementId: resolvedEngagementId,
        projectId: resolvedProjectId,
        quotationId: b.quotationId ?? null,
        legalRecordId: resolvedLegalId,
        primaryCategoryId: b.primaryCategoryId ?? null,
        dueDate: new Date(b.dueDate),
        placeOfSupplyStateCode: client.stateCode ?? profile.stateCode,
        subtotal,
        discountType: b.discountType,
        discountValue: b.discountValue,
        discountAmount,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        roundOffAmount,
        grandTotal,
        amountPaid: 0,
        balanceDue: grandTotal,
        status: InvoiceStatus.UNPAID,
        showDueDate: b.showDueDate !== false,
        isReferred: b.isReferred,
        referredByUserId: b.isReferred ? b.referredByUserId ?? null : null,
        externalReferrerName: b.isReferred ? b.externalReferrerName ?? null : null,
        externalReferrerPhone: b.isReferred ? b.externalReferrerPhone ?? null : null,
        referralScope: b.referralScope,
        referralBasis: b.referralBasis,
        referralCommissionType: b.isReferred ? b.referralCommissionType ?? null : null,
        referralCommissionRate: b.isReferred ? b.referralCommissionRate ?? null : null,
        referralCommissionAmount: refAmount,
        referralCommissionStatus: refStatus,
        referralNotes: b.referralNotes ?? null,
        paymentScheduleJson: paymentScheduleJson ? (paymentScheduleJson as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
        notes: b.notes ?? null,
        items: { create: computedItems },
      },
      include: { items: true },
    });

    if (Array.isArray(b.installmentIds) && b.installmentIds.length > 0) {
      await tx.paymentInstallment.updateMany({
        where: { id: { in: b.installmentIds } },
        data: { invoiceId: inv.id },
      });
    }

    if (b.legalRenewalId) {
      await tx.legalRenewalHistory.updateMany({
        where: { id: b.legalRenewalId },
        data: { linkedInvoiceId: inv.id },
      });
    }
    if (b.projectAddonId) {
      await tx.projectAddon.updateMany({
        where: { id: b.projectAddonId },
        data: { invoiceId: inv.id, status: ProjectAddonStatus.INVOICED },
      });
    }

    if (b.quotationId) {
      await tx.quotation.updateMany({
        where: { id: b.quotationId, status: { in: [QuotationStatus.DRAFT, QuotationStatus.SENT, QuotationStatus.REVISED] } },
        data: {
          status: QuotationStatus.ACCEPTED,
          acceptedAt: new Date(),
          acceptedBySource: "INVOICE_CONVERTED",
        },
      });
    }

    if (b.isReferred && b.referredByUserId && refAmount && refAmount > 0) {
      await tx.userEarningLedger.create({
        data: {
          userId: b.referredByUserId,
          sourceType: EarningSourceType.REFERRAL,
          invoiceId: inv.id,
          roleLabel: "Referral / Partner",
          grandTotalBasisAmount: b.referralBasis === CommissionBasis.PRE_GST_BASE ? subtotal - discountAmount : grandTotal,
          rateApplied: b.referralCommissionRate ?? 0,
          earnedAmount: refAmount,
          status: EarningStatus.AWAITING_CLIENT_PAYMENT,
          remarks: `Invoice ${inv.invoiceNo}`,
        },
      });
    }

    await registerPublicQrDocument(tx, {
      docType: b.billingType === BillingTaxType.GST ? VerifiableDocType.GST_INVOICE : VerifiableDocType.NON_GST_INVOICE,
      documentNumber: inv.invoiceNo,
      verifyToken: inv.publicVerifyToken,
      entityId: inv.id,
      branchId: inv.branchId,
      holderName: client.companyName,
      issuedDate: inv.invoiceDate,
      isValid: true,
      statusLabel: "UNPAID",
      metaSummaryJson: { billingType: inv.billingType, grandTotal: Number(inv.grandTotal), balanceDue: Number(inv.balanceDue) },
    });
    return { inv, autoCreated: autoCreatedSummary };
  });

  await syncInvoiceReminders(req.tenantDb, created.id);
  if (autoCreated.engagement?.id) {
    await syncEngagementReminders(req.tenantDb, autoCreated.engagement.id);
  }
  const verifyUrl = await buildVerifyUrl(req.tenantDb, docTypeKey, created.invoiceNo, created.publicVerifyToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  let dispatched = false;
  if (b.sendImmediately) {
    const dueStr = created.showDueDate ? ` (Due: ${created.dueDate.toISOString().slice(0, 10).split("-").reverse().join("/")})` : "";
    await dispatchMultiChannelMessage(req.tenantDb, {
      branchId: created.branchId, subBranchId: created.subBranchId, purpose: EmailPurpose.BILLING_INVOICE,
      toEmail: client.email, toPhone: client.whatsappPhone || client.phone, recipientName: client.primaryContact || client.companyName,
      subject: `Invoice ${created.invoiceNo} — ₹${Number(created.grandTotal).toLocaleString("en-IN")}`,
      htmlBody: `<p>Dear ${client.primaryContact || client.companyName},</p><p>Please find your invoice <b>${created.invoiceNo}</b> for <b>₹${Number(created.grandTotal).toLocaleString("en-IN")}</b>${dueStr}.</p><p><a href="${verifyUrl}">View &amp; Download Verified Invoice</a></p>`,
      textBody: `Invoice ${created.invoiceNo} issued for ₹${Number(created.grandTotal).toLocaleString("en-IN")}${dueStr}. View online: ${verifyUrl}`,
      templateCode: "INVOICE_DISPATCH", entityType: "Invoice", entityId: created.id, sentByUserId: req.user!.sub,
    });
    dispatched = true;
  }
  return sendSuccess(res, { ...created, verifyUrl, qrDataUrl, autoCreated, instantCreatedClient, dispatched }, dispatched ? "Invoice created & sent to client" : "Invoice created", 201);
});

// Manage/Update Referral Attribution on an Existing Invoice
export const updateInvoicesReferral = asyncHandler(async (req, res) => {
  const inv = await req.tenantDb.invoice.findUnique({ where: { id: req.params.id } });
  if (!inv) throw new AppError(404, "Invoice not found");
  if (inv.referralCommissionStatus === "PAID" && !req.user!.isSuperAdmin) {
    throw new AppError(403, "Paid referral commission can only be adjusted by Super Admin");
  }
  const updated = await req.tenantDb.invoice.update({ where: { id: inv.id }, data: req.body });
  return sendSuccess(res, updated, "Invoice referral details updated");
});

export const createReceipts = asyncHandler(async (req, res) => {
  const b = req.body;
  const rows: Array<z.infer<typeof receiptSplitRowSchema>> =
    Array.isArray(b.splits) && b.splits.length > 0
      ? b.splits
      : b.amount && b.paymentMode
        ? [{
            amount: b.amount,
            paymentMode: b.paymentMode,
            transactionId: b.transactionId,
            chequeNo: b.chequeNo,
            bankName: b.bankName,
            financialAccountId: b.financialAccountId,
            notes: b.notes,
          }]
        : [];

  if (rows.length === 0) {
    throw new AppError(400, "Provide at least one payment row (splits[] or amount + paymentMode)", "PAYMENT_ROWS_REQUIRED");
  }

  const inv = await req.tenantDb.invoice.findUnique({ where: { id: b.invoiceId }, include: { client: true } });
  if (!inv) throw new AppError(404, "Invoice not found");
  if (inv.status === InvoiceStatus.CANCELLED) throw new AppError(400, "Cannot receive payment on cancelled invoice");

  const totalPayingNow = round2(rows.reduce((s, r) => s + Number(r.amount), 0));
  if (totalPayingNow > Number(inv.balanceDue) + 0.01) {
    throw new AppError(
      400,
      `Total split payment ₹${totalPayingNow.toFixed(2)} exceeds remaining balance due ₹${Number(inv.balanceDue).toFixed(2)}`,
      "OVERPAYMENT_EXCEEDS_DUE"
    );
  }

  // Pre-generate sequential receipt numbers for each split row
  const fy = getFinancialYear();
  const receiptNos: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    receiptNos.push(await nextDocumentNumber(req.tenantDb, { docType: "RECEIPT", prefix: "RCP", financialYear: fy, branchId: inv.branchId }));
  }

  const newPaid = round2(Number(inv.amountPaid) + totalPayingNow);
  const newDue = Math.max(0, round2(Number(inv.grandTotal) - newPaid));
  const newStatus = newDue <= 0 ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID;
  const updatedSchedule = allocatePaidToSplits(inv.paymentScheduleJson, newPaid);

  const receipts = await req.tenantDb.$transaction(async (tx) => {
    const createdReceipts = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const receiptNo = receiptNos[i];
      const r = await tx.paymentReceipt.create({
        data: {
          receiptNo,
          branchId: inv.branchId,
          clientId: inv.clientId,
          invoiceId: inv.id,
          collectedById: req.user!.sub,
          amount: row.amount,
          paymentMode: row.paymentMode,
          transactionId: row.transactionId ?? null,
          chequeNo: row.chequeNo ?? null,
          bankName: row.bankName ?? null,
          notes: row.notes ?? (rows.length > 1 ? `Split ${i + 1}/${rows.length}` : null),
        },
      });
      createdReceipts.push(r);

      await registerPublicQrDocument(tx, {
        docType: VerifiableDocType.PAYMENT_RECEIPT,
        documentNumber: r.receiptNo,
        verifyToken: r.publicVerifyToken,
        entityId: r.id,
        branchId: inv.branchId,
        holderName: inv.client.companyName,
        issuedDate: r.paidAt,
        isValid: true,
        statusLabel: "VERIFIED PAYMENT",
        metaSummaryJson: { amount: Number(r.amount), invoiceNo: inv.invoiceNo, paymentMode: r.paymentMode },
      });

      if (row.financialAccountId) {
        const acc = await tx.financialAccount.findUnique({ where: { id: row.financialAccountId } });
        if (acc) {
          const balanceAfter = round2(Number(acc.currentBalance) + Number(row.amount));
          await tx.financialAccount.update({ where: { id: acc.id }, data: { currentBalance: balanceAfter } });
          await tx.accountTransaction.create({
            data: {
              accountId: acc.id,
              entryType: LedgerEntryType.CREDIT,
              amount: row.amount,
              balanceAfter,
              referenceType: "PaymentReceipt",
              referenceId: r.id,
              paymentMode: row.paymentMode,
              transactionRef: row.transactionId ?? null,
              remarks: `Receipt ${r.receiptNo} for ${inv.invoiceNo}${rows.length > 1 ? ` (Split ${i + 1}/${rows.length})` : ""}`,
            },
          });
        }
      }
    }

    await tx.invoice.update({
      where: { id: inv.id },
      data: {
        amountPaid: newPaid,
        balanceDue: newDue,
        status: newStatus,
        ...(updatedSchedule ? { paymentScheduleJson: updatedSchedule as unknown as Prisma.InputJsonValue } : {}),
        ...(newDue <= 0 && inv.isReferred && inv.referralCommissionStatus === ReferralCommissionStatus.PENDING_PAYMENT
          ? { referralCommissionStatus: inv.referralScope === ReferralScope.RECURRING_ALL_INVOICES ? ReferralCommissionStatus.PENDING_ADMIN_VERIFICATION : ReferralCommissionStatus.ELIGIBLE }
          : {}),
      },
    });

    // Update linked subscription/EMI installments proportionally (and mark PAID when cleared)
    const linkedInsts = await tx.paymentInstallment.findMany({
      where: { invoiceId: inv.id },
      orderBy: { installmentNo: "asc" },
    });
    if (linkedInsts.length > 0) {
      let alloc = newPaid;
      for (const inst of linkedInsts) {
        const tot = Number(inst.totalAmount);
        const instPaid = round2(Math.min(tot, Math.max(0, alloc)));
        alloc = round2(Math.max(0, alloc - instPaid));
        const instStatus =
          newDue <= 0 || instPaid >= tot - 0.01
            ? InstallmentStatus.PAID
            : instPaid > 0
              ? InstallmentStatus.PARTIAL
              : inst.status;
        await tx.paymentInstallment.update({
          where: { id: inst.id },
          data: {
            paidAmount: newDue <= 0 ? inst.totalAmount : instPaid,
            status: instStatus,
            ...(instStatus === InstallmentStatus.PAID ? { paidAt: new Date() } : {}),
          },
        });
      }
    }

    if (newDue <= 0) {
      await tx.userEarningLedger.updateMany({
        where: { invoiceId: inv.id, sourceType: EarningSourceType.REFERRAL, status: EarningStatus.AWAITING_CLIENT_PAYMENT },
        data: {
          status: inv.referralScope === ReferralScope.RECURRING_ALL_INVOICES ? EarningStatus.PENDING_ADMIN_VERIFICATION : EarningStatus.ELIGIBLE,
          clientFullPaidAt: new Date(),
        },
      });
      await tx.projectAddon.updateMany({
        where: { invoiceId: inv.id, status: ProjectAddonStatus.INVOICED },
        data: { status: ProjectAddonStatus.PAID },
      });
    }

    await tx.publicQrDocument.updateMany({
      where: { verifyToken: inv.publicVerifyToken },
      data: { statusLabel: newStatus, metaSummaryJson: { billingType: inv.billingType, grandTotal: Number(inv.grandTotal), balanceDue: newDue } },
    });

    return createdReceipts;
  });

  // Trigger full-payment commission release check on directly linked project or engagement
  if (newDue <= 0) {
    const projectIdsToSync = new Set<string>();
    if (inv.projectId) projectIdsToSync.add(inv.projectId);
    if (inv.engagementId) {
      const engProjects = await req.tenantDb.project.findMany({ where: { engagementId: inv.engagementId }, select: { id: true } });
      engProjects.forEach((p) => projectIdsToSync.add(p.id));
    }
    if (projectIdsToSync.size === 0) {
      const fallbackProjects = await req.tenantDb.project.findMany({
        where: { clientId: inv.clientId, status: "COMPLETED", deletedAt: null },
        select: { id: true },
      });
      fallbackProjects.forEach((p) => projectIdsToSync.add(p.id));
    }
    for (const pid of projectIdsToSync) {
      await syncProjectCommissionEligibility(req.tenantDb, pid);
    }
  }

  await syncInvoiceReminders(req.tenantDb, inv.id);
  if (inv.engagementId) {
    await syncEngagementReminders(req.tenantDb, inv.engagementId);
  }
  const clientInfo = await req.tenantDb.client.findUnique({ where: { id: inv.clientId }, select: { companyName: true, primaryContact: true, email: true, phone: true, whatsappPhone: true } });
  const verifyUrl = await buildVerifyUrl(req.tenantDb, "PAYMENT_RECEIPT", receipts[0].receiptNo, receipts[0].publicVerifyToken);
  void dispatchMultiChannelMessage(req.tenantDb, {
    branchId: inv.branchId, subBranchId: inv.subBranchId, purpose: EmailPurpose.BILLING_INVOICE,
    toEmail: clientInfo?.email, toPhone: clientInfo?.whatsappPhone || clientInfo?.phone,
    recipientName: clientInfo?.primaryContact || clientInfo?.companyName,
    subject: `${newDue <= 0 ? "Full Payment Received" : "Partial Payment Received"} — ${inv.invoiceNo} (Receipt ${receipts[0].receiptNo})`,
    htmlBody: `<p>Dear ${clientInfo?.primaryContact || clientInfo?.companyName || "Client"},</p><p>We have received your payment of <b style="color:#047857;">₹${totalPayingNow.toLocaleString("en-IN")}</b> against Invoice <strong>${inv.invoiceNo}</strong> (Receipt: <b>${receipts[0].receiptNo}</b>).</p><p>${newDue <= 0 ? '<b style="color:#047857;">Your invoice is now PAID IN FULL (₹0 Due).</b>' : `Remaining Balance Due: <b style="color:#dc2626;">₹${newDue.toLocaleString("en-IN")}</b>.`}</p><p><a href="${verifyUrl}">Verify Receipt Authenticity Online</a></p>`,
    textBody: `Payment Received: Rs.${totalPayingNow.toLocaleString("en-IN")} against Invoice ${inv.invoiceNo} (Receipt ${receipts[0].receiptNo}). ${newDue <= 0 ? "Invoice PAID in full!" : `Balance Due: Rs.${newDue.toLocaleString("en-IN")}.`}`,
    templateCode: newDue <= 0 ? "PAYMENT_FULL_RECEIVED" : "PAYMENT_PARTIAL_RECEIVED",
    entityType: "PaymentReceipt", entityId: receipts[0].id, sentByUserId: req.user!.sub,
  });
  return sendSuccess(
    res,
    { ...receipts[0], receipts, count: receipts.length, totalRecorded: totalPayingNow, balanceDue: newDue, invoiceStatus: newStatus },
    `${receipts.length > 1 ? `${receipts.length} split payments` : "Payment"} recorded (Balance due: ₹${newDue})`,
    201
  );
});

// --- Financial Accounts & Ledger ---
export const listAccounts = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const branchWhere = await buildBranchScopeWhere(req);
  const where = {
    ...branchWhere,
    ...(p.search
      ? {
          OR: [
            { accountName: { contains: p.search } },
            { bankName: { contains: p.search } },
            { upiId: { contains: p.search } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    req.tenantDb.financialAccount.findMany({
      where,
      include: { transactions: { orderBy: { transactionDate: "desc" }, take: 10 } },
      orderBy: { createdAt: "desc" },
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.financialAccount.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createAccounts = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.financialAccount.create({
    data: { ...req.body, currentBalance: req.body.openingBalance },
  }), "Financial account created", 201);
});

// --- Expense Categories (Company vs Personal Zero-Preload Scopes) & Expenses ---
export const listExpenseCategories = asyncHandler(async (req, res) => {
  const isPersonal = req.query.isPersonal === "true";
  const scopeKey = isPersonal ? `USER:${req.user!.sub}` : "COMPANY";
  return sendSuccess(res, await req.tenantDb.expenseCategory.findMany({ where: { scopeKey }, orderBy: { name: "asc" } }));
});

export const createExpenseCategories = asyncHandler(async (req, res) => {
  const scopeKey = req.body.isPersonal ? `USER:${req.user!.sub}` : "COMPANY";
  return sendSuccess(res, await req.tenantDb.expenseCategory.create({
    data: { name: req.body.name, scopeKey, isPersonal: req.body.isPersonal, ownerUserId: req.body.isPersonal ? req.user!.sub : null },
  }), "Expense category created", 201);
});

export const listExpenses = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "expenseDate" });
  const branchWhere = await buildBranchScopeWhere(req);
  const fyRange = parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null);
  const dateRange = mergeDateRanges(fyRange, buildDateRangeFilter(p));
  const categoryName = req.query.categoryName ? String(req.query.categoryName) : "";

  const where = {
    deletedAt: null,
    ...branchWhere,
    ...(req.query.categoryId ? { categoryId: String(req.query.categoryId) } : {}),
    ...(categoryName ? { category: { name: categoryName } } : {}),
    ...(req.query.paymentMode ? { paymentMode: { contains: String(req.query.paymentMode) } } : {}),
    ...(req.query.approvalStatus ? { approvalStatus: String(req.query.approvalStatus) as ExpenseApprovalStatus } : {}),
    ...(dateRange ? { expenseDate: dateRange } : {}),
    ...(p.search
      ? {
          OR: [
            { expenseCode: { contains: p.search } },
            { title: { contains: p.search } },
            { vendorName: { contains: p.search } },
            { paymentMode: { contains: p.search } },
            { category: { name: { contains: p.search } } },
            { branch: { name: { contains: p.search } } },
          ],
        }
      : {}),
  };
  const orderBy = pickOrderBy(p, ["expenseDate", "expenseCode", "title", "amount", "paymentMode", "approvalStatus"], { expenseDate: "desc" });
  const [rows, total] = await Promise.all([
    req.tenantDb.expense.findMany({
      where,
      include: { category: true, branch: { select: { id: true, name: true, branchCode: true } }, subBranch: { select: { id: true, name: true } } },
      orderBy,
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.expense.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createExpenses = asyncHandler(async (req, res) => {
  const b = z.object({
    branchId: z.string().uuid(),
    subBranchId: z.string().uuid().optional().nullable(),
    categoryId: z.string().uuid().optional().nullable(),
    categoryName: z.string().min(2).optional().nullable(),
    projectId: z.string().uuid().optional().nullable(),
    engagementId: z.string().uuid().optional().nullable(),
    financialAccountId: z.string().uuid().optional().nullable(),
    title: z.string().min(2),
    amount: z.coerce.number().positive(),
    gstInputAmount: z.coerce.number().min(0).default(0),
    expenseDate: z.string().default(() => new Date().toISOString().slice(0, 10)),
    paymentMode: z.string().min(2).default("UPI"),
    vendorName: z.string().optional().nullable(),
    notes: z.string().optional().nullable(),
  }).parse({
    ...req.body,
    categoryId: req.body.categoryId || null,
    categoryName: req.body.categoryName || null,
    subBranchId: req.body.subBranchId || null,
    projectId: req.body.projectId || null,
    engagementId: req.body.engagementId || null,
    financialAccountId: req.body.financialAccountId || null,
  });

  await assertBranchAccess(req, b.branchId, b.subBranchId);
  let resolvedCategoryId = b.categoryId || null;
  if (!resolvedCategoryId) {
    const desiredName = (b.categoryName || (b.projectId ? "Project Expense" : "General Expense")).trim();
    let cat = await req.tenantDb.expenseCategory.findFirst({ where: { scopeKey: "COMPANY", name: desiredName } });
    if (!cat) {
      cat = await req.tenantDb.expenseCategory.create({ data: { name: desiredName, scopeKey: "COMPANY", isPersonal: false, ownerUserId: null } });
    }
    resolvedCategoryId = cat.id;
  }
  const expenseCode = await nextDocumentNumber(req.tenantDb, { docType: "EXPENSE", prefix: "EXP", financialYear: getFinancialYear(), branchId: b.branchId });
  const rule = await req.tenantDb.approvalRule.findUnique({ where: { actionCode: "EXPENSE_CLAIM" } });
  const needsApproval = rule?.isActive && (!rule.thresholdAmount || b.amount >= Number(rule.thresholdAmount)) && !req.user!.isSuperAdmin;
  const billFileUrl = req.file ? toPublicUploadUrl("expenses", req.file.filename) : null;

  const expense = await req.tenantDb.$transaction(async (tx) => {
    const exp = await tx.expense.create({
      data: {
        branchId: b.branchId,
        subBranchId: b.subBranchId ?? null,
        categoryId: resolvedCategoryId,
        projectId: b.projectId ?? null,
        engagementId: b.engagementId ?? null,
        title: b.title,
        amount: b.amount,
        gstInputAmount: b.gstInputAmount,
        expenseDate: new Date(b.expenseDate),
        paymentMode: b.paymentMode,
        vendorName: b.vendorName ?? null,
        billFileUrl,
        notes: b.notes ?? null,
        expenseCode,
        approvalStatus: needsApproval ? ExpenseApprovalStatus.PENDING_APPROVAL : ExpenseApprovalStatus.APPROVED,
        approvedById: needsApproval ? null : req.user!.sub,
      },
    });
    if (needsApproval) {
      await tx.approvalRequest.create({
        data: { actionCode: "EXPENSE_CLAIM", entityType: "Expense", entityId: exp.id, requestedById: req.user!.sub, requestSummary: `Expense ${exp.expenseCode}: ₹${exp.amount} (${exp.title})` },
      });
    } else if (b.financialAccountId) {
      const acc = await tx.financialAccount.findUnique({ where: { id: b.financialAccountId } });
      if (acc) {
        const nextBal = round2(Number(acc.currentBalance) - b.amount);
        await tx.financialAccount.update({ where: { id: acc.id }, data: { currentBalance: nextBal } });
        await tx.accountTransaction.create({
          data: { accountId: acc.id, entryType: LedgerEntryType.DEBIT, amount: b.amount, balanceAfter: nextBal, referenceType: "Expense", referenceId: exp.id, paymentMode: b.paymentMode, remarks: `${exp.expenseCode}: ${exp.title}` },
        });
      }
    }
    return exp;
  });
  return sendSuccess(res, expense, "Expense recorded", 201);
});

export const updateExpenses = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.expense.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Expense not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);
  const { expenseDate, ...rest } = req.body;
  const updated = await req.tenantDb.expense.update({
    where: { id: existing.id },
    data: { ...rest, ...(expenseDate ? { expenseDate: new Date(expenseDate) } : {}) },
  });
  return sendSuccess(res, updated, "Expense updated");
});

export const deleteExpenses = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.expense.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Expense not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);
  return sendSuccess(
    res,
    await softDeleteEntity(req.tenantDb, { moduleCode: "EXPENSES", entityType: "Expense", entityId: existing.id, displayTitle: `${existing.expenseCode} — ${existing.title}`, deletedById: req.user!.sub }),
    "Expense moved to Recycle Bin"
  );
});
