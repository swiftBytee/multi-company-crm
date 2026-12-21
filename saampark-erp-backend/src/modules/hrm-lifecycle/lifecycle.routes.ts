import { Router } from "express";
import { z } from "zod";
import {
  AssetCategory, AssetInventoryStatus, CandidateStage, ClearanceStatus,
  DisciplinaryStatus, DocVerificationStatus, EmployeeDocType, EmploymentStatus,
  ExitType, FnfStatus, IdCardStatus, OnboardingTaskStatus, ReimbursementPayoutPreference,
  ReimbursementStatus, ResignationStatus, StatutoryReturnType, TaxRegime, VerifiableDocType,
  WarningSeverity,
} from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { getFinancialYear } from "../../shared/date";
import { registerPublicQrDocument } from "../../shared/qr";
import { requireAuth, requireAdminOrSuperAdmin, requireSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { createUploader, toPublicUploadUrl } from "../../shared/middleware/upload";

const router = Router();
const hrDocUpload = createUploader("hr-docs");
router.use(requireAuth);

// --- 1. Onboarding & KYC Documents ---
router.get("/documents", asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  return sendSuccess(res, await req.tenantDb.employeeDocument.findMany({
    where: isAdmin ? (req.query.employeeId ? { employeeId: String(req.query.employeeId) } : {}) : { employeeId: emp?.id ?? "none" },
    include: { employee: { include: { user: { select: { fullName: true } } } } },
    orderBy: { createdAt: "desc" },
  }));
}));

router.post("/documents", hrDocUpload.single("file"), asyncHandler(async (req, res) => {
  if (!req.file) throw new AppError(400, "Document file required");
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  let targetEmpId = req.body.employeeId ? String(req.body.employeeId) : "";
  if (!targetEmpId || !isAdmin) {
    const own = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
    if (!own) throw new AppError(400, "Upload your KYC from your 360° User Profile (/users) to auto-initialize your KYC vault");
    targetEmpId = own.id;
  }
  const doc = await req.tenantDb.employeeDocument.create({
    data: {
      employeeId: targetEmpId,
      docType: req.body.docType as EmployeeDocType,
      title: String(req.body.title),
      docNumberMasked: req.body.docNumberMasked || null,
      fileUrl: toPublicUploadUrl("hr-docs", req.file.filename),
      expiryDate: req.body.expiryDate ? new Date(String(req.body.expiryDate)) : null,
    },
  });
  return sendSuccess(res, doc, "Employee document uploaded", 201);
}));

router.patch("/documents/:id/verify", requireAdminOrSuperAdmin, validateBody(z.object({
  verificationStatus: z.nativeEnum(DocVerificationStatus),
  rejectionReason: z.string().optional(),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.employeeDocument.update({
    where: { id: req.params.id },
    data: { ...req.body, verifiedById: req.user!.sub, verifiedAt: new Date() },
  }), "Document verification updated");
}));

router.patch("/onboarding-tasks/:id", validateBody(z.object({
  status: z.nativeEnum(OnboardingTaskStatus),
  remarks: z.string().optional(),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.employeeOnboardingTask.update({
    where: { id: req.params.id },
    data: { ...req.body, completedAt: req.body.status === "COMPLETED" ? new Date() : null },
  }), "Onboarding task updated");
}));

// --- 2. Company Assets & Allocation ---
router.get("/assets", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.companyAsset.findMany({
    include: { allocations: { where: { status: "ACTIVE" }, include: { employee: { include: { user: { select: { fullName: true } } } } } } },
    orderBy: { createdAt: "desc" },
  }));
}));

router.post("/assets", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  category: z.nativeEnum(AssetCategory),
  name: z.string().min(2),
  brand: z.string().optional(),
  serialNumber: z.string().optional(),
  purchaseCost: z.coerce.number().min(0).optional(),
  warrantyExpiry: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const assetCode = await nextDocumentNumber(req.tenantDb, { docType: "ASSET", prefix: "AST", financialYear: getFinancialYear(), branchId: req.body.branchId });
  return sendSuccess(res, await req.tenantDb.companyAsset.create({
    data: { ...req.body, assetCode, warrantyExpiry: req.body.warrantyExpiry ? new Date(req.body.warrantyExpiry) : null },
  }), "Asset created", 201);
}));

