import {
  BillingCycleUnit,
  BillingTaxType,
  CrmEntityType,
  DiscountType,
  EmailPurpose,
  EngagementStatus,
  InstallmentScheduleMode,
  InvoiceIssuanceMode,
  InvoiceSourceType,
  InvoiceStatus,
  LedgerEntryType,
  LegalComplianceStatus,
  Prisma,
  PrismaClient,
  ProjectStatus,
  PublicOrderStatus,
  ReminderChannel,
  ReminderType,
  RenewalFrequency,
  ServiceDeliveryTarget,
  ServiceType,
  VerifiableDocType,
} from "@prisma/client";
import { AppError } from "../../shared/errors";
import { env } from "../../config/env";
import { applyHeaderDiscount, computeLineTax, nextDocumentNumber, round2 } from "../../shared/finance";
import { addCycles, getFinancialYear } from "../../shared/date";
import { generatePortalPassword, hashPassword, slugify } from "../../shared/crypto";
import { resolveIndianStateCode } from "../../shared/indianStates";
import { buildVerifyUrl, registerPublicQrDocument } from "../../shared/qr";
import { dispatchMultiChannelMessage } from "../../shared/comms";
import { syncEngagementReminders, syncInvoiceReminders, upsertReminderTracker } from "../../core/reminders/reminder.service";
import { logActivity } from "../../core/audit-files/activity.service";

export interface CartLineInput {
  serviceId: string;
  planId?: string | null;
  quantity: number;
}

export interface ResolvedCartLine {
  serviceId: string;
  serviceCode: string;
  serviceName: string;
  serviceType: ServiceType;
  deliveryTarget: ServiceDeliveryTarget;
  deliveryDays: number | null;
  categoryId: string;
  categorySlug: string;
  planId: string | null;
  planName: string | null;
  billingCycle: BillingCycleUnit;
  hsnSacCode: string | null;
  unitLabel: string;
  quantity: number;
  unitRate: number;
  setupFee: number;
  discountAmount: number;
  taxableAmount: number;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
}

export interface FulfillmentArtifact {
  module: ServiceDeliveryTarget;
  entityType: "Project" | "ServiceEngagement" | "LegalComplianceRecord" | "Invoice";
  id: string;
  code: string;
  title: string;
  href: string;
  serviceName: string;
}

export function inferDeliveryTarget(srv: {
  deliveryTarget?: ServiceDeliveryTarget | null;
  serviceType: ServiceType;
  category?: { slug?: string | null; name?: string | null } | null;
}): ServiceDeliveryTarget {
  if (srv.deliveryTarget) return srv.deliveryTarget;
  const catText = `${srv.category?.slug || ""} ${srv.category?.name || ""}`.toLowerCase();
  if (/legal|compliance|gst|itr|trademark|license|roc|mca|tax|iso/.test(catText)) {
    return ServiceDeliveryTarget.LEGAL_COMPLIANCE;
  }
  if (/digital|marketing|seo|smm|ads|social|meta|google/.test(catText)) {
    return ServiceDeliveryTarget.SUBSCRIPTION_DM;
  }
  if (/domain|cloud|server|hosting|amc|maintenance/.test(catText)) {
    return ServiceDeliveryTarget.SUBSCRIPTION_RETAINER;
  }
  if (srv.serviceType === ServiceType.SUBSCRIPTION) {
    return ServiceDeliveryTarget.SUBSCRIPTION_DM;
  }
  return ServiceDeliveryTarget.PROJECT;
}

export function toPublicServiceSlug(srv: { slug?: string | null; code: string; name: string }): string {
  return srv.slug || slugify(srv.name) || srv.code.toLowerCase();
}

export async function resolveDefaultBranchAndProfile(db: PrismaClient, preferredBranchId?: string | null) {
  const [branch, settings] = await Promise.all([
    preferredBranchId
      ? db.branch.findUnique({ where: { id: preferredBranchId } })
      : db.branch.findFirst({ where: { isActive: true }, orderBy: [{ isHeadOffice: "desc" }, { createdAt: "asc" }] }),
    db.companyGeneralSetting.findFirst(),
  ]);
  const resolvedBranch =
    branch ??
    (await db.branch.findFirst({ where: { isActive: true }, orderBy: [{ isHeadOffice: "desc" }, { createdAt: "asc" }] }));

  const profile = await db.billingDesignProfile.findFirst({
    where: resolvedBranch ? { OR: [{ branchId: resolvedBranch.id }, { branchId: null }] } : {},
    orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
  });
  return { branch: resolvedBranch, profile, settings };
}

