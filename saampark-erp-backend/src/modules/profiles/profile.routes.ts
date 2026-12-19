import { Router } from "express";
import { z } from "zod";
import { ProfileNoteVisibility, ProfileTargetType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { round2 } from "../../shared/finance";
import { requireAuth } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";

const router = Router();
router.use(requireAuth);

// 360° Client Profile: ALL transactions, services, progress (2/5), quotes, tickets, legal services, certificates, emails, WA, notes
router.get("/clients/:clientId", asyncHandler(async (req, res) => {
  const clientId = req.params.clientId;
  if (req.user!.linkedClientId && req.user!.linkedClientId !== clientId) {
    throw new AppError(403, "Access denied to another client profile");
  }
  const client = await req.tenantDb.client.findUnique({
    where: { id: clientId },
    include: {
      branch: { select: { name: true, branchCode: true } },
      subBranch: { select: { name: true, subBranchCode: true } },
      contacts: true,
      tags: { include: { tag: true } },
      referredByUser: { select: { id: true, fullName: true, email: true } },
    },
  });
  if (!client) throw new AppError(404, "Client not found");

  const [engagements, projects, quotations, invoices, receipts, tickets, legalRecords, certificates, whatsappConvos, notes] = await Promise.all([
    req.tenantDb.serviceEngagement.findMany({
      where: { clientId, deletedAt: null },
      include: { service: { select: { name: true } }, installments: { orderBy: { installmentNo: "asc" } }, serviceCycles: { include: { deliverables: true } } },
    }),
    req.tenantDb.project.findMany({
      where: { clientId, deletedAt: null },
      include: { assignments: { include: { user: { select: { fullName: true } }, team: { select: { name: true } } } }, milestones: true },
    }),
    req.tenantDb.quotation.findMany({ where: { clientId, deletedAt: null }, orderBy: { createdAt: "desc" } }),
    req.tenantDb.invoice.findMany({ where: { clientId, deletedAt: null }, orderBy: { invoiceDate: "desc" } }),
    req.tenantDb.paymentReceipt.findMany({ where: { clientId }, orderBy: { paidAt: "desc" } }),
    req.tenantDb.supportTicket.findMany({ where: { clientId }, orderBy: { createdAt: "desc" } }),
    req.tenantDb.legalComplianceRecord.findMany({ where: { clientId, deletedAt: null }, include: { category: true, renewalHistory: true } }),
    req.tenantDb.clientCertificate.findMany({ where: { clientId }, orderBy: { issuedDate: "desc" } }),
    req.tenantDb.whatsAppConversation.findMany({ where: { clientId }, orderBy: { lastMessageAt: "desc" } }),
    req.tenantDb.profileTimelineNote.findMany({
      where: {
        targetType: ProfileTargetType.CLIENT,
        targetId: clientId,
        ...(req.user!.linkedClientId ? { visibility: ProfileNoteVisibility.VISIBLE_TO_SUBJECT } : {}),
      },
      include: { author: { select: { fullName: true } } },
      orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
    }),
  ]);

  const totalInvoiced = round2(invoices.filter((i) => i.status !== "CANCELLED").reduce((s, i) => s + Number(i.grandTotal), 0));
  const totalPaid = round2(invoices.filter((i) => i.status !== "CANCELLED").reduce((s, i) => s + Number(i.amountPaid), 0));
  const totalDue = round2(Math.max(0, totalInvoiced - totalPaid));

  return sendSuccess(res, {
    client,
    financialSummary: { totalInvoiced, totalPaid, totalDue, invoiceCount: invoices.length, receiptCount: receipts.length },
    engagements,
    projects,
    quotations,
    invoices,
    receipts,
    tickets,
    legalRecords,
    certificates,
    whatsappConvos,
    notes,
  });
}));

// 360° User Profile: Works for Developer, Digital Marketer, Salesperson, Fixed-Salary Employee & Partner/Referrer!
router.get("/users/:userId", asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  if (!isAdmin && req.user!.sub !== userId) {
    throw new AppError(403, "You can only view your own profile");
  }

  const user = await req.tenantDb.tenantUserRef.findUnique({
    where: { id: userId },
    include: {
      branchAccess: { include: { branch: { select: { name: true } } } },
      employeeProfile: { include: { branch: true, department: true, designation: true, shift: true, idCards: { orderBy: { versionNo: "desc" } } } },
      partnerProfile: true,
      teamMemberships: { include: { team: { select: { name: true } } } },
    },
  });
  if (!user) throw new AppError(404, "User not found");

  const empId = user.employeeProfile?.id;
  const [
    projectAssignments, tasks, deliverables, deliverableLogs, earnings,
    leads, referredInvoices, attendance, fieldSessions, clientVisits,
    payslips, documents, assets, reimbursements, notes,
  ] = await Promise.all([
    req.tenantDb.projectAssignment.findMany({ where: { userId }, include: { project: { select: { id: true, projectCode: true, title: true, status: true } } }, orderBy: { assignedAt: "desc" } }),
    req.tenantDb.task.findMany({ where: { assignedToId: userId }, orderBy: { dueDate: "asc" } }),
    req.tenantDb.cycleDeliverable.findMany({ where: { assignedToUserId: userId }, orderBy: { dueDate: "asc" } }),
    req.tenantDb.deliverableLog.findMany({ where: { completedByUserId: userId }, orderBy: { loggedAt: "desc" }, take: 50 }),
    req.tenantDb.userEarningLedger.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }),
    req.tenantDb.lead.findMany({ where: { deletedAt: null, OR: [{ telecallerId: userId }, { ownerId: userId }, { assignedToId: userId }, { referredByUserId: userId }] }, select: { id: true, leadCode: true, businessName: true, status: true } }),
    req.tenantDb.invoice.findMany({ where: { referredByUserId: userId, deletedAt: null }, select: { id: true, invoiceNo: true, grandTotal: true, referralCommissionAmount: true, referralCommissionStatus: true } }),
    empId ? req.tenantDb.dailyAttendance.findMany({ where: { employeeId: empId }, orderBy: { attendanceDate: "desc" }, take: 60 }) : [],
    empId ? req.tenantDb.fieldShiftSession.findMany({ where: { employeeId: empId }, orderBy: { shiftDate: "desc" }, take: 30 }) : [],
    empId ? req.tenantDb.clientVisit.findMany({ where: { employeeId: empId }, orderBy: { createdAt: "desc" }, take: 50 }) : [],
    empId ? req.tenantDb.payslip.findMany({ where: { employeeId: empId }, orderBy: { payslipNo: "desc" }, take: 24 }) : [],
    empId ? req.tenantDb.employeeDocument.findMany({ where: { employeeId: empId } }) : [],
    empId ? req.tenantDb.employeeAssetAllocation.findMany({ where: { employeeId: empId }, include: { asset: true } }) : [],
    empId ? req.tenantDb.reimbursementClaim.findMany({ where: { employeeId: empId }, orderBy: { claimDate: "desc" } }) : [],
    req.tenantDb.profileTimelineNote.findMany({
      where: {
        targetType: ProfileTargetType.USER,
        targetId: userId,
        ...(isAdmin ? {} : { visibility: ProfileNoteVisibility.VISIBLE_TO_SUBJECT }),
      },
      include: { author: { select: { fullName: true } } },
      orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
    }),
  ]);

  const earningSummary = {
    totalProjected: round2(earnings.filter((e) => e.status === "PENDING_COMPLETION").reduce((s, e) => s + Number(e.earnedAmount), 0)),
    awaitingClientPayment: round2(earnings.filter((e) => e.status === "AWAITING_CLIENT_PAYMENT").reduce((s, e) => s + Number(e.earnedAmount), 0)),
    eligible: round2(earnings.filter((e) => e.status === "ELIGIBLE").reduce((s, e) => s + Number(e.earnedAmount), 0)),
    paid: round2(earnings.filter((e) => e.status === "PAID").reduce((s, e) => s + Number(e.earnedAmount), 0)),
    forfeitedUnassigned: round2(earnings.filter((e) => e.status === "FORFEITED_UNASSIGNED").reduce((s, e) => s + Number(e.earnedAmount), 0)),
  };

  return sendSuccess(res, {
    user,
    earningSummary,
    projectAssignments,
    tasks,
    digitalMarketing: { deliverables, logs: deliverableLogs },
    sales: { leads, fieldSessions, clientVisits },
    referrals: { referredInvoices },
    hrm: { attendance, payslips, documents, assets, reimbursements },
    earnings,
    notes,
  });
}));

// Timeline Notes for Client or User 360° Profiles
router.post("/notes", validateBody(z.object({
  targetType: z.nativeEnum(ProfileTargetType),
  targetId: z.string().uuid(),
  note: z.string().min(2),
  visibility: z.nativeEnum(ProfileNoteVisibility).default(ProfileNoteVisibility.ADMIN_ONLY),
  isPinned: z.boolean().default(false),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.profileTimelineNote.create({
    data: { ...req.body, authorId: req.user!.sub },
  }), "Profile note added", 201);
}));

export default router;