router.post("/assets/:id/allocate", requireAdminOrSuperAdmin, validateBody(z.object({
  employeeId: z.string().uuid(),
  assignedCondition: z.string().default("GOOD"),
})), asyncHandler(async (req, res) => {
  const out = await req.tenantDb.$transaction(async (tx) => {
    await tx.companyAsset.update({ where: { id: req.params.id }, data: { status: AssetInventoryStatus.ALLOCATED } });
    return tx.employeeAssetAllocation.create({
      data: { assetId: req.params.id, employeeId: req.body.employeeId, assignedById: req.user!.sub, assignedCondition: req.body.assignedCondition },
    });
  });
  return sendSuccess(res, out, "Asset allocated", 201);
}));

router.post("/asset-allocations/:id/return", requireAdminOrSuperAdmin, validateBody(z.object({
  returnCondition: z.string().default("GOOD"),
  damageChargeAmount: z.coerce.number().min(0).default(0),
})), asyncHandler(async (req, res) => {
  const alloc = await req.tenantDb.employeeAssetAllocation.findUnique({ where: { id: req.params.id } });
  if (!alloc) throw new AppError(404, "Allocation not found");
  const out = await req.tenantDb.$transaction(async (tx) => {
    await tx.companyAsset.update({ where: { id: alloc.assetId }, data: { status: AssetInventoryStatus.AVAILABLE, currentCondition: req.body.returnCondition } });
    return tx.employeeAssetAllocation.update({
      where: { id: alloc.id },
      data: { status: req.body.damageChargeAmount > 0 ? "DAMAGED_CHARGED" : "RETURNED", returnedAt: new Date(), returnedToUserId: req.user!.sub, returnCondition: req.body.returnCondition, damageChargeAmount: req.body.damageChargeAmount },
    });
  });
  return sendSuccess(res, out, "Asset returned");
}));

// --- 3. Resignation, Exit Clearance & Full & Final (FnF) Settlement ---
router.get("/resignations", asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  return sendSuccess(res, await req.tenantDb.resignationRequest.findMany({
    where: isAdmin ? {} : { employeeId: emp?.id ?? "none" },
    include: {
      employee: { include: { user: { select: { fullName: true } } } },
      clearanceItems: true,
      fnfSettlement: true,
    },
    orderBy: { createdAt: "desc" },
  }));
}));

router.post("/resignations", validateBody(z.object({
  employeeId: z.string().uuid(),
  exitType: z.nativeEnum(ExitType).default(ExitType.VOLUNTARY_RESIGNATION),
  requestedLastWorkingDay: z.string(),
  reasonCategory: z.string().optional(),
  reasonDetails: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { id: req.body.employeeId } });
  if (!emp) throw new AppError(404, "Employee not found");
  const resignationNo = await nextDocumentNumber(req.tenantDb, { docType: "RESIGNATION", prefix: "RES", financialYear: getFinancialYear(), branchId: emp.branchId });

  const created = await req.tenantDb.$transaction(async (tx) => {
    const r = await tx.resignationRequest.create({
      data: {
        resignationNo,
        employeeId: emp.id,
        exitType: req.body.exitType,
        resignationDate: new Date(),
        requestedLastWorkingDay: new Date(req.body.requestedLastWorkingDay),
        reasonCategory: req.body.reasonCategory,
        reasonDetails: req.body.reasonDetails,
        status: ResignationStatus.SUBMITTED,
      },
    });
    await tx.employeeProfile.update({ where: { id: emp.id }, data: { employmentStatus: EmploymentStatus.ON_NOTICE } });

    // Auto-populate clearance checklist from active assets + active loans
    const assets = await tx.employeeAssetAllocation.findMany({ where: { employeeId: emp.id, status: "ACTIVE" }, include: { asset: true } });
    for (const a of assets) {
      await tx.exitClearanceItem.create({
        data: { resignationId: r.id, departmentCode: "IT_ASSETS", itemLabel: `Return ${a.asset.name} (${a.asset.assetCode})` },
      });
    }
    const loans = await tx.employeeAdvanceLoan.findMany({ where: { employeeId: emp.id, status: "ACTIVE" } });
    for (const l of loans) {
      await tx.exitClearanceItem.create({
        data: { resignationId: r.id, departmentCode: "FINANCE_LOANS", itemLabel: `Recover loan balance ₹${l.remainingBalance}`, deductionAmount: l.remainingBalance },
      });
    }
    await tx.exitClearanceItem.create({
      data: { resignationId: r.id, departmentCode: "HR_ADMIN", itemLabel: "Revoke work email, SSO & collect ID card" },
    });
    return r;
  });

  return sendSuccess(res, created, "Resignation submitted & clearance checklist generated", 201);
}));

