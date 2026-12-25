import { EmailPurpose, Prisma, PublicOrderStatus, ServiceDeliveryTarget } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { buildDateRangeFilter, parsePagination, pickOrderBy, sendPaginated } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { env } from "../../config/env";
import { nextDocumentNumber } from "../../shared/finance";
import { getFinancialYear } from "../../shared/date";
import { slugify } from "../../shared/crypto";
import { resolveIndianStateCode } from "../../shared/indianStates";
import { dispatchMultiChannelMessage } from "../../shared/comms";
import { assertBranchAccess, buildBranchOnlyWhere } from "../../shared/middleware/branchScope";
import { toPublicUploadUrl } from "../../shared/middleware/upload";
import { computeAuthoritativeCart, fulfillPublicOrder, inferDeliveryTarget, toPublicServiceSlug } from "./fulfillment.service";

// --- 1. E-Commerce Hub Live Summary KPIs ---
export const listSummary = asyncHandler(async (req, res) => {
  const branchWhere = await buildBranchOnlyWhere(req);
  const [orders, publishedServices, totalServices, websiteEnquiries] = await Promise.all([
    req.tenantDb.publicPurchaseOrder.findMany({
      where: { ...branchWhere },
      select: { status: true, grandTotal: true, amountReceived: true, fulfillmentSummaryJson: true },
    }),
    req.tenantDb.serviceMaster.count({ where: { isActive: true, isPublishedOnWeb: true } }),
    req.tenantDb.serviceMaster.count({ where: { isActive: true } }),
    req.tenantDb.lead.count({ where: { deletedAt: null, source: { contains: "Website" }, ...branchWhere } }),
  ]);

  const awaitingVerification = orders.filter((o) =>
    o.status === PublicOrderStatus.PAYMENT_SUBMITTED || o.status === PublicOrderStatus.PAID_PENDING_FULFILLMENT
  ).length;
  const pendingPayment = orders.filter((o) => o.status === PublicOrderStatus.PENDING_PAYMENT).length;
  const fulfilledOrders = orders.filter((o) => o.status === PublicOrderStatus.CONFIRMED_FULFILLED);
  const confirmedRevenue = fulfilledOrders.reduce((s, o) => s + Number(o.amountReceived || o.grandTotal || 0), 0);
  const provisionedCount = fulfilledOrders.reduce((s, o) => {
    const arr = Array.isArray(o.fulfillmentSummaryJson) ? o.fulfillmentSummaryJson : [];
    return s + arr.length;
  }, 0);

  return sendSuccess(res, {
    totalOrders: orders.length,
    awaitingVerification,
    pendingPayment,
    confirmedOrders: fulfilledOrders.length,
    confirmedRevenue: Math.round(confirmedRevenue * 100) / 100,
    provisionedDeliveriesCount: provisionedCount,
    publishedServices,
    totalServices,
    websiteEnquiries,
    gatewayStatus: {
      razorpayConfigured: Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET),
      autoFulfillEnabled: env.autoFulfillPublicOrders,
      publicBasePath: "/api/v1/public",
    },
  });
});

