import { Router } from "express";
import { z } from "zod";
import { EmailPurpose, SmtpScopeLevel, ThemeScopeLevel, UiThemeMode } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { encryptSecret } from "../../shared/crypto";
import { dispatchTenantEmail } from "../../shared/mailer";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { createUploader, toPublicUploadUrl } from "../../shared/middleware/upload";
import { AppError } from "../../shared/errors";
import { INDIAN_STATE_CODE_BY_NAME, resolveIndianStateCode } from "../../shared/indianStates";
import { env } from "../../config/env";
import { parseFinancialYearRange } from "../../shared/date";
import { buildBranchOnlyWhere, buildBranchScopeWhere, resolveUserBranchScope } from "../../shared/middleware/branchScope";

const router = Router();
const brandUploader = createUploader("branding");

// Resolve effective UI theme palette (Sub-Branch -> Branch -> Company)
router.get("/theme/effective", requireAuth, asyncHandler(async (req, res) => {
  const branchId = req.query.branchId ? String(req.query.branchId) : null;
  const subBranchId = req.query.subBranchId ? String(req.query.subBranchId) : null;

  if (subBranchId) {
    const sb = await req.tenantDb.subBranch.findUnique({ where: { id: subBranchId } });
    if (sb && !sb.useParentTheme) {
      const sbTheme = await req.tenantDb.themePaletteConfig.findUnique({ where: { scopeKey: `SUB_BRANCH:${subBranchId}` } });
      if (sbTheme) return sendSuccess(res, sbTheme);
    }
    const effectiveBranchId = branchId ?? sb?.branchId ?? null;
    if (effectiveBranchId) {
      const br = await req.tenantDb.branch.findUnique({ where: { id: effectiveBranchId } });
      if (br && !br.useParentTheme) {
        const brTheme = await req.tenantDb.themePaletteConfig.findUnique({ where: { scopeKey: `BRANCH:${effectiveBranchId}` } });
        if (brTheme) return sendSuccess(res, brTheme);
      }
    }
  } else if (branchId) {
    const br = await req.tenantDb.branch.findUnique({ where: { id: branchId } });
    if (br && !br.useParentTheme) {
      const brTheme = await req.tenantDb.themePaletteConfig.findUnique({ where: { scopeKey: `BRANCH:${branchId}` } });
      if (brTheme) return sendSuccess(res, brTheme);
    }
  }

  const companyTheme = await req.tenantDb.themePaletteConfig.findUnique({ where: { scopeKey: "COMPANY" } });
  return sendSuccess(res, companyTheme);
}));

router.use(requireAuth);

// --- India Post Pincode Auto-Lookup Proxy (Zero Browser CORS Issues) ---
router.get("/pincode/:pincode", asyncHandler(async (req, res) => {
  const pincode = String(req.params.pincode || "").trim();
  if (!/^[1-9][0-9]{5}$/.test(pincode)) {
    throw new AppError(400, "Enter a valid 6-digit Indian pincode", "INVALID_PINCODE");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(`https://api.postalpincode.in/pincode/${pincode}`, { signal: controller.signal });
    const raw = (await resp.json()) as Array<{
      Status: string;
      Message: string;
      PostOffice: Array<{ Name: string; BranchType: string; Block: string; District: string; Division: string; State: string; Country: string }> | null;
    }>;
    const entry = Array.isArray(raw) ? raw[0] : null;
    if (!entry || entry.Status !== "Success" || !entry.PostOffice?.length) {
      throw new AppError(404, `No postal records found for pincode ${pincode}`, "PINCODE_NOT_FOUND");
    }
    const first = entry.PostOffice[0];
    const resolveBlockPs = (po: { Block: string; Division: string; District: string }) =>
      po.Block && po.Block !== "NA" ? po.Block.trim() : (po.Division || po.District || "").trim();
    const policeStations = Array.from(
      new Set(entry.PostOffice.map((po) => resolveBlockPs(po)).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));
    const city = resolveBlockPs(first);
    const policeStation = policeStations[0] || city;
    const state = first.State;
    const stateCode = resolveIndianStateCode(state);
    return sendSuccess(res, {
      pincode,
      city,
      policeStation,
      policeStations,
      district: first.District,
      state,
      stateCode,
      country: first.Country || "India",
      postOffices: entry.PostOffice.map((po) => ({
        name: po.Name,
        branchType: po.BranchType,
        block: po.Block,
        policeStation: resolveBlockPs(po),
        district: po.District,
        state: po.State,
      })),
    }, "Pincode resolved");
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(502, "India Post lookup service temporarily unavailable", "POSTAL_API_ERROR");
  } finally {
    clearTimeout(timer);
  }
}));

