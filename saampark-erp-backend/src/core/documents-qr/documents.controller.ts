import { IdCardStatus, VerifiableDocType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { buildDateRangeFilter, parsePagination, pickOrderBy, sendPaginated } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { nextDocumentNumber } from "../../shared/finance";
import { getFinancialYear } from "../../shared/date";
import { buildVerifyUrl, generateQrDataUrl, registerPublicQrDocument } from "../../shared/qr";

// --- Public Universal QR Verification Endpoint (No Login Required) ---
export const listPublicVerify = asyncHandler(async (req, res) => {
  const token = req.query.token ? String(req.query.token).trim() : "";
  const docId = req.query.id ? String(req.query.id).trim() : "";
  const docType = req.query.type ? String(req.query.type).trim() : "";

  let doc = null;
  if (token) {
    doc = await req.tenantDb.publicQrDocument.findUnique({ where: { verifyToken: token } });
    // Also allow typing a document number directly into the token/query input
    if (!doc) {
      doc = await req.tenantDb.publicQrDocument.findFirst({ where: { documentNumber: token } });
    }
  } else if (docId && docType) {
    doc = await req.tenantDb.publicQrDocument.findUnique({
      where: {
        docType_documentNumber: {
          docType: docType as VerifiableDocType,
          documentNumber: docId,
        },
      },
    });
  } else if (docId) {
    doc = await req.tenantDb.publicQrDocument.findFirst({
      where: { documentNumber: docId },
      orderBy: { issuedDate: "desc" },
    });
  }

  if (!doc) {
    return res.status(404).json({
      success: false,
      code: "QR_NOT_FOUND",
      message: "No matching official document was found for this QR code or document number.",
    });
  }

  const scanResult = doc.isValid ? "VALID" : "INVALID_STATE";
  await req.tenantDb.qrScanLog.create({
    data: {
      qrDocumentId: doc.id,
      ipAddress: req.ip ?? null,
      userAgent: req.headers["user-agent"] ?? null,
      scanResult,
    },
  });

  // Load issuer branding, branch metadata, and scan count in parallel
  const [branch, billingProfile, scanCount] = await Promise.all([
    doc.branchId
      ? req.tenantDb.branch.findUnique({
          where: { id: doc.branchId },
          select: { id: true, branchCode: true, name: true, city: true, state: true, phone: true, email: true },
        })
      : Promise.resolve(null),
    req.tenantDb.billingDesignProfile.findFirst({
      where: doc.branchId ? { OR: [{ branchId: doc.branchId }, { branchId: null }] } : {},
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
      select: {
        billingEntityName: true,
        brandTitle: true,
        brandSubtitle: true,
        certificationBadgeText: true,
        gstin: true,
        cin: true,
        msmeUdyamNo: true,
        addressLine: true,
        city: true,
        state: true,
        pincode: true,
        supportPhone: true,
        supportEmail: true,
        websiteUrl: true,
        invoiceLogoUrl: true,
        companyStampUrl: true,
        authorizedSignatory: true,
        authorizedSignatoryTitle: true,
      },
    }),
    req.tenantDb.qrScanLog.count({ where: { qrDocumentId: doc.id } }),
  ]);

  // Hydrate rich, public-safe details based on document type
  let details: Record<string, unknown> | null = null;

  if (doc.docType === VerifiableDocType.GST_INVOICE || doc.docType === VerifiableDocType.NON_GST_INVOICE) {
    const inv = await req.tenantDb.invoice.findUnique({
      where: { id: doc.entityId },
      include: {
        client: { select: { companyName: true, clientCode: true, city: true, state: true, gstin: true } },
        project: { select: { projectCode: true, title: true } },
        engagement: { select: { engagementCode: true, service: { select: { name: true } }, plan: { select: { name: true } } } },
        items: { select: { description: true, quantity: true, totalAmount: true, gstRate: true } },
        installments: { select: { installmentNo: true, label: true, dueDate: true, totalAmount: true, paidAmount: true, status: true }, orderBy: { installmentNo: "asc" } },
        _count: { select: { receipts: true } },
      },
    });
    if (inv) {
      const taxTotal =
        inv.billingType === "GST"
          ? Number(inv.cgstAmount || 0) + Number(inv.sgstAmount || 0) + Number(inv.igstAmount || 0)
          : 0;
      const splits = Array.isArray(inv.paymentScheduleJson)
        ? (inv.paymentScheduleJson as Array<{ installmentNo: number; label: string; dueDate: string; amount: number; paidAmount?: number; status: string }>)
        : inv.installments.map((ins) => ({
            installmentNo: ins.installmentNo,
            label: ins.label,
            dueDate: String(ins.dueDate).slice(0, 10),
            amount: Number(ins.totalAmount),
            paidAmount: Number(ins.paidAmount),
            status: ins.status,
          }));

      details = {
        kind: "INVOICE",
        billingType: inv.billingType,
        sourceType: inv.sourceType,
        invoiceDate: inv.invoiceDate,
        dueDate: inv.dueDate,
        status: inv.status,
        subtotal: Number(inv.subtotal),
        discountAmount: Number(inv.discountAmount),
        taxTotal,
        grandTotal: Number(inv.grandTotal),
        amountPaid: Number(inv.amountPaid),
        balanceDue: Number(inv.balanceDue),
        receiptCount: inv._count.receipts,
        client: inv.client,
        linkedRef: inv.project
          ? `${inv.project.projectCode} — ${inv.project.title}`
          : inv.engagement
            ? `${inv.engagement.engagementCode} — ${inv.engagement.service?.name || "Subscription"}${inv.engagement.plan ? ` (${inv.engagement.plan.name})` : ""}`
            : null,
        items: inv.items.map((it) => ({
          description: it.description,
          quantity: it.quantity,
          gstRate: Number(it.gstRate),
          totalAmount: Number(it.totalAmount),
        })),
        scheduleSummary:
          splits.length > 1
            ? {
                totalSplits: splits.length,
                paidSplits: splits.filter((s) => s.status === "PAID").length,
              }
            : null,
      };
    }
  } else if (doc.docType === VerifiableDocType.CLIENT_CERTIFICATE) {
    const cert = await req.tenantDb.clientCertificate.findUnique({
      where: { id: doc.entityId },
      include: { client: { select: { companyName: true, clientCode: true, city: true, state: true } } },
    });
    if (cert) {
      const [proj, eng] = await Promise.all([
        cert.projectId
          ? req.tenantDb.project.findUnique({ where: { id: cert.projectId }, select: { projectCode: true, title: true } })
          : Promise.resolve(null),
        cert.engagementId
          ? req.tenantDb.serviceEngagement.findUnique({
              where: { id: cert.engagementId },
              select: { engagementCode: true, service: { select: { name: true } }, plan: { select: { name: true } } },
            })
          : Promise.resolve(null),
      ]);
      details = {
        kind: "CLIENT_CERTIFICATE",
        certificateTitle: cert.certificateTitle,
        recipientName: cert.recipientName,
        awardedForSummary: cert.awardedForSummary,
        validUntil: cert.validUntil,
        status: cert.status,
        revokedAt: cert.revokedAt,
        revokedReason: cert.revokedReason,
        client: cert.client,
        linkedRef: proj
          ? `Project ${proj.projectCode} — ${proj.title}`
          : eng
            ? `Subscription ${eng.engagementCode} — ${eng.service.name}${eng.plan ? ` (${eng.plan.name})` : ""}`
            : null,
      };
    }
  } else if (doc.docType === VerifiableDocType.EMPLOYEE_ID_CARD) {
    const card = await req.tenantDb.employeeIdCard.findUnique({
      where: { id: doc.entityId },
      include: {
        employee: {
          select: {
            employeeCode: true,
            employmentType: true,
            employmentStatus: true,
            dateOfJoining: true,
            user: { select: { fullName: true, avatarUrl: true } },
            branch: { select: { name: true, branchCode: true, city: true, state: true } },
          },
        },
      },
    });
    if (card) {
      details = {
        kind: "EMPLOYEE_ID_CARD",
        cardNumber: card.cardNumber,
        versionNo: card.versionNo,
        designationLabel: card.designationLabel,
        departmentLabel: card.departmentLabel,
        photoUrl: card.holderPhotoUrl || card.employee.user.avatarUrl || null,
        employeeCode: card.employee.employeeCode,
        employmentType: card.employee.employmentType,
        employmentStatus: card.employee.employmentStatus,
        dateOfJoining: card.employee.dateOfJoining,
        validUntil: card.validUntil,
        status: card.status,
        revokedReason: card.revokedReason,
        workBranch: card.employee.branch,
      };
    }
  } else if (doc.docType === VerifiableDocType.PAYMENT_RECEIPT) {
    const rc = await req.tenantDb.paymentReceipt.findUnique({
      where: { id: doc.entityId },
      include: {
        client: { select: { companyName: true, clientCode: true } },
        invoice: { select: { invoiceNo: true, grandTotal: true, amountPaid: true, balanceDue: true, status: true } },
      },
    });
    if (rc) {
      details = {
        kind: "PAYMENT_RECEIPT",
        receiptNo: rc.receiptNo,
        amount: Number(rc.amount),
        paymentMode: rc.paymentMode,
        paidAt: rc.paidAt,
        transactionId: rc.transactionId || rc.chequeNo || null,
        client: rc.client,
        invoice: {
          invoiceNo: rc.invoice.invoiceNo,
          grandTotal: Number(rc.invoice.grandTotal),
          amountPaid: Number(rc.invoice.amountPaid),
          balanceDue: Number(rc.invoice.balanceDue),
          status: rc.invoice.status,
        },
      };
    }
  } else if (doc.docType === VerifiableDocType.QUOTATION || doc.docType === VerifiableDocType.ESTIMATE) {
    const q = await req.tenantDb.quotation.findUnique({
      where: { id: doc.entityId },
      include: {
        client: { select: { companyName: true } },
        lead: { select: { businessName: true } },
        _count: { select: { items: true } },
      },
    });
    if (q) {
      details = {
        kind: "QUOTATION",
        docType: q.docType,
        billingType: q.billingType,
        validUntil: q.validUntil,
        status: q.status,
        grandTotal: Number(q.grandTotal),
        itemCount: q._count.items,
        partyName: q.client?.companyName || q.lead?.businessName || doc.holderName,
        publicActionToken: q.publicActionToken,
      };
    }
  } else if (doc.docType === VerifiableDocType.PAYSLIP) {
    const ps = await req.tenantDb.payslip.findUnique({
      where: { id: doc.entityId },
      include: {
        payrollRun: { select: { month: true, year: true, status: true } },
        employee: { select: { employeeCode: true, designation: { select: { title: true } } } },
      },
    });
    if (ps) {
      details = {
        kind: "PAYSLIP",
        payslipNo: ps.payslipNo,
        month: ps.payrollRun.month,
        year: ps.payrollRun.year,
        employeeCode: ps.employee.employeeCode,
        designation: ps.employee.designation?.title || null,
        workingDays: Number(ps.workingDays),
        presentDays: Number(ps.presentDays),
        grossEarnings: Number(ps.grossEarnings),
        totalDeductions: Number(ps.totalDeductions),
        netPayable: Number(ps.netPayable),
        paymentStatus: ps.paymentStatus,
        paidAt: ps.paidAt,
      };
    }
  } else if (doc.docType === VerifiableDocType.OFFICIAL_LETTER || doc.docType === VerifiableDocType.DISCIPLINARY_NOTICE) {
    const ltr = await req.tenantDb.officialLetter.findUnique({ where: { id: doc.entityId } });
    if (ltr) {
      details = {
        kind: "OFFICIAL_LETTER",
        letterNo: ltr.letterNo,
        letterType: ltr.letterType,
        recipientName: ltr.recipientName,
        subject: ltr.subject,
        issuedDate: ltr.issuedDate,
        status: ltr.status,
      };
    }
  } else if (doc.docType === VerifiableDocType.FNF_SETTLEMENT) {
    const fnf = await req.tenantDb.fnfSettlement.findUnique({
      where: { id: doc.entityId },
      include: { employee: { select: { employeeCode: true } } },
    });
    if (fnf) {
      details = {
        kind: "FNF_SETTLEMENT",
        settlementNo: fnf.settlementNo,
        employeeCode: fnf.employee.employeeCode,
        lastWorkingDay: fnf.lastWorkingDay,
        netSettlementAmount: Number(fnf.netSettlementAmount),
        status: fnf.status,
        approvedAt: fnf.approvedAt,
        paidAt: fnf.paidAt,
      };
    }
  }

  const verifyUrl = await buildVerifyUrl(req.tenantDb, doc.docType, doc.documentNumber, doc.verifyToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);

  const issuer = {
    companyName: billingProfile?.billingEntityName || req.tenantInfo?.legalName || req.tenantInfo?.name || "Verified Issuer",
    brandTitle: billingProfile?.brandTitle || null,
    brandSubtitle: billingProfile?.brandSubtitle || null,
    certificationBadgeText: billingProfile?.certificationBadgeText || null,
    gstin: billingProfile?.gstin || null,
    cin: billingProfile?.cin || null,
    msmeUdyamNo: billingProfile?.msmeUdyamNo || null,
    address: [billingProfile?.addressLine, billingProfile?.city, billingProfile?.state, billingProfile?.pincode].filter(Boolean).join(", ") || null,
    supportPhone: billingProfile?.supportPhone || branch?.phone || null,
    supportEmail: billingProfile?.supportEmail || branch?.email || null,
    websiteUrl: billingProfile?.websiteUrl || req.tenantInfo?.primaryDomain || null,
    logoUrl: billingProfile?.invoiceLogoUrl || req.tenantInfo?.logoUrl || null,
    companyStampUrl: billingProfile?.companyStampUrl || null,
    authorizedSignatory: billingProfile?.authorizedSignatory || null,
    authorizedSignatoryTitle: billingProfile?.authorizedSignatoryTitle || null,
    accentColorHex: req.tenantInfo?.accentColorHex || "#1d4ed8",
    branch,
  };

  return sendSuccess(
    res,
    {
      verified: doc.isValid,
      docType: doc.docType,
      documentNumber: doc.documentNumber,
      holderName: doc.holderName,
      issuedDate: doc.issuedDate,
      statusLabel: doc.statusLabel,
      summary: doc.metaSummaryJson,
      details,
      issuer,
      audit: {
        verifiedAt: new Date().toISOString(),
        scanCount,
        verificationId: `${doc.verifyToken.slice(0, 8)}-${doc.verifyToken.slice(-4)}`.toUpperCase(),
      },
      verifyUrl,
      qrDataUrl,
    },
    doc.isValid ? "Authentic document verified" : `Document status: ${doc.statusLabel}`
  );
});

// --- Full-Time Employee ID Cards ---
export const listIdCards = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 12 });
  const where = {
    ...(req.query.employeeId ? { employeeId: String(req.query.employeeId) } : {}),
    ...(p.search ? { OR: [{ cardNumber: { contains: p.search } }, { employee: { user: { fullName: { contains: p.search } } } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    req.tenantDb.employeeIdCard.findMany({ where, include: { employee: { include: { user: { select: { fullName: true, email: true, avatarUrl: true } }, branch: { select: { name: true } } } } }, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.employeeIdCard.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const getIdCards = asyncHandler(async (req, res) => {
  const card = await req.tenantDb.employeeIdCard.findUnique({
    where: { id: req.params.id },
    include: {
      employee: {
        include: {
          user: { select: { id: true, fullName: true, email: true, phone: true, avatarUrl: true } },
          branch: { select: { id: true, branchCode: true, name: true, city: true, state: true, phone: true, address: true } },
          department: { select: { name: true } },
          designation: { select: { title: true } },
        },
      },
    },
  });
  if (!card) throw new AppError(404, "Employee ID card not found");

  const billingProfile = await req.tenantDb.billingDesignProfile.findFirst({
    where: { OR: [{ branchId: card.employee.branchId }, { branchId: null }] },
    orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
    select: { billingEntityName: true, brandTitle: true, invoiceLogoUrl: true, signatureImageUrl: true, companyStampUrl: true, authorizedSignatory: true, supportPhone: true, websiteUrl: true, addressLine: true },
  });

  const designTemplate = card.templateId
    ? await req.tenantDb.idCardDesignTemplate.findUnique({ where: { id: card.templateId } })
    : null;

  const verifyUrl = await buildVerifyUrl(req.tenantDb, "EMPLOYEE_ID_CARD", card.cardNumber, card.publicVerifyToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  return sendSuccess(res, {
    ...card,
    designTemplate,
    issuerBrand: {
      companyName: billingProfile?.billingEntityName || req.tenantInfo?.legalName || req.tenantInfo?.name || "Saampark",
      brandTitle: billingProfile?.brandTitle || null,
      accentColorHex: req.tenantInfo?.accentColorHex || "#0f2347",
      logoUrl: billingProfile?.invoiceLogoUrl || req.tenantInfo?.logoUrl || null,
      signatureImageUrl: billingProfile?.signatureImageUrl || null,
      companyStampUrl: billingProfile?.companyStampUrl || null,
      authorizedSignatory: billingProfile?.authorizedSignatory || "HR & Admin",
      supportPhone: billingProfile?.supportPhone || card.employee.branch?.phone || null,
      websiteUrl: billingProfile?.websiteUrl || req.tenantInfo?.primaryDomain || null,
      addressLine: billingProfile?.addressLine || card.employee.branch?.address || null,
    },
    verifyUrl,
    qrDataUrl,
  });
});

async function saveIdCardDesignTemplate(
  db: any,
  branchId: string,
  existingTemplateId: string | null,
  designConfig: Record<string, any> | undefined,
  cardNumber: string
): Promise<string | null> {
  if (!designConfig) return existingTemplateId;
  const payload = {
    branchId,
    templateName: `Card Design - ${cardNumber}`,
    cardOrientation: designConfig.cardOrientation || "VERTICAL",
    frontThemeJson: {
      accentColorHex: designConfig.accentColorHex || "#0f2347",
      headerTitle: designConfig.headerTitle || "",
      headerSubtitle: designConfig.headerSubtitle || "",
      footerNote: designConfig.footerNote || "",
      customLogoUrl: designConfig.customLogoUrl || null,
      customFields: Array.isArray(designConfig.customFields) ? designConfig.customFields.filter((f: any) => f.side !== "BACK") : [],
      showBloodGroup: designConfig.showBloodGroup ?? true,
      showDepartment: designConfig.showDepartment ?? true,
      showValidUntil: designConfig.showValidUntil ?? true,
      showQrCode: designConfig.showQrCode ?? true,
    },
    backThemeJson: {
      backInstructions: designConfig.backInstructions || "",
      backAddress: designConfig.backAddress || "",
      customFields: Array.isArray(designConfig.customFields) ? designConfig.customFields.filter((f: any) => f.side === "BACK") : [],
    },
    emergencyHelpline: designConfig.emergencyHelpline ?? null,
    authorizedSignatory: designConfig.authorizedSignatory ?? null,
    signatureImageUrl: designConfig.signatureImageUrl ?? null,
    isDefault: false,
  };
  if (existingTemplateId) {
    await db.idCardDesignTemplate.update({ where: { id: existingTemplateId }, data: payload });
    return existingTemplateId;
  }
  const created = await db.idCardDesignTemplate.create({ data: payload });
  return created.id;
}

export const issueIdCards = asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({
    where: { id: req.body.employeeId },
    include: { user: true, designation: true, department: true },
  });
  if (!emp) throw new AppError(404, "Employee not found");
  if (emp.employmentStatus !== "ACTIVE") throw new AppError(400, "ID card can only be issued to ACTIVE employees");
  if (emp.employmentType !== "FULL_TIME" && !req.body.allowNonFullTimeOverride) {
    throw new AppError(400, "ID cards are strictly for FULL_TIME employees (enable explicit override if approved)");
  }

  const fy = getFinancialYear();
  const cardNumber = await nextDocumentNumber(req.tenantDb, { docType: "ID_CARD", prefix: "ID", financialYear: fy, branchId: emp.branchId });
  const prevActive = await req.tenantDb.employeeIdCard.findMany({ where: { employeeId: emp.id, status: IdCardStatus.ACTIVE } });
  const versionNo = prevActive.length > 0 ? Math.max(...prevActive.map((c) => c.versionNo)) + 1 : 1;
  const templateId = await saveIdCardDesignTemplate(req.tenantDb, emp.branchId, req.body.templateId ?? null, req.body.designConfig, cardNumber);

  const card = await req.tenantDb.$transaction(async (tx) => {
    await tx.employeeIdCard.updateMany({ where: { employeeId: emp.id, status: IdCardStatus.ACTIVE }, data: { status: IdCardStatus.SUPERSEDED } });
    const created = await tx.employeeIdCard.create({
      data: {
        employeeId: emp.id,
        templateId,
        cardNumber,
        versionNo,
        holderPhotoUrl: req.body.holderPhotoUrl ?? emp.user.avatarUrl ?? null,
        designationLabel: req.body.designationLabel || emp.designation?.title || emp.employeeCategory,
        departmentLabel: req.body.departmentLabel !== undefined ? req.body.departmentLabel : (emp.department?.name ?? null),
        bloodGroup: req.body.bloodGroup !== undefined ? req.body.bloodGroup : (emp.bloodGroup ?? null),
        emergencyPhone: req.body.emergencyPhone !== undefined ? req.body.emergencyPhone : (emp.emergencyContact ?? null),
        validUntil: req.body.validUntil ? new Date(req.body.validUntil) : null,
        issuedById: req.user!.sub,
      },
    });
    await registerPublicQrDocument(tx, {
      docType: VerifiableDocType.EMPLOYEE_ID_CARD,
      documentNumber: created.cardNumber,
      verifyToken: created.publicVerifyToken,
      entityId: created.id,
      branchId: emp.branchId,
      holderName: emp.user.fullName,
      issuedDate: created.issuedDate,
      isValid: true,
      statusLabel: "ACTIVE FULL-TIME EMPLOYEE",
      metaSummaryJson: { designation: created.designationLabel, department: created.departmentLabel, employeeCode: emp.employeeCode },
    });
    return created;
  });

  const verifyUrl = await buildVerifyUrl(req.tenantDb, "EMPLOYEE_ID_CARD", card.cardNumber, card.publicVerifyToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  return sendSuccess(res, { ...card, verifyUrl, qrDataUrl }, "Employee ID card issued", 201);
});

export const updateIdCards = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.employeeIdCard.findUnique({
    where: { id: req.params.id },
    include: { employee: { include: { user: true } } },
  });
  if (!existing) throw new AppError(404, "Employee ID card not found");

  const templateId = await saveIdCardDesignTemplate(
    req.tenantDb,
    existing.employee.branchId,
    existing.templateId ?? null,
    req.body.designConfig,
    existing.cardNumber
  );

  const updated = await req.tenantDb.employeeIdCard.update({
    where: { id: existing.id },
    data: {
      templateId,
      ...(req.body.holderPhotoUrl !== undefined ? { holderPhotoUrl: req.body.holderPhotoUrl } : {}),
      ...(req.body.designationLabel !== undefined ? { designationLabel: req.body.designationLabel } : {}),
      ...(req.body.departmentLabel !== undefined ? { departmentLabel: req.body.departmentLabel } : {}),
      ...(req.body.bloodGroup !== undefined ? { bloodGroup: req.body.bloodGroup } : {}),
      ...(req.body.emergencyPhone !== undefined ? { emergencyPhone: req.body.emergencyPhone } : {}),
      ...(req.body.validUntil !== undefined ? { validUntil: req.body.validUntil ? new Date(req.body.validUntil) : null } : {}),
    },
  });

  await req.tenantDb.publicQrDocument.updateMany({
    where: { verifyToken: existing.publicVerifyToken },
    data: {
      metaSummaryJson: {
        designation: updated.designationLabel,
        department: updated.departmentLabel,
        employeeCode: existing.employee.employeeCode,
      },
    },
  });

  return sendSuccess(res, updated, "Employee ID card updated");
});

export const revokeIdCards = asyncHandler(async (req, res) => {
  const card = await req.tenantDb.employeeIdCard.update({
    where: { id: req.params.id },
    data: { status: IdCardStatus.REVOKED, revokedAt: new Date(), revokedReason: req.body.reason },
  });
  await req.tenantDb.publicQrDocument.updateMany({
    where: { verifyToken: card.publicVerifyToken },
    data: { isValid: false, statusLabel: `REVOKED: ${req.body.reason}` },
  });
  return sendSuccess(res, card, "ID card revoked");
});

// --- Client Service / Product Delivery Certificates (Printable Decorated + Live QR) ---
export const listCertificates = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "issuedDate" });
  const clientIdFilter = req.user!.linkedClientId
    ? req.user!.linkedClientId
    : req.query.clientId
      ? String(req.query.clientId)
      : undefined;
  const dateRange = buildDateRangeFilter(p);
  const where = {
    ...(clientIdFilter ? { clientId: clientIdFilter } : {}),
    ...(dateRange ? { issuedDate: dateRange } : {}),
    ...(p.search ? { OR: [{ certificateNo: { contains: p.search } }, { certificateTitle: { contains: p.search } }, { awardedForSummary: { contains: p.search } }, { recipientName: { contains: p.search } }, { client: { companyName: { contains: p.search } } }] } : {}),
  };
  const orderBy = pickOrderBy(p, ["issuedDate", "certificateNo", "status"], { issuedDate: "desc" });
  const [rows, total] = await Promise.all([
    req.tenantDb.clientCertificate.findMany({ where, include: { client: { select: { id: true, clientCode: true, companyName: true, city: true, state: true } } }, orderBy, skip: p.skip, take: p.take }),
    req.tenantDb.clientCertificate.count({ where }),
  ]);

  const projectIds = Array.from(new Set(rows.map((r) => r.projectId).filter(Boolean))) as string[];
  const engagementIds = Array.from(new Set(rows.map((r) => r.engagementId).filter(Boolean))) as string[];

  const [projects, engagements] = await Promise.all([
    projectIds.length
      ? req.tenantDb.project.findMany({ where: { id: { in: projectIds } }, select: { id: true, projectCode: true, title: true } })
      : Promise.resolve([]),
    engagementIds.length
      ? req.tenantDb.serviceEngagement.findMany({
          where: { id: { in: engagementIds } },
          select: { id: true, engagementCode: true, service: { select: { name: true } }, plan: { select: { name: true } } },
        })
      : Promise.resolve([]),
  ]);

  const projMap = new Map(projects.map((p) => [p.id, p]));
  const engMap = new Map(engagements.map((e) => [e.id, e]));

  return sendPaginated(
    res,
    rows.map((r) => ({
      ...r,
      linkedProject: r.projectId ? projMap.get(r.projectId) ?? null : null,
      linkedEngagement: r.engagementId ? engMap.get(r.engagementId) ?? null : null,
    })),
    total,
    p
  );
});

export const getCertificatesById = asyncHandler(async (req, res) => {
  const cert = await req.tenantDb.clientCertificate.findUnique({
    where: { id: req.params.id },
    include: { client: { select: { id: true, clientCode: true, companyName: true, primaryContact: true, city: true, state: true } } },
  });
  if (!cert) throw new AppError(404, "Certificate not found");
  if (req.user!.linkedClientId && cert.clientId !== req.user!.linkedClientId) {
    throw new AppError(403, "Access denied");
  }

  const [linkedProject, linkedEngagement, branch, billingProfile, issuedBy] = await Promise.all([
    cert.projectId
      ? req.tenantDb.project.findUnique({ where: { id: cert.projectId }, select: { id: true, projectCode: true, title: true, status: true, completedAt: true } })
      : Promise.resolve(null),
    cert.engagementId
      ? req.tenantDb.serviceEngagement.findUnique({
          where: { id: cert.engagementId },
          select: { id: true, engagementCode: true, serviceStartDate: true, serviceEndDate: true, service: { select: { name: true } }, plan: { select: { name: true } } },
        })
      : Promise.resolve(null),
    req.tenantDb.branch.findUnique({ where: { id: cert.branchId }, select: { id: true, branchCode: true, name: true, city: true, state: true, address: true } }),
    req.tenantDb.billingDesignProfile.findFirst({
      where: { OR: [{ branchId: cert.branchId }, { branchId: null }] },
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
      select: {
        billingEntityName: true,
        invoiceLogoUrl: true,
        signatureImageUrl: true,
        companyStampUrl: true,
        authorizedSignatory: true,
        websiteUrl: true,
      },
    }),
    cert.issuedById
      ? req.tenantDb.tenantUserRef.findUnique({ where: { id: cert.issuedById }, select: { id: true, fullName: true } })
      : Promise.resolve(null),
  ]);

  const verifyUrl = await buildVerifyUrl(req.tenantDb, "CLIENT_CERTIFICATE", cert.certificateNo, cert.publicVerifyToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  const companyName = billingProfile?.billingEntityName || req.tenantInfo?.legalName || req.tenantInfo?.name || "Saampark Technology & Research PVT LTD";
  const badgeEmbedHtml = `<a href="${verifyUrl}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:4px;border:1px solid #1d4ed8;color:#1e3a8a;text-decoration:none;font-family:sans-serif;font-size:12px;font-weight:600;">Verified by ${companyName} • ${cert.certificateNo}</a>`;

  return sendSuccess(res, {
    ...cert,
    linkedProject,
    linkedEngagement,
    branch,
    issuedBy,
    issuerBrand: {
      companyName,
      accentColorHex: req.tenantInfo?.accentColorHex || "#1e3a8a",
      logoUrl: billingProfile?.invoiceLogoUrl || req.tenantInfo?.logoUrl || null,
      signatureImageUrl: billingProfile?.signatureImageUrl || null,
      companyStampUrl: billingProfile?.companyStampUrl || null,
      authorizedSignatory: billingProfile?.authorizedSignatory || issuedBy?.fullName || "Authorized Signatory",
      websiteUrl: billingProfile?.websiteUrl || req.tenantInfo?.primaryDomain || null,
    },
    verifyUrl,
    qrDataUrl,
    badgeEmbedHtml,
  });
});

export const issueCertificates = asyncHandler(async (req, res) => {
  const client = await req.tenantDb.client.findUnique({ where: { id: req.body.clientId } });
  if (!client) throw new AppError(404, "Client not found");

  if (req.body.projectId) {
    const proj = await req.tenantDb.project.findUnique({ where: { id: req.body.projectId }, select: { clientId: true } });
    if (!proj || proj.clientId !== client.id) throw new AppError(400, "Selected project does not belong to this client");
  }
  if (req.body.engagementId) {
    const eng = await req.tenantDb.serviceEngagement.findUnique({ where: { id: req.body.engagementId }, select: { clientId: true } });
    if (!eng || eng.clientId !== client.id) throw new AppError(400, "Selected subscription does not belong to this client");
  }

  const certNo = await nextDocumentNumber(req.tenantDb, { docType: "CERTIFICATE", prefix: "CERT", financialYear: getFinancialYear(), branchId: client.branchId });

  const cert = await req.tenantDb.clientCertificate.create({
    data: {
      certificateNo: certNo,
      branchId: client.branchId,
      subBranchId: client.subBranchId,
      clientId: client.id,
      projectId: req.body.projectId ?? null,
      engagementId: req.body.engagementId ?? null,
      certificateTitle: req.body.certificateTitle,
      recipientName: client.companyName,
      awardedForSummary: req.body.awardedForSummary,
      validUntil: req.body.validUntil ? new Date(req.body.validUntil) : null,
      issuedById: req.user!.sub,
    },
  });

  await registerPublicQrDocument(req.tenantDb, {
    docType: VerifiableDocType.CLIENT_CERTIFICATE,
    documentNumber: cert.certificateNo,
    verifyToken: cert.publicVerifyToken,
    entityId: cert.id,
    branchId: client.branchId,
    holderName: cert.recipientName,
    issuedDate: cert.issuedDate,
    isValid: true,
    statusLabel: "VERIFIED CLIENT CERTIFICATE",
    metaSummaryJson: { title: cert.certificateTitle, awardedFor: cert.awardedForSummary, validUntil: cert.validUntil },
  });

  const verifyUrl = await buildVerifyUrl(req.tenantDb, "CLIENT_CERTIFICATE", cert.certificateNo, cert.publicVerifyToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  const badgeEmbedHtml = `<a href="${verifyUrl}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:4px;border:1px solid #1d4ed8;color:#1e3a8a;text-decoration:none;font-family:sans-serif;font-size:12px;">Verified by Saampark • ${cert.certificateNo}</a>`;

  return sendSuccess(res, { ...cert, verifyUrl, qrDataUrl, badgeEmbedHtml }, "Client service certificate issued", 201);
});

export const revokeCertificates = asyncHandler(async (req, res) => {
  const cert = await req.tenantDb.clientCertificate.findUnique({ where: { id: req.params.id } });
  if (!cert) throw new AppError(404, "Certificate not found");
  const updated = await req.tenantDb.$transaction(async (tx) => {
    const u = await tx.clientCertificate.update({
      where: { id: cert.id },
      data: { status: "REVOKED", revokedAt: new Date(), revokedReason: req.body.reason },
    });
    await tx.publicQrDocument.updateMany({
      where: { verifyToken: cert.publicVerifyToken },
      data: { isValid: false, statusLabel: `REVOKED: ${req.body.reason}` },
    });
    return u;
  });
  return sendSuccess(res, updated, "Certificate revoked");
});

export const listLetters = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const where = p.search ? { OR: [{ letterNo: { contains: p.search } }, { recipientName: { contains: p.search } }, { subject: { contains: p.search } }] } : {};
  const [rows, total] = await Promise.all([
    req.tenantDb.officialLetter.findMany({ where, orderBy: { issuedDate: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.officialLetter.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const getLettersById = asyncHandler(async (req, res) => {
  const letter = await req.tenantDb.officialLetter.findUnique({ where: { id: req.params.id } });
  if (!letter) throw new AppError(404, "Official letter not found");

  const [branch, billingProfile] = await Promise.all([
    req.tenantDb.branch.findUnique({ where: { id: letter.branchId }, select: { id: true, branchCode: true, name: true, city: true, state: true, address: true, phone: true, email: true } }),
    req.tenantDb.billingDesignProfile.findFirst({
      where: { OR: [{ branchId: letter.branchId }, { branchId: null }] },
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
      select: { billingEntityName: true, brandTitle: true, brandSubtitle: true, cin: true, gstin: true, addressLine: true, supportPhone: true, supportEmail: true, websiteUrl: true, invoiceLogoUrl: true, signatureImageUrl: true, companyStampUrl: true, authorizedSignatory: true, authorizedSignatoryTitle: true },
    }),
  ]);

  const verifyUrl = await buildVerifyUrl(req.tenantDb, "OFFICIAL_LETTER", letter.letterNo, letter.publicVerifyToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  return sendSuccess(res, {
    ...letter,
    branch,
    issuerBrand: {
      companyName: billingProfile?.billingEntityName || req.tenantInfo?.legalName || req.tenantInfo?.name || "Saampark",
      brandTitle: billingProfile?.brandTitle || null,
      brandSubtitle: billingProfile?.brandSubtitle || null,
      cin: billingProfile?.cin || null,
      gstin: billingProfile?.gstin || null,
      addressLine: billingProfile?.addressLine || branch?.address || null,
      supportPhone: billingProfile?.supportPhone || branch?.phone || null,
      supportEmail: billingProfile?.supportEmail || branch?.email || null,
      websiteUrl: billingProfile?.websiteUrl || req.tenantInfo?.primaryDomain || null,
      logoUrl: billingProfile?.invoiceLogoUrl || req.tenantInfo?.logoUrl || null,
      signatureImageUrl: billingProfile?.signatureImageUrl || null,
      companyStampUrl: billingProfile?.companyStampUrl || null,
      authorizedSignatory: billingProfile?.authorizedSignatory || "Authorized Signatory",
      authorizedSignatoryTitle: billingProfile?.authorizedSignatoryTitle || "Management",
    },
    verifyUrl,
    qrDataUrl,
  });
});

export const createLetters = asyncHandler(async (req, res) => {
  const letterNo = await nextDocumentNumber(req.tenantDb, { docType: "LETTER", prefix: "LTR", financialYear: getFinancialYear(), branchId: req.body.branchId });
  const letter = await req.tenantDb.officialLetter.create({
    data: { ...req.body, letterNo, issuedById: req.user!.sub },
  });
  await registerPublicQrDocument(req.tenantDb, {
    docType: VerifiableDocType.OFFICIAL_LETTER,
    documentNumber: letter.letterNo,
    verifyToken: letter.publicVerifyToken,
    entityId: letter.id,
    branchId: letter.branchId,
    holderName: letter.recipientName,
    issuedDate: letter.issuedDate,
    isValid: true,
    statusLabel: `ACTIVE (${letter.letterType})`,
    metaSummaryJson: { subject: letter.subject, letterType: letter.letterType },
  });
  const verifyUrl = await buildVerifyUrl(req.tenantDb, "OFFICIAL_LETTER", letter.letterNo, letter.publicVerifyToken);
  return sendSuccess(res, { ...letter, verifyUrl }, "Official letter issued", 201);
});

// --- QR Scan Logs ---
export const listQrLogs = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const [rows, total] = await Promise.all([
    req.tenantDb.qrScanLog.findMany({ include: { qrDocument: { select: { docType: true, documentNumber: true, holderName: true, statusLabel: true } } }, orderBy: { scannedAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.qrScanLog.count(),
  ]);
  return sendPaginated(res, rows, total, p);
});