router.patch("/clearance/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  status: z.nativeEnum(ClearanceStatus),
  deductionAmount: z.coerce.number().min(0).default(0),
  remarks: z.string().optional(),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.exitClearanceItem.update({
    where: { id: req.params.id },
    data: { ...req.body, ownerUserId: req.user!.sub, clearedAt: new Date() },
  }), "Clearance item updated");
}));

router.post("/resignations/:id/fnf", requireSuperAdmin, validateBody(z.object({
  unpaidSalaryAmount: z.coerce.number().min(0).default(0),
  leaveEncashmentAmount: z.coerce.number().min(0).default(0),
  pendingCommissionAmount: z.coerce.number().min(0).default(0),
  bonusOrIncentiveAmount: z.coerce.number().min(0).default(0),
  noticeRecoveryAmount: z.coerce.number().min(0).default(0),
  pendingLoanDeduction: z.coerce.number().min(0).default(0),
  assetDamageDeduction: z.coerce.number().min(0).default(0),
  taxTdsDeduction: z.coerce.number().min(0).default(0),
  remarks: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const resig = await req.tenantDb.resignationRequest.findUnique({ where: { id: req.params.id }, include: { employee: { include: { user: true } } } });
  if (!resig) throw new AppError(404, "Resignation not found");

  const b = req.body;
  const totalAdditions = round2(b.unpaidSalaryAmount + b.leaveEncashmentAmount + b.pendingCommissionAmount + b.bonusOrIncentiveAmount);
  const totalDeductions = round2(b.noticeRecoveryAmount + b.pendingLoanDeduction + b.assetDamageDeduction + b.taxTdsDeduction);
  const netSettlementAmount = round2(totalAdditions - totalDeductions);
  const settlementNo = await nextDocumentNumber(req.tenantDb, { docType: "FNF", prefix: "FNF", financialYear: getFinancialYear(), branchId: resig.employee.branchId });

  const fnf = await req.tenantDb.$transaction(async (tx) => {
    const f = await tx.fnfSettlement.create({
      data: {
        settlementNo,
        resignationId: resig.id,
        employeeId: resig.employeeId,
        lastWorkingDay: resig.approvedLastWorkingDay ?? resig.requestedLastWorkingDay,
        ...b,
        totalAdditions,
        totalDeductions,
        netSettlementAmount,
        status: FnfStatus.APPROVED,
        approvedById: req.user!.sub,
        approvedAt: new Date(),
      },
    });
    // Auto-revoke active ID card & mark employee exited
    const cards = await tx.employeeIdCard.findMany({ where: { employeeId: resig.employeeId, status: IdCardStatus.ACTIVE } });
    for (const c of cards) {
      await tx.employeeIdCard.update({ where: { id: c.id }, data: { status: IdCardStatus.REVOKED, revokedAt: new Date(), revokedReason: "Employee exited (FnF finalized)" } });
      await tx.publicQrDocument.updateMany({ where: { verifyToken: c.publicVerifyToken }, data: { isValid: false, statusLabel: "REVOKED (EXITED)" } });
    }
    await tx.employeeProfile.update({ where: { id: resig.employeeId }, data: { employmentStatus: EmploymentStatus.RESIGNED, dateOfExit: f.lastWorkingDay } });
    await tx.resignationRequest.update({ where: { id: resig.id }, data: { status: ResignationStatus.EXIT_COMPLETED } });
    await registerPublicQrDocument(tx, {
      docType: VerifiableDocType.FNF_SETTLEMENT,
      documentNumber: f.settlementNo,
      verifyToken: f.publicVerifyToken,
      entityId: f.id,
      branchId: resig.employee.branchId,
      holderName: resig.employee.user.fullName,
      issuedDate: new Date(),
      isValid: true,
      statusLabel: "FNF APPROVED",
      metaSummaryJson: { netSettlementAmount },
    });
    return f;
  });

  return sendSuccess(res, fnf, "FnF settlement finalized & ID card revoked", 201);
}));

// --- 4. Reimbursements ---
router.get("/reimbursement-categories", asyncHandler(async (req, res) => sendSuccess(res, await req.tenantDb.reimbursementCategory.findMany())));
router.get("/reimbursements", asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  return sendSuccess(res, await req.tenantDb.reimbursementClaim.findMany({
    where: isAdmin ? {} : { employeeId: emp?.id ?? "none" },
    include: { employee: { include: { user: { select: { fullName: true } } } }, category: true },
    orderBy: { createdAt: "desc" },
  }));
}));