// --- 2. List All E-Commerce Orders ---
export const listOrders = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "createdAt" });
  const branchWhere = await buildBranchOnlyWhere(req);
  const dateRange = buildDateRangeFilter(p);
  const where = {
    ...branchWhere,
    ...(req.query.status ? { status: String(req.query.status) as PublicOrderStatus } : {}),
    ...(dateRange ? { createdAt: dateRange } : {}),
    ...(p.search
      ? {
          OR: [
            { orderNo: { contains: p.search } },
            { customerName: { contains: p.search } },
            { companyName: { contains: p.search } },
            { email: { contains: p.search } },
            { phone: { contains: p.search } },
            { paymentReference: { contains: p.search } },
          ],
        }
      : {}),
  };
  const orderBy = pickOrderBy(p, ["createdAt", "orderNo", "grandTotal", "status"], { createdAt: "desc" });
  const [rows, total] = await Promise.all([
    req.tenantDb.publicPurchaseOrder.findMany({
      where,
      include: {
        branch: { select: { id: true, branchCode: true, name: true } },
        client: { select: { id: true, clientCode: true, companyName: true } },
        verifiedBy: { select: { id: true, fullName: true, avatarUrl: true } },
      },
      orderBy,
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.publicPurchaseOrder.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

// --- 3. Single Order Detail ---
export const getOrdersById = asyncHandler(async (req, res) => {
  const order = await req.tenantDb.publicPurchaseOrder.findUnique({
    where: { id: req.params.id },
    include: {
      branch: { select: { id: true, branchCode: true, name: true } },
      client: { select: { id: true, clientCode: true, companyName: true, email: true, phone: true } },
      verifiedBy: { select: { id: true, fullName: true, avatarUrl: true } },
    },
  });
  if (!order) throw new AppError(404, "Order not found");
  await assertBranchAccess(req, order.branchId, order.subBranchId);
  return sendSuccess(res, order);
});

// --- 4. Simulate / Log Storefront Order (Test Complete Circle Directly From ERP) ---
export const createOrdersManual = asyncHandler(async (req, res) => {
  const b = req.body;
  const gstinClean = b.gstin ? b.gstin.trim().toUpperCase() : null;
  const derivedStateCode = (gstinClean && gstinClean.length === 15 ? gstinClean.slice(0, 2) : null) || resolveIndianStateCode(b.state) || null;

  const calc = await computeAuthoritativeCart(req.tenantDb, {
    items: b.items,
    billingType: b.billingType,
    customerState: b.state,
    customerStateCode: derivedStateCode,
    paymentOption: b.paymentOption,
    preferredBranchId: b.branchId,
    allowUnpublished: true,
  });

  const orderNo = await nextDocumentNumber(req.tenantDb, {
    docType: "PUBLIC_ORDER",
    prefix: "ORD",
    financialYear: getFinancialYear(),
    branchId: calc.branch.id,
  });

  const hasRef = Boolean(b.paymentReference && b.paymentReference.trim());
  const created = await req.tenantDb.publicPurchaseOrder.create({
    data: {
      orderNo,
      branchId: calc.branch.id,
      customerName: b.customerName.trim(),
      companyName: b.companyName?.trim() || b.customerName.trim(),
      email: b.email.trim().toLowerCase(),
      phone: b.phone.trim(),
      whatsappPhone: b.phone.trim(),
      gstin: gstinClean,
      city: b.city?.trim() || null,
      state: b.state?.trim() || calc.branch.state,
      stateCode: calc.customerStateCode,
      billingType: calc.billingType,
      paymentOption: calc.paymentOption,
      currency: "INR",
      subtotal: calc.subtotal,
      discountAmount: calc.discountAmount,
      cgstAmount: calc.cgstAmount,
      sgstAmount: calc.sgstAmount,
      igstAmount: calc.igstAmount,
      roundOffAmount: calc.roundOffAmount,
      grandTotal: calc.grandTotal,
      payableNowAmount: calc.payableNowAmount,
      amountReceived: hasRef ? calc.payableNowAmount : 0,
      itemsJson: calc.lines as unknown as Prisma.InputJsonValue,
      gateway: "MANUAL_STOREFRONT",
      paymentMode: b.paymentMode || "UPI",
      paymentReference: hasRef ? b.paymentReference.trim() : null,
      status: hasRef ? PublicOrderStatus.PAYMENT_SUBMITTED : PublicOrderStatus.PENDING_PAYMENT,
      paidAt: hasRef ? new Date() : null,
      notes: b.notes?.trim() || null,
    },
  });

  return sendSuccess(res, created, `Storefront order ${created.orderNo} logged — ready for payment verification & confirmation`, 201);
});

// --- 5. VERIFY PAYMENT & CONFIRM COMPLETE-CIRCLE FULFILLMENT (SuperAdmin or Authorized ECOMMERCE Staff!) ---
export const confirmOrders = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.publicPurchaseOrder.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new AppError(404, "Order not found");
  await assertBranchAccess(req, req.body.branchId || existing.branchId, req.body.subBranchId ?? existing.subBranchId);

  const overrides: Record<number, ServiceDeliveryTarget> = {};
  if (req.body.deliveryTargetOverrides) {
    for (const [k, v] of Object.entries(req.body.deliveryTargetOverrides as Record<string, ServiceDeliveryTarget>)) {
      const idx = Number(k);
      if (!Number.isNaN(idx)) overrides[idx] = v;
    }
  }

  const fulfilled = await fulfillPublicOrder(req.tenantDb, existing.id, {
    actorUserId: req.user!.sub,
    branchId: req.body.branchId ?? existing.branchId,
    subBranchId: req.body.subBranchId ?? existing.subBranchId,
    financialAccountId: req.body.financialAccountId ?? null,
    assignedToUserId: req.body.assignedToUserId ?? null,
    assignedTeamId: req.body.assignedTeamId ?? null,
    paymentMode: req.body.paymentMode,
    paymentReference: req.body.paymentReference.trim(),
    amountReceived: req.body.amountReceived,
    deliveryTargetOverrides: overrides,
    adminNotes: req.body.adminNotes ?? null,
    sendClientEmail: req.body.sendClientEmail,
  });

  return sendSuccess(
    res,
    fulfilled,
    `Payment verified & order ${fulfilled.orderNo} fulfilled across ${fulfilled.provisioned.length} delivery module(s)!`
  );
});

// --- 6. Reject Payment Proof ---
export const rejectOrders = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.publicPurchaseOrder.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new AppError(404, "Order not found");
  if (existing.status === PublicOrderStatus.CONFIRMED_FULFILLED) {
    throw new AppError(400, "Cannot reject an already fulfilled order");
  }
  const updated = await req.tenantDb.publicPurchaseOrder.update({
    where: { id: existing.id },
    data: {
      status: PublicOrderStatus.REJECTED,
      verifiedById: req.user!.sub,
      verifiedAt: new Date(),
      rejectionReason: req.body.reason.trim(),
    },
  });

  void dispatchMultiChannelMessage(req.tenantDb, {
    branchId: existing.branchId,
    purpose: EmailPurpose.BILLING_INVOICE,
    toEmail: existing.email,
    toPhone: existing.whatsappPhone || existing.phone,
    recipientName: existing.customerName,
    subject: `Action Required: Payment Verification Issue (${existing.orderNo})`,
    htmlBody: `<p>Dear ${existing.customerName},</p><p>We could not verify the payment submitted for order <b>${existing.orderNo}</b>.</p><p><b>Reason:</b> ${req.body.reason.trim()}</p><p>Please reply with your valid transaction screenshot or contact our accounts team.</p>`,
    textBody: `Payment verification failed for order ${existing.orderNo}. Reason: ${req.body.reason.trim()}. Please contact support.`,
    templateCode: "PUBLIC_ORDER_REJECTED",
    entityType: "PublicPurchaseOrder",
    entityId: existing.id,
    sentByUserId: req.user!.sub,
  });

  return sendSuccess(res, updated, "Order payment rejected & customer notified");
});