// --- Live Tenant Dashboard KPI Summary (Powers Full Colorful Visual Widgets) ---
router.get("/dashboard/summary", asyncHandler(async (req, res) => {
  const isClient = Boolean(req.user!.linkedClientId);
  const clientFilter = isClient ? { clientId: req.user!.linkedClientId! } : {};
  const branchFilter = isClient ? {} : await buildBranchScopeWhere(req);
  const branchOnlyFilter = isClient ? {} : await buildBranchOnlyWhere(req);

  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const fyRange = parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null);

  const [
    branchesCount,
    clientsCount,
    leadsByStatus,
    projects,
    tasks,
    invoices,
    recentInvoices,
    expensesAgg,
    pendingApprovals,
    activeReminders,
    openTickets,
    upcomingLegal,
    employees,
    activeShiftsToday,
    todayTasksList,
    upcomingFollowUps,
    expiringOffers,
    openTicketsList,
    attendanceTodayRows,
    allExpensesForTrend,
    allInvoicesForTrend,
  ] = await Promise.all([
    isClient ? 0 : req.tenantDb.branch.count({ where: { isActive: true } }),
    isClient ? 1 : req.tenantDb.client.count({ where: { deletedAt: null, ...branchFilter } }),
    isClient ? [] : req.tenantDb.lead.groupBy({ by: ["status"], where: { deletedAt: null, ...branchFilter }, _count: { _all: true } }),
    req.tenantDb.project.findMany({
      where: { deletedAt: null, ...clientFilter, ...branchFilter },
      select: { status: true, progressPercent: true },
    }),
    isClient
      ? []
      : req.tenantDb.task.findMany({
          where: { ...branchOnlyFilter },
          select: { status: true },
        }),
    req.tenantDb.invoice.findMany({
      where: { deletedAt: null, status: { not: "CANCELLED" }, ...clientFilter, ...branchFilter, ...(fyRange ? { invoiceDate: { gte: fyRange.gte, lte: fyRange.lte } } : {}) },
      select: { billingType: true, grandTotal: true, amountPaid: true, balanceDue: true, status: true },
    }),
    req.tenantDb.invoice.findMany({
      where: { deletedAt: null, ...clientFilter, ...branchFilter },
      select: {
        id: true,
        invoiceNo: true,
        billingType: true,
        grandTotal: true,
        balanceDue: true,
        status: true,
        invoiceDate: true,
        client: { select: { companyName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    isClient
      ? { _sum: { amount: 0 } }
      : req.tenantDb.expense.aggregate({ where: { deletedAt: null, approvalStatus: "APPROVED", ...branchFilter }, _sum: { amount: true } }),
    isClient ? 0 : req.tenantDb.approvalRequest.count({ where: { status: "PENDING" } }),
    req.tenantDb.reminderTracker.count({ where: { status: "ACTIVE", ...(isClient ? { ownerUserId: req.user!.sub } : branchFilter) } }),
    req.tenantDb.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS", "WAITING_CLIENT"] }, ...clientFilter, ...branchOnlyFilter } }),
    req.tenantDb.legalComplianceRecord.count({ where: { deletedAt: null, status: { in: ["ACTIVE", "DUE_SOON", "DOCS_PENDING", "OVERDUE"] }, ...clientFilter, ...branchFilter } }),
    isClient
      ? []
      : req.tenantDb.employeeProfile.findMany({
          where: { employmentStatus: "ACTIVE", ...branchFilter },
          select: { employeeCategory: true },
        }),
    isClient
      ? 0
      : req.tenantDb.dailyAttendance.count({
          where: {
            attendanceDate: todayUtc,
            status: { in: ["PRESENT", "LATE", "WORK_FROM_HOME"] },
            ...(Object.keys(branchFilter).length > 0 ? { employee: { ...branchFilter } } : {}),
          },
        }),
    isClient
      ? []
      : req.tenantDb.task.findMany({
          where: { ...branchOnlyFilter, status: { not: "DONE" } },
          include: {
            project: { select: { id: true, projectCode: true, title: true } },
            assignedTo: { select: { id: true, fullName: true, avatarUrl: true } },
          },
          orderBy: [{ dueDate: "asc" }, { priority: "desc" }],
          take: 8,
        }),
    isClient
      ? []
      : req.tenantDb.lead.findMany({
          where: { deletedAt: null, ...branchFilter, status: { notIn: ["WON", "LOST"] }, reminderDate: { not: null } },
          select: {
            id: true, leadCode: true, businessName: true, primaryContact: true, phone: true,
            status: true, reminderDate: true, reminderTime: true, isLocked: true,
            assignedTo: { select: { id: true, fullName: true, avatarUrl: true } },
          },
          orderBy: { reminderDate: "asc" },
          take: 8,
        }),
    req.tenantDb.serviceEngagement.findMany({
      where: {
        deletedAt: null,
        status: "ACTIVE",
        ...clientFilter,
        ...branchFilter,
        serviceEndDate: { lte: new Date(Date.now() + 60 * 86400000) },
      },
      select: {
        id: true, engagementCode: true, serviceEndDate: true, domainOrServerMeta: true,
        client: { select: { id: true, companyName: true } },
        service: { select: { name: true } },
      },
      orderBy: { serviceEndDate: "asc" },
      take: 6,
    }),
    req.tenantDb.supportTicket.findMany({
      where: { status: { in: ["OPEN", "IN_PROGRESS", "WAITING_CLIENT"] }, ...clientFilter, ...branchOnlyFilter },
      select: {
        id: true, ticketNo: true, subject: true, priority: true, status: true, createdAt: true,
        client: { select: { companyName: true } },
        assignedTo: { select: { id: true, fullName: true, avatarUrl: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
    isClient
      ? []
      : req.tenantDb.dailyAttendance.findMany({
          where: { attendanceDate: todayUtc },
          select: { status: true },
        }),
    isClient
      ? []
      : req.tenantDb.expense.findMany({
          where: { deletedAt: null, approvalStatus: "APPROVED", ...branchFilter, expenseDate: { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)) } },
          select: { amount: true, expenseDate: true },
        }),
    req.tenantDb.invoice.findMany({
      where: { deletedAt: null, status: { not: "CANCELLED" }, ...clientFilter, ...branchFilter, invoiceDate: { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)) } },
      select: { grandTotal: true, amountPaid: true, invoiceDate: true },
    }),
  ]);

  const monthSlots = new Map<string, { month: string; invoiced: number; collected: number; expenses: number }>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    monthSlots.set(key, { month: d.toLocaleString("en-IN", { month: "short", year: "2-digit" }), invoiced: 0, collected: 0, expenses: 0 });
  }
  for (const inv of allInvoicesForTrend) {
    const d = new Date(inv.invoiceDate);
    const slot = monthSlots.get(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
    if (slot) {
      slot.invoiced = Math.round((slot.invoiced + Number(inv.grandTotal)) * 100) / 100;
      slot.collected = Math.round((slot.collected + Number(inv.amountPaid)) * 100) / 100;
    }
  }
  for (const ex of allExpensesForTrend) {
    const d = new Date(ex.expenseDate);
    const slot = monthSlots.get(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
    if (slot) slot.expenses = Math.round((slot.expenses + Number(ex.amount)) * 100) / 100;
  }
  const attendanceToday = {
    present: attendanceTodayRows.filter((a) => a.status === "PRESENT" || a.status === "LATE").length,
    wfh: attendanceTodayRows.filter((a) => a.status === "WORK_FROM_HOME").length,
    onLeave: attendanceTodayRows.filter((a) => a.status === "ON_LEAVE").length,
    absent: attendanceTodayRows.filter((a) => a.status === "ABSENT").length,
  };

  const r2 = (n: number) => Math.round(n * 100) / 100;
  const totalInvoiced = r2(invoices.reduce((s, i) => s + Number(i.grandTotal), 0));
  const totalCollected = r2(invoices.reduce((s, i) => s + Number(i.amountPaid), 0));
  const totalReceivable = r2(invoices.reduce((s, i) => s + Number(i.balanceDue), 0));
  const gstInvoiced = r2(invoices.filter((i) => i.billingType === "GST").reduce((s, i) => s + Number(i.grandTotal), 0));
  const nonGstInvoiced = r2(invoices.filter((i) => i.billingType === "NON_GST").reduce((s, i) => s + Number(i.grandTotal), 0));
  const approvedExpenses = r2(Number(expensesAgg._sum.amount ?? 0));
  const netOperatingMargin = r2(totalCollected - approvedExpenses);

  const paidInvs = invoices.filter((i) => i.status === "PAID");
  const partialInvs = invoices.filter((i) => i.status === "PARTIALLY_PAID");
  const dueInvs = invoices.filter((i) => Number(i.balanceDue) > 0);

  const projInProgress = projects.filter((p) => p.status === "IN_PROGRESS" || p.status === "CLIENT_REVIEW" || p.status === "NOT_STARTED").length;
  const projCompleted = projects.filter((p) => p.status === "COMPLETED").length;
  const projOnHold = projects.filter((p) => p.status === "ON_HOLD").length;
  const avgProgress = projects.length
    ? Math.round(projects.reduce((s, p) => s + p.progressPercent, 0) / projects.length)
    : 0;

  const todoTasks = tasks.filter((t) => t.status === "TODO").length;
  const inProgTasks = tasks.filter((t) => t.status === "IN_PROGRESS").length;
  const reviewTasks = tasks.filter((t) => t.status === "REVIEW").length;
  const doneTasks = tasks.filter((t) => t.status === "DONE").length;
  const openTasks = todoTasks + inProgTasks + reviewTasks;

  const totalLeads = leadsByStatus.reduce((s, row) => s + row._count._all, 0);

  return sendSuccess(res, {
    branchesCount,
    clientsCount,
    todayTasksList,
    upcomingFollowUps,
    expiringOffers,
    openTicketsList,
    attendanceToday,
    monthlyTrend: Array.from(monthSlots.values()),
    totalLeads,
    leadsByStatus: leadsByStatus.map((r) => ({ status: r.status, count: r._count._all })),
    projectsCount: projects.length,
    projectsBreakdown: {
      total: projects.length,
      inProgress: projInProgress,
      completed: projCompleted,
      onHold: projOnHold,
      avgProgress,
    },
    tasksBreakdown: {
      total: tasks.length,
      open: openTasks,
      todo: todoTasks,
      inProgress: inProgTasks,
      review: reviewTasks,
      done: doneTasks,
    },
    invoicesBreakdown: {
      totalCount: invoices.length,
      dueCount: dueInvs.length,
      fullyPaid: { count: paidInvs.length, amount: r2(paidInvs.reduce((s, i) => s + Number(i.grandTotal), 0)) },
      partiallyPaid: { count: partialInvs.length, amount: r2(partialInvs.reduce((s, i) => s + Number(i.amountPaid), 0)) },
      outstandingDue: { count: dueInvs.length, amount: totalReceivable },
      recent: recentInvoices.map((i) => ({
        id: i.id,
        invoiceNo: i.invoiceNo,
        billingType: i.billingType,
        clientName: i.client?.companyName || "Client",
        grandTotal: Number(i.grandTotal),
        balanceDue: Number(i.balanceDue),
        status: i.status,
        invoiceDate: i.invoiceDate,
      })),
    },
    teamSummary: {
      totalEmployees: employees.length,
      activeShiftsToday,
      fixedSalary: employees.filter((e) => e.employeeCategory === "FIXED_SALARY").length,
      commissionBased: employees.filter((e) => e.employeeCategory === "COMMISSION_BASED").length,
      salesField: employees.filter((e) => e.employeeCategory === "SALES_FIELD").length,
    },
    openTickets,
    pendingApprovals,
    activeReminders,
    upcomingLegal,
    financials: {
      totalInvoiced,
      gstInvoiced,
      nonGstInvoiced,
      totalCollected,
      totalReceivable,
      approvedExpenses,
      netOperatingMargin,
    },
  });
}));

// --- General Settings ---
router.get("/settings", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.companyGeneralSetting.findFirst());
}));

router.put("/settings", requireAdminOrSuperAdmin, validateBody(z.object({
  companyName: z.string().min(2).optional(),
  legalName: z.string().min(2).optional(),
  tagline: z.string().nullable().optional(),
  primaryEmail: z.string().email().optional(),
  primaryPhone: z.string().min(6).optional(),
  website: z.string().nullable().optional(),
  logoUrl: z.string().nullable().optional(),
  publicVerifyBaseUrl: z.string().url().optional(),
  routePingRetentionDays: z.coerce.number().int().min(7).max(3650).optional(),
  defaultFuelRatePerKm: z.coerce.number().min(0).optional(),
  clientLeadsMinDmMonths: z.coerce.number().int().min(1).max(60).optional(),
})), asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.companyGeneralSetting.findFirst();
  if (!existing) throw new AppError(404, "General settings not initialized");
  const updated = await req.tenantDb.companyGeneralSetting.update({ where: { id: existing.id }, data: req.body });
  return sendSuccess(res, updated, "Company settings updated");
}));

// --- Branches ---
router.get("/branches", asyncHandler(async (req, res) => {
  const scope = await resolveUserBranchScope(req);
  const branches = await req.tenantDb.branch.findMany({
    where: scope.unrestricted ? {} : { id: { in: scope.allowedBranchIds } },
    include: { subBranches: { orderBy: { name: "asc" } }, themePalette: true, billingProfiles: true },
    orderBy: [{ isHeadOffice: "desc" }, { name: "asc" }],
  });

  if (scope.unrestricted) {
    return sendSuccess(res, branches);
  }

  const filtered = branches.map((b) => ({
    ...b,
    subBranches: scope.fullBranchIds.includes(b.id)
      ? b.subBranches
      : b.subBranches.filter((sb) => (scope.allowedSubBranchIdsByBranch[b.id] ?? []).includes(sb.id)),
  }));
  return sendSuccess(res, filtered);
}));

router.post("/branches", requireAdminOrSuperAdmin, validateBody(z.object({
  branchCode: z.string().min(2).max(30),
  name: z.string().min(2),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  address: z.string().min(2),
  postOffice: z.string().optional(),
  policeStation: z.string().optional(),
  district: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(1),
  stateCode: z.string().min(1),
  pincode: z.string().min(4),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  geofenceRadiusMeters: z.coerce.number().int().min(1).max(5000).default(5),
  enforceStrictGeofence: z.boolean().default(true),
  allowedOfficeIpsJson: z.array(z.string()).optional(),
  isHeadOffice: z.boolean().default(false),
  useParentTheme: z.boolean().default(true),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.branch.create({ data: req.body }), "Branch created", 201);
}));

router.patch("/branches/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2).optional(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  address: z.string().min(2).optional(),
  postOffice: z.string().optional().nullable(),
  policeStation: z.string().optional().nullable(),
  district: z.string().optional().nullable(),
  city: z.string().min(1).optional(),
  state: z.string().min(1).optional(),
  stateCode: z.string().min(1).optional(),
  pincode: z.string().min(4).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
  geofenceRadiusMeters: z.coerce.number().int().min(1).max(5000).optional(),
  enforceStrictGeofence: z.boolean().optional(),
  allowedOfficeIpsJson: z.array(z.string()).optional(),
  isHeadOffice: z.boolean().optional(),
  useParentTheme: z.boolean().optional(),
  isActive: z.boolean().optional(),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.branch.update({ where: { id: req.params.id }, data: req.body }), "Branch updated");
}));

