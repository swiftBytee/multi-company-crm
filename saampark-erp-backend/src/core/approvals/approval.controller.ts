import { ApprovalStatus } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { parsePagination, sendPaginated } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { USER_CREATE_ACTION_CODE, ensureUserCreateApprovalRule, finalizeUserCreationApproval, sanitizeOnboardingSnapshot } from "../rbac/userOnboarding.service";

export const listRules = asyncHandler(async (req, res) => {
  await ensureUserCreateApprovalRule(req.tenantDb);
  const p = parsePagination(req, { defaultLimit: 20 });
  const [rows, total] = await Promise.all([
    req.tenantDb.approvalRule.findMany({ orderBy: { actionCode: "asc" }, skip: p.skip, take: p.take }),
    req.tenantDb.approvalRule.count(),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const updateRules = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.approvalRule.update({ where: { id: req.params.id }, data: req.body }), "Approval rule updated");
});

export const listRequests = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const where = {
    ...(req.query.status ? { status: String(req.query.status) as ApprovalStatus } : {}),
    ...(req.user!.isSuperAdmin ? {} : { requestedById: req.user!.sub }),
    ...(p.search ? { OR: [{ actionCode: { contains: p.search } }, { requestSummary: { contains: p.search } }, { entityType: { contains: p.search } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    req.tenantDb.approvalRequest.findMany({ where, include: { requestedBy: { select: { id: true, fullName: true, email: true } }, reviewedBy: { select: { id: true, fullName: true } } }, orderBy: { requestedAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.approvalRequest.count({ where }),
  ]);
  const sanitized = rows.map((r) => ({ ...r, payloadSnapshot: r.actionCode === USER_CREATE_ACTION_CODE ? sanitizeOnboardingSnapshot(r.payloadSnapshot) : r.payloadSnapshot }));
  return sendPaginated(res, sanitized, total, p);
});

export const getRequestById = asyncHandler(async (req, res) => {
  const row = await req.tenantDb.approvalRequest.findUnique({
    where: { id: req.params.id },
    include: { requestedBy: { select: { id: true, fullName: true, email: true } }, reviewedBy: { select: { id: true, fullName: true, email: true } } },
  });
  if (!row) throw new AppError(404, "Approval request not found");
  if (!req.user!.isSuperAdmin && row.requestedById !== req.user!.sub) throw new AppError(403, "You can only inspect your own approval requests");

  let onboardingUser: unknown = null;
  if (row.entityType === "TenantUserRef" && row.actionCode === USER_CREATE_ACTION_CODE) {
    onboardingUser = await req.tenantDb.tenantUserRef.findUnique({
      where: { id: row.entityId },
      include: {
        branchAccess: { include: { branch: { select: { id: true, branchCode: true, name: true } }, subBranch: { select: { id: true, subBranchCode: true, name: true } } } },
        employeeProfile: { include: { branch: { select: { id: true, branchCode: true, name: true } }, subBranch: { select: { id: true, subBranchCode: true, name: true } }, department: { select: { id: true, name: true } }, designation: { select: { id: true, title: true } }, shift: { select: { id: true, name: true, startTime: true, endTime: true } }, documents: { orderBy: { createdAt: "desc" } } } },
      },
    });
  }
  return sendSuccess(res, { ...row, payloadSnapshot: row.actionCode === USER_CREATE_ACTION_CODE ? sanitizeOnboardingSnapshot(row.payloadSnapshot) : row.payloadSnapshot, onboardingUser });
});

export const decisionRequests = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.approvalRequest.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new AppError(404, "Approval request not found");
  if (existing.status !== "PENDING") throw new AppError(400, "Approval request already processed");

  if (existing.entityType === "TenantUserRef" && existing.actionCode === USER_CREATE_ACTION_CODE) {
    const companySettings = await req.tenantDb.companyGeneralSetting.findFirst({ select: { companyName: true } });
    await finalizeUserCreationApproval(req.tenantDb, {
      approvalRequest: existing,
      decision: req.body.decision,
      reviewerUserId: req.user!.sub,
      reviewerRemarks: req.body.reviewerRemarks,
      companyId: req.tenantInfo.id,
      companyName: companySettings?.companyName || req.tenantInfo?.name || "Saampark ERP",
      tenantDomain: req.tenantDomain,
    });
  }

  const updated = await req.tenantDb.approvalRequest.update({
    where: { id: existing.id },
    data: { status: req.body.decision, reviewerRemarks: req.body.reviewerRemarks, reviewedById: req.user!.sub, reviewedAt: new Date() },
  });

  // Cascade status update back to key entity types
  if (existing.entityType === "Quotation") {
    await req.tenantDb.quotation.update({
      where: { id: existing.entityId },
      data: { status: req.body.decision === "APPROVED" ? "SENT" : "DRAFT" },
    });
  } else if (existing.entityType === "Expense") {
    await req.tenantDb.expense.update({
      where: { id: existing.entityId },
      data: {
        approvalStatus: req.body.decision === "APPROVED" ? "APPROVED" : "REJECTED",
        approvedById: req.user!.sub,
      },
    });
  } else if (existing.entityType === "Invoice" && existing.actionCode === "INVOICE_CANCEL" && req.body.decision === "APPROVED") {
    const inv = await req.tenantDb.invoice.update({
      where: { id: existing.entityId },
      data: { status: "CANCELLED", referralCommissionStatus: "CANCELLED" },
    });
    await req.tenantDb.userEarningLedger.updateMany({ where: { invoiceId: inv.id }, data: { status: "CANCELLED" } });
    await req.tenantDb.publicQrDocument.updateMany({
      where: { verifyToken: inv.publicVerifyToken },
      data: { isValid: false, statusLabel: "CANCELLED" },
    });
    await req.tenantDb.paymentInstallment.updateMany({
      where: { invoiceId: inv.id, status: { not: "PAID" } },
      data: { invoiceId: null },
    });
  } else if (existing.entityType === "PayrollRun") {
    await req.tenantDb.payrollRun.update({
      where: { id: existing.entityId },
      data: { status: req.body.decision === "APPROVED" ? "APPROVED" : "DRAFT" },
    });
  } else if (existing.entityType === "EmployeeAdvanceLoan") {
    await req.tenantDb.employeeAdvanceLoan.update({
      where: { id: existing.entityId },
      data: { status: req.body.decision === "APPROVED" ? "ACTIVE" : "REJECTED" },
    });
  } else if (existing.entityType === "Lead" && existing.actionCode === "LEAD_UNLOCK" && req.body.decision === "APPROVED") {
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    await req.tenantDb.lead.update({
      where: { id: existing.entityId },
      data: { isLocked: false, lockedReason: null, unlockedById: req.user!.sub, unlockedAt: new Date(), reminderDate: todayStart },
    });
  }

  return sendSuccess(res, updated, `Request ${req.body.decision.toLowerCase()}`);
});
