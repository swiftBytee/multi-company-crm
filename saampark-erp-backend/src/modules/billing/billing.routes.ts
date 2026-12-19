import { Router } from "express";
import { z } from "zod";
import {
  BillingCycleUnit, BillingTaxType, CommissionBasis, DiscountType, EarningSourceType,
  EarningStatus, ExpenseApprovalStatus, FinancialAccountType, InstallmentScheduleMode,
  InstallmentStatus, InvoiceSourceType, InvoiceStatus, LedgerEntryType, PayoutType,
  Prisma, ReferralCommissionStatus, ReferralScope, RenewalFrequency, ServiceType,
  VerifiableDocType,
} from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { applyHeaderDiscount, computeLineTax, nextDocumentNumber, round2 } from "../../shared/finance";
import { addCycles, getFinancialYear } from "../../shared/date";
import { buildVerifyUrl, generateQrDataUrl, registerPublicQrDocument } from "../../shared/qr";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { validateBody } from "../../shared/middleware/validate";
import { syncProjectCommissionEligibility } from "../projects/project.routes";

const router = Router();
router.use(requireAuth);

interface InvoicePaymentSplit {
  installmentNo: number;
  label: string;
  dueDate: string;
  amount: number;
  paidAmount: number;
  status: "UNPAID" | "PARTIAL" | "PAID";
  notes?: string | null;
}

function allocatePaidToSplits(rawSchedule: unknown, totalPaid: number): InvoicePaymentSplit[] | null {
  if (!Array.isArray(rawSchedule) || rawSchedule.length === 0) return null;
  let remaining = round2(Math.max(0, totalPaid));
  return rawSchedule.map((entry, idx) => {
    const item = entry as Partial<InvoicePaymentSplit>;
    const amt = round2(Number(item.amount || 0));
    const paid = round2(Math.min(amt, remaining));
    remaining = round2(Math.max(0, remaining - paid));
    const status: "UNPAID" | "PARTIAL" | "PAID" =
      paid >= amt - 0.01 && amt > 0 ? "PAID" : paid > 0 ? "PARTIAL" : "UNPAID";
    return {
      installmentNo: Number(item.installmentNo || idx + 1),
      label: String(item.label || `Installment #${idx + 1}`),
      dueDate: String(item.dueDate || ""),
      amount: amt,
      paidAmount: paid,
      status,
      notes: item.notes ?? null,
    };
  });
}

const PROJECT_CATEGORY_SLUGS = new Set([
  "website-development",
  "software-development",
  "android-ios-application",
]);

const SUBSCRIPTION_DM_CATEGORY_SLUGS = new Set([
  "digital-marketing",
  "domain-service",
  "cloud-service",
  "maintenance-service",
  "cloud-and-maintenance-service",
]);

const LEGAL_CATEGORY_SLUGS = new Set(["legal-compliance-services"]);

const PROJECT_KEYWORD_RE = /\b(website|web\s*app|web\s*dev|software|mobile\s*app|android|ios|erp|crm|portal|ecommerce|e-commerce)\b/i;
const DM_KEYWORD_RE = /\b(digital\s*marketing|seo|smm|meta\s*ads|google\s*ads|reel|social\s*media|retainer|hosting|domain|cloud|maintenance|amc)\b/i;
const LEGAL_KEYWORD_RE = /\b(itr|gst\s*filing|trade\s*license|trademark|roc|fssai|msme|udyam|incorporation|audit)\b/i;

// --- Multi-Source Billable Entities for a Client (Projects, DM/Subscriptions, Quotations, Legal, Tasks) ---
router.get("/billable-sources/:clientId", asyncHandler(async (req, res) => {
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
      include: { category: { select: { name: true } }, plans: true },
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
}));