// --- Sub-Branches ---
router.get("/sub-branches", asyncHandler(async (req, res) => {
  const scope = await resolveUserBranchScope(req);
  const reqBranchId = req.query.branchId ? String(req.query.branchId) : undefined;
  const rows = await req.tenantDb.subBranch.findMany({
    where: {
      ...(reqBranchId ? { branchId: reqBranchId } : {}),
      ...(!scope.unrestricted ? { branchId: { in: scope.allowedBranchIds } } : {}),
    },
    include: { branch: { select: { id: true, name: true, branchCode: true } }, themePalette: true, billingProfiles: true },
    orderBy: [{ branch: { name: "asc" } }, { name: "asc" }],
  });
  const filtered = scope.unrestricted
    ? rows
    : rows.filter(
        (sb) =>
          scope.fullBranchIds.includes(sb.branchId) ||
          (scope.allowedSubBranchIdsByBranch[sb.branchId] ?? []).includes(sb.id)
      );
  return sendSuccess(res, filtered);
}));

router.post("/sub-branches", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchCode: z.string().min(2).max(30),
  name: z.string().min(2),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  address: z.string().min(2),
  postOffice: z.string().optional(),
  policeStation: z.string().optional(),
  district: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(1),
  stateCode: z.string().min(1),
  pincode: z.string().min(4),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  geofenceRadiusMeters: z.coerce.number().int().min(1).max(5000).default(5),
  useParentGeofence: z.boolean().default(true),
  enforceStrictGeofence: z.boolean().default(true),
  useParentTheme: z.boolean().default(true),
  useParentBillingProfile: z.boolean().default(false),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.subBranch.create({ data: req.body }), "Sub-branch created", 201);
}));

