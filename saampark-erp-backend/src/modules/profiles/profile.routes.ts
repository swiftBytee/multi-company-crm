import { Router } from "express";
import { z } from "zod";
import { DocVerificationStatus, EmployeeCategory, EmployeeDocType, EmploymentStatus, EmploymentType, PrismaClient, ProfileNoteVisibility, ProfileTargetType, WorkMode } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { round2 } from "../../shared/finance";
import { evaluateClientPrivateLeadsAccess } from "../client-leads/clientLeads.routes";
import { requireAuth } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { createUploader, toPublicUploadUrl } from "../../shared/middleware/upload";
import { nextDocumentNumber } from "../../shared/finance";
import { getFinancialYear } from "../../shared/date";
import { env } from "../../config/env";

const router = Router();
const kycDocUploader = createUploader("hr-docs");
router.use(requireAuth);

async function ensureUserEmployeeProfile(db: PrismaClient, userId: string) {
  const existing = await db.employeeProfile.findUnique({ where: { userId } });
  if (existing) return existing;

  const user = await db.tenantUserRef.findUnique({
    where: { id: userId },
    include: { branchAccess: { orderBy: { isDefault: "desc" }, take: 1 } },
  });
  if (!user) throw new AppError(404, "User not found");

  let branchId: string | undefined = user.branchAccess[0]?.branchId;
  if (!branchId) {
    const hq = await db.branch.findFirst({ where: { isActive: true }, orderBy: [{ isHeadOffice: "desc" }, { createdAt: "asc" }], select: { id: true } });
    branchId = hq?.id;
  }
  if (!branchId) throw new AppError(400, "Create at least one company branch before uploading KYC");

  const employeeCode = await nextDocumentNumber(db, {
    docType: "EMPLOYEE",
    prefix: user.isSuperAdmin ? "ADM" : "EMP",
    financialYear: getFinancialYear(),
    branchId,
  });

  return db.employeeProfile.create({
    data: {
      userId: user.id,
      employeeCode,
      branchId,
      employmentType: EmploymentType.FULL_TIME,
      employeeCategory: EmployeeCategory.FIXED_SALARY,
      workMode: WorkMode.OFFICE,
      employmentStatus: EmploymentStatus.ACTIVE,
      dateOfJoining: user.createdAt,
    },
  });
}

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

  const [engagements, projects, quotations, invoices, receipts, tickets, legalRecords, certificates, whatsappConvos, notes, originLeads, privateLeadsAccess] = await Promise.all([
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
    req.tenantDb.paymentReceipt.findMany({ where: { clientId }, include: { invoice: { select: { id: true, invoiceNo: true, billingType: true } }, collectedBy: { select: { fullName: true } } }, orderBy: { paidAt: "desc" } }),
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
    req.tenantDb.lead.findMany({
      where: { convertedClientId: clientId, deletedAt: null },
      include: { owner: { select: { fullName: true } }, interestedCat: { select: { name: true } }, stageHistory: { orderBy: { changedAt: "asc" } } },
      orderBy: { createdAt: "desc" },
    }),
    evaluateClientPrivateLeadsAccess(req.tenantDb, clientId),
  ]);

  const totalInvoiced = round2(invoices.filter((i) => i.status !== "CANCELLED").reduce((s, i) => s + Number(i.grandTotal), 0));
  const totalPaid = round2(invoices.filter((i) => i.status !== "CANCELLED").reduce((s, i) => s + Number(i.amountPaid), 0));
  const totalDue = round2(Math.max(0, totalInvoiced - totalPaid));

  const monthlyMap = new Map<string, { month: string; invoiced: number; collected: number }>();
  const nowDt = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(nowDt.getUTCFullYear(), nowDt.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    monthlyMap.set(key, { month: d.toLocaleString("en-IN", { month: "short", year: "2-digit" }), invoiced: 0, collected: 0 });
  }
  for (const inv of invoices) {
    if (inv.status === "CANCELLED") continue;
    const d = new Date(inv.invoiceDate);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const slot = monthlyMap.get(key);
    if (slot) slot.invoiced = round2(slot.invoiced + Number(inv.grandTotal));
  }
  for (const rc of receipts) {
    const d = new Date(rc.paidAt);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const slot = monthlyMap.get(key);
    if (slot) slot.collected = round2(slot.collected + Number(rc.amount));
  }
  const overdueDue = round2(
    invoices.filter((i) => i.status !== "CANCELLED" && Number(i.balanceDue) > 0 && new Date(i.dueDate).getTime() < Date.now()).reduce((s, i) => s + Number(i.balanceDue), 0)
  );
  const allDels = engagements.flatMap((e) => e.serviceCycles.flatMap((c) => c.deliverables));
  const delTarget = allDels.reduce((s, d) => s + d.targetCount, 0);
  const delDone = allDels.reduce((s, d) => s + Math.min(d.completedCount, d.targetCount), 0);
  const gstInvoiced = round2(invoices.filter((i) => i.status !== "CANCELLED" && i.billingType === "GST").reduce((s, i) => s + Number(i.grandTotal), 0));
  const nonGstInvoiced = round2(invoices.filter((i) => i.status !== "CANCELLED" && i.billingType === "NON_GST").reduce((s, i) => s + Number(i.grandTotal), 0));
  const bySourceMap: Record<string, number> = {};
  for (const inv of invoices) {
    if (inv.status === "CANCELLED") continue;
    const k = inv.sourceType || "DIRECT";
    bySourceMap[k] = round2((bySourceMap[k] || 0) + Number(inv.grandTotal));
  }
  const analytics = {
    overdueDue,
    gstInvoiced,
    nonGstInvoiced,
    revenueBySource: Object.entries(bySourceMap).map(([source, amount]) => ({ source, amount })).sort((a, b) => b.amount - a.amount),
    monthlyTrend: Array.from(monthlyMap.values()),
    projectsAvgProgress: projects.length > 0 ? Math.round(projects.reduce((s, p) => s + p.progressPercent, 0) / projects.length) : 0,
    deliverablesPct: delTarget > 0 ? Math.round((delDone / delTarget) * 100) : 0,
    deliverablesDone: delDone,
    deliverablesTarget: delTarget,
    openTickets: tickets.filter((t) => t.status !== "RESOLVED" && t.status !== "CLOSED").length,
  };

  return sendSuccess(res, {
    client,
    financialSummary: { totalInvoiced, totalPaid, totalDue, invoiceCount: invoices.length, receiptCount: receipts.length },
    analytics,
    portalStatus: {
      portalEnabled: Boolean(client.portalEnabled),
      hasPassword: Boolean(client.portalPasswordHash),
      email: client.email,
      loginUrl: `${env.ERP_FRONTEND_URL.replace(/\/+$/, "")}/client-login`,
    },
    privateLeadsAccess,
    originLeads,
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

// Company-Scoped Team & User Profiles Directory (Developer, Teacher, Digital Marketer, Sales, HR, Admin, Partner)
router.get("/users", asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  const users = await req.tenantDb.tenantUserRef.findMany({
    where: {
      linkedClientId: null,
      ...(isAdmin ? {} : { id: req.user!.sub }),
    },
    include: {
      branchAccess: { include: { branch: { select: { id: true, branchCode: true, name: true } }, subBranch: { select: { id: true, name: true } } } },
      employeeProfile: {
        include: {
          branch: { select: { id: true, branchCode: true, name: true } },
          department: { select: { id: true, name: true, code: true } },
          designation: { select: { id: true, title: true } },
          shift: { select: { name: true, startTime: true, endTime: true } },
          idCards: { where: { status: "ACTIVE" }, take: 1, select: { id: true, cardNumber: true, status: true } },
        },
      },
      partnerProfile: { select: { partnerCode: true, companyOrAgencyName: true, defaultRateValue: true } },
      teamMemberships: { include: { team: { select: { id: true, name: true } } } },
      _count: {
        select: {
          projectAssignments: { where: { isActive: true } },
          assignedTasks: { where: { status: { not: "DONE" } } },
          assignedDeliverables: { where: { status: { not: "COMPLETED" } } },
          assignedLeads: { where: { deletedAt: null } },
          earnings: true,
        },
      },
    },
    orderBy: [{ isSuperAdmin: "desc" }, { fullName: "asc" }],
  });

  // Aggregate earnings per user in one query
  const earningsAgg = await req.tenantDb.userEarningLedger.groupBy({
    by: ["userId", "status"],
    _sum: { earnedAmount: true },
  });
  const earnMap = new Map<string, { paid: number; eligible: number; pending: number }>();
  for (const row of earningsAgg) {
    const cur = earnMap.get(row.userId) ?? { paid: 0, eligible: 0, pending: 0 };
    const amt = Number(row._sum.earnedAmount || 0);
    if (row.status === "PAID") cur.paid = round2(cur.paid + amt);
    else if (row.status === "ELIGIBLE" || row.status === "APPROVED") cur.eligible = round2(cur.eligible + amt);
    else if (row.status === "PENDING_COMPLETION" || row.status === "AWAITING_CLIENT_PAYMENT") cur.pending = round2(cur.pending + amt);
    earnMap.set(row.userId, cur);
  }

  const enriched = users.map((u) => {
    const roleLabel =
      u.employeeProfile?.designation?.title ||
      (u.isSuperAdmin
        ? "Super Admin"
        : u.partnerProfile
          ? `Partner${u.partnerProfile.companyOrAgencyName ? ` (${u.partnerProfile.companyOrAgencyName})` : ""}`
          : u.employeeProfile?.employeeCategory?.replaceAll("_", " ") || "Team Member");
    return {
      ...u,
      _count: {
        projectAssignments: u._count.projectAssignments,
        tasksAssigned: u._count.assignedTasks,
        deliverablesAssigned: u._count.assignedDeliverables,
        leadsAssigned: u._count.assignedLeads,
        earnings: u._count.earnings,
      },
      roleLabel,
      earningsRollup: earnMap.get(u.id) ?? { paid: 0, eligible: 0, pending: 0 },
    };
  });

  return sendSuccess(res, enriched);
}));

