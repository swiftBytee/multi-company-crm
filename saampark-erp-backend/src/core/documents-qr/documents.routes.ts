import { Router } from "express";
import { z } from "zod";
import { IdCardStatus, VerifiableDocType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { nextDocumentNumber } from "../../shared/finance";
import { getFinancialYear } from "../../shared/date";
import { buildVerifyUrl, generateQrDataUrl, registerPublicQrDocument } from "../../shared/qr";

const router = Router();

// --- Public Universal QR Verification Endpoint (No Login Required) ---
router.get("/public/verify", asyncHandler(async (req, res) => {
  const token = req.query.token ? String(req.query.token) : "";
  const docId = req.query.id ? String(req.query.id) : "";
  const docType = req.query.type ? String(req.query.type) : "";

  const doc = token
    ? await req.tenantDb.publicQrDocument.findUnique({ where: { verifyToken: token } })
    : docId && docType
      ? await req.tenantDb.publicQrDocument.findUnique({
          where: {
            docType_documentNumber: {
              docType: docType as VerifiableDocType,
              documentNumber: docId,
            },
          },
        })
      : null;

  if (!doc) {
    return res.status(404).json({ success: false, code: "QR_NOT_FOUND", message: "Document not found or invalid QR code" });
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

  return sendSuccess(res, {
    verified: doc.isValid,
    docType: doc.docType,
    documentNumber: doc.documentNumber,
    holderName: doc.holderName,
    issuedDate: doc.issuedDate,
    statusLabel: doc.statusLabel,
    summary: doc.metaSummaryJson,
  }, doc.isValid ? "Authentic document verified" : `Document status: ${doc.statusLabel}`);
}));

router.use(requireAuth);

// --- Full-Time Employee ID Cards ---
router.get("/id-cards", asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.employeeIdCard.findMany({
    where: req.query.employeeId ? { employeeId: String(req.query.employeeId) } : {},
    include: { employee: { include: { user: { select: { fullName: true, email: true, avatarUrl: true } }, branch: { select: { name: true } } } } },
    orderBy: { createdAt: "desc" },
  });
  return sendSuccess(res, rows);
}));

router.post("/id-cards/issue", requireAdminOrSuperAdmin, validateBody(z.object({
  employeeId: z.string().uuid(),
  templateId: z.string().uuid().optional(),
  validUntil: z.string().optional(),
  allowNonFullTimeOverride: z.boolean().default(false),
})), asyncHandler(async (req, res) => {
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

  const card = await req.tenantDb.$transaction(async (tx) => {
    await tx.employeeIdCard.updateMany({ where: { employeeId: emp.id, status: IdCardStatus.ACTIVE }, data: { status: IdCardStatus.SUPERSEDED } });
    const created = await tx.employeeIdCard.create({
      data: {
        employeeId: emp.id,
        templateId: req.body.templateId ?? null,
        cardNumber,
        versionNo,
        holderPhotoUrl: emp.user.avatarUrl ?? null,
        designationLabel: emp.designation?.title ?? emp.employeeCategory,
        departmentLabel: emp.department?.name ?? null,
        bloodGroup: emp.bloodGroup ?? null,
        emergencyPhone: emp.emergencyContact ?? null,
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
}));

router.post("/id-cards/:id/revoke", requireAdminOrSuperAdmin, validateBody(z.object({ reason: z.string().min(3) })), asyncHandler(async (req, res) => {
  const card = await req.tenantDb.employeeIdCard.update({
    where: { id: req.params.id },
    data: { status: IdCardStatus.REVOKED, revokedAt: new Date(), revokedReason: req.body.reason },
  });
  await req.tenantDb.publicQrDocument.updateMany({
    where: { verifyToken: card.publicVerifyToken },
    data: { isValid: false, statusLabel: `REVOKED: ${req.body.reason}` },
  });
  return sendSuccess(res, card, "ID card revoked");
}));

// --- Client Showcase Certificates & Embeddable Badge ---
router.get("/certificates", asyncHandler(async (req, res) => {
  const clientIdFilter = req.user!.linkedClientId ? req.user!.linkedClientId : req.query.clientId ? String(req.query.clientId) : undefined;
  const rows = await req.tenantDb.clientCertificate.findMany({
    where: clientIdFilter ? { clientId: clientIdFilter } : {},
    include: { client: { select: { id: true, companyName: true } } },
    orderBy: { issuedDate: "desc" },
  });
  return sendSuccess(res, rows);
}));

router.post("/certificates/issue", requireAdminOrSuperAdmin, validateBody(z.object({
  clientId: z.string().uuid(),
  projectId: z.string().uuid().optional().nullable(),
  engagementId: z.string().uuid().optional().nullable(),
  certificateTitle: z.string().min(3),
  awardedForSummary: z.string().min(5),
  validUntil: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const client = await req.tenantDb.client.findUnique({ where: { id: req.body.clientId } });
  if (!client) throw new AppError(404, "Client not found");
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
    statusLabel: "VERIFIED PARTNER / CERTIFICATE",
    metaSummaryJson: { title: cert.certificateTitle, awardedFor: cert.awardedForSummary, validUntil: cert.validUntil },
  });

  const verifyUrl = await buildVerifyUrl(req.tenantDb, "CLIENT_CERTIFICATE", cert.certificateNo, cert.publicVerifyToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  const badgeEmbedHtml = `<a href="${verifyUrl}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:8px;border:1px solid #2563eb;color:#1e3a8a;text-decoration:none;font-family:sans-serif;font-size:12px;">Verified by Saampark • ${cert.certificateNo}</a>`;

  return sendSuccess(res, { ...cert, verifyUrl, qrDataUrl, badgeEmbedHtml }, "Showcase certificate issued", 201);
}));

// --- Official HR & Client Letters ---
router.get("/letters", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.officialLetter.findMany({
    orderBy: { issuedDate: "desc" },
    take: 100,
  }));
}));

router.post("/letters", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  letterType: z.string().min(2),
  recipientType: z.enum(["EMPLOYEE", "CLIENT"]),
  recipientId: z.string().uuid(),
  recipientName: z.string().min(2),
  subject: z.string().min(2),
  bodyHtml: z.string().min(5),
})), asyncHandler(async (req, res) => {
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
}));

// --- QR Scan Logs ---
router.get("/qr-logs", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.qrScanLog.findMany({
    include: { qrDocument: { select: { docType: true, documentNumber: true, holderName: true, statusLabel: true } } },
    orderBy: { scannedAt: "desc" },
    take: 100,
  }));
}));

export default router;
