import { Router } from "express";
import { z } from "zod";
import { AssetCategory, ClearanceStatus, DocVerificationStatus, ExitType, OnboardingTaskStatus, ReimbursementPayoutPreference, ReimbursementStatus, StatutoryReturnType, TaxRegime, WarningSeverity } from "@prisma/client";
import { requireAuth, requireAdminOrSuperAdmin, requireSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { createUploader } from "../../shared/middleware/upload";
import * as lifecycleController from "./lifecycle.controller";

const router = Router();

const hrDocUpload = createUploader("hr-docs");

router.use(requireAuth);

// --- 1. Onboarding & KYC Documents ---
router.get("/documents", lifecycleController.listDocuments);

router.post("/documents", hrDocUpload.single("file"), lifecycleController.createDocuments);

router.patch("/documents/:id/verify", requireAdminOrSuperAdmin, validateBody(z.object({
  verificationStatus: z.nativeEnum(DocVerificationStatus),
  rejectionReason: z.string().optional(),
})), lifecycleController.updateDocumentsVerify);

router.patch("/onboarding-tasks/:id", validateBody(z.object({
  status: z.nativeEnum(OnboardingTaskStatus),
  remarks: z.string().optional(),
})), lifecycleController.updateOnboardingTasks);

// --- 2. Company Assets & Allocation ---
router.get("/assets", lifecycleController.listAssets);

router.post("/assets", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  category: z.nativeEnum(AssetCategory),
  name: z.string().min(2),
  brand: z.string().optional(),
  serialNumber: z.string().optional(),
  purchaseCost: z.coerce.number().min(0).optional(),
  warrantyExpiry: z.string().optional().nullable(),
})), lifecycleController.createAssets);

router.post("/assets/:id/allocate", requireAdminOrSuperAdmin, validateBody(z.object({
  employeeId: z.string().uuid(),
  assignedCondition: z.string().default("GOOD"),
})), lifecycleController.allocateAssets);

router.post("/asset-allocations/:id/return", requireAdminOrSuperAdmin, validateBody(z.object({
  returnCondition: z.string().default("GOOD"),
  damageChargeAmount: z.coerce.number().min(0).default(0),
})), lifecycleController.returnAssetAllocations);

// --- 3. Resignation, Exit Clearance & Full & Final (FnF) Settlement ---
router.get("/resignations", lifecycleController.listResignations);

router.post("/resignations", validateBody(z.object({
  employeeId: z.string().uuid(),
  exitType: z.nativeEnum(ExitType).default(ExitType.VOLUNTARY_RESIGNATION),
  requestedLastWorkingDay: z.string(),
  reasonCategory: z.string().optional(),
  reasonDetails: z.string().optional(),
})), lifecycleController.createResignations);

router.patch("/clearance/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  status: z.nativeEnum(ClearanceStatus),
  deductionAmount: z.coerce.number().min(0).default(0),
  remarks: z.string().optional(),
})), lifecycleController.updateClearance);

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
})), lifecycleController.createResignationsFnf);

// --- 4. Reimbursements ---
router.get("/reimbursement-categories", lifecycleController.listReimbursementCategories);

router.get("/reimbursements", lifecycleController.listReimbursements);

router.post("/reimbursements", validateBody(z.object({
  categoryId: z.string().uuid(),
  projectId: z.string().uuid().optional().nullable(),
  fieldSessionId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  claimDate: z.string(),
  amount: z.coerce.number().positive(),
  payoutPreference: z.nativeEnum(ReimbursementPayoutPreference).default(ReimbursementPayoutPreference.ADD_TO_PAYSLIP),
  description: z.string().optional(),
})), lifecycleController.createReimbursements);

router.patch("/reimbursements/:id/review", requireAdminOrSuperAdmin, validateBody(z.object({
  status: z.nativeEnum(ReimbursementStatus),
  reviewerRemarks: z.string().optional(),
})), lifecycleController.updateReimbursementsReview);

// --- 5. HR Policies, Announcements, Appraisals, Warnings ---
router.get("/policies", lifecycleController.listPolicies);

router.post("/policies", requireAdminOrSuperAdmin, validateBody(z.object({
  policyCode: z.string().min(2),
  branchId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  category: z.string().default("GENERAL"),
  version: z.string().default("1.0"),
  contentHtml: z.string().min(2),
  requiresAcknowledgment: z.boolean().default(true),
  effectiveFrom: z.string().min(8),
})), lifecycleController.createPolicies);

router.post("/policies/:id/acknowledge", lifecycleController.acknowledgePolicies);

router.get("/announcements", lifecycleController.listAnnouncements);

router.post("/announcements", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  message: z.string().min(2),
  priority: z.string().default("NORMAL"),
  isPinned: z.boolean().default(false),
})), lifecycleController.createAnnouncements);

router.post("/appraisals/cycles", requireAdminOrSuperAdmin, lifecycleController.createAppraisalsCycles);

router.get("/appraisals/cycles", lifecycleController.listAppraisalsCycles);

router.get("/warnings", lifecycleController.listWarnings);

router.get("/candidates", lifecycleController.listCandidates);

router.get("/tax-declarations", lifecycleController.listTaxDeclarations);

router.get("/statutory/batches", requireAdminOrSuperAdmin, lifecycleController.listStatutoryBatches);

router.post("/warnings", requireAdminOrSuperAdmin, validateBody(z.object({
  employeeId: z.string().uuid(),
  severity: z.nativeEnum(WarningSeverity),
  incidentDate: z.string(),
  subject: z.string().min(3),
  details: z.string().min(5),
})), lifecycleController.createWarnings);

// --- 6. Recruitment (ATS) ---
router.get("/jobs", lifecycleController.listJobs);

router.post("/jobs", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  designationId: z.string().uuid().optional().nullable(),
  title: z.string().min(2),
  vacanciesCount: z.coerce.number().int().positive().default(1),
  status: z.string().default("OPEN"),
})), lifecycleController.createJobs);

router.post("/jobs/:jobId/candidates", lifecycleController.createJobsCandidates);

router.post("/candidates/:id/interviews", requireAdminOrSuperAdmin, lifecycleController.createCandidatesInterviews);

// --- 7. Indian Tax Declarations & Statutory Return Batches ---
router.get("/statutory/rules", lifecycleController.listStatutoryRules);

router.put("/statutory/rules", requireSuperAdmin, validateBody(z.object({
  financialYear: z.string().min(4),
  ruleType: z.string().min(2),
  configJson: z.record(z.unknown()),
})), lifecycleController.upsertStatutoryRules);

router.post("/tax-declarations", validateBody(z.object({
  financialYear: z.string().default("2026-27"),
  taxRegime: z.nativeEnum(TaxRegime).default(TaxRegime.NEW_REGIME),
  items: z.array(z.object({
    sectionCode: z.string(),
    itemLabel: z.string(),
    declaredAmount: z.coerce.number().min(0),
  })).optional(),
})), lifecycleController.createTaxDeclarations);

router.post("/statutory/generate-batch", requireAdminOrSuperAdmin, validateBody(z.object({
  returnType: z.nativeEnum(StatutoryReturnType),
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2024),
  branchId: z.string().uuid().optional().nullable(),
})), lifecycleController.createStatutoryGenerateBatch);

router.post("/candidates/:id/hire-convert", requireAdminOrSuperAdmin, validateBody(z.object({
  userId: z.string().uuid(),
  dateOfJoining: z.string(),
  shiftId: z.string().uuid().optional().nullable(),
})), lifecycleController.convertCandidatesHire);

export default router;