// 360° User Profile: Works for Developer, Teacher, Digital Marketer, Salesperson, Fixed-Salary Employee & Partner/Referrer!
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
    payslips, documents, assets, reimbursements, notes, leaveRequests, assignedTickets,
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
    empId ? req.tenantDb.leaveRequest.findMany({ where: { employeeId: empId }, include: { leaveType: { select: { name: true, code: true, isPaid: true } } }, orderBy: { createdAt: "desc" }, take: 20 }) : [],
    req.tenantDb.supportTicket.findMany({ where: { assignedToId: userId }, include: { client: { select: { companyName: true } } }, orderBy: { createdAt: "desc" }, take: 25 }),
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
    hrm: { attendance, leaveRequests, payslips, documents, assets, reimbursements },
    tickets: assignedTickets,
    analytics: {
      tasksDone: tasks.filter((t) => t.status === "DONE").length,
      tasksTotal: tasks.length,
      deliverablesDone: deliverables.reduce((s, d) => s + Math.min(d.completedCount, d.targetCount), 0),
      deliverablesTarget: deliverables.reduce((s, d) => s + d.targetCount, 0),
      attendancePresent: attendance.filter((a) => ["PRESENT", "WORK_FROM_HOME", "LATE"].includes(a.status)).length,
      attendanceHalf: attendance.filter((a) => a.status === "HALF_DAY").length,
      attendanceAbsent: attendance.filter((a) => a.status === "ABSENT").length,
      attendanceLeave: attendance.filter((a) => a.status === "ON_LEAVE").length,
      activeProjects: projectAssignments.filter((p) => p.isActive).length,
      openTickets: assignedTickets.filter((t) => t.status !== "RESOLVED" && t.status !== "CLOSED").length,
    },
    earnings,
    notes,
  });
}));