export async function findPublicService(db: PrismaClient, slugOrId: string, includeUnpublished = false) {
  const clean = slugOrId.trim();
  const baseWhere = {
    isActive: true,
    ...(includeUnpublished ? {} : { isPublishedOnWeb: true }),
  };
  const includeShape = {
    category: { select: { id: true, name: true, slug: true, icon: true } },
    plans: {
      where: { isActive: true },
      include: {
        discountRules: { where: { isActive: true }, orderBy: { minCycles: "asc" as const } },
        deliverableTemplates: {
          include: { taskMaster: { select: { id: true, code: true, name: true, description: true, defaultUnitLabel: true } } },
          orderBy: { sortOrder: "asc" as const },
        },
      },
      orderBy: { basePrice: "asc" as const },
    },
    _count: { select: { engagements: true, invoiceItems: true } },
  };

  let srv = await db.serviceMaster.findFirst({
    where: {
      ...baseWhere,
      OR: [{ id: clean }, { slug: clean.toLowerCase() }, { code: clean.toUpperCase() }],
    },
    include: includeShape,
  });

  if (!srv) {
    const all = await db.serviceMaster.findMany({ where: baseWhere, include: includeShape });
    srv = all.find((x) => toPublicServiceSlug(x) === clean.toLowerCase()) ?? null;
  }
  return srv;
}

export async function computeAuthoritativeCart(
  db: PrismaClient,
  input: {
    items: CartLineInput[];
    billingType?: BillingTaxType;
    customerState?: string | null;
    customerStateCode?: string | null;
    paymentOption?: "FULL" | "SPLIT_50_50";
    preferredBranchId?: string | null;
    allowUnpublished?: boolean;
  }
) {
  const { branch, profile, settings } = await resolveDefaultBranchAndProfile(db, input.preferredBranchId);
  if (!branch || !profile) throw new AppError(500, "Company billing profile or branch not configured");

  const billingType: BillingTaxType = input.billingType ?? BillingTaxType.GST;
  const customerStateCode =
    input.customerStateCode?.trim() ||
    resolveIndianStateCode(input.customerState) ||
    profile.stateCode;

  const lines: ResolvedCartLine[] = [];
  let subtotal = 0, discountTotal = 0, cgst = 0, sgst = 0, igst = 0;

  for (const item of input.items) {
    const srv = await findPublicService(db, item.serviceId, Boolean(input.allowUnpublished));
    if (!srv) throw new AppError(404, `Service '${item.serviceId}' not found or unpublished`, "RESOURCE_NOT_FOUND");

    const plan = item.planId
      ? srv.plans.find((p) => p.id === item.planId) ?? null
      : srv.plans[0] ?? null;
    if (!plan) {
      throw new AppError(400, `Service '${srv.name}' does not have an active purchasable pricing plan`, "NO_ACTIVE_PLAN");
    }

    const qty = Math.max(1, item.quantity);
    const unitRate = Number(plan.basePrice);
    const setupFee = Number(plan.setupFee || 0);
    const grossLine = round2(unitRate * qty + setupFee);

    let lineDisc = 0;
    const matchedRule = plan.discountRules
      .filter((r) => qty >= r.minCycles && (r.maxCycles === null || qty <= r.maxCycles))
      .sort((a, b) => b.minCycles - a.minCycles)[0];
    if (matchedRule) {
      lineDisc = applyHeaderDiscount(grossLine, matchedRule.discountType, Number(matchedRule.discountValue));
    }

    const effectiveUnitRate = round2(unitRate + (qty === 1 ? setupFee : setupFee / qty));
    const tax = computeLineTax({
      billingType,
      quantity: qty,
      unitRate: effectiveUnitRate,
      discountAmount: lineDisc,
      gstRate: Number(srv.gstRate || 18),
      issuerStateCode: profile.stateCode,
      placeOfSupplyStateCode: customerStateCode,
    });

    subtotal = round2(subtotal + tax.taxableAmount);
    discountTotal = round2(discountTotal + lineDisc);
    cgst = round2(cgst + tax.cgstAmount);
    sgst = round2(sgst + tax.sgstAmount);
    igst = round2(igst + tax.igstAmount);

    lines.push({
      serviceId: srv.id,
      serviceCode: srv.code,
      serviceName: srv.name,
      serviceType: srv.serviceType,
      deliveryTarget: inferDeliveryTarget(srv),
      deliveryDays: srv.deliveryDays ?? null,
      categoryId: srv.category.id,
      categorySlug: srv.category.slug,
      planId: plan.id,
      planName: plan.name,
      billingCycle: plan.billingCycle,
      hsnSacCode: billingType === BillingTaxType.NON_GST ? null : (srv.hsnSacCode || "998314"),
      unitLabel: plan.billingCycle === "MONTHLY" ? "Monthly" : plan.billingCycle === "YEARLY" ? "Yearly" : "Project",
      quantity: qty,
      unitRate: effectiveUnitRate,
      setupFee,
      discountAmount: lineDisc,
      taxableAmount: tax.taxableAmount,
      gstRate: tax.gstRate,
      cgstAmount: tax.cgstAmount,
      sgstAmount: tax.sgstAmount,
      igstAmount: tax.igstAmount,
      totalAmount: tax.totalAmount,
    });
  }

  const rawTotal = subtotal + cgst + sgst + igst;
  const grandTotal = Math.round(rawTotal);
  if (grandTotal <= 0) throw new AppError(400, "Order total must be greater than ₹0", "ZERO_TOTAL_ORDER");
  const roundOffAmount = round2(grandTotal - rawTotal);
  const paymentOption = input.paymentOption === "SPLIT_50_50" ? "SPLIT_50_50" : "FULL";
  const payableNowAmount = paymentOption === "SPLIT_50_50" ? round2(grandTotal / 2) : grandTotal;

  return {
    branch,
    profile,
    settings,
    billingType,
    customerStateCode,
    paymentOption,
    lines,
    subtotal,
    discountAmount: discountTotal,
    cgstAmount: cgst,
    sgstAmount: sgst,
    igstAmount: igst,
    roundOffAmount,
    grandTotal,
    payableNowAmount,
  };
}

