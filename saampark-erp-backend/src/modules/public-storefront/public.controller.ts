import crypto from "crypto";
import { z } from "zod";
import { BillingTaxType, CrmEntityType, EmailPurpose, LeadStatus, Prisma, PublicOrderStatus, ServiceType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { AppError } from "../../shared/errors";
import { env } from "../../config/env";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { getFinancialYear } from "../../shared/date";
import { resolveIndianStateCode } from "../../shared/indianStates";
import { dispatchMultiChannelMessage } from "../../shared/comms";
import { toPublicUploadUrl } from "../../shared/middleware/upload";
import { computeAuthoritativeCart, findPublicService, fulfillPublicOrder, inferDeliveryTarget, resolveDefaultBranchAndProfile, toPublicServiceSlug } from "./fulfillment.service";
import { setPublicCache, setNoStore, sendPublicSuccess, buildSupportedPaymentMethods, computeExclusiveTaxSummary, buildSplitBreakdown } from "./public.service";

// 1. Overview
export const listOverview = asyncHandler(async (req, res) => {
  setPublicCache(res, 60);
  const [settings, hqBranch, servicesCount, categoriesCount, branchesCount, teamCount, deliveredProjects, activeRetainers, certificatesCount] =
    await Promise.all([
      req.tenantDb.companyGeneralSetting.findFirst(),
      req.tenantDb.branch.findFirst({ where: { isActive: true }, orderBy: [{ isHeadOffice: "desc" }, { createdAt: "asc" }] }),
      req.tenantDb.serviceMaster.count({ where: { isActive: true, isPublishedOnWeb: true } }),
      req.tenantDb.serviceCategory.count({ where: { isActive: true } }),
      req.tenantDb.branch.count({ where: { isActive: true } }),
      req.tenantDb.employeeProfile.count({ where: { employmentStatus: "ACTIVE" } }),
      req.tenantDb.project.count({ where: { deletedAt: null, status: "COMPLETED" } }),
      req.tenantDb.serviceEngagement.count({ where: { deletedAt: null, status: "ACTIVE" } }),
      req.tenantDb.clientCertificate.count({ where: { status: "ACTIVE" } }),
    ]);

  return sendPublicSuccess(res, {
    company: {
      name: settings?.legalName || settings?.companyName || "Saampark Technology & Research PVT LTD",
      shortName: settings?.companyName || "Saampark Tech",
      tagline: settings?.tagline || "Full-Stack Software, Cloud, Digital Marketing & Business Automation",
      website: settings?.website || "https://saampark.com",
      logoUrl: settings?.logoUrl || null,
      defaultCurrency: settings?.currencyCode || "INR",
      currencySymbol: settings?.currencySymbol || "₹",
      defaultTimezone: settings?.timezone || "Asia/Kolkata",
      state: hqBranch?.state || "West Bengal",
      stateCode: hqBranch?.stateCode || "19",
      defaultHsnSacCode: "998314",
    },
    stats: {
      publishedServicesCount: servicesCount,
      activeCategoriesCount: categoriesCount,
      activeBranchesCount: branchesCount,
      activeSpecialistsCount: teamCount,
      deliveredProjectsCount: deliveredProjects,
      activeRetainersCount: activeRetainers,
      certificatesIssuedCount: certificatesCount,
    },
    paymentMethods: buildSupportedPaymentMethods(),
  }, "Public company overview retrieved successfully");
});

// 2. Categories
export const listCategories = asyncHandler(async (req, res) => {
  setPublicCache(res, 60);
  const categories = await req.tenantDb.serviceCategory.findMany({
    where: { isActive: true },
    include: { _count: { select: { services: { where: { isActive: true, isPublishedOnWeb: true } } } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return sendPublicSuccess(
    res,
    categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug, icon: c.icon, publishedServicesCount: c._count.services })),
    "Public service categories retrieved successfully"
  );
});

// 3. Services Catalog
export const listServices = asyncHandler(async (req, res) => {
  setPublicCache(res, 60);
  const category = req.query.category ? String(req.query.category).trim() : "";
  const serviceType = req.query.serviceType ? String(req.query.serviceType).trim().toUpperCase() : "";
  const deliveryTarget = req.query.deliveryTarget ? String(req.query.deliveryTarget).trim().toUpperCase() : "";
  const search = req.query.search ? String(req.query.search).trim().toLowerCase() : "";
  const featured = req.query.featured === "true";
  const hasPlans = req.query.hasPlans === "true";
  const sort = req.query.sort ? String(req.query.sort) : "newest";
  const page = Math.max(1, Math.min(500, Number(req.query.page) || 1));
  const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 12));

  const rows = await req.tenantDb.serviceMaster.findMany({
    where: {
      isActive: true,
      isPublishedOnWeb: true,
      ...(featured ? { isFeatured: true } : {}),
      ...(serviceType && ["SUBSCRIPTION", "ONE_TIME", "HYBRID"].includes(serviceType) ? { serviceType: serviceType as ServiceType } : {}),
      ...(category ? { OR: [{ categoryId: category }, { category: { slug: category } }] } : {}),
    },
    include: {
      category: { select: { id: true, name: true, slug: true, icon: true } },
      plans: {
        where: { isActive: true },
        include: { discountRules: { where: { isActive: true }, orderBy: { minCycles: "asc" } }, _count: { select: { deliverableTemplates: true } } },
        orderBy: { basePrice: "asc" },
      },
      _count: { select: { engagements: true, invoiceItems: true } },
    },
    orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }],
  });

  let filtered = rows.filter((s) => {
    if (hasPlans && s.plans.length === 0) return false;
    if (deliveryTarget && inferDeliveryTarget(s) !== deliveryTarget) return false;
    if (search) {
      const hay = `${s.name} ${s.code} ${s.shortDescription || ""} ${s.description || ""} ${s.category.name}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const minPriceOf = (s: typeof filtered[number]) => (s.plans.length > 0 ? Math.min(...s.plans.map((p) => Number(p.basePrice))) : 0);
  if (sort === "price_asc") filtered = [...filtered].sort((a, b) => minPriceOf(a) - minPriceOf(b));
  else if (sort === "price_desc") filtered = [...filtered].sort((a, b) => minPriceOf(b) - minPriceOf(a));
  else if (sort === "popular") filtered = [...filtered].sort((a, b) => (b._count.engagements + b._count.invoiceItems) - (a._count.engagements + a._count.invoiceItems));
  else if (sort === "name_asc" || sort === "title_asc") filtered = [...filtered].sort((a, b) => a.name.localeCompare(b.name));

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const slice = filtered.slice((page - 1) * limit, page * limit);

  return sendPublicSuccess(
    res,
    slice.map((s) => {
      const startPrice = minPriceOf(s);
      return {
        id: s.id,
        code: s.code,
        name: s.name,
        slug: toPublicServiceSlug(s),
        serviceType: s.serviceType,
        deliveryTarget: inferDeliveryTarget(s),
        shortDescription: s.shortDescription || (s.description ? s.description.slice(0, 180) : null),
        thumbnailUrl: s.thumbnailUrl,
        deliveryDays: s.deliveryDays,
        hsnSacCode: s.hsnSacCode || "998314",
        gstRatePercent: Number(s.gstRate),
        currency: "INR",
        startingPrice: startPrice.toFixed(2),
        isFeatured: s.isFeatured,
        category: s.category,
        plansSummary: {
          count: s.plans.length,
          hasSubscriptionPlan: s.plans.some((p) => p.billingCycle !== "ONE_TIME"),
          hasMultiCycleDiscount: s.plans.some((p) => p.discountRules.length > 0),
          startingFromAmount: startPrice.toFixed(2),
          plans: s.plans.map((p) => ({
            id: p.id,
            name: p.name,
            billingCycle: p.billingCycle,
            defaultDurationCount: p.defaultDurationCount,
            basePrice: Number(p.basePrice).toFixed(2),
            setupFee: Number(p.setupFee).toFixed(2),
            deliverablesCount: p._count.deliverableTemplates,
            currency: "INR",
          })),
        },
        stats: { activePlansCount: s.plans.length, clientsServedCount: s._count.engagements + s._count.invoiceItems },
      };
    }),
    "Published services retrieved successfully",
    200,
    { page, limit, total, totalPages }
  );
});

// 4. Service Detail
export const getServicesById = asyncHandler(async (req, res) => {
  setPublicCache(res, 60);
  const srv = await findPublicService(req.tenantDb, req.params.slugOrId);
  if (!srv) throw new AppError(404, "Published service not found", "RESOURCE_NOT_FOUND");

  const { branch } = await resolveDefaultBranchAndProfile(req.tenantDb);
  const issuerStateCode = branch?.stateCode || "19";
  const issuerStateName = branch?.state || "West Bengal";
  const gstRate = Number(srv.gstRate || 18);

  const plans = srv.plans.map((p) => {
    const base = Number(p.basePrice);
    const setup = Number(p.setupFee || 0);
    const taxBreakdown = computeExclusiveTaxSummary({
      baseAmount: round2(base + setup),
      gstRate,
      hsnSacCode: srv.hsnSacCode,
      billingType: gstRate > 0 ? BillingTaxType.GST : BillingTaxType.NON_GST,
      issuerStateCode,
      issuerStateName,
    });
    return {
      id: p.id,
      name: p.name,
      billingCycle: p.billingCycle,
      defaultDurationCount: p.defaultDurationCount,
      basePrice: base.toFixed(2),
      setupFee: setup.toFixed(2),
      currency: "INR",
      features: Array.isArray(p.featuresJson) ? p.featuresJson : [],
      taxBreakdown,
      splitAdvancePreview: buildSplitBreakdown(Number(taxBreakdown.totalAmount)),
      multiCycleDiscounts: p.discountRules.map((dr) => ({
        id: dr.id,
        label: dr.label || `${dr.minCycles}+ cycles`,
        minCycles: dr.minCycles,
        maxCycles: dr.maxCycles,
        discountType: dr.discountType,
        discountValue: Number(dr.discountValue).toFixed(2),
      })),
      deliverables: p.deliverableTemplates.map((dt) => ({
        id: dt.id,
        title: dt.customTitle || dt.taskMaster.name,
        code: dt.taskMaster.code,
        targetCount: dt.targetCount,
        unitLabel: dt.unitLabel || dt.taskMaster.defaultUnitLabel,
        frequency: dt.frequency,
        instructions: dt.instructions,
      })),
    };
  });

  const startingPrice = srv.plans.length > 0 ? Math.min(...srv.plans.map((p) => Number(p.basePrice))) : 0;
  return sendPublicSuccess(res, {
    id: srv.id,
    code: srv.code,
    name: srv.name,
    slug: toPublicServiceSlug(srv),
    serviceType: srv.serviceType,
    deliveryTarget: inferDeliveryTarget(srv),
    shortDescription: srv.shortDescription || srv.description,
    description: srv.description,
    thumbnailUrl: srv.thumbnailUrl,
    deliveryDays: srv.deliveryDays,
    hsnSacCode: srv.hsnSacCode || "998314",
    gstRatePercent: gstRate,
    startingPrice: startingPrice.toFixed(2),
    currency: "INR",
    isFeatured: srv.isFeatured,
    category: srv.category,
    plans,
    paymentOptions: { supportedMethods: buildSupportedPaymentMethods() },
    stats: { plansCount: plans.length, clientsServedCount: srv._count.engagements + srv._count.invoiceItems },
  }, "Public service details retrieved successfully");
});

// 5. Service Deliverables
export const getServicesDeliverables = asyncHandler(async (req, res) => {
  setPublicCache(res, 60);
  const srv = await findPublicService(req.tenantDb, req.params.slugOrId);
  if (!srv) throw new AppError(404, "Published service not found", "RESOURCE_NOT_FOUND");
  return sendPublicSuccess(res, {
    service: { id: srv.id, code: srv.code, name: srv.name, slug: toPublicServiceSlug(srv), serviceType: srv.serviceType, deliveryTarget: inferDeliveryTarget(srv), deliveryDays: srv.deliveryDays },
    plans: srv.plans.map((p) => ({
      id: p.id,
      name: p.name,
      billingCycle: p.billingCycle,
      defaultDurationCount: p.defaultDurationCount,
      basePrice: Number(p.basePrice).toFixed(2),
      features: Array.isArray(p.featuresJson) ? p.featuresJson : [],
      deliverables: p.deliverableTemplates.map((dt) => ({
        id: dt.id,
        title: dt.customTitle || dt.taskMaster.name,
        code: dt.taskMaster.code,
        targetCount: dt.targetCount,
        unitLabel: dt.unitLabel || dt.taskMaster.defaultUnitLabel,
        frequency: dt.frequency,
        instructions: dt.instructions,
      })),
    })),
  }, "Public service deliverables retrieved successfully");
});

// 6. Service Payment Methods
export const getServicesPaymentMethods = asyncHandler(async (req, res) => {
  setPublicCache(res, 60);
  const srv = await findPublicService(req.tenantDb, req.params.slugOrId);
  if (!srv) throw new AppError(404, "Published service not found", "RESOURCE_NOT_FOUND");

  const { branch } = await resolveDefaultBranchAndProfile(req.tenantDb);
  const issuerStateCode = branch?.stateCode || "19";
  const issuerStateName = branch?.state || "West Bengal";
  const customerStateCode = req.query.stateCode ? String(req.query.stateCode).trim() : issuerStateCode;
  const gstRate = Number(srv.gstRate || 18);

  return sendPublicSuccess(res, {
    service: { id: srv.id, code: srv.code, name: srv.name, slug: toPublicServiceSlug(srv), hsnSacCode: srv.hsnSacCode || "998314", gstRatePercent: gstRate },
    paymentPlans: srv.plans.map((p) => {
      const unit = Number(p.basePrice);
      const setup = Number(p.setupFee || 0);
      const tax = computeExclusiveTaxSummary({
        baseAmount: round2(unit + setup),
        gstRate,
        hsnSacCode: srv.hsnSacCode,
        billingType: gstRate > 0 ? BillingTaxType.GST : BillingTaxType.NON_GST,
        issuerStateCode,
        customerStateCode,
        issuerStateName,
      });
      return {
        id: p.id,
        name: p.name,
        billingCycle: p.billingCycle,
        defaultDurationCount: p.defaultDurationCount,
        unitPrice: unit.toFixed(2),
        setupFee: setup.toFixed(2),
        currency: "INR",
        taxBreakdown: tax,
        splitBreakdown: buildSplitBreakdown(Number(tax.totalAmount)),
        multiCycleDiscounts: p.discountRules.map((dr) => ({
          minCycles: dr.minCycles,
          maxCycles: dr.maxCycles,
          discountType: dr.discountType,
          discountValue: Number(dr.discountValue).toFixed(2),
          label: dr.label || `${dr.minCycles}+ cycles discount`,
        })),
      };
    }),
    supportedPaymentMethods: buildSupportedPaymentMethods(),
  }, "Public service payment plans and methods retrieved successfully");
});

// 7. Branches
export const listBranches = asyncHandler(async (req, res) => {
  setPublicCache(res, 120);
  const branches = await req.tenantDb.branch.findMany({
    where: { isActive: true },
    select: {
      id: true, branchCode: true, name: true, phone: true, email: true, address: true,
      city: true, district: true, state: true, stateCode: true, pincode: true, isHeadOffice: true,
      subBranches: { where: { isActive: true }, select: { id: true, subBranchCode: true, name: true, city: true, state: true, phone: true, email: true }, orderBy: { name: "asc" } },
    },
    orderBy: [{ isHeadOffice: "desc" }, { name: "asc" }],
  });
  return sendPublicSuccess(res, branches, "Public branch directory retrieved successfully");
});

// 8 & 9. Team Directory (Zero PII)
export const listTeam = asyncHandler(async (req, res) => {
  setPublicCache(res, 60);
  const search = req.query.search ? String(req.query.search).trim().toLowerCase() : "";
  const department = req.query.department ? String(req.query.department).trim().toLowerCase() : "";
  const page = Math.max(1, Math.min(500, Number(req.query.page) || 1));
  const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 12));

  const staff = await req.tenantDb.employeeProfile.findMany({
    where: { employmentStatus: "ACTIVE", user: { isActive: true, linkedClientId: null } },
    select: {
      employeeCode: true,
      user: { select: { id: true, fullName: true, avatarUrl: true, _count: { select: { projectAssignments: { where: { isActive: true } } } } } },
      designation: { select: { title: true } },
      department: { select: { name: true, code: true } },
      branch: { select: { name: true, city: true } },
    },
    orderBy: { user: { fullName: "asc" } },
  });

  const filtered = staff.filter((s) => {
    if (department && !(s.department?.name || "").toLowerCase().includes(department)) return false;
    if (search && !`${s.user.fullName} ${s.employeeCode} ${s.designation?.title || ""} ${s.department?.name || ""}`.toLowerCase().includes(search)) return false;
    return true;
  });

  const total = filtered.length;
  const slice = filtered.slice((page - 1) * limit, page * limit);
  return sendPublicSuccess(
    res,
    slice.map((s) => ({
      id: s.user.id, employeeCode: s.employeeCode, fullName: s.user.fullName, avatarUrl: s.user.avatarUrl,
      designation: s.designation?.title || "Specialist", department: s.department?.name || null,
      branchCity: s.branch?.city || null, activeProjectsCount: s.user._count.projectAssignments,
    })),
    "Public team directory retrieved successfully",
    200,
    { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
  );
});

export const getTeamById = asyncHandler(async (req, res) => {
  setPublicCache(res, 60);
  const key = req.params.idOrCode.trim();
  const emp = await req.tenantDb.employeeProfile.findFirst({
    where: { employmentStatus: "ACTIVE", user: { isActive: true, linkedClientId: null }, OR: [{ userId: key }, { employeeCode: key.toUpperCase() }] },
    select: {
      employeeCode: true, dateOfJoining: true,
      user: { select: { id: true, fullName: true, avatarUrl: true, _count: { select: { projectAssignments: true } } } },
      designation: { select: { title: true } }, department: { select: { name: true } },
      branch: { select: { name: true, city: true, state: true } },
    },
  });
  if (!emp) throw new AppError(404, "Public team member not found", "RESOURCE_NOT_FOUND");
  return sendPublicSuccess(res, {
    id: emp.user.id, employeeCode: emp.employeeCode, fullName: emp.user.fullName, avatarUrl: emp.user.avatarUrl,
    designation: emp.designation?.title || "Specialist", department: emp.department?.name || null,
    branch: emp.branch, joinedYear: emp.dateOfJoining.getFullYear(),
    stats: { projectsContributedCount: emp.user._count.projectAssignments },
  }, "Public specialist profile retrieved successfully");
});

// 10. Announcements
export const listAnnouncements = asyncHandler(async (req, res) => {
  setPublicCache(res, 60);
  const page = Math.max(1, Math.min(200, Number(req.query.page) || 1));
  const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 10));
  const now = new Date();
  const where = { publishAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
  const [rows, total] = await Promise.all([
    req.tenantDb.companyAnnouncement.findMany({
      where, select: { id: true, title: true, message: true, priority: true, isPinned: true, publishAt: true, attachmentUrl: true },
      orderBy: [{ isPinned: "desc" }, { publishAt: "desc" }], skip: (page - 1) * limit, take: limit,
    }),
    req.tenantDb.companyAnnouncement.count({ where }),
  ]);
  return sendPublicSuccess(
    res,
    rows.map((a) => ({ id: a.id, title: a.title, body: a.message, priority: a.priority, isPinned: a.isPinned, attachmentUrl: a.attachmentUrl, publishAt: a.publishAt })),
    "Public announcements retrieved successfully",
    200,
    { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
  );
});

// 11. Portfolio
export const listPortfolio = asyncHandler(async (req, res) => {
  setPublicCache(res, 60);
  const limit = Math.max(1, Math.min(30, Number(req.query.limit) || 12));
  const projects = await req.tenantDb.project.findMany({
    where: { deletedAt: null, status: "COMPLETED" },
    select: { id: true, projectCode: true, title: true, description: true, repoOrLiveUrl: true, completedAt: true, client: { select: { companyName: true, city: true, state: true } } },
    orderBy: { completedAt: "desc" },
    take: limit,
  });
  return sendPublicSuccess(
    res,
    projects.map((p) => ({
      id: p.id, projectCode: p.projectCode, title: p.title, summary: p.description ? p.description.slice(0, 220) : null,
      liveUrl: p.repoOrLiveUrl, completedAt: p.completedAt, clientName: p.client?.companyName || null,
      clientLocation: [p.client?.city, p.client?.state].filter(Boolean).join(", ") || null,
    })),
    "Public delivered portfolio retrieved successfully"
  );
});

// 12. Verification
export const getCertificatesVerify = asyncHandler(async (req, res) => {
  setNoStore(res);
  const certNo = req.params.certificateNumber.trim();
  const cert = await req.tenantDb.clientCertificate.findFirst({
    where: { OR: [{ certificateNo: certNo }, { publicVerifyToken: certNo }] },
    include: { client: { select: { companyName: true, clientCode: true } } },
  });
  if (!cert) throw new AppError(404, "Certificate not found", "RESOURCE_NOT_FOUND");
  return sendPublicSuccess(res, {
    valid: cert.status === "ACTIVE", certificateNumber: cert.certificateNo, status: cert.status,
    certificateTitle: cert.certificateTitle, recipientName: cert.recipientName, clientName: cert.client.companyName,
    clientCode: cert.client.clientCode, awardedForSummary: cert.awardedForSummary, issuedAt: cert.issuedDate,
    validUntil: cert.validUntil, revokedAt: cert.revokedAt, revocationReason: cert.revokedReason,
    publicVerificationPath: `/public/verify?type=CLIENT_CERTIFICATE&id=${encodeURIComponent(cert.certificateNo)}&token=${encodeURIComponent(cert.publicVerifyToken)}`,
  }, "Certificate verification lookup completed");
});

export const getVerifyById = asyncHandler(async (req, res) => {
  setNoStore(res);
  const key = req.params.documentNumberOrToken.trim();
  const doc = await req.tenantDb.publicQrDocument.findFirst({ where: { OR: [{ verifyToken: key }, { documentNumber: key }] }, orderBy: { issuedDate: "desc" } });
  if (!doc) throw new AppError(404, "No matching verified document found", "RESOURCE_NOT_FOUND");
  return sendPublicSuccess(res, {
    valid: doc.isValid, docType: doc.docType, documentNumber: doc.documentNumber, holderName: doc.holderName,
    statusLabel: doc.statusLabel, issuedDate: doc.issuedDate, summary: doc.metaSummaryJson,
    publicVerificationPath: `/public/verify?type=${encodeURIComponent(doc.docType)}&id=${encodeURIComponent(doc.documentNumber)}&token=${encodeURIComponent(doc.verifyToken)}`,
  }, "Public document verification completed");
});

// 13. Public Enquiries -> Auto-Create CRM Lead
export const createEnquiries = asyncHandler(async (req, res) => {
  setNoStore(res);
  const { branch, settings } = await resolveDefaultBranchAndProfile(req.tenantDb);
  if (!branch) throw new AppError(500, "No active company branch configured");

  const b = req.body;
  let interestedCatId: string | null = null;
  if (b.interestedCategorySlugOrId) {
    const cat = await req.tenantDb.serviceCategory.findFirst({
      where: { OR: [{ id: b.interestedCategorySlugOrId }, { slug: b.interestedCategorySlugOrId }] },
      select: { id: true },
    });
    interestedCatId = cat?.id ?? null;
  }

  const leadCode = await nextDocumentNumber(req.tenantDb, { docType: "LEAD", prefix: "LD", financialYear: getFinancialYear(), branchId: branch.id });
  const created = await req.tenantDb.$transaction(async (tx) => {
    const lead = await tx.lead.create({
      data: {
        leadCode, branchId: branch.id, entityType: CrmEntityType.ORGANIZATION,
        businessName: b.businessName.trim(), primaryContact: b.primaryContact.trim(),
        phone: b.phone.trim(), secondaryPhone: b.secondaryPhone?.trim() || null,
        whatsappPhone: b.whatsappPhone?.trim() || b.phone.trim(),
        email: b.email ? b.email.trim().toLowerCase() : null,
        city: b.city?.trim() || null, state: b.state?.trim() || null,
        source: b.source?.trim() || "Website Enquiry",
        interestedCatId, estimatedBudget: b.estimatedBudget ?? null,
        status: LeadStatus.NEW, reminderNotes: b.message?.trim() || null,
      },
    });
    await tx.leadStageHistory.create({
      data: { leadId: lead.id, fromStatus: null, toStatus: LeadStatus.NEW, remarks: b.message ? `Website enquiry: ${b.message.slice(0, 200)}` : "Submitted via public website" },
    });
    return lead;
  });

  const coName = settings?.companyName || "Saampark Tech";
  void dispatchMultiChannelMessage(req.tenantDb, {
    branchId: branch.id, purpose: EmailPurpose.SALES_QUOTATION,
    toEmail: created.email, toPhone: created.whatsappPhone || created.phone, recipientName: created.primaryContact,
    subject: `Enquiry Received (${created.leadCode}) — ${coName}`,
    htmlBody: `<p>Dear ${created.primaryContact},</p><p>Thank you for contacting <strong>${coName}</strong>! Your enquiry reference is <b>${created.leadCode}</b>. Our specialist team will reach out shortly.</p>`,
    textBody: `Thank you for contacting ${coName}, ${created.primaryContact}! Enquiry ID: ${created.leadCode}.`,
    templateCode: "PUBLIC_ENQUIRY_ACK", entityType: "Lead", entityId: created.id,
  });

  return sendPublicSuccess(res, { enquiryId: created.id, leadCode: created.leadCode, status: created.status }, "Enquiry submitted successfully", 201);
});

export const previewCheckoutQuote = asyncHandler(async (req, res) => {
  setNoStore(res);
  const calc = await computeAuthoritativeCart(req.tenantDb, {
    items: req.body.items,
    billingType: req.body.billingType,
    customerState: req.body.state,
    customerStateCode: req.body.stateCode,
    paymentOption: req.body.paymentOption,
  });
  return sendPublicSuccess(res, {
    currency: "INR",
    billingType: calc.billingType,
    paymentOption: calc.paymentOption,
    placeOfSupplyStateCode: calc.customerStateCode,
    isIntraState: calc.customerStateCode === calc.profile.stateCode,
    items: calc.lines,
    summary: {
      subtotal: calc.subtotal.toFixed(2),
      discountAmount: calc.discountAmount.toFixed(2),
      cgstAmount: calc.cgstAmount.toFixed(2),
      sgstAmount: calc.sgstAmount.toFixed(2),
      igstAmount: calc.igstAmount.toFixed(2),
      roundOffAmount: calc.roundOffAmount.toFixed(2),
      grandTotal: calc.grandTotal.toFixed(2),
      payableNowAmount: calc.payableNowAmount.toFixed(2),
      balanceAfterAdvance: round2(calc.grandTotal - calc.payableNowAmount).toFixed(2),
    },
  }, "Checkout quote preview calculated");
});

// 15. Create Purchase Order
export const createCheckoutOrders = asyncHandler(async (req, res) => {
  setNoStore(res);
  const c = req.body.customer;
  const gstinClean = c.gstin ? c.gstin.trim().toUpperCase() : null;
  const derivedStateCode = c.stateCode || (gstinClean && gstinClean.length === 15 ? gstinClean.slice(0, 2) : null) || resolveIndianStateCode(c.state) || null;

  const calc = await computeAuthoritativeCart(req.tenantDb, {
    items: req.body.items,
    billingType: req.body.billingType,
    customerState: c.state,
    customerStateCode: derivedStateCode,
    paymentOption: req.body.paymentOption,
  });

  const orderNo = await nextDocumentNumber(req.tenantDb, { docType: "PUBLIC_ORDER", prefix: "ORD", financialYear: getFinancialYear(), branchId: calc.branch.id });

  let gateway = "DIRECT_UPI_VERIFY";
  let gatewayOrderId: string | null = null;
  let razorpayPayload: { keyId: string; orderId: string; amountPaise: number; currency: string } | null = null;

  if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
    const amountPaise = Math.round(calc.payableNowAmount * 100);
    const authHeader = "Basic " + Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString("base64");
    const rzpResp = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { Authorization: authHeader, "Content-Type": "application/json" },
      body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt: orderNo, notes: { orderNo, customerEmail: c.email.toLowerCase() } }),
    });
    const rzpJson = (await rzpResp.json()) as { id?: string; error?: { description?: string } };
    if (!rzpResp.ok || !rzpJson.id) throw new AppError(502, rzpJson.error?.description || "Unable to initialize Razorpay order", "GATEWAY_ORDER_FAILED");
    gateway = "RAZORPAY";
    gatewayOrderId = rzpJson.id;
    razorpayPayload = { keyId: env.RAZORPAY_KEY_ID, orderId: rzpJson.id, amountPaise, currency: "INR" };
  }

  const order = await req.tenantDb.publicPurchaseOrder.create({
    data: {
      orderNo, branchId: calc.branch.id,
      customerName: c.fullName.trim(), companyName: c.companyName?.trim() || c.fullName.trim(),
      email: c.email.trim().toLowerCase(), phone: c.phone.trim(), whatsappPhone: c.whatsappPhone?.trim() || c.phone.trim(),
      gstin: gstinClean, billingAddress: c.billingAddress?.trim() || null,
      city: c.city?.trim() || null, state: c.state?.trim() || calc.branch.state, stateCode: calc.customerStateCode, pincode: c.pincode?.trim() || null,
      billingType: calc.billingType, paymentOption: calc.paymentOption, currency: "INR",
      subtotal: calc.subtotal, discountAmount: calc.discountAmount, cgstAmount: calc.cgstAmount, sgstAmount: calc.sgstAmount,
      igstAmount: calc.igstAmount, roundOffAmount: calc.roundOffAmount, grandTotal: calc.grandTotal, payableNowAmount: calc.payableNowAmount,
      itemsJson: calc.lines as unknown as Prisma.InputJsonValue,
      gateway, gatewayOrderId, status: PublicOrderStatus.PENDING_PAYMENT,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000), notes: req.body.notes?.trim() || null,
    },
  });

  return sendPublicSuccess(res, {
    orderId: order.id, orderNo: order.orderNo, accessToken: order.accessToken, status: order.status, gateway: order.gateway, expiresAt: order.expiresAt,
    summary: {
      subtotal: Number(order.subtotal).toFixed(2), discountAmount: Number(order.discountAmount).toFixed(2),
      cgstAmount: Number(order.cgstAmount).toFixed(2), sgstAmount: Number(order.sgstAmount).toFixed(2),
      igstAmount: Number(order.igstAmount).toFixed(2), grandTotal: Number(order.grandTotal).toFixed(2),
      payableNowAmount: Number(order.payableNowAmount).toFixed(2), currency: order.currency,
    },
    razorpay: razorpayPayload,
    upiDetails: !razorpayPayload
      ? { upiId: calc.profile.gstUpiId || calc.profile.nonGstUpiId || null, paymentQrUrl: calc.profile.gstPaymentQrUrl || calc.profile.nonGstPaymentQrUrl || null }
      : null,
  }, "Public purchase order created", 201);
});

// 16a. Submit Manual UPI / Bank Transfer Payment Proof (Sets status = PAYMENT_SUBMITTED for SuperAdmin/Admin Verification!)
export const createCheckoutSubmitPaymentProof = asyncHandler(async (req, res) => {
  setNoStore(res);
  const parsed = z.object({
    orderNo: z.string().min(3),
    accessToken: z.string().min(8),
    paymentMode: z.string().default("UPI"),
    paymentReference: z.string().min(3, "UTR / Transaction Reference required"),
    amountPaid: z.coerce.number().positive().optional(),
    notes: z.string().optional().nullable(),
  }).parse(req.body);

  const order = await req.tenantDb.publicPurchaseOrder.findUnique({ where: { orderNo: parsed.orderNo } });
  if (!order || order.accessToken !== parsed.accessToken) {
    throw new AppError(404, "Order not found or invalid access token", "ORDER_NOT_FOUND");
  }
  if (order.status === PublicOrderStatus.CONFIRMED_FULFILLED) {
    return sendPublicSuccess(res, { orderNo: order.orderNo, status: order.status }, "Order already confirmed & fulfilled");
  }

  const proofUrl = req.file ? toPublicUploadUrl("order-proofs", req.file.filename) : order.paymentProofUrl;
  const updated = await req.tenantDb.publicPurchaseOrder.update({
    where: { id: order.id },
    data: {
      paymentMode: parsed.paymentMode,
      paymentReference: parsed.paymentReference.trim(),
      paymentProofUrl: proofUrl,
      amountReceived: parsed.amountPaid ?? order.payableNowAmount,
      status: PublicOrderStatus.PAYMENT_SUBMITTED,
      paidAt: new Date(),
      notes: parsed.notes ? `${order.notes ? order.notes + "\n" : ""}Customer Proof Note: ${parsed.notes}` : order.notes,
    },
  });

  return sendPublicSuccess(res, {
    orderNo: updated.orderNo,
    status: updated.status,
    paymentReference: updated.paymentReference,
    paymentProofUrl: updated.paymentProofUrl,
  }, "Payment proof submitted — pending SuperAdmin / Admin verification");
});

// 16b. Verify Razorpay Payment Signature (Marks PAID_PENDING_FULFILLMENT for Admin confirm, or auto-fulfills if PUBLIC_ORDER_AUTO_FULFILL=true!)
export const verifyCheckout = asyncHandler(async (req, res) => {
  setNoStore(res);
  const b = req.body;
  const order = await req.tenantDb.publicPurchaseOrder.findUnique({ where: { orderNo: b.orderNo } });
  if (!order || order.accessToken !== b.accessToken) {
    throw new AppError(404, "Purchase order not found or invalid access token", "ORDER_NOT_FOUND");
  }
  if (order.status === PublicOrderStatus.CONFIRMED_FULFILLED) {
    return sendPublicSuccess(res, { orderNo: order.orderNo, status: order.status, provisioned: order.fulfillmentSummaryJson }, "Order already confirmed & fulfilled");
  }

  if (order.gateway === "RAZORPAY") {
    if (!b.gatewayOrderId || !b.gatewayPaymentId || !b.gatewaySignature || b.gatewayOrderId !== order.gatewayOrderId) {
      throw new AppError(400, "Missing or mismatched Razorpay payment verification parameters", "PAYMENT_VERIFICATION_FAILED");
    }
    const expectedSig = crypto.createHmac("sha256", env.RAZORPAY_KEY_SECRET).update(`${b.gatewayOrderId}|${b.gatewayPaymentId}`).digest("hex");
    if (expectedSig !== b.gatewaySignature) {
      await req.tenantDb.publicPurchaseOrder.update({ where: { id: order.id }, data: { status: PublicOrderStatus.FAILED } });
      throw new AppError(400, "Invalid payment signature — verification rejected", "INVALID_SIGNATURE");
    }
  } else if (!env.allowDemoCheckoutConfirm) {
    throw new AppError(400, "Use /checkout/submit-payment-proof for UPI verification or configure Razorpay keys", "GATEWAY_NOT_CONFIGURED");
  }

  const paidRef = b.gatewayPaymentId || `WEB-${order.orderNo}`;
  await req.tenantDb.publicPurchaseOrder.update({
    where: { id: order.id },
    data: {
      gatewayPaymentId: paidRef,
      gatewaySignature: b.gatewaySignature || null,
      paymentReference: paidRef,
      paymentMode: b.paymentMode || "UPI",
      amountReceived: order.payableNowAmount,
      status: PublicOrderStatus.PAID_PENDING_FULFILLMENT,
      paidAt: new Date(),
    },
  });

  if (env.autoFulfillPublicOrders) {
    const sysUser = await req.tenantDb.tenantUserRef.findFirst({
      where: { isActive: true, linkedClientId: null },
      orderBy: [{ isSuperAdmin: "desc" }, { createdAt: "asc" }],
    });
    if (sysUser) {
      const fulfilled = await fulfillPublicOrder(req.tenantDb, order.id, {
        actorUserId: sysUser.id,
        paymentMode: b.paymentMode || "UPI",
        paymentReference: paidRef,
      });
      return sendPublicSuccess(res, fulfilled, "Payment verified & service provisioned successfully");
    }
  }

  return sendPublicSuccess(res, {
    orderNo: order.orderNo,
    status: PublicOrderStatus.PAID_PENDING_FULFILLMENT,
    paymentReference: paidRef,
    message: "Payment verified! Order is queued for admin fulfillment & team assignment.",
  }, "Payment verified — queued for admin confirmation & delivery provisioning");
});

// 17. Order Status Lookup
export const getCheckoutOrders = asyncHandler(async (req, res) => {
  setNoStore(res);
  const token = req.query.token ? String(req.query.token).trim() : "";
  const order = await req.tenantDb.publicPurchaseOrder.findUnique({ where: { orderNo: req.params.orderNo.trim() } });
  if (!order || !token || order.accessToken !== token) {
    throw new AppError(404, "Order not found or invalid access token", "ORDER_NOT_FOUND");
  }
  const [inv, rc] = await Promise.all([
    order.invoiceId ? req.tenantDb.invoice.findUnique({ where: { id: order.invoiceId }, select: { invoiceNo: true, status: true, grandTotal: true, balanceDue: true, publicVerifyToken: true, billingType: true } }) : null,
    order.receiptId ? req.tenantDb.paymentReceipt.findUnique({ where: { id: order.receiptId }, select: { receiptNo: true, amount: true, paidAt: true, publicVerifyToken: true } }) : null,
  ]);
  return sendPublicSuccess(res, {
    orderNo: order.orderNo, status: order.status, customerName: order.customerName, companyName: order.companyName,
    billingType: order.billingType, paymentOption: order.paymentOption,
    grandTotal: Number(order.grandTotal).toFixed(2), payableNowAmount: Number(order.payableNowAmount).toFixed(2),
    amountReceived: Number(order.amountReceived).toFixed(2),
    paymentReference: order.paymentReference, paidAt: order.paidAt, verifiedAt: order.verifiedAt,
    items: order.itemsJson, provisioned: order.fulfillmentSummaryJson, invoice: inv, receipt: rc,
  }, "Order status retrieved");
});
