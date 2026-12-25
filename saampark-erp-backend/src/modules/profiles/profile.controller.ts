import { z } from "zod";
import { ApprovalStatus, DocVerificationStatus, EmailPurpose, EmployeeDocType, Prisma, ProfileNoteVisibility, ProfileRequestType, ProfileTargetType, TeamProfileStatus } from "@prisma/client";
import { dispatchTenantEmail } from "../../shared/mailer";
import { buildTenantAppUrl } from "../../core/rbac/userOnboarding.service";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { paginateArray, parsePagination, sendPaginated } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { round2 } from "../../shared/finance";
import { evaluateClientPrivateLeadsAccess } from "../client-leads/clientLeads.service";
import { toPublicUploadUrl } from "../../shared/middleware/upload";
import { env } from "../../config/env";
import { ensureUserEmployeeProfile } from "./profile.service";

// 360° Client Profile: ALL transactions, services, progress (2/5), quotes, tickets, legal services, certificates, emails, WA, notes
export const getClientsById = asyncHandler(async (req, res) => {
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
});

// Company-Scoped Team & User Profiles Directory (Developer, Teacher, Digital Marketer, Sales, HR, Admin, Partner)
export const listUsers = asyncHandler(async (req, res) => {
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
          documents: { select: { verificationStatus: true } },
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

  const p = parsePagination(req, { defaultLimit: 12 });
  const bucket = String(req.query.bucket || "ALL").toUpperCase();
  const branchIdFilter = req.query.branchId ? String(req.query.branchId) : "";
  const q = p.search.toLowerCase();

  const matchesBucket = (u: (typeof enriched)[number]) => {
    if (bucket === "ALL") return true;
    const text = `${u.roleLabel} ${u.employeeProfile?.designation?.title || ""} ${u.employeeProfile?.department?.name || ""} ${u.employeeProfile?.employeeCategory || ""}`.toLowerCase();
    if (bucket === "DEVELOPER") return /dev|engineer|tech|software|web|app|qa|ui|ux|coder|programmer/.test(text);
    if (bucket === "TEACHER") return /teach|train|faculty|mentor|tutor|instruct|educat|coach/.test(text);
    if (bucket === "MARKETING") return /market|seo|smm|social|content|video|editor|design|graphic|ads|dm/.test(text);
    if (bucket === "SALES") return /sales|field|telecall|bd|business dev|crm|growth/.test(text) || u.employeeProfile?.employeeCategory === "SALES_FIELD";
    if (bucket === "ADMIN_HR") return u.isSuperAdmin || /admin|hr|manager|director|lead|account|finance|ops/.test(text);
    if (bucket === "PARTNER") return Boolean(u.partnerProfile) || /partner|refer/.test(text);
    return true;
  };

  const filtered = enriched.filter((u) => {
    if (!matchesBucket(u)) return false;
    if (branchIdFilter && u.employeeProfile?.branch?.id !== branchIdFilter) return false;
    if (q) {
      const hay = `${u.fullName} ${u.email} ${u.phone || ""} ${u.roleLabel} ${u.employeeProfile?.employeeCode || ""} ${u.employeeProfile?.department?.name || ""} ${u.partnerProfile?.partnerCode || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const activeStaffCount = enriched.filter((u) => u.isActive && (!u.employeeProfile || u.employeeProfile.employmentStatus === "ACTIVE")).length;
  const totalEligible = Math.round(enriched.reduce((s, u) => s + u.earningsRollup.eligible, 0));
  const totalPaid = Math.round(enriched.reduce((s, u) => s + u.earningsRollup.paid, 0));
  const activeWorkloads = enriched.reduce((s, u) => s + u._count.projectAssignments + u._count.deliverablesAssigned, 0);

  const { items, total } = paginateArray(filtered, p);
  return sendPaginated(res, items, total, p, {
    summary: { totalAll: enriched.length, activeStaffCount, totalEligible, totalPaid, activeWorkloads },
  });
});

// 360° User Profile: Works for Developer, Teacher, Digital Marketer, Salesperson, Fixed-Salary Employee & Partner/Referrer!
export const getUsersById = asyncHandler(async (req, res) => {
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
});

export const listNotes = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 20 });
  const targetType = String(req.query.targetType || "") as ProfileTargetType;
  const targetId = String(req.query.targetId || "");
  if (!targetType || !targetId) throw new AppError(400, "targetType and targetId required");
  const where = {
    targetType,
    targetId,
    ...(req.user!.linkedClientId ? { visibility: ProfileNoteVisibility.VISIBLE_TO_SUBJECT } : {}),
  };
  const [rows, total] = await Promise.all([
    req.tenantDb.profileTimelineNote.findMany({
      where,
      include: { author: { select: { id: true, fullName: true, avatarUrl: true } } },
      orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.profileTimelineNote.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const deleteNotes = asyncHandler(async (req, res) => {
  await req.tenantDb.profileTimelineNote.delete({ where: { id: req.params.id } });
  return sendSuccess(res, { deleted: true }, "Note deleted");
});

// Timeline Notes for Client, User, Project or Engagement
export const createNotes = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.profileTimelineNote.create({
    data: { ...req.body, authorId: req.user!.sub },
  }), "Profile note added", 201);
});

// Self-Service & SuperAdmin KYC Personal + Banking Details Update
export const updateUsersKycDetails = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  if (!isAdmin && req.user!.sub !== userId) {
    throw new AppError(403, "You can only update your own KYC details");
  }

  const emp = await ensureUserEmployeeProfile(req.tenantDb, userId);
  const { dateOfBirth, personalEmail, panNumber, bankIfsc, ...rest } = req.body;
  const dobDate = dateOfBirth !== undefined ? (dateOfBirth ? new Date(dateOfBirth) : null) : undefined;
  const updated = await req.tenantDb.employeeProfile.update({
    where: { id: emp.id },
    data: {
      ...rest,
      ...(panNumber !== undefined ? { panNumber: panNumber ? panNumber.trim().toUpperCase() : null } : {}),
      ...(bankIfsc !== undefined ? { bankIfsc: bankIfsc ? bankIfsc.trim().toUpperCase() : null } : {}),
      ...(personalEmail !== undefined ? { personalEmail: personalEmail || null } : {}),
      ...(dobDate !== undefined ? { dateOfBirth: dobDate } : {}),
    },
  });
  if (dobDate !== undefined) {
    await req.tenantDb.tenantUserRef.update({ where: { id: userId }, data: { dateOfBirth: dobDate } }).catch(() => null);
  }
  return sendSuccess(res, updated, "KYC personal & banking details saved");
});

// Self-Service & SuperAdmin KYC Document Upload (works even for SuperAdmin without pre-existing EmployeeProfile!)
export const createUsersKycDocuments = asyncHandler(async (req, res) => {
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
});

export const deleteUsersKycDocuments = asyncHandler(async (req, res) => {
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
});

export const getMyProfile = asyncHandler(async (req, res) => {
  const userId = req.user!.sub;
  const [user, requests] = await Promise.all([
    req.tenantDb.tenantUserRef.findUnique({
      where: { id: userId },
      include: {
        branchAccess: { include: { branch: { select: { id: true, branchCode: true, name: true } }, subBranch: { select: { id: true, subBranchCode: true, name: true } } }, orderBy: [{ isDefault: "desc" }] },
        employeeProfile: { include: { branch: { select: { id: true, branchCode: true, name: true } }, subBranch: { select: { id: true, subBranchCode: true, name: true } }, department: { select: { id: true, name: true } }, designation: { select: { id: true, title: true } }, shift: true, documents: { orderBy: { createdAt: "desc" } }, idCards: { orderBy: { versionNo: "desc" }, take: 3 } } },
        partnerProfile: true,
      },
    }),
    req.tenantDb.profileChangeRequest.findMany({ where: { userId }, include: { reviewedBy: { select: { id: true, fullName: true, email: true } } }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  if (!user) throw new AppError(404, "User profile not found");
  return sendSuccess(res, { user, changeRequests: requests, activeRole: { id: req.user!.activeRoleId, name: req.user!.activeRoleName, slug: req.user!.activeRoleSlug } });
});

export const updateUserProfileStatus = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const target = await req.tenantDb.tenantUserRef.findUnique({ where: { id: userId } });
  if (!target) throw new AppError(404, "User not found");
  const nextStatus = req.body.profileStatus as TeamProfileStatus;
  const reason = String(req.body.reason || "").trim() || `Status changed from ${target.profileStatus} to ${nextStatus}`;
  const [updated] = await req.tenantDb.$transaction([
    req.tenantDb.tenantUserRef.update({ where: { id: userId }, data: { profileStatus: nextStatus, isActive: nextStatus === TeamProfileStatus.SUSPENDED ? false : target.masterUserId.startsWith("pending:") ? false : true } }),
    req.tenantDb.profileChangeRequest.create({ data: { userId, requestType: ProfileRequestType.STATUS_CHANGE, proposedChangesJson: { previousStatus: target.profileStatus, nextStatus } as Prisma.InputJsonValue, reason, status: ApprovalStatus.APPROVED, reviewedById: req.user!.sub, reviewedAt: new Date(), reviewerRemarks: `Updated directly by ${req.user!.fullName}` } }),
  ]);
  return sendSuccess(res, updated, `Team profile status updated to ${nextStatus}`);
});

export const listProfileChangeRequests = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  const filterUserId = req.query.userId ? String(req.query.userId) : undefined;
  const statusFilter = req.query.status ? (String(req.query.status) as ApprovalStatus) : undefined;
  const where: Prisma.ProfileChangeRequestWhereInput = {
    ...(isAdmin ? (filterUserId ? { userId: filterUserId } : {}) : { userId: req.user!.sub }),
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(p.search ? { OR: [{ reason: { contains: p.search } }, { documentTitle: { contains: p.search } }, { user: { fullName: { contains: p.search } } }, { user: { email: { contains: p.search } } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    req.tenantDb.profileChangeRequest.findMany({ where, include: { user: { select: { id: true, fullName: true, email: true, phone: true, profileStatus: true, avatarUrl: true } }, reviewedBy: { select: { id: true, fullName: true, email: true } } }, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.profileChangeRequest.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const createProfileChangeRequest = asyncHandler(async (req, res) => {
  const userId = req.user!.sub;
  const requestType = String(req.body.requestType || "PROFILE_UPDATE").toUpperCase() as ProfileRequestType;
  if (!Object.values(ProfileRequestType).includes(requestType)) throw new AppError(400, "Invalid profile request type");
  const reason = String(req.body.reason || "").trim();
  let proposedChanges: Record<string, unknown> | null = null;
  if (req.body.proposedChangesJson) {
    proposedChanges = typeof req.body.proposedChangesJson === "string" ? JSON.parse(req.body.proposedChangesJson) : req.body.proposedChangesJson;
  }
  let documentUrl: string | null = null;
  let documentType: EmployeeDocType | null = null;
  let documentTitle: string | null = null;
  let documentNumber: string | null = null;
  const targetDocumentId: string | null = req.body.targetDocumentId ? String(req.body.targetDocumentId) : null;

  if (requestType === ProfileRequestType.DOCUMENT_UPLOAD) {
    if (!req.file) throw new AppError(400, "Please attach the document file (PDF or image) for your upload request");
    documentUrl = toPublicUploadUrl("hr-docs", req.file.filename);
    const dtRaw = String(req.body.documentType || "OTHER").toUpperCase();
    documentType = (Object.values(EmployeeDocType).includes(dtRaw as EmployeeDocType) ? dtRaw : EmployeeDocType.OTHER) as EmployeeDocType;
    documentTitle = String(req.body.documentTitle || documentType).trim();
    documentNumber = req.body.documentNumber ? String(req.body.documentNumber).trim() : null;
  } else if (requestType === ProfileRequestType.DOCUMENT_DELETE) {
    if (!targetDocumentId) throw new AppError(400, "Select the document you want removed");
    const doc = await req.tenantDb.employeeDocument.findUnique({ where: { id: targetDocumentId }, include: { employee: { select: { userId: true } } } });
    if (!doc || doc.employee.userId !== userId) throw new AppError(404, "Target document not found on your profile");
    documentType = doc.docType;
    documentTitle = doc.title;
    documentUrl = doc.fileUrl;
  } else if (requestType === ProfileRequestType.PROFILE_UPDATE) {
    if (!proposedChanges || Object.keys(proposedChanges).length === 0) throw new AppError(400, "Provide at least one profile field to update");
  } else if (requestType === ProfileRequestType.STATUS_CHANGE) {
    const requestedStatus = String(req.body.requestedStatus || proposedChanges?.nextStatus || "").toUpperCase();
    if (!Object.values(TeamProfileStatus).includes(requestedStatus as TeamProfileStatus)) throw new AppError(400, "Valid requested profile status is required");
    proposedChanges = { ...(proposedChanges || {}), nextStatus: requestedStatus };
  }

  const created = await req.tenantDb.$transaction(async (tx) => {
    const reqRow = await tx.profileChangeRequest.create({
      data: { userId, requestType, targetDocumentId, proposedChangesJson: proposedChanges ? (proposedChanges as Prisma.InputJsonValue) : Prisma.JsonNull, documentType, documentTitle, documentNumber, documentUrl, reason: reason || null, status: ApprovalStatus.PENDING },
      include: { user: { select: { id: true, fullName: true, email: true, phone: true } } },
    });
    await tx.tenantUserRef.update({ where: { id: userId }, data: { profileStatus: TeamProfileStatus.UPDATE_REQUESTED } });
    return reqRow;
  });

  const admins = await req.tenantDb.tenantUserRef.findMany({ where: { isSuperAdmin: true, isActive: true }, select: { email: true, fullName: true } });
  const profileUrl = buildTenantAppUrl(req.tenantDomain, `/users/${userId}`);
  for (const a of admins) {
    if (!a.email) continue;
    await dispatchTenantEmail(req.tenantDb, {
      purpose: EmailPurpose.HR_PAYROLL, to: a.email, recipientName: a.fullName,
      subject: `[Profile Request] ${created.user.fullName} requested ${requestType.replaceAll("_", " ")}`,
      html: `<p><strong>${created.user.fullName}</strong> (${created.user.email}) submitted a <strong>${requestType.replaceAll("_", " ")}</strong> request.</p><p><strong>Reason:</strong> ${reason || "—"}</p><p><a href="${profileUrl}">Review in Team 360° Profile</a></p>`,
      templateCode: "TEAM_PROFILE_CHANGE_REQUEST", entityType: "ProfileChangeRequest", entityId: created.id, sentByUserId: userId,
    }).catch(() => null);
  }
  return sendSuccess(res, created, "Profile request submitted to Admin / Super Admin for review", 201);
});

export const reviewProfileChangeRequest = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.profileChangeRequest.findUnique({ where: { id: req.params.requestId }, include: { user: true } });
  if (!existing) throw new AppError(404, "Profile change request not found");
  if (existing.status !== ApprovalStatus.PENDING) throw new AppError(400, "This profile change request has already been reviewed");
  const decision = req.body.decision as "APPROVED" | "REJECTED";
  const reviewerRemarks = String(req.body.reviewerRemarks || "").trim() || `${decision} by ${req.user!.fullName}`;
  const now = new Date();

  if (decision === "APPROVED") {
    const emp = await ensureUserEmployeeProfile(req.tenantDb, existing.userId);
    const changes = (existing.proposedChangesJson && typeof existing.proposedChangesJson === "object" ? (existing.proposedChangesJson as Record<string, unknown>) : {}) as Record<string, unknown>;
    if (existing.requestType === ProfileRequestType.PROFILE_UPDATE) {
      const userPatch: Record<string, unknown> = {};
      const empPatch: Record<string, unknown> = {};
      if (typeof changes.fullName === "string" && changes.fullName.trim().length >= 2) userPatch.fullName = changes.fullName.trim();
      if (typeof changes.phone === "string" && changes.phone.trim()) userPatch.phone = changes.phone.trim();
      if (typeof changes.dateOfBirth === "string" && changes.dateOfBirth.trim()) { const dt = new Date(changes.dateOfBirth.trim()); userPatch.dateOfBirth = dt; empPatch.dateOfBirth = dt; }
      for (const k of ["panNumber", "aadhaarMasked", "uanNumber", "esicNumber", "bankName", "bankBranchName", "bankAccountHolderName", "bankAccountNo", "bankIfsc", "bloodGroup", "personalEmail", "emergencyContact", "emergencyRelation", "currentAddress", "permanentAddress", "nomineeName", "nomineeRelation", "nomineePhone"]) {
        if (changes[k] !== undefined && changes[k] !== "") empPatch[k] = typeof changes[k] === "string" ? String(changes[k]).trim() : changes[k];
      }
      if (Object.keys(userPatch).length > 0) await req.tenantDb.tenantUserRef.update({ where: { id: existing.userId }, data: userPatch });
      if (Object.keys(empPatch).length > 0) await req.tenantDb.employeeProfile.update({ where: { id: emp.id }, data: empPatch });
    } else if (existing.requestType === ProfileRequestType.DOCUMENT_UPLOAD && existing.documentUrl) {
      await req.tenantDb.employeeDocument.create({ data: { employeeId: emp.id, docType: existing.documentType || EmployeeDocType.OTHER, title: existing.documentTitle || "Uploaded Profile Document", docNumberMasked: existing.documentNumber || null, fileUrl: existing.documentUrl, verificationStatus: DocVerificationStatus.VERIFIED, verifiedById: req.user!.sub, verifiedAt: now } });
    } else if (existing.requestType === ProfileRequestType.DOCUMENT_DELETE && existing.targetDocumentId) {
      await req.tenantDb.employeeDocument.deleteMany({ where: { id: existing.targetDocumentId, employeeId: emp.id } });
    } else if (existing.requestType === ProfileRequestType.STATUS_CHANGE && typeof changes.nextStatus === "string") {
      const nextSt = changes.nextStatus as TeamProfileStatus;
      if (Object.values(TeamProfileStatus).includes(nextSt)) await req.tenantDb.tenantUserRef.update({ where: { id: existing.userId }, data: { profileStatus: nextSt } });
    }
  }

  const updated = await req.tenantDb.profileChangeRequest.update({
    where: { id: existing.id },
    data: { status: decision === "APPROVED" ? ApprovalStatus.APPROVED : ApprovalStatus.REJECTED, reviewerRemarks, reviewedById: req.user!.sub, reviewedAt: now },
  });
  const remainingPending = await req.tenantDb.profileChangeRequest.count({ where: { userId: existing.userId, status: ApprovalStatus.PENDING } });
  if (remainingPending === 0 && existing.requestType !== ProfileRequestType.STATUS_CHANGE) {
    await req.tenantDb.tenantUserRef.update({ where: { id: existing.userId }, data: { profileStatus: TeamProfileStatus.ACTIVE } });
  }
  if (existing.user.email) {
    await dispatchTenantEmail(req.tenantDb, {
      purpose: EmailPurpose.HR_PAYROLL, to: existing.user.email, recipientName: existing.user.fullName,
      subject: `Your Profile Request was ${decision}: ${existing.requestType.replaceAll("_", " ")}`,
      html: `<p>Hi ${existing.user.fullName},</p><p>Your profile request (<strong>${existing.requestType.replaceAll("_", " ")}</strong>) has been <strong>${decision}</strong>.</p><p><strong>Remarks:</strong> ${reviewerRemarks}</p>`,
      templateCode: "TEAM_PROFILE_CHANGE_DECISION", entityType: "ProfileChangeRequest", entityId: existing.id, sentByUserId: req.user!.sub,
    }).catch(() => null);
  }
  return sendSuccess(res, updated, `Profile request ${decision.toLowerCase()}`);
});

async function saveAvatarForUser(
  db: Parameters<typeof ensureUserEmployeeProfile>[0],
  userId: string,
  file: Express.Multer.File | undefined,
  body: Record<string, unknown>
) {
  let nextAvatarUrl: string | null = null;
  if (file) {
    nextAvatarUrl = toPublicUploadUrl("avatars", file.filename);
  } else if (body.clear === true || body.clear === "true") {
    nextAvatarUrl = null;
  } else if (typeof body.presetIcon === "string" && body.presetIcon.trim().startsWith("icon:")) {
    nextAvatarUrl = body.presetIcon.trim().slice(0, 120);
  } else {
    throw new AppError(400, "Upload an image file, choose a preset icon, or pass clear=true");
  }

  const updated = await db.tenantUserRef.update({
    where: { id: userId },
    data: { avatarUrl: nextAvatarUrl },
    select: { id: true, fullName: true, avatarUrl: true },
  });
  return updated;
}

export const updateMyAvatar = asyncHandler(async (req, res) => {
  const updated = await saveAvatarForUser(req.tenantDb, req.user!.sub, req.file, req.body || {});
  return sendSuccess(res, updated, "Profile picture updated");
});

export const updateUserAvatar = asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin", "hr-manager"].includes(req.user!.activeRoleSlug);
  if (!isAdmin && req.user!.sub !== userId) {
    throw new AppError(403, "You can only update your own profile picture");
  }
  const updated = await saveAvatarForUser(req.tenantDb, userId, req.file, req.body || {});
  return sendSuccess(res, updated, "Profile picture updated");
});