// --- Invoices (GST vs Non-GST + Multi-Source + Billing-Side Referral Controls) ---
router.get("/invoices", requirePermission("INVOICES", "canView", { allowClientPortal: true }), asyncHandler(async (req, res) => {
  const where = {
    deletedAt: null,
    ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId } : {}),
    ...(req.query.billingType ? { billingType: String(req.query.billingType) as BillingTaxType } : {}),
    ...(req.query.clientId ? { clientId: String(req.query.clientId) } : {}),
    ...(req.query.isReferred === "true" ? { isReferred: true } : {}),
  };
  return sendSuccess(res, await req.tenantDb.invoice.findMany({
    where,
    include: {
      client: { select: { id: true, companyName: true, gstin: true } },
      billingProfile: { select: { id: true, profileName: true, gstLayoutStyle: true, nonGstLayoutStyle: true } },
      referredByUser: { select: { id: true, fullName: true, email: true } },
      project: { select: { id: true, projectCode: true, title: true } },
      engagement: { select: { id: true, engagementCode: true, service: { select: { name: true } } } },
      quotation: { select: { id: true, quotationNo: true } },
      legalRecord: { select: { id: true, recordCode: true, title: true } },
      items: true,
      receipts: true,
    },
    orderBy: { createdAt: "desc" },
  }));
}));

router.get("/invoices/:id", asyncHandler(async (req, res) => {
  const inv = await req.tenantDb.invoice.findUnique({
    where: { id: req.params.id },
    include: {
      client: true,
      branch: true,
      subBranch: true,
      billingProfile: true,
      referredByUser: { select: { id: true, fullName: true, email: true } },
      project: { select: { id: true, projectCode: true, title: true } },
      engagement: { select: { id: true, engagementCode: true, service: { select: { name: true } } } },
      quotation: { select: { id: true, quotationNo: true } },
      legalRecord: { select: { id: true, recordCode: true, title: true } },
      installments: { orderBy: { installmentNo: "asc" } },
      items: { include: { service: { select: { id: true, name: true } }, deliverableTask: { select: { id: true, code: true, name: true } } } },
      receipts: { orderBy: { paidAt: "desc" } },
    },
  });
  if (!inv || inv.deletedAt) throw new AppError(404, "Invoice not found");
  if (req.user!.linkedClientId && inv.clientId !== req.user!.linkedClientId) throw new AppError(403, "Access denied");
  const docTypeKey = inv.billingType === BillingTaxType.GST ? "GST_INVOICE" : "NON_GST_INVOICE";
  const verifyUrl = await buildVerifyUrl(req.tenantDb, docTypeKey, inv.invoiceNo, inv.publicVerifyToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  return sendSuccess(res, { ...inv, verifyUrl, qrDataUrl });
}));

router.post("/invoices/:id/cancel", requireAdminOrSuperAdmin, validateBody(z.object({ reason: z.string().min(3) })), asyncHandler(async (req, res) => {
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
    return u;
  });
  return sendSuccess(res, updated, "Invoice cancelled");
}));

router.get("/receipts", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.paymentReceipt.findMany({
    where: {
      ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId } : {}),
      ...(req.query.invoiceId ? { invoiceId: String(req.query.invoiceId) } : {}),
    },
    include: {
      client: { select: { id: true, companyName: true } },
      invoice: { select: { id: true, invoiceNo: true, billingType: true } },
      collectedBy: { select: { id: true, fullName: true } },
    },
    orderBy: { paidAt: "desc" },
    take: 200,
  }));
}));