router.post("/reimbursements", validateBody(z.object({
  categoryId: z.string().uuid(),
  projectId: z.string().uuid().optional().nullable(),
  fieldSessionId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  claimDate: z.string(),
  amount: z.coerce.number().positive(),
  payoutPreference: z.nativeEnum(ReimbursementPayoutPreference).default(ReimbursementPayoutPreference.ADD_TO_PAYSLIP),
  description: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  if (!emp) throw new AppError(404, "Employee profile not found");
  const claimNo = await nextDocumentNumber(req.tenantDb, { docType: "REIMBURSEMENT", prefix: "RMB", financialYear: getFinancialYear(), branchId: emp.branchId });
  const claim = await req.tenantDb.reimbursementClaim.create({
    data: { ...req.body, claimNo, employeeId: emp.id, branchId: emp.branchId, subBranchId: emp.subBranchId, claimDate: new Date(req.body.claimDate) },
  });
  return sendSuccess(res, claim, "Reimbursement submitted", 201);
}));

router.patch("/reimbursements/:id/review", requireAdminOrSuperAdmin, validateBody(z.object({
  status: z.nativeEnum(ReimbursementStatus),
  reviewerRemarks: z.string().optional(),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.reimbursementClaim.update({
    where: { id: req.params.id },
    data: { ...req.body, reviewedById: req.user!.sub, reviewedAt: new Date() },
  }), "Reimbursement reviewed");
}));

// --- 5. HR Policies, Announcements, Appraisals, Warnings ---
router.get("/policies", asyncHandler(async (req, res) => sendSuccess(res, await req.tenantDb.hrPolicy.findMany({ where: { isActive: true }, orderBy: { effectiveFrom: "desc" } }))));
router.post("/policies", requireAdminOrSuperAdmin, validateBody(z.object({
  policyCode: z.string().min(2),
  branchId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  category: z.string().default("GENERAL"),
  version: z.string().default("1.0"),
  contentHtml: z.string().min(2),
  requiresAcknowledgment: z.boolean().default(true),
  effectiveFrom: z.string().min(8),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.hrPolicy.create({
    data: { ...req.body, effectiveFrom: new Date(req.body.effectiveFrom), createdById: req.user!.sub },
  }), "HR policy published", 201);
}));
router.post("/policies/:id/acknowledge", asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  if (!emp) throw new AppError(404, "Employee profile not found");
  const ack = await req.tenantDb.policyAcknowledgment.upsert({
    where: { policyId_employeeId: { policyId: req.params.id, employeeId: emp.id } },
    update: {},
    create: { policyId: req.params.id, employeeId: emp.id, ipAddress: req.ip ?? null },
  });
  return sendSuccess(res, ack, "Policy acknowledged");
}));

