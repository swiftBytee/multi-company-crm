import { BillingCycleUnit, BillingTaxType, EmailPurpose, LeadStatus, QuotationStatus, SalesDocType, VerifiableDocType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { buildDateRangeFilter, mergeDateRanges, parsePagination, pickOrderBy, sendPaginated } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { applyHeaderDiscount, nextDocumentNumber, round2 } from "../../shared/finance";
import { getFinancialYear, parseFinancialYearRange } from "../../shared/date";
import { buildVerifyUrl, generateQrDataUrl, registerPublicQrDocument } from "../../shared/qr";
import { dispatchTenantEmail } from "../../shared/mailer";
import { assertBranchAccess, buildBranchScopeWhere } from "../../shared/middleware/branchScope";
import { softDeleteEntity } from "../../core/audit-files/recycleBin.service";

// --- Public Email Action Links (Client Accept / Revise / Reject from Email) ---
export const getPublicQuotations = asyncHandler(async (req, res) => {
  const q = await req.tenantDb.quotation.findUnique({
    where: { publicActionToken: req.params.token },
    include: { items: { include: { service: true, plan: true } }, comments: { orderBy: { createdAt: "asc" } }, billingProfile: true, client: true, lead: true },
  });
  if (!q) throw new AppError(404, "Quotation link invalid or expired");
  return sendSuccess(res, q);
});

export const respondPublicQuotations = asyncHandler(async (req, res) => {
  const q = await req.tenantDb.quotation.findUnique({
    where: { publicActionToken: req.params.token },
    include: { lead: true, client: true },
  });
  if (!q) throw new AppError(404, "Quotation link invalid");

  const statusMap = {
    ACCEPT: QuotationStatus.ACCEPTED,
    REQUEST_REVISION: QuotationStatus.REVISED,
    REJECT: QuotationStatus.REJECTED,
  } as const;
  const action = req.body.action as keyof typeof statusMap;
  const nextStatus = statusMap[action];

  const updated = await req.tenantDb.$transaction(async (tx) => {
    const saved = await tx.quotation.update({
      where: { id: q.id },
      data: {
        status: nextStatus,
        clientRemarks: req.body.remarks ?? q.clientRemarks,
        ...(action === "ACCEPT"
          ? { acceptedAt: new Date(), acceptedBySource: "EMAIL_LINK", acceptedByIp: req.ip ?? null }
          : {}),
      },
    });
    await tx.quotationComment.create({
      data: {
        quotationId: q.id,
        authorType: "CLIENT",
        authorName: req.body.authorName || q.client?.primaryContact || q.lead?.primaryContact || "Client",
        actionTaken: action,
        message: req.body.remarks || `Client chose ${action}`,
      },
    });
    if (action === "ACCEPT" && q.leadId && q.lead && q.lead.status !== LeadStatus.WON) {
      await tx.lead.update({
        where: { id: q.leadId },
        data: { status: LeadStatus.WON, isLocked: true, lockedReason: "Won: Client accepted quotation via email link", lockedAt: new Date() },
      });
      await tx.leadStageHistory.create({
        data: { leadId: q.leadId, fromStatus: q.lead.status, toStatus: LeadStatus.WON, remarks: `Accepted quotation ${q.quotationNo} via email` },
      });
    }
    return saved;
  });

  return sendSuccess(res, updated, `Quotation ${nextStatus.toLowerCase()}`);
});

export const listQuotations = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "createdAt" });
  const branchWhere = req.user!.linkedClientId ? {} : await buildBranchScopeWhere(req);
  const fyRange = parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null);
  const dateRange = mergeDateRanges(fyRange, buildDateRangeFilter(p));
  const where = {
    deletedAt: null,
    ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId } : {}),
    ...branchWhere,
    ...(req.query.docType ? { docType: String(req.query.docType) as SalesDocType } : {}),
    ...(req.query.status ? { status: String(req.query.status) as QuotationStatus } : {}),
    ...(dateRange ? { createdAt: dateRange } : {}),
    ...(p.search
      ? {
          OR: [
            { quotationNo: { contains: p.search } },
            { client: { companyName: { contains: p.search } } },
            { lead: { businessName: { contains: p.search } } },
          ],
        }
      : {}),
  };
  const orderBy = pickOrderBy(p, ["createdAt", "quotationNo", "validUntil", "grandTotal", "status"], { createdAt: "desc" });
  const [rows, total] = await Promise.all([
    req.tenantDb.quotation.findMany({
      where,
      include: {
        items: { include: { service: { select: { name: true } }, plan: { select: { name: true } } } },
        client: { select: { id: true, companyName: true, email: true } },
        lead: { select: { id: true, businessName: true, email: true } },
        invoices: { select: { id: true, invoiceNo: true, status: true } },
        comments: { orderBy: { createdAt: "desc" } },
      },
      orderBy,
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.quotation.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const getQuotationsById = asyncHandler(async (req, res) => {
  const q = await req.tenantDb.quotation.findUnique({
    where: { id: req.params.id },
    include: {
      items: { include: { service: { include: { category: { select: { name: true } } } }, plan: true } },
      branch: true,
      subBranch: true,
      billingProfile: true,
      client: true,
      lead: true,
      invoices: { select: { id: true, invoiceNo: true, status: true } },
      comments: { orderBy: { createdAt: "asc" } },
      createdBy: { select: { id: true, fullName: true } },
    },
  });
  if (!q || q.deletedAt) throw new AppError(404, "Quotation not found");
  if (req.user!.linkedClientId && q.clientId !== req.user!.linkedClientId) {
    throw new AppError(403, "Access denied to this quotation");
  }
  if (!req.user!.linkedClientId) await assertBranchAccess(req, q.branchId, q.subBranchId);
  const verifyUrl = await buildVerifyUrl(req.tenantDb, q.docType, q.quotationNo, q.publicVerifyToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  return sendSuccess(res, { ...q, verifyUrl, qrDataUrl });
});

export const createQuotations = asyncHandler(async (req, res) => {
  const { items, ...header } = req.body;
  await assertBranchAccess(req, header.branchId, header.subBranchId);
  let subtotal = 0;
  let taxAmount = 0;

  const computedItems = items.map((it: {
    serviceId: string; planId?: string | null; description: string; billingCycle: BillingCycleUnit;
    durationCycles: number; advanceCycles: number; unitPrice: number; setupFee: number;
    discountAmount: number; gstRate: number; customTasksJson?: Array<Record<string, unknown>>;
  }) => {
    const gross = round2(it.unitPrice * it.durationCycles + it.setupFee - it.discountAmount);
    const rate = header.billingType === BillingTaxType.NON_GST ? 0 : it.gstRate;
    const itemTax = round2((Math.max(0, gross) * rate) / 100);
    subtotal = round2(subtotal + Math.max(0, gross));
    taxAmount = round2(taxAmount + itemTax);
    return {
      ...it,
      gstRate: rate,
      lineTotal: round2(Math.max(0, gross) + itemTax),
    };
  });

  const discAmt = applyHeaderDiscount(subtotal, header.discountType, header.discountValue);
  const grandTotal = round2(subtotal - discAmt + taxAmount);
  const prefix = header.docType === SalesDocType.ESTIMATE ? "EST" : "QTN";
  const quotationNo = await nextDocumentNumber(req.tenantDb, { docType: header.docType, prefix, financialYear: getFinancialYear(), branchId: header.branchId, subBranchId: header.subBranchId });

  // Check Super Admin Approval threshold on discount percentage
  const discPct = subtotal > 0 ? (discAmt / subtotal) * 100 : 0;
  const rule = await req.tenantDb.approvalRule.findUnique({ where: { actionCode: "QUOTATION_DISCOUNT" } });
  const needsApproval = rule?.isActive && rule.thresholdAmount && discPct > Number(rule.thresholdAmount) && !req.user!.isSuperAdmin;

  const linkedInv = header.invoiceId
    ? await req.tenantDb.invoice.findUnique({ where: { id: header.invoiceId }, select: { id: true, invoiceNo: true, clientId: true } })
    : null;

  const created = await req.tenantDb.$transaction(async (tx) => {
    const q = await tx.quotation.create({
      data: {
        docType: header.docType,
        billingType: header.billingType,
        quotationNo,
        branchId: header.branchId,
        subBranchId: header.subBranchId ?? null,
        billingProfileId: header.billingProfileId ?? null,
        leadId: header.leadId ?? null,
        clientId: header.clientId ?? linkedInv?.clientId ?? null,
        createdById: req.user!.sub,
        validUntil: new Date(header.validUntil),
        subtotal,
        discountType: header.discountType,
        discountValue: header.discountValue,
        discountAmount: discAmt,
        taxAmount,
        grandTotal,
        status: needsApproval ? QuotationStatus.PENDING_APPROVAL : linkedInv ? QuotationStatus.ACCEPTED : QuotationStatus.DRAFT,
        ...(linkedInv ? { acceptedAt: new Date(), acceptedBySource: `ISSUED_AGAINST_${linkedInv.invoiceNo}` } : {}),
        termsNotes: header.termsNotes || (linkedInv ? `Issued against Invoice ${linkedInv.invoiceNo}` : undefined),
        items: { create: computedItems },
      },
      include: { items: true },
    });
    if (linkedInv) {
      await tx.invoice.update({ where: { id: linkedInv.id }, data: { quotationId: q.id } });
    }
    return q;
  });

  await registerPublicQrDocument(req.tenantDb, {
    docType: header.docType === SalesDocType.ESTIMATE ? VerifiableDocType.ESTIMATE : VerifiableDocType.QUOTATION,
    documentNumber: created.quotationNo,
    verifyToken: created.publicVerifyToken,
    entityId: created.id,
    branchId: created.branchId,
    holderName: created.leadId ? "Prospect" : "Client",
    issuedDate: created.createdAt,
    isValid: true,
    statusLabel: created.status,
    metaSummaryJson: { grandTotal: Number(created.grandTotal), billingType: created.billingType },
  });

  if (needsApproval) {
    await req.tenantDb.approvalRequest.create({
      data: {
        actionCode: "QUOTATION_DISCOUNT",
        entityType: "Quotation",
        entityId: created.id,
        requestedById: req.user!.sub,
        requestSummary: `${created.quotationNo} discount ${discPct.toFixed(1)}% exceeds threshold`,
      },
    });
  }

  const verifyUrl = await buildVerifyUrl(req.tenantDb, header.docType, created.quotationNo, created.publicVerifyToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  return sendSuccess(res, { ...created, verifyUrl, qrDataUrl }, `${header.docType} created`, 201);
});

// Send Proposal Email with Accept / Negotiate Action Link
export const sendQuotations = asyncHandler(async (req, res) => {
  const q = await req.tenantDb.quotation.findUnique({ where: { id: req.params.id }, include: { client: true, lead: true } });
  if (!q) throw new AppError(404, "Quotation not found");
  const email = q.client?.email || q.lead?.email;
  if (!email) throw new AppError(400, "No recipient email on linked lead/client");

  const actionBase = (await req.tenantDb.companyGeneralSetting.findFirst())?.publicVerifyBaseUrl?.replace(/\/public\/verify.*$/, "") || "http://localhost:3001";
  const proposalLink = `${actionBase}/proposals/${q.publicActionToken}`;

  const mail = await dispatchTenantEmail(req.tenantDb, {
    branchId: q.branchId,
    subBranchId: q.subBranchId,
    purpose: EmailPurpose.SALES_QUOTATION,
    to: email,
    recipientName: q.client?.primaryContact || q.lead?.primaryContact,
    subject: `Proposal ${q.quotationNo} (Total: ₹${Number(q.grandTotal).toFixed(2)})`,
    html: `<p>Please review your proposal <strong>${q.quotationNo}</strong>.</p><p>Grand Total: <b>₹${Number(q.grandTotal).toFixed(2)}</b></p><p><a href="${proposalLink}">View, Accept or Request Revision</a></p>`,
    templateCode: "PROPOSAL_SENT",
    entityType: "Quotation",
    entityId: q.id,
    sentByUserId: req.user!.sub,
  });

  await req.tenantDb.quotation.update({ where: { id: q.id }, data: { status: QuotationStatus.SENT } });
  if (q.leadId && q.lead && q.lead.status !== LeadStatus.WON) {
    await req.tenantDb.lead.update({ where: { id: q.leadId }, data: { status: LeadStatus.PROPOSAL_SENT } });
    await req.tenantDb.leadStageHistory.create({
      data: { leadId: q.leadId, fromStatus: q.lead.status, toStatus: LeadStatus.PROPOSAL_SENT, changedById: req.user!.sub, remarks: `Sent ${q.quotationNo}` },
    });
  }
  return sendSuccess(res, { mail, proposalLink }, "Proposal emailed");
});

// Client Portal Accept / Comment on Quotation
export const createQuotationsPortalAction = asyncHandler(async (req, res) => {
  const q = await req.tenantDb.quotation.findUnique({ where: { id: req.params.id } });
  if (!q) throw new AppError(404, "Quotation not found");
  if (req.user!.linkedClientId && q.clientId !== req.user!.linkedClientId) {
    throw new AppError(403, "Access denied to this quotation");
  }
  const comment = await req.tenantDb.quotationComment.create({
    data: {
      quotationId: q.id,
      authorType: req.user!.linkedClientId ? "CLIENT" : "STAFF",
      authorName: req.user!.fullName,
      authorUserId: req.user!.sub,
      actionTaken: req.body.action,
      message: req.body.message,
    },
  });
  if (req.body.action === "ACCEPTED") {
    await req.tenantDb.quotation.update({
      where: { id: q.id },
      data: { status: QuotationStatus.ACCEPTED, acceptedAt: new Date(), acceptedBySource: "CLIENT_PORTAL", acceptedByIp: req.ip ?? null },
    });
  } else if (req.body.action === "REQUEST_REVISION") {
    await req.tenantDb.quotation.update({ where: { id: q.id }, data: { status: QuotationStatus.REVISED } });
  } else if (req.body.action === "REJECTED") {
    await req.tenantDb.quotation.update({ where: { id: q.id }, data: { status: QuotationStatus.REJECTED } });
  }
  return sendSuccess(res, comment, "Quotation response recorded");
});

export const updateQuotations = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.quotation.findUnique({ where: { id: req.params.id }, include: { items: true } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Quotation not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);

  const b = req.body;
  const effBillingType = b.billingType ?? existing.billingType;
  const effDiscType = b.discountType ?? existing.discountType;
  const effDiscVal = b.discountValue !== undefined ? Number(b.discountValue) : Number(existing.discountValue);

  let subtotal = Number(existing.subtotal);
  let taxAmount = Number(existing.taxAmount);
  let computedItems: Array<Record<string, unknown>> | null = null;

  if (Array.isArray(b.items)) {
    subtotal = 0;
    taxAmount = 0;
    computedItems = b.items.map((it: {
      serviceId: string; planId?: string | null; description: string; billingCycle: BillingCycleUnit;
      durationCycles: number; advanceCycles: number; unitPrice: number; setupFee: number;
      discountAmount: number; gstRate: number;
    }) => {
      const gross = round2(it.unitPrice * it.durationCycles + it.setupFee - it.discountAmount);
      const rate = effBillingType === BillingTaxType.NON_GST ? 0 : it.gstRate;
      const itemTax = round2((Math.max(0, gross) * rate) / 100);
      subtotal = round2(subtotal + Math.max(0, gross));
      taxAmount = round2(taxAmount + itemTax);
      return { ...it, gstRate: rate, lineTotal: round2(Math.max(0, gross) + itemTax) };
    });
  }

  const discAmt = applyHeaderDiscount(subtotal, effDiscType, effDiscVal);
  const grandTotal = round2(subtotal - discAmt + taxAmount);

  const updated = await req.tenantDb.$transaction(async (tx) => {
    if (computedItems) {
      await tx.quotationItem.deleteMany({ where: { quotationId: existing.id } });
    }
    const q = await tx.quotation.update({
      where: { id: existing.id },
      data: {
        billingType: effBillingType,
        ...(b.validUntil ? { validUntil: new Date(b.validUntil) } : {}),
        discountType: effDiscType,
        discountValue: effDiscVal,
        discountAmount: discAmt,
        subtotal,
        taxAmount,
        grandTotal,
        ...(b.termsNotes !== undefined ? { termsNotes: b.termsNotes } : {}),
        ...(b.status ? { status: b.status } : {}),
        ...(computedItems ? { items: { create: computedItems as never } } : {}),
      },
      include: { items: true },
    });
    await tx.publicQrDocument.updateMany({
      where: { verifyToken: existing.publicVerifyToken },
      data: { statusLabel: q.status, metaSummaryJson: { grandTotal: Number(q.grandTotal), billingType: q.billingType } },
    });
    return q;
  });

  return sendSuccess(res, updated, "Quotation revised & updated");
});

export const deleteQuotations = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.quotation.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Quotation not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);
  return sendSuccess(
    res,
    await softDeleteEntity(req.tenantDb, {
      moduleCode: "QUOTATIONS",
      entityType: "Quotation",
      entityId: existing.id,
      displayTitle: `${existing.quotationNo} (${existing.docType})`,
      deletedById: req.user!.sub,
    }),
    "Quotation moved to Recycle Bin"
  );
});
