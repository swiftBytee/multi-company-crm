import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { paginateArray, parsePagination, sendPaginated } from "../../shared/pagination";
import { encryptSecret } from "../../shared/crypto";
import { dispatchTenantEmail } from "../../shared/mailer";
import { toPublicUploadUrl } from "../../shared/middleware/upload";
import { AppError } from "../../shared/errors";
import { INDIAN_STATE_CODE_BY_NAME, resolveIndianStateCode } from "../../shared/indianStates";
import { env } from "../../config/env";
import { parseFinancialYearRange } from "../../shared/date";
import { buildBranchOnlyWhere, buildBranchScopeWhere, resolveUserBranchScope } from "../../shared/middleware/branchScope";
import { DEFAULT_UNITS, verifyGstinChecksum, PAN_ENTITY_MAP } from "./org.service";

// Resolve effective UI theme palette (Sub-Branch -> Branch -> Company)
export const listThemeEffective = asyncHandler(async (req, res) => {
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
});

// --- India Post Pincode Auto-Lookup Proxy (Zero Browser CORS Issues) ---
export const getPincodeById = asyncHandler(async (req, res) => {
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
});

// --- Live Tenant Dashboard KPI Summary (Powers Full Colorful Visual Widgets) ---
export const listDashboardSummary = asyncHandler(async (req, res) => {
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
});

// --- General Settings ---
export const listSettings = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.companyGeneralSetting.findFirst());
});

export const upsertSettings = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.companyGeneralSetting.findFirst();
  if (!existing) throw new AppError(404, "General settings not initialized");
  const updated = await req.tenantDb.companyGeneralSetting.update({ where: { id: existing.id }, data: req.body });
  return sendSuccess(res, updated, "Company settings updated");
});

// --- Branches ---
export const listBranches = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const scope = await resolveUserBranchScope(req);
  const where = {
    ...(scope.unrestricted ? {} : { id: { in: scope.allowedBranchIds } }),
    ...(p.search ? { OR: [{ name: { contains: p.search } }, { branchCode: { contains: p.search } }, { city: { contains: p.search } }, { state: { contains: p.search } }] } : {}),
  };
  const [branches, total] = await Promise.all([
    req.tenantDb.branch.findMany({ where, include: { subBranches: { orderBy: { name: "asc" } }, themePalette: true, billingProfiles: true }, orderBy: [{ isHeadOffice: "desc" }, { name: "asc" }], skip: p.skip, take: p.take }),
    req.tenantDb.branch.count({ where }),
  ]);
  const result = scope.unrestricted
    ? branches
    : branches.map((b) => ({
        ...b,
        subBranches: scope.fullBranchIds.includes(b.id) ? b.subBranches : b.subBranches.filter((sb) => (scope.allowedSubBranchIdsByBranch[b.id] ?? []).includes(sb.id)),
      }));
  return sendPaginated(res, result, total, p);
});

export const createBranches = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.branch.create({ data: req.body }), "Branch created", 201);
});

export const updateBranches = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.branch.update({ where: { id: req.params.id }, data: req.body }), "Branch updated");
});

// --- Sub-Branches ---
export const listSubBranches = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const scope = await resolveUserBranchScope(req);
  const reqBranchId = req.query.branchId ? String(req.query.branchId) : undefined;
  const where = {
    ...(reqBranchId ? { branchId: reqBranchId } : {}),
    ...(!scope.unrestricted ? { branchId: { in: scope.allowedBranchIds } } : {}),
    ...(p.search ? { OR: [{ name: { contains: p.search } }, { subBranchCode: { contains: p.search } }, { city: { contains: p.search } }, { state: { contains: p.search } }] } : {}),
  };
  const rows = await req.tenantDb.subBranch.findMany({
    where,
    include: { branch: { select: { id: true, name: true, branchCode: true } }, themePalette: true, billingProfiles: true },
    orderBy: [{ branch: { name: "asc" } }, { name: "asc" }],
  });
  const filtered = scope.unrestricted ? rows : rows.filter((sb) => scope.fullBranchIds.includes(sb.branchId) || (scope.allowedSubBranchIdsByBranch[sb.branchId] ?? []).includes(sb.id));
  const { items, total } = paginateArray(filtered, p);
  return sendPaginated(res, items, total, p);
});

export const createSubBranches = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.subBranch.create({ data: req.body }), "Sub-branch created", 201);
});

export const updateSubBranches = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.subBranch.update({ where: { id: req.params.id }, data: req.body }), "Sub-branch updated");
});

// --- Theme Palette Studio (Company / Branch / Sub-Branch) ---
export const upsertTheme = asyncHandler(async (req, res) => {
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
});