router.get("/announcements", asyncHandler(async (req, res) => sendSuccess(res, await req.tenantDb.companyAnnouncement.findMany({ orderBy: [{ isPinned: "desc" }, { publishAt: "desc" }] }))));
router.post("/announcements", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  message: z.string().min(2),
  priority: z.string().default("NORMAL"),
  isPinned: z.boolean().default(false),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.companyAnnouncement.create({
    data: { ...req.body, createdById: req.user!.sub },
  }), "Announcement posted", 201);
}));

router.post("/appraisals/cycles", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.appraisalCycle.create({
    data: { title: req.body.title, periodStart: new Date(req.body.periodStart), periodEnd: new Date(req.body.periodEnd), status: req.body.status || "SELF_REVIEW" },
  }), "Appraisal cycle created", 201);
}));

router.get("/appraisals/cycles", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.appraisalCycle.findMany({
    include: { _count: { select: { reviews: true } } },
    orderBy: { createdAt: "desc" },
  }));
}));

router.get("/warnings", asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  return sendSuccess(res, await req.tenantDb.disciplinaryNotice.findMany({
    where: isAdmin ? {} : { employeeId: emp?.id ?? "none" },
    include: { employee: { include: { user: { select: { fullName: true } } } } },
    orderBy: { createdAt: "desc" },
  }));
}));

router.get("/candidates", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.jobCandidate.findMany({
    include: { jobOpening: { select: { jobCode: true, title: true } }, interviews: true },
    orderBy: { appliedAt: "desc" },
  }));
}));

router.get("/tax-declarations", asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  return sendSuccess(res, await req.tenantDb.employeeTaxDeclaration.findMany({
    where: isAdmin ? {} : { employeeId: emp?.id ?? "none" },
    include: { employee: { include: { user: { select: { fullName: true } } } }, items: true },
    orderBy: { updatedAt: "desc" },
  }));
}));

router.get("/statutory/batches", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.statutoryReturnBatch.findMany({
    orderBy: [{ year: "desc" }, { month: "desc" }],
  }));
}));

router.post("/warnings", requireAdminOrSuperAdmin, validateBody(z.object({
  employeeId: z.string().uuid(),
  severity: z.nativeEnum(WarningSeverity),
  incidentDate: z.string(),
  subject: z.string().min(3),
  details: z.string().min(5),
})), asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { id: req.body.employeeId }, include: { user: true } });
  if (!emp) throw new AppError(404, "Employee not found");
  const noticeNo = await nextDocumentNumber(req.tenantDb, { docType: "WARNING", prefix: "WRN", financialYear: getFinancialYear(), branchId: emp.branchId });
  const w = await req.tenantDb.disciplinaryNotice.create({
    data: { ...req.body, noticeNo, incidentDate: new Date(req.body.incidentDate), issuedById: req.user!.sub, status: DisciplinaryStatus.ISSUED },
  });
  await registerPublicQrDocument(req.tenantDb, {
    docType: VerifiableDocType.DISCIPLINARY_NOTICE,
    documentNumber: w.noticeNo,
    verifyToken: w.publicVerifyToken,
    entityId: w.id,
    branchId: emp.branchId,
    holderName: emp.user.fullName,
    issuedDate: w.createdAt,
    isValid: true,
    statusLabel: w.severity,
  });
  return sendSuccess(res, w, "Disciplinary notice issued", 201);
}));