router.patch("/sub-branches/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2).optional(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  address: z.string().min(2).optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  stateCode: z.string().optional(),
  pincode: z.string().optional(),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
  geofenceRadiusMeters: z.coerce.number().int().min(1).max(5000).optional(),
  useParentGeofence: z.boolean().optional(),
  enforceStrictGeofence: z.boolean().optional(),
  useParentTheme: z.boolean().optional(),
  useParentBillingProfile: z.boolean().optional(),
  isActive: z.boolean().optional(),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.subBranch.update({ where: { id: req.params.id }, data: req.body }), "Sub-branch updated");
}));

// --- Theme Palette Studio (Company / Branch / Sub-Branch) ---
router.put("/theme", requireAdminOrSuperAdmin, validateBody(z.object({
  scopeLevel: z.nativeEnum(ThemeScopeLevel),
  branchId: z.string().uuid().optional().nullable(),
  subBranchId: z.string().uuid().optional().nullable(),
  paletteName: z.string().default("Custom Palette"),
  themeMode: z.nativeEnum(UiThemeMode).default(UiThemeMode.LIGHT),
  primaryHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  primaryForegroundHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#ffffff"),
  secondaryHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#0ea5e9"),
  accentHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#6366f1"),
  sidebarBgHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#0f172a"),
  sidebarTextHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#e2e8f0"),
  sidebarActiveBgHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#2563eb"),
  headerBgHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#ffffff"),
  surfaceBgHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#f8fafc"),
  cardBgHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#ffffff"),
  borderHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#e2e8f0"),
  customTokensJson: z.record(z.unknown()).optional(),
})), asyncHandler(async (req, res) => {
  const { scopeLevel, branchId, subBranchId, ...rest } = req.body;
  if (scopeLevel === "BRANCH" && !branchId) throw new AppError(400, "branchId required");
  if (scopeLevel === "SUB_BRANCH" && !subBranchId) throw new AppError(400, "subBranchId required");
  const scopeKey = scopeLevel === "SUB_BRANCH" ? `SUB_BRANCH:${subBranchId}` : scopeLevel === "BRANCH" ? `BRANCH:${branchId}` : "COMPANY";

  const theme = await req.tenantDb.themePaletteConfig.upsert({
    where: { scopeKey },
    update: { ...rest, updatedById: req.user!.sub },
    create: {
      scopeLevel,
      scopeKey,
      branchId: scopeLevel === "BRANCH" ? branchId : null,
      subBranchId: scopeLevel === "SUB_BRANCH" ? subBranchId : null,
      ...rest,
      updatedById: req.user!.sub,
    },
  });
  if (scopeLevel === "BRANCH" && branchId) {
    await req.tenantDb.branch.update({ where: { id: branchId }, data: { useParentTheme: false } });
  }
  if (scopeLevel === "SUB_BRANCH" && subBranchId) {
    await req.tenantDb.subBranch.update({ where: { id: subBranchId }, data: { useParentTheme: false } });
  }
  return sendSuccess(res, theme, "Theme palette saved");
}));

// --- Multi-Level SMTP Config (Company / Branch / Sub-Branch × EmailPurpose) ---
router.get("/smtp", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.smtpConfig.findMany({ orderBy: [{ scopeLevel: "asc" }, { purpose: "asc" }] });
  return sendSuccess(res, rows.map(({ passwordEncrypted: _p, ...safe }) => safe));
}));