// --- 7. Cancel Unfulfilled Order ---
export const cancelOrders = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.publicPurchaseOrder.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new AppError(404, "Order not found");
  if (existing.status === PublicOrderStatus.CONFIRMED_FULFILLED) {
    throw new AppError(400, "Fulfilled orders cannot be cancelled here — manage the linked Invoice/Project directly");
  }
  const updated = await req.tenantDb.publicPurchaseOrder.update({
    where: { id: existing.id },
    data: { status: PublicOrderStatus.CANCELLED },
  });
  return sendSuccess(res, updated, "Order cancelled");
});

// --- 8. Storefront Catalog Management (List + Update + Cover Upload) ---
export const listCatalog = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 12 });
  const where = {
    isActive: true,
    ...(p.search
      ? {
          OR: [
            { name: { contains: p.search } },
            { code: { contains: p.search } },
            { slug: { contains: p.search } },
            { category: { name: { contains: p.search } } },
          ],
        }
      : {}),
  };
  const [services, total] = await Promise.all([
    req.tenantDb.serviceMaster.findMany({
      where,
      include: {
        category: { select: { id: true, name: true, slug: true } },
        plans: { where: { isActive: true }, select: { id: true, name: true, billingCycle: true, basePrice: true, setupFee: true, _count: { select: { deliverableTemplates: true } } }, orderBy: { basePrice: "asc" } },
        _count: { select: { engagements: true, invoiceItems: true } },
      },
      orderBy: [{ isPublishedOnWeb: "desc" }, { isFeatured: "desc" }, { name: "asc" }],
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.serviceMaster.count({ where }),
  ]);

  return sendPaginated(
    res,
    services.map((s) => ({
      ...s,
      resolvedSlug: toPublicServiceSlug(s),
      resolvedDeliveryTarget: inferDeliveryTarget(s),
    })),
    total,
    p
  );
});