// --- 6. Recruitment (ATS) ---
router.get("/jobs", asyncHandler(async (req, res) => sendSuccess(res, await req.tenantDb.jobOpening.findMany({ include: { _count: { select: { candidates: true } } }, orderBy: { createdAt: "desc" } }))));
router.post("/jobs", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  designationId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  vacanciesCount: z.coerce.number().int().positive().default(1),
  status: z.string().default("OPEN"),
})), asyncHandler(async (req, res) => {
  const jobCode = await nextDocumentNumber(req.tenantDb, { docType: "JOB", prefix: "JOB", financialYear: getFinancialYear(), branchId: req.body.branchId });
  return sendSuccess(res, await req.tenantDb.jobOpening.create({ data: { ...req.body, jobCode, openedAt: new Date() } }), "Job opening created", 201);
}));
router.post("/jobs/:jobId/candidates", asyncHandler(async (req, res) => {
  const job = await req.tenantDb.jobOpening.findUnique({ where: { id: req.params.jobId } });
  if (!job) throw new AppError(404, "Job opening not found");
  const candidateCode = await nextDocumentNumber(req.tenantDb, { docType: "CANDIDATE", prefix: "CND", financialYear: getFinancialYear(), branchId: job.branchId });
  return sendSuccess(res, await req.tenantDb.jobCandidate.create({
    data: { ...req.body, jobOpeningId: job.id, candidateCode, stage: CandidateStage.APPLIED },
  }), "Candidate added", 201);
}));
router.post("/candidates/:id/interviews", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.interviewRound.create({
    data: { ...req.body, candidateId: req.params.id, scheduledAt: new Date(req.body.scheduledAt) },
  }), "Interview scheduled", 201);
}));

// --- 7. Indian Tax Declarations & Statutory Return Batches ---
router.get("/statutory/rules", asyncHandler(async (req, res) => sendSuccess(res, await req.tenantDb.statutoryRuleConfig.findMany())));
router.put("/statutory/rules", requireSuperAdmin, validateBody(z.object({
  financialYear: z.string().min(4),
  ruleType: z.string().min(2),
  configJson: z.record(z.unknown()),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.statutoryRuleConfig.upsert({
    where: { financialYear_ruleType: { financialYear: req.body.financialYear, ruleType: req.body.ruleType } },
    update: { configJson: req.body.configJson, isActive: true },
    create: { financialYear: req.body.financialYear, ruleType: req.body.ruleType, configJson: req.body.configJson },
  }), "Statutory rule saved");
}));

router.post("/tax-declarations", validateBody(z.object({
  financialYear: z.string().default("2026-27"),
  taxRegime: z.nativeEnum(TaxRegime).default(TaxRegime.NEW_REGIME),
  items: z.array(z.object({
    sectionCode: z.string(),
    itemLabel: z.string(),
    declaredAmount: z.coerce.number().min(0),
  })).optional(),
})), asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  if (!emp) throw new AppError(404, "Employee profile not found");
  const totalDeclared = (req.body.items ?? []).reduce((s: number, i: { declaredAmount: number }) => s + i.declaredAmount, 0);
  const decl = await req.tenantDb.employeeTaxDeclaration.upsert({
    where: { employeeId_financialYear: { employeeId: emp.id, financialYear: req.body.financialYear } },
    update: { taxRegime: req.body.taxRegime, totalDeclaredDeductions: totalDeclared, status: "SUBMITTED", submittedAt: new Date() },
    create: {
      employeeId: emp.id,
      financialYear: req.body.financialYear,
      taxRegime: req.body.taxRegime,
      totalDeclaredDeductions: totalDeclared,
      status: "SUBMITTED",
      submittedAt: new Date(),
      items: req.body.items?.length ? { create: req.body.items } : undefined,
    },
    include: { items: true },
  });
  return sendSuccess(res, decl, "Tax declaration saved");
}));