router.put("/smtp", requireAdminOrSuperAdmin, validateBody(z.object({
  scopeLevel: z.nativeEnum(SmtpScopeLevel),
  branchId: z.string().uuid().optional().nullable(),
  subBranchId: z.string().uuid().optional().nullable(),
  purpose: z.nativeEnum(EmailPurpose).default(EmailPurpose.DEFAULT),
  label: z.string().optional(),
  host: z.string().min(2),
  port: z.coerce.number().int().positive().default(587),
  secure: z.boolean().default(false),
  username: z.string().min(1),
  password: z.string().min(1),
  fromName: z.string().min(1),
  fromEmail: z.string().email(),
  replyToEmail: z.string().email().optional().nullable(),
  isActive: z.boolean().default(true),
})), asyncHandler(async (req, res) => {
  const { scopeLevel, branchId, subBranchId, purpose, password, ...rest } = req.body;
  if (scopeLevel === "BRANCH" && !branchId) throw new AppError(400, "branchId required");
  if (scopeLevel === "SUB_BRANCH" && !subBranchId) throw new AppError(400, "subBranchId required");
  const scopeKey = scopeLevel === "SUB_BRANCH" ? `SUB_BRANCH:${subBranchId}` : scopeLevel === "BRANCH" ? `BRANCH:${branchId}` : "COMPANY";

  const saved = await req.tenantDb.smtpConfig.upsert({
    where: { scopeKey_purpose: { scopeKey, purpose } },
    update: { ...rest, passwordEncrypted: encryptSecret(password) },
    create: {
      scopeLevel,
      scopeKey,
      branchId: branchId ?? null,
      subBranchId: subBranchId ?? null,
      purpose,
      ...rest,
      passwordEncrypted: encryptSecret(password),
    },
  });
  const { passwordEncrypted: _p, ...safe } = saved;
  return sendSuccess(res, safe, "SMTP configuration saved");
}));

router.post("/smtp/test", requireAdminOrSuperAdmin, validateBody(z.object({
  toEmail: z.string().email(),
  branchId: z.string().uuid().optional().nullable(),
  subBranchId: z.string().uuid().optional().nullable(),
  purpose: z.nativeEnum(EmailPurpose).default(EmailPurpose.DEFAULT),
})), asyncHandler(async (req, res) => {
  const out = await dispatchTenantEmail(req.tenantDb, {
    branchId: req.body.branchId,
    subBranchId: req.body.subBranchId,
    purpose: req.body.purpose,
    to: req.body.toEmail,
    subject: "SMTP Verification Test - Saampark ERP",
    html: "<p>This confirms your branch/sub-branch SMTP configuration is active.</p>",
    templateCode: "SMTP_TEST",
    sentByUserId: req.user!.sub,
  });
  return sendSuccess(res, out, out.sent ? "Test email dispatched" : "Email dispatch failed");
}));

// --- Billing Design Studio (Separate GST & Non-GST styles, colors, field visibility, bank, QR, signature, stamp) ---
const billingProfileBodySchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  subBranchId: z.string().uuid().optional().nullable(),
  profileName: z.string().min(2),
  billingEntityName: z.string().min(2),
  brandTitle: z.string().optional().nullable(),
  brandSubtitle: z.string().optional().nullable(),
  trademarkSymbol: z.string().max(10).optional().nullable(),
  certificationBadgeText: z.string().optional().nullable(),
  gstin: z.string().optional().nullable(),
  pan: z.string().optional().nullable(),
  cin: z.string().optional().nullable(),
  msmeUdyamNo: z.string().optional().nullable(),
  addressLine: z.string().min(2),
  postOffice: z.string().optional().nullable(),
  policeStation: z.string().optional().nullable(),
  district: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  stateCode: z.string().min(1),
  pincode: z.string().optional().nullable(),
  supportPhone: z.string().optional().nullable(),
  supportEmail: z.string().optional().nullable(),
  websiteUrl: z.string().optional().nullable(),
  gstInvoicePrefix: z.string().min(1).max(20).optional(),
  gstLayoutStyle: z.string().min(2).max(40).optional(),
  gstBankName: z.string().optional().nullable(),
  gstAccountHolderName: z.string().optional().nullable(),
  gstAccountNumber: z.string().optional().nullable(),
  gstIfscCode: z.string().optional().nullable(),
  gstBankBranchName: z.string().optional().nullable(),
  gstUpiId: z.string().optional().nullable(),
  gstThemeConfigJson: z.record(z.unknown()).optional().nullable(),
  gstTermsAndConditions: z.string().optional().nullable(),
  nonGstInvoicePrefix: z.string().min(1).max(20).optional(),
  nonGstLayoutStyle: z.string().min(2).max(40).optional(),
  nonGstBankName: z.string().optional().nullable(),
  nonGstAccountHolderName: z.string().optional().nullable(),
  nonGstAccountNumber: z.string().optional().nullable(),
  nonGstIfscCode: z.string().optional().nullable(),
  nonGstBankBranchName: z.string().optional().nullable(),
  nonGstUpiId: z.string().optional().nullable(),
  nonGstThemeConfigJson: z.record(z.unknown()).optional().nullable(),
  nonGstTermsAndConditions: z.string().optional().nullable(),
  authorizedSignatory: z.string().optional().nullable(),
  authorizedSignatoryTitle: z.string().optional().nullable(),
  digitalAuthNote: z.string().optional().nullable(),
  isDefault: z.boolean().optional(),
});

router.get("/billing-profiles", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.billingDesignProfile.findMany({
    where: {
      ...(req.query.branchId ? { branchId: String(req.query.branchId) } : {}),
      ...(req.query.subBranchId ? { subBranchId: String(req.query.subBranchId) } : {}),
    },
    include: {
      branch: { select: { id: true, branchCode: true, name: true } },
      subBranch: { select: { id: true, subBranchCode: true, name: true } },
    },
    orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
  }));
}));

router.post("/billing-profiles", requireAdminOrSuperAdmin, validateBody(billingProfileBodySchema), asyncHandler(async (req, res) => {
  const created = await req.tenantDb.billingDesignProfile.create({
    data: req.body,
    include: {
      branch: { select: { id: true, branchCode: true, name: true } },
      subBranch: { select: { id: true, subBranchCode: true, name: true } },
    },
  });
  return sendSuccess(res, created, "Billing design profile created", 201);
}));

router.patch("/billing-profiles/:id", requireAdminOrSuperAdmin, validateBody(billingProfileBodySchema.partial()), asyncHandler(async (req, res) => {
  const updated = await req.tenantDb.billingDesignProfile.update({
    where: { id: req.params.id },
    data: req.body,
    include: {
      branch: { select: { id: true, branchCode: true, name: true } },
      subBranch: { select: { id: true, subBranchCode: true, name: true } },
    },
  });
  return sendSuccess(res, updated, "Billing design profile updated");
}));