export const updateCatalog = asyncHandler(async (req, res) => {
  const b = req.body;
  const cleanSlug = b.slug !== undefined ? (b.slug ? slugify(b.slug) : null) : undefined;
  const updated = await req.tenantDb.serviceMaster.update({
    where: { id: req.params.serviceId },
    data: {
      ...(cleanSlug !== undefined ? { slug: cleanSlug } : {}),
      ...(b.deliveryTarget !== undefined ? { deliveryTarget: b.deliveryTarget } : {}),
      ...(b.shortDescription !== undefined ? { shortDescription: b.shortDescription || null } : {}),
      ...(b.description !== undefined ? { description: b.description || null } : {}),
      ...(b.deliveryDays !== undefined ? { deliveryDays: b.deliveryDays } : {}),
      ...(b.hsnSacCode !== undefined ? { hsnSacCode: b.hsnSacCode || null } : {}),
      ...(b.gstRate !== undefined ? { gstRate: b.gstRate } : {}),
      ...(b.isPublishedOnWeb !== undefined ? { isPublishedOnWeb: b.isPublishedOnWeb } : {}),
      ...(b.isFeatured !== undefined ? { isFeatured: b.isFeatured } : {}),
    },
  });
  return sendSuccess(res, updated, "Storefront service settings updated");
});

export const createCatalogThumbnail = asyncHandler(async (req, res) => {
  if (!req.file) throw new AppError(400, "Cover image file required");
  const url = toPublicUploadUrl("services", req.file.filename);
  const updated = await req.tenantDb.serviceMaster.update({
    where: { id: req.params.serviceId },
    data: { thumbnailUrl: url },
  });
  return sendSuccess(res, updated, "Service cover image uploaded");
});

// --- 9. Public Website Enquiries Feed ---
export const listEnquiries = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "createdAt" });
  const branchWhere = await buildBranchOnlyWhere(req);
  const dateRange = buildDateRangeFilter(p);
  const where = {
    deletedAt: null,
    source: { contains: "Website" },
    ...branchWhere,
    ...(dateRange ? { createdAt: dateRange } : {}),
    ...(p.search
      ? {
          OR: [
            { leadCode: { contains: p.search } },
            { businessName: { contains: p.search } },
            { primaryContact: { contains: p.search } },
            { phone: { contains: p.search } },
            { email: { contains: p.search } },
          ],
        }
      : {}),
  };
  const [leads, total] = await Promise.all([
    req.tenantDb.lead.findMany({
      where,
      include: {
        interestedCat: { select: { name: true } },
        assignedTo: { select: { id: true, fullName: true, avatarUrl: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.lead.count({ where }),
  ]);
  return sendPaginated(res, leads, total, p);
});