router.post("/statutory/generate-batch", requireAdminOrSuperAdmin, validateBody(z.object({
  returnType: z.nativeEnum(StatutoryReturnType),
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2024),
  branchId: z.string().uuid().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const scopeKey = req.body.branchId ? `BRANCH:${req.body.branchId}` : "COMPANY";
  const slips = await req.tenantDb.payslip.findMany({
    where: { payrollRun: { month: req.body.month, year: req.body.year, ...(req.body.branchId ? { branchId: req.body.branchId } : {}) } },
    include: { employee: { include: { salaryStructures: { where: { isCurrent: true }, take: 1 } } } },
  });
  const totalEmp = slips.length;
  const totalWage = round2(slips.reduce((s, p) => s + Number(p.grossEarnings), 0));
  const empContrib = round2(slips.reduce((s, p) => {
    const d = (p.deductionsBreakdown ?? {}) as Record<string, number>;
    return s + (req.body.returnType === "PF_ECR" ? Number(d.pf || 0) : req.body.returnType === "ESIC_CONTRIBUTION" ? Number(d.esic || 0) : req.body.returnType === "PT_RETURN" ? Number(d.pt || 0) : 0);
  }, 0));
  const tds = round2(slips.reduce((s, p) => s + Number(((p.deductionsBreakdown ?? {}) as Record<string, number>).tds || 0), 0));

  const batch = await req.tenantDb.statutoryReturnBatch.upsert({
    where: { scopeKey_returnType_month_year: { scopeKey, returnType: req.body.returnType, month: req.body.month, year: req.body.year } },
    update: { totalEmployeeCount: totalEmp, totalWageBase: totalWage, totalEmployeeContribution: empContrib, totalTaxDeducted: tds },
    create: {
      scopeKey,
      branchId: req.body.branchId ?? null,
      returnType: req.body.returnType,
      month: req.body.month,
      year: req.body.year,
      financialYear: getFinancialYear(new Date(req.body.year, req.body.month - 1, 1)),
      totalEmployeeCount: totalEmp,
      totalWageBase: totalWage,
      totalEmployeeContribution: empContrib,
      totalTaxDeducted: tds,
      generatedById: req.user!.sub,
    },
  });
  return sendSuccess(res, batch, "Statutory return summary generated");
}));

router.post("/candidates/:id/hire-convert", requireAdminOrSuperAdmin, validateBody(z.object({
  userId: z.string().uuid(),
  dateOfJoining: z.string(),
  shiftId: z.string().uuid().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const cand = await req.tenantDb.jobCandidate.findUnique({ where: { id: req.params.id }, include: { jobOpening: true } });
  if (!cand) throw new AppError(404, "Candidate not found");
  if (cand.convertedEmployeeId) throw new AppError(400, "Candidate already converted to employee");

  const employeeCode = await nextDocumentNumber(req.tenantDb, { docType: "EMPLOYEE", prefix: "EMP", financialYear: getFinancialYear(), branchId: cand.jobOpening.branchId });
  const emp = await req.tenantDb.$transaction(async (tx) => {
    const e = await tx.employeeProfile.create({
      data: {
        userId: req.body.userId,
        employeeCode,
        branchId: cand.jobOpening.branchId,
        subBranchId: cand.jobOpening.subBranchId,
        departmentId: cand.jobOpening.departmentId,
        designationId: cand.jobOpening.designationId,
        shiftId: req.body.shiftId ?? null,
        employmentType: cand.jobOpening.employmentType,
        employeeCategory: cand.jobOpening.employeeCategory,
        workMode: cand.jobOpening.workMode,
        hasFixedSalary: cand.jobOpening.employeeCategory === "FIXED_SALARY",
        hasCommission: cand.jobOpening.employeeCategory !== "FIXED_SALARY",
        requireOfficeGeofence: cand.jobOpening.employeeCategory === "FIXED_SALARY" && cand.jobOpening.workMode === "OFFICE",
        enableRouteTracking: cand.jobOpening.employeeCategory === "SALES_FIELD",
        dateOfJoining: new Date(req.body.dateOfJoining),
        personalEmail: cand.email,
      },
    });
    await tx.jobCandidate.update({ where: { id: cand.id }, data: { stage: CandidateStage.HIRED_ONBOARDED, convertedEmployeeId: e.id } });
    if (cand.resumeUrl) {
      await tx.employeeDocument.create({
        data: { employeeId: e.id, docType: EmployeeDocType.OTHER, title: "Candidate Resume", fileUrl: cand.resumeUrl, verificationStatus: DocVerificationStatus.VERIFIED, verifiedById: req.user!.sub, verifiedAt: new Date() },
      });
    }
    return e;
  });
  return sendSuccess(res, emp, "Candidate converted to employee profile", 201);
}));

export default router;

