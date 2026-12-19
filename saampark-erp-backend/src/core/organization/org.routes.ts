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
import { resolveIndianStateCode } from "../../shared/indianStates";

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
    const city = first.Block && first.Block !== "NA" ? first.Block : first.Division || first.District;
    const state = first.State;
    const stateCode = resolveIndianStateCode(state);
    return sendSuccess(res, {
      pincode,
      city,
      district: first.District,
      state,
      stateCode,
      country: first.Country || "India",
      postOffices: entry.PostOffice.map((po) => ({
        name: po.Name,
        branchType: po.BranchType,
        block: po.Block,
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
  const branchId = req.query.branchId ? String(req.query.branchId) : undefined;
  const isClient = Boolean(req.user!.linkedClientId);
  const clientFilter = isClient ? { clientId: req.user!.linkedClientId! } : {};
  const branchFilter = !isClient && branchId ? { branchId } : {};

  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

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
          where: { ...branchFilter },
          select: { status: true },
        }),
    req.tenantDb.invoice.findMany({
      where: { deletedAt: null, status: { not: "CANCELLED" }, ...clientFilter, ...branchFilter },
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
    req.tenantDb.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS", "WAITING_CLIENT"] }, ...clientFilter, ...branchFilter } }),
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
            ...(branchId ? { employee: { branchId } } : {}),
          },
        }),
  ]);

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
})), asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.companyGeneralSetting.findFirst();
  if (!existing) throw new AppError(404, "General settings not initialized");
  const updated = await req.tenantDb.companyGeneralSetting.update({ where: { id: existing.id }, data: req.body });
  return sendSuccess(res, updated, "Company settings updated");
}));

// --- Branches ---
router.get("/branches", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.branch.findMany({
    include: { subBranches: true, themePalette: true, billingProfiles: true },
    orderBy: [{ isHeadOffice: "desc" }, { name: "asc" }],
  }));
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
  return sendSuccess(res, await req.tenantDb.subBranch.findMany({
    where: req.query.branchId ? { branchId: String(req.query.branchId) } : {},
    include: { branch: { select: { id: true, name: true, branchCode: true } }, themePalette: true, billingProfiles: true },
  }));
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

// --- Billing Design Studio (Separate GST & Non-GST styles, bank, QR, signature, stamp) ---
router.get("/billing-profiles", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.billingDesignProfile.findMany({
    where: {
      ...(req.query.branchId ? { branchId: String(req.query.branchId) } : {}),
      ...(req.query.subBranchId ? { subBranchId: String(req.query.subBranchId) } : {}),
    },
    orderBy: { isDefault: "desc" },
  }));
}));

router.post("/billing-profiles", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.billingDesignProfile.create({ data: req.body }), "Billing design profile created", 201);
}));

router.patch("/billing-profiles/:id", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.billingDesignProfile.update({ where: { id: req.params.id }, data: req.body }), "Billing design profile updated");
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

export default router;