router.post("/billing-profiles/:id/upload/:assetField", requireAdminOrSuperAdmin, brandUploader.single("file"), asyncHandler(async (req, res) => {
  const allowed = new Set(["invoiceLogoUrl", "signatureImageUrl", "companyStampUrl", "gstPaymentQrUrl", "nonGstPaymentQrUrl"]);
  if (!allowed.has(req.params.assetField)) throw new AppError(400, "Invalid asset field");
  if (!req.file) throw new AppError(400, "File required");
  const url = toPublicUploadUrl("branding", req.file.filename);
  const updated = await req.tenantDb.billingDesignProfile.update({
    where: { id: req.params.id },
    data: { [req.params.assetField]: url },
  });
  return sendSuccess(res, updated, `${req.params.assetField} uploaded`);
}));

// --- Email Trigger Rules & Dispatch Logs ---
router.get("/email-triggers", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.emailTriggerRule.findMany({ orderBy: { eventCode: "asc" } }));
}));

router.patch("/email-triggers/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  isActive: z.boolean().optional(),
  notifyClient: z.boolean().optional(),
  notifyAssignedTeam: z.boolean().optional(),
  notifyFallbackRolesOnEmpty: z.boolean().optional(),
  subjectTemplate: z.string().optional(),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.emailTriggerRule.update({ where: { id: req.params.id }, data: req.body }), "Email trigger updated");
}));

router.get("/email-logs", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.emailDispatchLog.findMany({ orderBy: { sentAt: "desc" }, take: 100 }));
}));

const DEFAULT_UNITS = [
  { name: "Project", code: "PRJ", sortOrder: 1 },
  { name: "Monthly", code: "MON", sortOrder: 2 },
  { name: "Weekly", code: "WK", sortOrder: 3 },
  { name: "Nos", code: "NOS", sortOrder: 4 },
  { name: "Hours", code: "HRS", sortOrder: 5 },
  { name: "Days", code: "DAYS", sortOrder: 6 },
  { name: "Pack", code: "PACK", sortOrder: 7 },
];

router.get("/units", asyncHandler(async (req, res) => {
  let rows = await req.tenantDb.unitMaster.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  if (rows.length === 0) {
    for (const u of DEFAULT_UNITS) {
      await req.tenantDb.unitMaster.upsert({ where: { code: u.code }, update: {}, create: u });
    }
    rows = await req.tenantDb.unitMaster.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  }
  return sendSuccess(res, rows);
}));

router.post("/units", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(1),
  code: z.string().min(1).transform((v) => v.trim().toUpperCase()),
  sortOrder: z.coerce.number().int().default(10),
})), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.unitMaster.create({ data: req.body }), "Unit created", 201);
}));

router.delete("/units/:id", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  await req.tenantDb.unitMaster.update({ where: { id: req.params.id }, data: { isActive: false } });
  return sendSuccess(res, { deleted: true }, "Unit archived");
}));

// --- Free GSTIN Validation & Live Taxpayer Auto-Fill Proxy ---
const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
function verifyGstinChecksum(gstin: string): boolean {
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const val = GSTIN_CHARS.indexOf(gstin[i]);
    if (val < 0) return false;
    const prod = val * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(prod / 36) + (prod % 36);
  }
  const checkIdx = (36 - (sum % 36)) % 36;
  return GSTIN_CHARS[checkIdx] === gstin[14];
}

const PAN_ENTITY_MAP: Record<string, { constitution: string; entityType: "INDIVIDUAL" | "ORGANIZATION" }> = {
  P: { constitution: "Proprietorship / Individual", entityType: "INDIVIDUAL" },
  C: { constitution: "Private / Public Limited Company", entityType: "ORGANIZATION" },
  F: { constitution: "Partnership Firm / LLP", entityType: "ORGANIZATION" },
  H: { constitution: "Hindu Undivided Family (HUF)", entityType: "ORGANIZATION" },
  T: { constitution: "Trust", entityType: "ORGANIZATION" },
  A: { constitution: "Association of Persons (AOP)", entityType: "ORGANIZATION" },
  B: { constitution: "Body of Individuals (BOI)", entityType: "ORGANIZATION" },
  L: { constitution: "Local Authority", entityType: "ORGANIZATION" },
  G: { constitution: "Government Body", entityType: "ORGANIZATION" },
  J: { constitution: "Artificial Juridical Person", entityType: "ORGANIZATION" },
};

