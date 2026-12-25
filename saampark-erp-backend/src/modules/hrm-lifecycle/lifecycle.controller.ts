import { AssetInventoryStatus, CandidateStage, DisciplinaryStatus, DocVerificationStatus, EmployeeDocType, EmploymentStatus, FnfStatus, IdCardStatus, ResignationStatus, VerifiableDocType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { parsePagination, sendPaginated } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { getFinancialYear } from "../../shared/date";
import { registerPublicQrDocument } from "../../shared/qr";
import { toPublicUploadUrl } from "../../shared/middleware/upload";

// --- 1. Onboarding & KYC Documents ---
export const listDocuments = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  const where = isAdmin ? (req.query.employeeId ? { employeeId: String(req.query.employeeId) } : {}) : { employeeId: emp?.id ?? "none" };
  const [rows, total] = await Promise.all([
    req.tenantDb.employeeDocument.findMany({ where, include: { employee: { include: { user: { select: { fullName: true } } } } }, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.employeeDocument.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createDocuments = asyncHandler(async (req, res) => {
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
});

export const updateDocumentsVerify = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.employeeDocument.update({
    where: { id: req.params.id },
    data: { ...req.body, verifiedById: req.user!.sub, verifiedAt: new Date() },
  }), "Document verification updated");
});

export const updateOnboardingTasks = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.employeeOnboardingTask.update({
    where: { id: req.params.id },
    data: { ...req.body, completedAt: req.body.status === "COMPLETED" ? new Date() : null },
  }), "Onboarding task updated");
});

// --- 2. Company Assets & Allocation ---
export const listAssets = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 12 });
  const [rows, total] = await Promise.all([
    req.tenantDb.companyAsset.findMany({ include: { allocations: { where: { status: "ACTIVE" }, include: { employee: { include: { user: { select: { fullName: true } } } } } } }, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.companyAsset.count(),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createAssets = asyncHandler(async (req, res) => {
  const assetCode = await nextDocumentNumber(req.tenantDb, { docType: "ASSET", prefix: "AST", financialYear: getFinancialYear(), branchId: req.body.branchId });
  return sendSuccess(res, await req.tenantDb.companyAsset.create({
    data: { ...req.body, assetCode, warrantyExpiry: req.body.warrantyExpiry ? new Date(req.body.warrantyExpiry) : null },
  }), "Asset created", 201);
});

export const allocateAssets = asyncHandler(async (req, res) => {
  const out = await req.tenantDb.$transaction(async (tx) => {
    await tx.companyAsset.update({ where: { id: req.params.id }, data: { status: AssetInventoryStatus.ALLOCATED } });
    return tx.employeeAssetAllocation.create({
      data: { assetId: req.params.id, employeeId: req.body.employeeId, assignedById: req.user!.sub, assignedCondition: req.body.assignedCondition },
    });
  });
  return sendSuccess(res, out, "Asset allocated", 201);
});

export const returnAssetAllocations = asyncHandler(async (req, res) => {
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
});

// --- 3. Resignation, Exit Clearance & Full & Final (FnF) Settlement ---
export const listResignations = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  const where = isAdmin ? {} : { employeeId: emp?.id ?? "none" };
  const [rows, total] = await Promise.all([
    req.tenantDb.resignationRequest.findMany({ where, include: { employee: { include: { user: { select: { fullName: true } } } }, clearanceItems: true, fnfSettlement: true }, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.resignationRequest.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createResignations = asyncHandler(async (req, res) => {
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
});

export const updateClearance = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.exitClearanceItem.update({
    where: { id: req.params.id },
    data: { ...req.body, ownerUserId: req.user!.sub, clearedAt: new Date() },
  }), "Clearance item updated");
});

export const createResignationsFnf = asyncHandler(async (req, res) => {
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
});

// --- 4. Reimbursements ---
export const listReimbursementCategories = asyncHandler(async (req, res) => sendSuccess(res, await req.tenantDb.reimbursementCategory.findMany()));

export const listReimbursements = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  const where = isAdmin ? {} : { employeeId: emp?.id ?? "none" };
  const [rows, total] = await Promise.all([
    req.tenantDb.reimbursementClaim.findMany({ where, include: { employee: { include: { user: { select: { fullName: true } } } }, category: true }, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.reimbursementClaim.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createReimbursements = asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  if (!emp) throw new AppError(404, "Employee profile not found");
  const claimNo = await nextDocumentNumber(req.tenantDb, { docType: "REIMBURSEMENT", prefix: "RMB", financialYear: getFinancialYear(), branchId: emp.branchId });
  const claim = await req.tenantDb.reimbursementClaim.create({
    data: { ...req.body, claimNo, employeeId: emp.id, branchId: emp.branchId, subBranchId: emp.subBranchId, claimDate: new Date(req.body.claimDate) },
  });
  return sendSuccess(res, claim, "Reimbursement submitted", 201);
});

export const updateReimbursementsReview = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.reimbursementClaim.update({
    where: { id: req.params.id },
    data: { ...req.body, reviewedById: req.user!.sub, reviewedAt: new Date() },
  }), "Reimbursement reviewed");
});

// --- 5. HR Policies, Announcements, Appraisals, Warnings ---
export const listPolicies = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const where = { isActive: true };
  const [rows, total] = await Promise.all([
    req.tenantDb.hrPolicy.findMany({ where, orderBy: { effectiveFrom: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.hrPolicy.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createPolicies = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.hrPolicy.create({
    data: { ...req.body, effectiveFrom: new Date(req.body.effectiveFrom), createdById: req.user!.sub },
  }), "HR policy published", 201);
});

export const acknowledgePolicies = asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  if (!emp) throw new AppError(404, "Employee profile not found");
  const ack = await req.tenantDb.policyAcknowledgment.upsert({
    where: { policyId_employeeId: { policyId: req.params.id, employeeId: emp.id } },
    update: {},
    create: { policyId: req.params.id, employeeId: emp.id, ipAddress: req.ip ?? null },
  });
  return sendSuccess(res, ack, "Policy acknowledged");
});

export const listAnnouncements = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const [rows, total] = await Promise.all([
    req.tenantDb.companyAnnouncement.findMany({ orderBy: [{ isPinned: "desc" }, { publishAt: "desc" }], skip: p.skip, take: p.take }),
    req.tenantDb.companyAnnouncement.count(),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createAnnouncements = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.companyAnnouncement.create({
    data: { ...req.body, createdById: req.user!.sub },
  }), "Announcement posted", 201);
});

export const createAppraisalsCycles = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.appraisalCycle.create({
    data: { title: req.body.title, periodStart: new Date(req.body.periodStart), periodEnd: new Date(req.body.periodEnd), status: req.body.status || "SELF_REVIEW" },
  }), "Appraisal cycle created", 201);
});