router.post("/invoices", requireAdminOrSuperAdmin, validateBody(z.object({
  sourceType: z.nativeEnum(InvoiceSourceType).default(InvoiceSourceType.DIRECT),
  billingType: z.nativeEnum(BillingTaxType),
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  billingProfileId: z.string().uuid(),
  clientId: z.string().uuid(),
  engagementId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  quotationId: z.string().uuid().optional().nullable(),
  legalRecordId: z.string().uuid().optional().nullable(),
  legalRenewalId: z.string().uuid().optional().nullable(),
  installmentIds: z.array(z.string().uuid()).optional(),
  autoProvisionDelivery: z.boolean().default(true),
  deliveryAssigneeUserId: z.string().uuid().optional().nullable(),
  deliveryAssigneeTeamId: z.string().uuid().optional().nullable(),
  paymentSplits: z.array(z.object({
    label: z.string().min(1),
    dueDate: z.string().min(8),
    amount: z.coerce.number().positive(),
    notes: z.string().optional(),
  })).optional(),
  dueDate: z.string(),
  discountType: z.nativeEnum(DiscountType).default(DiscountType.FLAT),
  discountValue: z.coerce.number().min(0).default(0),
  notes: z.string().optional(),
  // Billing-Side Referral Controls
  isReferred: z.boolean().default(false),
  referredByUserId: z.string().uuid().optional().nullable(),
  externalReferrerName: z.string().optional().nullable(),
  externalReferrerPhone: z.string().optional().nullable(),
  referralScope: z.nativeEnum(ReferralScope).default(ReferralScope.FIRST_INVOICE_ONLY),
  referralBasis: z.nativeEnum(CommissionBasis).default(CommissionBasis.GRAND_TOTAL),
  referralCommissionType: z.nativeEnum(PayoutType).optional().nullable(),
  referralCommissionRate: z.coerce.number().min(0).optional().nullable(),
  referralNotes: z.string().optional(),
  items: z.array(z.object({
    itemType: z.enum(["SERVICE", "PROJECT", "DIGITAL_MARKETING", "LEGAL", "CUSTOM"]).default("CUSTOM"),
    serviceId: z.string().uuid().optional().nullable(),
    deliverableTaskId: z.string().uuid().optional().nullable(),
    description: z.string().min(1),
    hsnSacCode: z.string().optional(),
    quantity: z.coerce.number().int().positive().default(1),
    unitRate: z.coerce.number().min(0),
    discountAmount: z.coerce.number().min(0).default(0),
    gstRate: z.coerce.number().min(0).max(28).default(18),
  })).min(1),
})), asyncHandler(async (req, res) => {
  const b = req.body;
  const [profile, client] = await Promise.all([
    req.tenantDb.billingDesignProfile.findUnique({ where: { id: b.billingProfileId } }),
    req.tenantDb.client.findUnique({ where: { id: b.clientId } }),
  ]);
  if (!profile) throw new AppError(404, "Billing design profile not found");
  if (!client) throw new AppError(404, "Client not found");

  let subtotal = 0, cgst = 0, sgst = 0, igst = 0;
  const computedItems = b.items.map((it: {
    itemType?: string; serviceId?: string | null; deliverableTaskId?: string | null;
    description: string; hsnSacCode?: string;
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
    return { ...it, ...line };
  });

  const discountAmount = applyHeaderDiscount(subtotal, b.discountType, b.discountValue);
  const rawTotal = subtotal - discountAmount + cgst + sgst + igst;
  const grandTotal = Math.round(rawTotal);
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

    // 1. Auto-create Digital Marketing / Subscription Engagement
    if (shouldAutoEngagement && autoEngagementCode) {
      const firstDm = dmLines[0];
      const dmSrvId = firstDm.serviceId || fallbackDmService?.id;
      if (dmSrvId) {
        const startDt = new Date();
        const endDt = addCycles(startDt, BillingCycleUnit.MONTHLY, 1);
        const dmContractVal = round2(dmLines.reduce((s: number, it: { totalAmount: number }) => s + Number(it.totalAmount), 0));
        const dmTaxable = round2(dmLines.reduce((s: number, it: { taxableAmount: number }) => s + Number(it.taxableAmount), 0));
        const eng = await tx.serviceEngagement.create({
          data: {
            engagementCode: autoEngagementCode,
            branchId: b.branchId,
            subBranchId: b.subBranchId ?? null,
            clientId: b.clientId,
            serviceId: dmSrvId,
            billingType: b.billingType,
            billingCycle: BillingCycleUnit.MONTHLY,
            scheduleMode: InstallmentScheduleMode.SUBSCRIPTION_ADVANCE,
            totalServiceCycles: 1,
            advanceCyclesPaid: 0,
            unitCyclePrice: dmTaxable || dmContractVal,
            gstRate: b.billingType === BillingTaxType.GST ? Number(firstDm.gstRate || 18) : 0,
            totalContractValue: dmContractVal,
            serviceStartDate: startDt,
            serviceEndDate: endDt,
            paymentClearTargetDate: new Date(b.dueDate),
          },
        });
        const cycle = await tx.serviceCycle.create({
          data: {
            engagementId: eng.id,
            cycleNumber: 1,
            cycleLabel: `Month 1 (${startDt.toLocaleString("en-IN", { month: "short", year: "numeric" })})`,
            periodStart: startDt,
            periodEnd: endDt,
          },
        });
        await tx.cycleCommissionVerification.create({ data: { cycleId: cycle.id } });
        for (const dl of dmLines) {
          await tx.cycleDeliverable.create({
            data: {
              cycleId: cycle.id,
              taskMasterId: dl.deliverableTaskId ?? null,
              title: dl.description,
              targetCount: Math.max(1, Number(dl.quantity || 1)),
              unitLabel: "Nos",
              assignedToUserId: b.deliveryAssigneeUserId ?? null,
              assignedTeamId: b.deliveryAssigneeTeamId ?? null,
              dueDate: endDt,
            },
          });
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

  const verifyUrl = await buildVerifyUrl(req.tenantDb, docTypeKey, created.invoiceNo, created.publicVerifyToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  return sendSuccess(res, { ...created, verifyUrl, qrDataUrl, autoCreated }, "Invoice created", 201);
}));

// Manage/Update Referral Attribution on an Existing Invoice
router.patch("/invoices/:id/referral", requireAdminOrSuperAdmin, validateBody(z.object({
  isReferred: z.boolean(),
  referredByUserId: z.string().uuid().optional().nullable(),
  externalReferrerName: z.string().optional().nullable(),
  referralCommissionType: z.nativeEnum(PayoutType).optional().nullable(),
  referralCommissionRate: z.coerce.number().min(0).optional().nullable(),
  referralCommissionStatus: z.nativeEnum(ReferralCommissionStatus).optional(),
  referralNotes: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const inv = await req.tenantDb.invoice.findUnique({ where: { id: req.params.id } });
  if (!inv) throw new AppError(404, "Invoice not found");
  if (inv.referralCommissionStatus === "PAID" && !req.user!.isSuperAdmin) {
    throw new AppError(403, "Paid referral commission can only be adjusted by Super Admin");
  }
  const updated = await req.tenantDb.invoice.update({ where: { id: inv.id }, data: req.body });
  return sendSuccess(res, updated, "Invoice referral details updated");
}));

// --- Record Single OR Multi-Row Split Payment Receipts (Auto-updates Invoice, Split Schedule, Bank Ledgers, QR, Project & Referral Commissions!) ---
const receiptSplitRowSchema = z.object({
  amount: z.coerce.number().positive(),
  paymentMode: z.string().min(2),
  transactionId: z.string().optional(),
  chequeNo: z.string().optional(),
  bankName: z.string().optional(),
  financialAccountId: z.string().uuid().optional().nullable(),
  notes: z.string().optional(),
});

router.post("/receipts", requireAdminOrSuperAdmin, validateBody(z.object({
  invoiceId: z.string().uuid(),
  // Multi-row split payment support
  splits: z.array(receiptSplitRowSchema).min(1).optional(),
  // Single-row backward-compatible fields
  amount: z.coerce.number().positive().optional(),
  paymentMode: z.string().min(2).optional(),
  transactionId: z.string().optional(),
  chequeNo: z.string().optional(),
  bankName: z.string().optional(),
  financialAccountId: z.string().uuid().optional().nullable(),
  notes: z.string().optional(),
})), asyncHandler(async (req, res) => {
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

  return sendSuccess(
    res,
    { ...receipts[0], receipts, count: receipts.length, totalRecorded: totalPayingNow, balanceDue: newDue, invoiceStatus: newStatus },
    `${receipts.length > 1 ? `${receipts.length} split payments` : "Payment"} recorded (Balance due: ₹${newDue})`,
    201
  );
}));

// --- Financial Accounts & Ledger ---
router.get("/accounts", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.financialAccount.findMany({
    include: { transactions: { orderBy: { transactionDate: "desc" }, take: 20 } },
  }));
}));

router.post("/accounts", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  accountName: z.string().min(2),
  accountType: z.nativeEnum(FinancialAccountType).default(FinancialAccountType.BANK),
  bankName: z.string().optional(),
  accountNumber: z.string().optional(),
  ifscCode: z.string().optional(),
  upiId: z.string().optional(),
  openingBalance: z.coerce.number().default(0),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.financialAccount.create({
    data: { ...req.body, currentBalance: req.body.openingBalance },
  }), "Financial account created", 201);
}));