/**
 * Complete-Circle Fulfillment Engine:
 * Atomically provisions Client + Portal Login + Invoice + Payment Receipt + Financial Account Credit + Public QRs
 * AND creates EVERY purchased service's delivery entity across Projects, Digital Marketing Subscriptions,
 * Retainers/Cloud/AMC, and Legal & Compliance modules!
 */
export async function fulfillPublicOrder(
  db: PrismaClient,
  orderId: string,
  options: {
    actorUserId: string;
    branchId?: string | null;
    subBranchId?: string | null;
    financialAccountId?: string | null;
    assignedToUserId?: string | null;
    assignedTeamId?: string | null;
    paymentMode?: string;
    paymentReference?: string | null;
    amountReceived?: number;
    deliveryTargetOverrides?: Record<number, ServiceDeliveryTarget>;
    adminNotes?: string | null;
    sendClientEmail?: boolean;
  }
) {
  const order = await db.publicPurchaseOrder.findUnique({ where: { id: orderId } });
  if (!order) throw new AppError(404, "E-Commerce order not found", "ORDER_NOT_FOUND");
  if (order.status === PublicOrderStatus.CONFIRMED_FULFILLED) {
    throw new AppError(400, "Order is already confirmed & fulfilled", "ORDER_ALREADY_FULFILLED");
  }
  if (order.status === PublicOrderStatus.CANCELLED || order.status === PublicOrderStatus.REJECTED) {
    throw new AppError(400, `Cannot confirm a ${order.status.toLowerCase()} order`, "ORDER_CLOSED");
  }

  const targetBranchId = options.branchId || order.branchId;
  const targetSubBranchId = options.subBranchId !== undefined ? options.subBranchId : order.subBranchId;
  const { branch, profile, settings } = await resolveDefaultBranchAndProfile(db, targetBranchId);
  if (!branch || !profile) throw new AppError(500, "Target company branch or billing profile missing");

  const rawLines = (Array.isArray(order.itemsJson) ? order.itemsJson : []) as unknown as ResolvedCartLine[];
  if (rawLines.length === 0) throw new AppError(400, "Order contains no items");

  const lines = rawLines.map((l, idx) => ({
    ...l,
    deliveryTarget: options.deliveryTargetOverrides?.[idx] ?? l.deliveryTarget ?? inferDeliveryTarget({ serviceType: l.serviceType, category: { slug: l.categorySlug } }),
  }));

  const fy = getFinancialYear();
  const isGst = order.billingType === BillingTaxType.GST;
  const grandTotal = Number(order.grandTotal);
  const paidNow = round2(
    options.amountReceived !== undefined && options.amountReceived > 0
      ? Math.min(grandTotal, options.amountReceived)
      : Number(order.payableNowAmount)
  );
  const balanceDue = round2(Math.max(0, grandTotal - paidNow));
  const invStatus = balanceDue <= 0.01 ? InvoiceStatus.PAID : paidNow > 0 ? InvoiceStatus.PARTIALLY_PAID : InvoiceStatus.UNPAID;
  const payMode = options.paymentMode || order.paymentMode || "UPI";
  const payRef = options.paymentReference || order.paymentReference || order.gatewayPaymentId || `WEB-${order.orderNo}`;

  const existingClient = await db.client.findFirst({
    where: { deletedAt: null, OR: [{ email: order.email }, { phone: order.phone }] },
  });

  // Pre-generate all document numbers cleanly before the transaction
  const newClientCode = existingClient
    ? null
    : await nextDocumentNumber(db, { docType: "CLIENT", prefix: "CL", financialYear: fy, branchId: branch.id, subBranchId: targetSubBranchId });

  const invoiceNo = await nextDocumentNumber(db, {
    docType: isGst ? "GST_INVOICE" : "NON_GST_INVOICE",
    prefix: isGst ? profile.gstInvoicePrefix : profile.nonGstInvoicePrefix,
    financialYear: fy,
    branchId: branch.id,
    subBranchId: targetSubBranchId,
  });

  const receiptNo = paidNow > 0
    ? await nextDocumentNumber(db, { docType: "RECEIPT", prefix: "RCP", financialYear: fy, branchId: branch.id, subBranchId: targetSubBranchId })
    : null;

  const lineCodes: Array<string | null> = [];
  for (const l of lines) {
    if (l.deliveryTarget === ServiceDeliveryTarget.PROJECT) {
      lineCodes.push(await nextDocumentNumber(db, { docType: "PROJECT", prefix: "PRJ", financialYear: fy, branchId: branch.id, subBranchId: targetSubBranchId }));
    } else if (l.deliveryTarget === ServiceDeliveryTarget.SUBSCRIPTION_DM || l.deliveryTarget === ServiceDeliveryTarget.SUBSCRIPTION_RETAINER) {
      lineCodes.push(await nextDocumentNumber(db, { docType: "ENGAGEMENT", prefix: "ENG", financialYear: fy, branchId: branch.id, subBranchId: targetSubBranchId }));
    } else if (l.deliveryTarget === ServiceDeliveryTarget.LEGAL_COMPLIANCE) {
      lineCodes.push(await nextDocumentNumber(db, { docType: "LEGAL", prefix: "LGL", financialYear: fy, branchId: branch.id, subBranchId: targetSubBranchId }));
    } else {
      lineCodes.push(null);
    }
  }

  const generatedPortalPass = !existingClient || !existingClient.portalPasswordHash ? generatePortalPassword(10) : null;
  const createdEngagementIds: string[] = [];
  const createdLegalRecords: Array<{ id: string; recordCode: string; title: string; dueOrExpiryDate: Date; branchId: string; subBranchId: string | null; assignedToUserId: string | null }> = [];

  const result = await db.$transaction(async (tx) => {
    // 1. Upsert Client + Activate 360° Client Portal Login
    let client = existingClient;
    if (!client) {
      client = await tx.client.create({
        data: {
          clientCode: newClientCode!,
          branchId: branch.id,
          subBranchId: targetSubBranchId ?? null,
          entityType: order.companyName && order.companyName !== order.customerName ? CrmEntityType.ORGANIZATION : CrmEntityType.INDIVIDUAL,
          companyName: order.companyName || order.customerName,
          primaryContact: order.customerName,
          phone: order.phone,
          whatsappPhone: order.whatsappPhone || order.phone,
          email: order.email,
          gstin: order.gstin,
          billingAddress: order.billingAddress,
          city: order.city,
          state: order.state,
          stateCode: order.stateCode,
          pincode: order.pincode,
          portalEnabled: true,
          portalPasswordHash: generatedPortalPass ? hashPassword(generatedPortalPass) : null,
        },
      });
    } else if (!client.portalEnabled || generatedPortalPass) {
      client = await tx.client.update({
        where: { id: client.id },
        data: {
          portalEnabled: true,
          ...(generatedPortalPass ? { portalPasswordHash: hashPassword(generatedPortalPass) } : {}),
        },
      });
    }

    await tx.tenantUserRef.upsert({
      where: { masterUserId: `client:${client.id}` },
      update: { fullName: client.primaryContact, email: order.email, phone: client.phone, linkedClientId: client.id, isActive: true },
      create: { masterUserId: `client:${client.id}`, fullName: client.primaryContact, email: order.email, phone: client.phone, linkedClientId: client.id, isSuperAdmin: false, isActive: true },
    });

    // 2. Complete-Circle Fulfillment for EVERY Line Item in the Order!
    const artifacts: FulfillmentArtifact[] = [];
    let primaryProjectId: string | null = null;
    let primaryEngagementId: string | null = null;
    let primaryLegalRecordId: string | null = null;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const code = lineCodes[i];

      if (l.deliveryTarget === ServiceDeliveryTarget.PROJECT && code) {
        const deadlineDays = l.deliveryDays ?? 30;
        const proj = await tx.project.create({
          data: {
            projectCode: code,
            branchId: branch.id,
            subBranchId: targetSubBranchId ?? null,
            clientId: client.id,
            title: `${l.serviceName}${l.planName ? ` (${l.planName})` : ""}`,
            description: `Confirmed E-Commerce Order ${order.orderNo}${order.notes ? `\nClient Notes: ${order.notes}` : ""}`,
            startDate: new Date(),
            deadlineDate: new Date(Date.now() + deadlineDays * 86400000),
            status: ProjectStatus.IN_PROGRESS,
            milestones: {
              create: [
                { title: "Kickoff & Requirements Confirmation", dueDate: new Date(Date.now() + 3 * 86400000), sortOrder: 1 },
                { title: "Core Build / Implementation", dueDate: new Date(Date.now() + Math.max(7, Math.round(deadlineDays * 0.65)) * 86400000), sortOrder: 2 },
                { title: "QA Review & Final Handover", dueDate: new Date(Date.now() + deadlineDays * 86400000), sortOrder: 3 },
              ],
            },
          },
        });
        if (options.assignedToUserId || options.assignedTeamId) {
          await tx.projectAssignment.create({
            data: {
              projectId: proj.id,
              userId: options.assignedToUserId ?? null,
              teamId: options.assignedTeamId ?? null,
              roleInProj: "Project Lead",
              assignedById: options.actorUserId,
            },
          });
        }
        if (!primaryProjectId) primaryProjectId = proj.id;
        artifacts.push({
          module: ServiceDeliveryTarget.PROJECT,
          entityType: "Project",
          id: proj.id,
          code: proj.projectCode,
          title: proj.title,
          href: `/projects/${proj.id}`,
          serviceName: l.serviceName,
        });
      } else if (
        (l.deliveryTarget === ServiceDeliveryTarget.SUBSCRIPTION_DM || l.deliveryTarget === ServiceDeliveryTarget.SUBSCRIPTION_RETAINER) &&
        code
      ) {
        const startDt = new Date();
        const cycleUnit = l.billingCycle === BillingCycleUnit.ONE_TIME ? BillingCycleUnit.MONTHLY : l.billingCycle;
        const endDt = addCycles(startDt, cycleUnit, l.quantity);
        const isRetainer = l.deliveryTarget === ServiceDeliveryTarget.SUBSCRIPTION_RETAINER;
        const domainOrServerMeta = isRetainer
          ? ({
              isComplimentary: false,
              offerType: "DOMAIN_AND_SERVER",
              title: `${l.serviceName}${l.planName ? ` — ${l.planName}` : ""}`,
              postFreeRenewalPrice: l.unitRate,
              renewalBillingCycle: cycleUnit === BillingCycleUnit.MONTHLY ? "MONTHLY" : "YEARLY",
              sourceOrderNo: order.orderNo,
            } as Prisma.InputJsonValue)
          : undefined;

        const eng = await tx.serviceEngagement.create({
          data: {
            engagementCode: code,
            branchId: branch.id,
            subBranchId: targetSubBranchId ?? null,
            clientId: client.id,
            serviceId: l.serviceId,
            planId: l.planId,
            billingType: order.billingType,
            billingCycle: cycleUnit,
            scheduleMode: InstallmentScheduleMode.SUBSCRIPTION_ADVANCE,
            invoiceMode: InvoiceIssuanceMode.CONSOLIDATED,
            totalServiceCycles: l.quantity,
            advanceCyclesPaid: invStatus === InvoiceStatus.PAID ? l.quantity : 1,
            unitCyclePrice: l.unitRate,
            setupFee: l.setupFee,
            discountAmount: l.discountAmount,
            gstRate: l.gstRate,
            totalContractValue: l.totalAmount,
            serviceStartDate: startDt,
            serviceEndDate: endDt,
            status: EngagementStatus.ACTIVE,
            ...(domainOrServerMeta !== undefined ? { domainOrServerMeta } : {}),
          },
        });

        const planTemplates = l.planId
          ? await tx.planDeliverableTemplate.findMany({ where: { planId: l.planId }, include: { taskMaster: true }, orderBy: { sortOrder: "asc" } })
          : [];

        const cyc = await tx.serviceCycle.create({
          data: {
            engagementId: eng.id,
            cycleNumber: 1,
            cycleLabel: `Cycle 1 (${startDt.toLocaleString("en-IN", { month: "short", year: "numeric" })})`,
            periodStart: startDt,
            periodEnd: addCycles(startDt, cycleUnit, 1),
            status: "IN_PROGRESS",
          },
        });

        if (planTemplates.length > 0) {
          await tx.cycleDeliverable.createMany({
            data: planTemplates.map((tpl) => ({
              cycleId: cyc.id,
              taskMasterId: tpl.taskMasterId,
              title: tpl.customTitle || tpl.taskMaster.name,
              targetCount: tpl.targetCount,
              unitLabel: tpl.unitLabel || tpl.taskMaster.defaultUnitLabel,
              assignedToUserId: options.assignedToUserId ?? null,
              assignedTeamId: options.assignedTeamId ?? null,
              instructions: tpl.instructions,
              dueDate: cyc.periodEnd,
            })),
          });
        }

        createdEngagementIds.push(eng.id);
        if (!primaryEngagementId) primaryEngagementId = eng.id;
        artifacts.push({
          module: l.deliveryTarget,
          entityType: "ServiceEngagement",
          id: eng.id,
          code: eng.engagementCode,
          title: `${l.serviceName}${l.planName ? ` (${l.planName})` : ""}`,
          href: `/engagements/${eng.id}`,
          serviceName: l.serviceName,
        });
      } else if (l.deliveryTarget === ServiceDeliveryTarget.LEGAL_COMPLIANCE && code) {
        // Auto-match LegalDocCategory linked to this service or create a fallback category cleanly
        let legalCat = await tx.legalDocCategory.findFirst({
          where: { OR: [{ defaultServiceId: l.serviceId }, { isActive: true }] },
          orderBy: { createdAt: "asc" },
        });
        if (!legalCat) {
          legalCat = await tx.legalDocCategory.create({
            data: {
              name: l.serviceName,
              code: `LGC-${l.serviceCode}`.slice(0, 24),
              defaultServiceId: l.serviceId,
              description: "Auto-created from E-Commerce Legal Service fulfillment",
            },
          });
        }

        const dueDt = new Date(Date.now() + (l.deliveryDays ?? 30) * 86400000);
        const rec = await tx.legalComplianceRecord.create({
          data: {
            recordCode: code,
            clientId: client.id,
            branchId: branch.id,
            subBranchId: targetSubBranchId ?? null,
            categoryId: legalCat.id,
            serviceId: l.serviceId,
            title: `${l.serviceName}${l.planName ? ` — ${l.planName}` : ""}`,
            dueOrExpiryDate: dueDt,
            renewalFrequency: l.billingCycle === BillingCycleUnit.YEARLY ? RenewalFrequency.YEARLY : RenewalFrequency.ONE_TIME,
            reminderEnabled: true,
            reminderOffsetsJson: [30, 15, 7, 3, 1, 0],
            assignedToUserId: options.assignedToUserId ?? null,
            status: LegalComplianceStatus.DOCS_PENDING,
            remarks: `Confirmed E-Commerce Order ${order.orderNo}`,
          },
        });

        createdLegalRecords.push({
          id: rec.id,
          recordCode: rec.recordCode,
          title: rec.title,
          dueOrExpiryDate: rec.dueOrExpiryDate,
          branchId: rec.branchId,
          subBranchId: rec.subBranchId,
          assignedToUserId: rec.assignedToUserId,
        });
        if (!primaryLegalRecordId) primaryLegalRecordId = rec.id;
        artifacts.push({
          module: ServiceDeliveryTarget.LEGAL_COMPLIANCE,
          entityType: "LegalComplianceRecord",
          id: rec.id,
          code: rec.recordCode,
          title: rec.title,
          href: "/legal-services",
          serviceName: l.serviceName,
        });
      }
    }

    // 3. Create GST / Non-GST Invoice linked to provisioned modules
    const firstLine = lines[0];
    const sourceType: InvoiceSourceType = primaryProjectId
      ? InvoiceSourceType.PROJECT
      : primaryEngagementId
        ? InvoiceSourceType.SUBSCRIPTION_DM
        : primaryLegalRecordId
          ? InvoiceSourceType.LEGAL_SERVICE
          : InvoiceSourceType.DIRECT;

    const dueDate = balanceDue > 0 ? new Date(Date.now() + 15 * 86400000) : new Date();
    const paymentScheduleJson =
      order.paymentOption === "SPLIT_50_50"
        ? ([
            { installmentNo: 1, label: "50% Kickoff Advance", dueDate: new Date().toISOString().slice(0, 10), amount: paidNow, paidAmount: paidNow, status: "PAID", notes: `Verified Order ${order.orderNo}` },
            { installmentNo: 2, label: "50% On Delivery", dueDate: dueDate.toISOString().slice(0, 10), amount: balanceDue, paidAmount: 0, status: "UNPAID", notes: null },
          ] as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull;

    const inv = await tx.invoice.create({
      data: {
        sourceType,
        billingType: order.billingType,
        invoiceNo,
        branchId: branch.id,
        subBranchId: targetSubBranchId ?? null,
        billingProfileId: profile.id,
        clientId: client.id,
        primaryCategoryId: firstLine?.categoryId ?? null,
        projectId: primaryProjectId,
        engagementId: primaryEngagementId,
        legalRecordId: primaryLegalRecordId,
        dueDate,
        placeOfSupplyStateCode: order.stateCode ?? profile.stateCode,
        subtotal: order.subtotal,
        discountType: DiscountType.FLAT,
        discountValue: 0,
        discountAmount: 0,
        cgstAmount: order.cgstAmount,
        sgstAmount: order.sgstAmount,
        igstAmount: order.igstAmount,
        roundOffAmount: order.roundOffAmount,
        grandTotal: order.grandTotal,
        amountPaid: paidNow,
        balanceDue,
        status: invStatus,
        paymentScheduleJson,
        notes: `E-Commerce Order ${order.orderNo}${options.adminNotes ? ` • ${options.adminNotes}` : order.notes ? ` • ${order.notes}` : ""}`,
        items: {
          create: lines.map((l) => ({
            itemType:
              l.deliveryTarget === ServiceDeliveryTarget.SUBSCRIPTION_DM || l.deliveryTarget === ServiceDeliveryTarget.SUBSCRIPTION_RETAINER
                ? "DIGITAL_MARKETING"
                : l.deliveryTarget === ServiceDeliveryTarget.LEGAL_COMPLIANCE
                  ? "LEGAL"
                  : l.deliveryTarget === ServiceDeliveryTarget.PROJECT
                    ? "PROJECT"
                    : "SERVICE",
            serviceId: l.serviceId,
            description: `${l.serviceName}${l.planName ? ` — ${l.planName}` : ""}`,
            hsnSacCode: l.hsnSacCode,
            unitLabel: l.unitLabel,
            quantity: l.quantity,
            unitRate: l.unitRate,
            discountAmount: l.discountAmount,
            taxableAmount: l.taxableAmount,
            gstRate: l.gstRate,
            cgstAmount: l.cgstAmount,
            sgstAmount: l.sgstAmount,
            igstAmount: l.igstAmount,
            totalAmount: l.totalAmount,
          })),
        },
      },
    });

    // 4. Create Payment Receipt + Credit Financial Account
    let receipt: { id: string; receiptNo: string; publicVerifyToken: string; paidAt: Date; paymentMode: string } | null = null;
    if (paidNow > 0 && receiptNo) {
      receipt = await tx.paymentReceipt.create({
        data: {
          receiptNo,
          branchId: branch.id,
          clientId: client.id,
          invoiceId: inv.id,
          collectedById: options.actorUserId,
          amount: paidNow,
          paymentMode: payMode,
          transactionId: payRef,
          notes: `Verified E-Commerce Order ${order.orderNo} (${order.gateway})`,
        },
      });

      const account = options.financialAccountId
        ? await tx.financialAccount.findUnique({ where: { id: options.financialAccountId } })
        : await tx.financialAccount.findFirst({
            where: { branchId: branch.id, isActive: true, ...(isGst ? { isDefaultGst: true } : { isDefaultNonGst: true }) },
          });

      if (account) {
        const nextBal = round2(Number(account.currentBalance) + paidNow);
        await tx.financialAccount.update({ where: { id: account.id }, data: { currentBalance: nextBal } });
        await tx.accountTransaction.create({
          data: {
            accountId: account.id,
            entryType: LedgerEntryType.CREDIT,
            amount: paidNow,
            balanceAfter: nextBal,
            referenceType: "PaymentReceipt",
            referenceId: receipt.id,
            paymentMode: payMode,
            transactionRef: payRef,
            remarks: `E-Commerce Order ${order.orderNo} (${client.companyName})`,
          },
        });
      }

      await registerPublicQrDocument(tx, {
        docType: VerifiableDocType.PAYMENT_RECEIPT,
        documentNumber: receipt.receiptNo,
        verifyToken: receipt.publicVerifyToken,
        entityId: receipt.id,
        branchId: branch.id,
        holderName: client.companyName,
        issuedDate: receipt.paidAt,
        isValid: true,
        statusLabel: "VERIFIED PAYMENT",
        metaSummaryJson: { invoiceNo: inv.invoiceNo, amount: paidNow, paymentMode: receipt.paymentMode },
      });
    }

    await registerPublicQrDocument(tx, {
      docType: isGst ? VerifiableDocType.GST_INVOICE : VerifiableDocType.NON_GST_INVOICE,
      documentNumber: inv.invoiceNo,
      verifyToken: inv.publicVerifyToken,
      entityId: inv.id,
      branchId: branch.id,
      holderName: client.companyName,
      issuedDate: inv.invoiceDate,
      isValid: true,
      statusLabel: invStatus,
      metaSummaryJson: { billingType: inv.billingType, grandTotal: Number(inv.grandTotal), balanceDue: Number(inv.balanceDue) },
    });

    // 5. Update PublicPurchaseOrder as CONFIRMED_FULFILLED with complete fulfillmentSummaryJson
    const updatedOrder = await tx.publicPurchaseOrder.update({
      where: { id: order.id },
      data: {
        branchId: branch.id,
        subBranchId: targetSubBranchId ?? null,
        clientId: client.id,
        invoiceId: inv.id,
        receiptId: receipt?.id ?? null,
        projectId: primaryProjectId,
        engagementId: primaryEngagementId,
        legalRecordId: primaryLegalRecordId,
        amountReceived: paidNow,
        paymentMode: payMode,
        paymentReference: payRef,
        status: PublicOrderStatus.CONFIRMED_FULFILLED,
        verifiedById: options.actorUserId,
        verifiedAt: new Date(),
        paidAt: order.paidAt ?? new Date(),
        portalCredentialsSent: Boolean(options.sendClientEmail ?? true),
        fulfillmentSummaryJson: artifacts as unknown as Prisma.InputJsonValue,
        notes: options.adminNotes ? `${order.notes ? order.notes + "\n" : ""}Admin Verification: ${options.adminNotes}` : order.notes,
      },
    });

    return { order: updatedOrder, client, inv, receipt, artifacts };
  });

  // Post-commit reminder sync & notifications
  await syncInvoiceReminders(db, result.inv.id);
  for (const eid of createdEngagementIds) {
    await syncEngagementReminders(db, eid);
  }
  for (const lrec of createdLegalRecords) {
    await upsertReminderTracker(db, {
      reminderType: ReminderType.LEGAL_COMPLIANCE_EXPIRY,
      entityType: "LegalComplianceRecord",
      entityId: lrec.id,
      branchId: lrec.branchId,
      subBranchId: lrec.subBranchId,
      ownerUserId: lrec.assignedToUserId,
      title: `${lrec.title} (${lrec.recordCode})`,
      targetDate: lrec.dueOrExpiryDate,
      channels: [ReminderChannel.EMAIL, ReminderChannel.IN_APP],
      scheduleOffsets: [30, 15, 7, 3, 1, 0],
      overdueRepeatDays: 3,
    });
  }

  await logActivity(db, {
    userId: options.actorUserId,
    moduleCode: "ECOMMERCE",
    action: "CONFIRM_FULFILL",
    entityType: "PublicPurchaseOrder",
    entityId: result.order.id,
    description: `Verified payment ₹${paidNow} & fulfilled order ${result.order.orderNo} (${result.artifacts.map((a) => `${a.entityType}:${a.code}`).join(", ")})`,
  });

  const coName = settings?.companyName || "Saampark Tech";
  const clientPortalUrl = `${env.ERP_FRONTEND_URL.replace(/\/+$/, "")}/client-login`;
  const receiptVerifyUrl = result.receipt
    ? await buildVerifyUrl(db, "PAYMENT_RECEIPT", result.receipt.receiptNo, result.receipt.publicVerifyToken)
    : null;

  if (options.sendClientEmail !== false) {
    const provisionedSummary = result.artifacts.map((a) => `<li><b>${a.entityType}:</b> ${a.code} — ${a.title}</li>`).join("");
    void dispatchMultiChannelMessage(db, {
      branchId: branch.id,
      subBranchId: targetSubBranchId ?? null,
      purpose: EmailPurpose.BILLING_INVOICE,
      toEmail: order.email,
      toPhone: order.whatsappPhone || order.phone,
      recipientName: order.customerName,
      subject: `Order Confirmed (${order.orderNo}) & Client Portal Active — ${coName}`,
      htmlBody: `<p>Dear ${order.customerName},</p><p>Your payment of <b style="color:#047857;">₹${paidNow.toLocaleString("en-IN")}</b> for order <b>${order.orderNo}</b> has been verified by ${coName}!</p><ul><li><b>Invoice No:</b> ${result.inv.invoiceNo}</li>${result.receipt ? `<li><b>Receipt No:</b> ${result.receipt.receiptNo}${receiptVerifyUrl ? ` (<a href="${receiptVerifyUrl}">Verify QR</a>)` : ""}</li>` : ""}${provisionedSummary}<li><b>Client Portal:</b> <a href="${clientPortalUrl}">${clientPortalUrl}</a> (Email: <code>${order.email}</code>${generatedPortalPass ? ` | Password: <code>${generatedPortalPass}</code>` : ""})</li></ul>`,
      textBody: `Order ${order.orderNo} confirmed with ${coName}! Payment Rs.${paidNow.toLocaleString("en-IN")} verified (Invoice ${result.inv.invoiceNo}). Client Portal: ${clientPortalUrl}`,
      templateCode: "PUBLIC_ORDER_CONFIRMED",
      entityType: "PublicPurchaseOrder",
      entityId: order.id,
      sentByUserId: options.actorUserId,
    });
  }

  return {
    orderNo: result.order.orderNo,
    status: result.order.status,
    paidAt: result.order.paidAt,
    verifiedAt: result.order.verifiedAt,
    client: { id: result.client.id, clientCode: result.client.clientCode, companyName: result.client.companyName },
    invoice: { id: result.inv.id, invoiceNo: result.inv.invoiceNo, status: result.inv.status, balanceDue: balanceDue.toFixed(2) },
    receipt: result.receipt ? { id: result.receipt.id, receiptNo: result.receipt.receiptNo, verifyUrl: receiptVerifyUrl } : null,
    provisioned: result.artifacts,
    clientPortal: {
      loginUrl: clientPortalUrl,
      email: order.email,
      ...(generatedPortalPass ? { temporaryPassword: generatedPortalPass } : {}),
    },
  };
}