router.get("/notes", asyncHandler(async (req, res) => {
  const targetType = String(req.query.targetType || "") as ProfileTargetType;
  const targetId = String(req.query.targetId || "");
  if (!targetType || !targetId) throw new AppError(400, "targetType and targetId required");
  const rows = await req.tenantDb.profileTimelineNote.findMany({
    where: {
      targetType,
      targetId,
      ...(req.user!.linkedClientId ? { visibility: ProfileNoteVisibility.VISIBLE_TO_SUBJECT } : {}),
    },
    include: { author: { select: { id: true, fullName: true, avatarUrl: true } } },
    orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
  });
  return sendSuccess(res, rows);
}));

router.delete("/notes/:id", asyncHandler(async (req, res) => {
  await req.tenantDb.profileTimelineNote.delete({ where: { id: req.params.id } });
  return sendSuccess(res, { deleted: true }, "Note deleted");
}));

// Timeline Notes for Client, User, Project or Engagement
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

// Self-Service & SuperAdmin KYC Personal + Banking Details Update
router.patch("/users/:userId/kyc-details", validateBody(z.object({
  panNumber: z.string().max(20).optional().nullable(),
  aadhaarMasked: z.string().max(24).optional().nullable(),
  uanNumber: z.string().max(30).optional().nullable(),
  esicNumber: z.string().max(30).optional().nullable(),
  bankName: z.string().max(100).optional().nullable(),
  bankAccountNo: z.string().max(40).optional().nullable(),
  bankIfsc: z.string().max(20).optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  bloodGroup: z.string().max(10).optional().nullable(),
  personalEmail: z.string().email().optional().nullable().or(z.literal("")),
  emergencyContact: z.string().max(30).optional().nullable(),
  emergencyRelation: z.string().max(50).optional().nullable(),
  currentAddress: z.string().max(500).optional().nullable(),
  permanentAddress: z.string().max(500).optional().nullable(),
})), asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  if (!isAdmin && req.user!.sub !== userId) {
    throw new AppError(403, "You can only update your own KYC details");
  }

  const emp = await ensureUserEmployeeProfile(req.tenantDb, userId);
  const { dateOfBirth, personalEmail, panNumber, bankIfsc, ...rest } = req.body;
  const updated = await req.tenantDb.employeeProfile.update({
    where: { id: emp.id },
    data: {
      ...rest,
      ...(panNumber !== undefined ? { panNumber: panNumber ? panNumber.trim().toUpperCase() : null } : {}),
      ...(bankIfsc !== undefined ? { bankIfsc: bankIfsc ? bankIfsc.trim().toUpperCase() : null } : {}),
      ...(personalEmail !== undefined ? { personalEmail: personalEmail || null } : {}),
      ...(dateOfBirth !== undefined ? { dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null } : {}),
    },
  });
  return sendSuccess(res, updated, "KYC personal & banking details saved");
}));