// --- Expense Categories (Company vs Personal Zero-Preload Scopes) & Expenses ---
router.get("/expense-categories", asyncHandler(async (req, res) => {
  const isPersonal = req.query.isPersonal === "true";
  const scopeKey = isPersonal ? `USER:${req.user!.sub}` : "COMPANY";
  return sendSuccess(res, await req.tenantDb.expenseCategory.findMany({ where: { scopeKey }, orderBy: { name: "asc" } }));
}));

router.post("/expense-categories", validateBody(z.object({
  name: z.string().min(2),
  isPersonal: z.boolean().default(false),
})), asyncHandler(async (req, res) => {
  const scopeKey = req.body.isPersonal ? `USER:${req.user!.sub}` : "COMPANY";
  return sendSuccess(res, await req.tenantDb.expenseCategory.create({
    data: { name: req.body.name, scopeKey, isPersonal: req.body.isPersonal, ownerUserId: req.body.isPersonal ? req.user!.sub : null },
  }), "Expense category created", 201);
}));

router.get("/expenses", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.expense.findMany({
    where: { deletedAt: null },
    include: { category: true, branch: { select: { name: true } } },
    orderBy: { expenseDate: "desc" },
  }));
}));

router.post("/expenses", requirePermission("EXPENSES", "canCreate"), validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  categoryId: z.string().uuid(),
  projectId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  amount: z.coerce.number().positive(),
  gstInputAmount: z.coerce.number().min(0).default(0),
  expenseDate: z.string(),
  paymentMode: z.string().min(2),
  vendorName: z.string().optional(),
  notes: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const expenseCode = await nextDocumentNumber(req.tenantDb, { docType: "EXPENSE", prefix: "EXP", financialYear: getFinancialYear(), branchId: req.body.branchId });
  const rule = await req.tenantDb.approvalRule.findUnique({ where: { actionCode: "EXPENSE_CLAIM" } });
  const needsApproval = rule?.isActive && (!rule.thresholdAmount || req.body.amount >= Number(rule.thresholdAmount)) && !req.user!.isSuperAdmin;

  const expense = await req.tenantDb.expense.create({
    data: {
      ...req.body,
      expenseCode,
      expenseDate: new Date(req.body.expenseDate),
      approvalStatus: needsApproval ? ExpenseApprovalStatus.PENDING_APPROVAL : ExpenseApprovalStatus.APPROVED,
      approvedById: needsApproval ? null : req.user!.sub,
    },
  });
  if (needsApproval) {
    await req.tenantDb.approvalRequest.create({
      data: {
        actionCode: "EXPENSE_CLAIM",
        entityType: "Expense",
        entityId: expense.id,
        requestedById: req.user!.sub,
        requestSummary: `Expense ${expense.expenseCode}: ₹${expense.amount} (${expense.title})`,
      },
    });
  }
  return sendSuccess(res, expense, "Expense recorded", 201);
}));

export default router;
