import { ApprovalStatus } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";

export const listRules = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.approvalRule.findMany({ orderBy: { actionCode: "asc" } }));
});

export const updateRules = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.approvalRule.update({ where: { id: req.params.id }, data: req.body }), "Approval rule updated");
});

export const listRequests = asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.approvalRequest.findMany({
    where: {
      ...(req.query.status ? { status: String(req.query.status) as ApprovalStatus } : {}),
      ...(req.user!.isSuperAdmin ? {} : { requestedById: req.user!.sub }),
    },
    include: {
      requestedBy: { select: { id: true, fullName: true, email: true } },
      reviewedBy: { select: { id: true, fullName: true } },
    },
    orderBy: { requestedAt: "desc" },
  });
  return sendSuccess(res, rows);
});

export const decisionRequests = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.approvalRequest.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new AppError(404, "Approval request not found");
  if (existing.status !== "PENDING") throw new AppError(400, "Approval request already processed");

  const updated = await req.tenantDb.approvalRequest.update({
    where: { id: existing.id },
    data: {
      status: req.body.decision,
      reviewerRemarks: req.body.reviewerRemarks,
      reviewedById: req.user!.sub,
      reviewedAt: new Date(),
    },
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