router.get("/gstin/:gstin", asyncHandler(async (req, res) => {
  const gstin = String(req.params.gstin || "").trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) {
    throw new AppError(400, "Invalid 15-character Indian GSTIN format", "INVALID_GSTIN");
  }
  const checksumValid = verifyGstinChecksum(gstin);
  const stateCode = gstin.slice(0, 2);
  const pan = gstin.slice(2, 12);
  const matchedStateEntry = Object.entries(INDIAN_STATE_CODE_BY_NAME).find(([, code]) => code === stateCode);
  const stateName = matchedStateEntry
    ? matchedStateEntry[0].replace(/\b\w/g, (ch) => ch.toUpperCase())
    : "";
  const panType = PAN_ENTITY_MAP[pan[3]] ?? { constitution: "Registered Business", entityType: "ORGANIZATION" as const };

  const baseResult: Record<string, unknown> = {
    gstin,
    checksumValid,
    pan,
    stateCode,
    state: stateName,
    entityType: panType.entityType,
    constitutionOfBusiness: panType.constitution,
    tradeName: null,
    legalName: null,
    proprietorName: null,
    gstStatus: null,
    taxpayerType: null,
    registrationDate: null,
    address: null,
    pincode: null,
    city: null,
    district: null,
    source: "OFFLINE_CHECKSUM",
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    // 1. gstinapi.in (75 free credits, no card)
    if (env.GSTIN_API_KEY) {
      const r = await fetch(`https://www.gstinapi.in/v1/gstin/${gstin}`, {
        headers: { "x-api-key": env.GSTIN_API_KEY },
        signal: controller.signal,
      });
      if (r.ok) {
        const raw = (await r.json()) as {
          legal_name?: string; trade_name?: string; status?: string; taxpayer_type?: string;
          constitution?: string; registration_date?: string; address?: string; pincode?: string;
          city?: string; district?: string; state?: string;
          data?: { legal_name?: string; trade_name?: string; status?: string; taxpayer_type?: string; constitution?: string; registration_date?: string; address?: string; pincode?: string; city?: string; district?: string; state?: string };
        };
        const d = raw.data ?? raw;
        if (d.legal_name || d.trade_name) {
          return sendSuccess(res, {
            ...baseResult,
            tradeName: d.trade_name || d.legal_name || null,
            legalName: d.legal_name || null,
            proprietorName: panType.entityType === "INDIVIDUAL" ? (d.legal_name || null) : null,
            gstStatus: d.status || "Active",
            taxpayerType: d.taxpayer_type || null,
            constitutionOfBusiness: d.constitution || baseResult.constitutionOfBusiness,
            registrationDate: d.registration_date || null,
            address: d.address || null,
            pincode: d.pincode || null,
            city: d.city || null,
            district: d.district || null,
            state: d.state || baseResult.state,
            source: "LIVE_GSTINAPI",
          }, "Live GSTIN details resolved");
        }
      }
    }

    // 2. sheet.gstincheck.co.in (20 free credits)
    if (env.GSTIN_CHECK_API_KEY) {
      const r = await fetch(`https://sheet.gstincheck.co.in/check/${env.GSTIN_CHECK_API_KEY}/${gstin}`, { signal: controller.signal });
      if (r.ok) {
        const raw = (await r.json()) as {
          flag?: boolean;
          data?: {
            lgnm?: string; tradeNam?: string; sts?: string; dty?: string; ctb?: string; rgdt?: string;
            pradr?: { adr?: string; addr?: { bno?: string; bnm?: string; st?: string; loc?: string; dst?: string; pncd?: string; stcd?: string } };
          };
        };
        const d = raw.data;
        if (raw.flag && d) {
          const a = d.pradr?.addr;
          const fullAddr = d.pradr?.adr || [a?.bno, a?.bnm, a?.st, a?.loc, a?.dst].filter(Boolean).join(", ");
          return sendSuccess(res, {
            ...baseResult,
            tradeName: d.tradeNam || d.lgnm || null,
            legalName: d.lgnm || null,
            proprietorName: panType.entityType === "INDIVIDUAL" ? (d.lgnm || null) : null,
            gstStatus: d.sts || "Active",
            taxpayerType: d.dty || null,
            constitutionOfBusiness: d.ctb || baseResult.constitutionOfBusiness,
            registrationDate: d.rgdt || null,
            address: fullAddr || null,
            pincode: a?.pncd || null,
            city: a?.loc || a?.dst || null,
            district: a?.dst || null,
            state: a?.stcd || baseResult.state,
            source: "LIVE_GSTINCHECK",
          }, "Live GSTIN details resolved");
        }
      }
    }

    // 3. appyflow.in (50 free credits)
    if (env.APPYFLOW_GST_KEY) {
      const r = await fetch(`https://appyflow.in/api/verifyGST?gstNo=${encodeURIComponent(gstin)}&key_secret=${encodeURIComponent(env.APPYFLOW_GST_KEY)}`, { signal: controller.signal });
      if (r.ok) {
        const raw = (await r.json()) as {
          error?: boolean;
          taxpayerInfo?: {
            lgnm?: string; tradeNam?: string; sts?: string; dty?: string; ctb?: string; rgdt?: string;
            pradr?: { addr?: { bno?: string; bnm?: string; st?: string; loc?: string; dst?: string; pncd?: string; stcd?: string; city?: string } };
          };
        };
        const d = raw.taxpayerInfo;
        if (!raw.error && d) {
          const a = d.pradr?.addr;
          const fullAddr = [a?.bno, a?.bnm, a?.st, a?.loc, a?.dst].filter(Boolean).join(", ");
          return sendSuccess(res, {
            ...baseResult,
            tradeName: d.tradeNam || d.lgnm || null,
            legalName: d.lgnm || null,
            proprietorName: panType.entityType === "INDIVIDUAL" ? (d.lgnm || null) : null,
            gstStatus: d.sts || "Active",
            taxpayerType: d.dty || null,
            constitutionOfBusiness: d.ctb || baseResult.constitutionOfBusiness,
            registrationDate: d.rgdt || null,
            address: fullAddr || null,
            pincode: a?.pncd || null,
            city: a?.city || a?.loc || a?.dst || null,
            district: a?.dst || null,
            state: a?.stcd || baseResult.state,
            source: "LIVE_APPYFLOW",
          }, "Live GSTIN details resolved");
        }
      }
    }
  } catch {
    // Fall back gracefully to offline checksum + PAN/State extraction
  } finally {
    clearTimeout(timer);
  }

  return sendSuccess(
    res,
    {
      ...baseResult,
      liveLookupHint: "PAN, State & Entity Type auto-filled offline. Add a free GSTIN_API_KEY (gstinapi.in) in backend .env to auto-fill Legal Name & Registered Address.",
    },
    checksumValid ? "GSTIN validated — PAN & State auto-filled" : "GSTIN format parsed (verify check digit)"
  );
}));