export const listAppraisalsCycles = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const [rows, total] = await Promise.all([
    req.tenantDb.appraisalCycle.findMany({ include: { _count: { select: { reviews: true } } }, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.appraisalCycle.count(),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const listWarnings = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  const where = isAdmin ? {} : { employeeId: emp?.id ?? "none" };
  const [rows, total] = await Promise.all([
    req.tenantDb.disciplinaryNotice.findMany({ where, include: { employee: { include: { user: { select: { fullName: true } } } } }, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.disciplinaryNotice.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const listCandidates = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const [rows, total] = await Promise.all([
    req.tenantDb.jobCandidate.findMany({ include: { jobOpening: { select: { jobCode: true, title: true } }, interviews: true }, orderBy: { appliedAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.jobCandidate.count(),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const listTaxDeclarations = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  const where = isAdmin ? {} : { employeeId: emp?.id ?? "none" };
  const [rows, total] = await Promise.all([
    req.tenantDb.employeeTaxDeclaration.findMany({ where, include: { employee: { include: { user: { select: { fullName: true } } } }, items: true }, orderBy: { updatedAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.employeeTaxDeclaration.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const listStatutoryBatches = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const [rows, total] = await Promise.all([
    req.tenantDb.statutoryReturnBatch.findMany({ orderBy: [{ year: "desc" }, { month: "desc" }], skip: p.skip, take: p.take }),
    req.tenantDb.statutoryReturnBatch.count(),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createWarnings = asyncHandler(async (req, res) => {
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
});

// --- 6. Recruitment (ATS) ---
export const listJobs = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const [rows, total] = await Promise.all([
    req.tenantDb.jobOpening.findMany({ include: { _count: { select: { candidates: true } } }, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.jobOpening.count(),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createJobs = asyncHandler(async (req, res) => {
  const jobCode = await nextDocumentNumber(req.tenantDb, { docType: "JOB", prefix: "JOB", financialYear: getFinancialYear(), branchId: req.body.branchId });
  return sendSuccess(res, await req.tenantDb.jobOpening.create({ data: { ...req.body, jobCode, openedAt: new Date() } }), "Job opening created", 201);
});

export const createJobsCandidates = asyncHandler(async (req, res) => {
  const job = await req.tenantDb.jobOpening.findUnique({ where: { id: req.params.jobId } });
  if (!job) throw new AppError(404, "Job opening not found");
  const candidateCode = await nextDocumentNumber(req.tenantDb, { docType: "CANDIDATE", prefix: "CND", financialYear: getFinancialYear(), branchId: job.branchId });
  return sendSuccess(res, await req.tenantDb.jobCandidate.create({
    data: { ...req.body, jobOpeningId: job.id, candidateCode, stage: CandidateStage.APPLIED },
  }), "Candidate added", 201);
});

export const createCandidatesInterviews = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.interviewRound.create({
    data: { ...req.body, candidateId: req.params.id, scheduledAt: new Date(req.body.scheduledAt) },
  }), "Interview scheduled", 201);
});

// --- 7. Indian Tax Declarations & Statutory Return Batches ---
export const listStatutoryRules = asyncHandler(async (req, res) => sendSuccess(res, await req.tenantDb.statutoryRuleConfig.findMany()));

export const upsertStatutoryRules = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.statutoryRuleConfig.upsert({
    where: { financialYear_ruleType: { financialYear: req.body.financialYear, ruleType: req.body.ruleType } },
    update: { configJson: req.body.configJson, isActive: true },
    create: { financialYear: req.body.financialYear, ruleType: req.body.ruleType, configJson: req.body.configJson },
  }), "Statutory rule saved");
});

export const createTaxDeclarations = asyncHandler(async (req, res) => {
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
});

export const createStatutoryGenerateBatch = asyncHandler(async (req, res) => {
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
});

export const convertCandidatesHire = asyncHandler(async (req, res) => {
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
});