// --- Multi-Level SMTP Config (Company / Branch / Sub-Branch × EmailPurpose) ---
export const listSmtp = asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.smtpConfig.findMany({ orderBy: [{ scopeLevel: "asc" }, { purpose: "asc" }] });
  return sendSuccess(res, rows.map(({ passwordEncrypted: _p, ...safe }) => safe));
});

export const upsertSmtp = asyncHandler(async (req, res) => {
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
});

export const createSmtpTest = asyncHandler(async (req, res) => {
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
});

export const listBillingProfiles = asyncHandler(async (req, res) => {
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
});

export const createBillingProfiles = asyncHandler(async (req, res) => {
  const created = await req.tenantDb.billingDesignProfile.create({
    data: req.body,
    include: {
      branch: { select: { id: true, branchCode: true, name: true } },
      subBranch: { select: { id: true, subBranchCode: true, name: true } },
    },
  });
  return sendSuccess(res, created, "Billing design profile created", 201);
});

export const updateBillingProfiles = asyncHandler(async (req, res) => {
  const updated = await req.tenantDb.billingDesignProfile.update({
    where: { id: req.params.id },
    data: req.body,
    include: {
      branch: { select: { id: true, branchCode: true, name: true } },
      subBranch: { select: { id: true, subBranchCode: true, name: true } },
    },
  });
  return sendSuccess(res, updated, "Billing design profile updated");
});

export const uploadBillingProfiles = asyncHandler(async (req, res) => {
  const allowed = new Set(["invoiceLogoUrl", "signatureImageUrl", "companyStampUrl", "gstPaymentQrUrl", "nonGstPaymentQrUrl"]);
  if (!allowed.has(req.params.assetField)) throw new AppError(400, "Invalid asset field");
  if (!req.file) throw new AppError(400, "File required");
  const url = toPublicUploadUrl("branding", req.file.filename);
  const updated = await req.tenantDb.billingDesignProfile.update({
    where: { id: req.params.id },
    data: { [req.params.assetField]: url },
  });
  return sendSuccess(res, updated, `${req.params.assetField} uploaded`);
});

// --- Email Trigger Rules & Dispatch Logs ---
export const listEmailTriggers = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.emailTriggerRule.findMany({ orderBy: { eventCode: "asc" } }));
});

export const updateEmailTriggers = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.emailTriggerRule.update({ where: { id: req.params.id }, data: req.body }), "Email trigger updated");
});

export const listEmailLogs = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 20 });
  const [rows, total] = await Promise.all([
    req.tenantDb.emailDispatchLog.findMany({ orderBy: { sentAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.emailDispatchLog.count(),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const listUnits = asyncHandler(async (req, res) => {
  let rows = await req.tenantDb.unitMaster.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  if (rows.length === 0) {
    for (const u of DEFAULT_UNITS) {
      await req.tenantDb.unitMaster.upsert({ where: { code: u.code }, update: {}, create: u });
    }
    rows = await req.tenantDb.unitMaster.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  }
  return sendSuccess(res, rows);
});

export const createUnits = asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.unitMaster.create({ data: req.body }), "Unit created", 201);
});

export const deleteUnits = asyncHandler(async (req, res) => {
  await req.tenantDb.unitMaster.update({ where: { id: req.params.id }, data: { isActive: false } });
  return sendSuccess(res, { deleted: true }, "Unit archived");
});

export const getGstinById = asyncHandler(async (req, res) => {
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
});

// Global Search by Number, Code, Phone or Title Across ALL Modules
export const listGlobalSearch = asyncHandler(async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 1) return sendSuccess(res, { results: [] });

  const isClient = Boolean(req.user!.linkedClientId);
  const clientFilter = isClient ? { clientId: req.user!.linkedClientId! } : {};
  const isSuper = Boolean(req.user!.isSuperAdmin);

  const [invoices, quotations, receipts, clients, leads, projects, engagements, legal, tickets, employees, tasks, vault, expenses, recurringBills, publicOrders] = await Promise.all([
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
    isClient ? [] : req.tenantDb.publicPurchaseOrder.findMany({
      where: { OR: [{ orderNo: { contains: q } }, { customerName: { contains: q } }, { companyName: { contains: q } }, { phone: { contains: q } }, { paymentReference: { contains: q } }] },
      select: { id: true, orderNo: true, customerName: true, companyName: true, grandTotal: true, status: true },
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
    ...publicOrders.map((po) => ({ type: "E-Commerce Order", code: po.orderNo, title: po.companyName || po.customerName, meta: `₹${Number(po.grandTotal).toLocaleString("en-IN")} • ${po.status}`, href: "/ecommerce" })),
  ];

  return sendSuccess(res, { results });
});