// Global Search by Number, Code, Phone or Title Across ALL Modules
router.get("/global-search", asyncHandler(async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 1) return sendSuccess(res, { results: [] });

  const isClient = Boolean(req.user!.linkedClientId);
  const clientFilter = isClient ? { clientId: req.user!.linkedClientId! } : {};
  const isSuper = Boolean(req.user!.isSuperAdmin);

  const [invoices, quotations, receipts, clients, leads, projects, engagements, legal, tickets, employees, tasks, vault, expenses, recurringBills] = await Promise.all([
    req.tenantDb.invoice.findMany({
      where: { deletedAt: null, ...clientFilter, OR: [{ invoiceNo: { contains: q } }, { client: { companyName: { contains: q } } }] },
      select: { id: true, invoiceNo: true, grandTotal: true, status: true, client: { select: { companyName: true } } },
      take: 6,
    }),
    req.tenantDb.quotation.findMany({
      where: { deletedAt: null, ...clientFilter, OR: [{ quotationNo: { contains: q } }, { client: { companyName: { contains: q } } }] },
      select: { id: true, quotationNo: true, grandTotal: true, status: true, client: { select: { companyName: true } } },
      take: 6,
    }),
    req.tenantDb.paymentReceipt.findMany({
      where: { ...clientFilter, OR: [{ receiptNo: { contains: q } }, { transactionId: { contains: q } }, { client: { companyName: { contains: q } } }] },
      select: { id: true, receiptNo: true, amount: true, invoiceId: true, client: { select: { companyName: true } } },
      take: 6,
    }),
    isClient ? [] : req.tenantDb.client.findMany({
      where: { deletedAt: null, OR: [{ clientCode: { contains: q } }, { companyName: { contains: q } }, { phone: { contains: q } }, { secondaryPhone: { contains: q } }, { gstin: { contains: q } }] },
      select: { id: true, clientCode: true, companyName: true, phone: true },
      take: 6,
    }),
    isClient ? [] : req.tenantDb.lead.findMany({
      where: { deletedAt: null, OR: [{ leadCode: { contains: q } }, { businessName: { contains: q } }, { phone: { contains: q } }, { secondaryPhone: { contains: q } }] },
      select: { id: true, leadCode: true, businessName: true, phone: true, status: true },
      take: 6,
    }),
    req.tenantDb.project.findMany({
      where: { deletedAt: null, ...clientFilter, OR: [{ projectCode: { contains: q } }, { title: { contains: q } }] },
      select: { id: true, projectCode: true, title: true, status: true },
      take: 6,
    }),
    req.tenantDb.serviceEngagement.findMany({
      where: { deletedAt: null, ...clientFilter, OR: [{ engagementCode: { contains: q } }, { client: { companyName: { contains: q } } }] },
      select: { id: true, engagementCode: true, status: true, client: { select: { companyName: true } }, service: { select: { name: true } } },
      take: 6,
    }),
    req.tenantDb.legalComplianceRecord.findMany({
      where: { deletedAt: null, ...clientFilter, OR: [{ recordCode: { contains: q } }, { title: { contains: q } }, { registrationOrFileNo: { contains: q } }] },
      select: { id: true, recordCode: true, title: true, status: true },
      take: 6,
    }),
    req.tenantDb.supportTicket.findMany({
      where: { ...clientFilter, OR: [{ ticketNo: { contains: q } }, { subject: { contains: q } }] },
      select: { id: true, ticketNo: true, subject: true, status: true },
      take: 6,
    }),
    isClient ? [] : req.tenantDb.employeeProfile.findMany({
      where: { OR: [{ employeeCode: { contains: q } }, { user: { fullName: { contains: q } } }, { user: { phone: { contains: q } } }] },
      select: { id: true, userId: true, employeeCode: true, user: { select: { fullName: true } } },
      take: 6,
    }),
    isClient ? [] : req.tenantDb.task.findMany({
      where: { title: { contains: q } },
      select: { id: true, title: true, status: true, priority: true },
      take: 6,
    }),
    isSuper ? req.tenantDb.secretVaultRecord.findMany({
      where: { OR: [{ title: { contains: q } }, { platform: { contains: q } }, { usernameOrEmail: { contains: q } }] },
      select: { id: true, title: true, platform: true, category: true },
      take: 6,
    }) : [],
    isClient ? [] : req.tenantDb.expense.findMany({
      where: { deletedAt: null, OR: [{ expenseCode: { contains: q } }, { title: { contains: q } }, { vendorName: { contains: q } }] },
      select: { id: true, expenseCode: true, title: true, amount: true },
      take: 6,
    }),
    isClient ? [] : req.tenantDb.recurringExpenseSchedule.findMany({
      where: { OR: [{ scheduleCode: { contains: q } }, { title: { contains: q } }, { vendorOrPayee: { contains: q } }] },
      select: { id: true, scheduleCode: true, title: true, expectedAmount: true },
      take: 6,
    }),
  ]);

  const results = [
    ...invoices.map((i) => ({ type: "Invoice", code: i.invoiceNo, title: i.client?.companyName || "Invoice", meta: `₹${Number(i.grandTotal).toLocaleString("en-IN")} • ${i.status}`, href: `/invoices/${i.id}` })),
    ...quotations.map((qt) => ({ type: "Quotation", code: qt.quotationNo, title: qt.client?.companyName || "Quotation", meta: `₹${Number(qt.grandTotal).toLocaleString("en-IN")} • ${qt.status}`, href: "/quotations" })),
    ...receipts.map((rc) => ({ type: "Receipt", code: rc.receiptNo, title: rc.client?.companyName || "Receipt", meta: `₹${Number(rc.amount).toLocaleString("en-IN")}`, href: `/invoices/${rc.invoiceId}` })),
    ...clients.map((c) => ({ type: "Client", code: c.clientCode, title: c.companyName, meta: c.phone, href: `/clients/${c.id}` })),
    ...leads.map((l) => ({ type: "Lead", code: l.leadCode, title: l.businessName, meta: `${l.phone} • ${l.status}`, href: "/leads" })),
    ...projects.map((p) => ({ type: "Project", code: p.projectCode, title: p.title, meta: p.status, href: `/projects/${p.id}` })),
    ...engagements.map((e) => ({ type: "Subscription", code: e.engagementCode, title: `${e.client?.companyName || ""} — ${e.service?.name || ""}`, meta: e.status, href: `/engagements/${e.id}` })),
    ...legal.map((lg) => ({ type: "Legal", code: lg.recordCode, title: lg.title, meta: lg.status, href: "/legal-services" })),
    ...tickets.map((tk) => ({ type: "Ticket", code: tk.ticketNo, title: tk.subject, meta: tk.status, href: "/tickets" })),
    ...employees.map((em) => ({ type: "Staff", code: em.employeeCode, title: em.user.fullName, meta: "360° Profile", href: `/users/${em.userId}` })),
    ...tasks.map((t) => ({ type: "Task", code: t.priority, title: t.title, meta: t.status, href: "/tasks" })),
    ...vault.map((v) => ({ type: "Secret Vault", code: v.platform || v.category, title: v.title, meta: v.category, href: "/vault" })),
    ...expenses.map((ex) => ({ type: "Expense", code: ex.expenseCode, title: ex.title, meta: `₹${Number(ex.amount).toLocaleString("en-IN")}`, href: "/accounts" })),
    ...recurringBills.map((rb) => ({ type: "Recurring Bill", code: rb.scheduleCode, title: rb.title, meta: `₹${Number(rb.expectedAmount).toLocaleString("en-IN")}`, href: "/recurring-expenses" })),
  ];

  return sendSuccess(res, { results });
}));

export default router;