// Self-Service & SuperAdmin KYC Document Upload (works even for SuperAdmin without pre-existing EmployeeProfile!)
router.post("/users/:userId/kyc-documents", kycDocUploader.single("file"), asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  if (!isAdmin && req.user!.sub !== userId) {
    throw new AppError(403, "You can only upload KYC documents to your own profile");
  }
  if (!req.file) throw new AppError(400, "Please attach a KYC document file (PDF or image)");

  const parsed = z.object({
    docType: z.nativeEnum(EmployeeDocType).default(EmployeeDocType.PAN),
    title: z.string().min(2),
    docNumberMasked: z.string().optional().nullable(),
    issueDate: z.string().optional().nullable(),
    expiryDate: z.string().optional().nullable(),
  }).parse(req.body);

  const emp = await ensureUserEmployeeProfile(req.tenantDb, userId);
  const autoVerify = Boolean(req.user!.isSuperAdmin);

  const doc = await req.tenantDb.employeeDocument.create({
    data: {
      employeeId: emp.id,
      docType: parsed.docType,
      title: parsed.title,
      docNumberMasked: parsed.docNumberMasked || null,
      fileUrl: toPublicUploadUrl("hr-docs", req.file.filename),
      issueDate: parsed.issueDate ? new Date(parsed.issueDate) : null,
      expiryDate: parsed.expiryDate ? new Date(parsed.expiryDate) : null,
      verificationStatus: autoVerify ? DocVerificationStatus.VERIFIED : DocVerificationStatus.PENDING,
      verifiedById: autoVerify ? req.user!.sub : null,
      verifiedAt: autoVerify ? new Date() : null,
    },
  });
  return sendSuccess(res, doc, autoVerify ? "KYC document uploaded & verified" : "KYC document uploaded (pending verification)", 201);
}));

router.delete("/users/:userId/kyc-documents/:docId", asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  if (!isAdmin && req.user!.sub !== userId) {
    throw new AppError(403, "Access denied");
  }
  const doc = await req.tenantDb.employeeDocument.findUnique({
    where: { id: req.params.docId },
    include: { employee: { select: { userId: true } } },
  });
  if (!doc || doc.employee.userId !== userId) throw new AppError(404, "KYC document not found");
  if (!isAdmin && doc.verificationStatus === DocVerificationStatus.VERIFIED) {
    throw new AppError(400, "Verified KYC documents can only be removed by Admin or Super Admin");
  }
  await req.tenantDb.employeeDocument.delete({ where: { id: doc.id } });
  return sendSuccess(res, { deleted: true }, "KYC document removed");
}));

export default router;
