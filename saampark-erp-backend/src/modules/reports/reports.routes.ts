import { Router } from "express";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { round2 } from "../../shared/finance";
import { parseFinancialYearRange } from "../../shared/date";
import { requireAuth } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { buildBranchScopeWhere } from "../../shared/middleware/branchScope";

const router = Router();
router.use(requireAuth, requirePermission("REPORTS", "canView"));

function parseDateRange(req: import("express").Request) {
  const fy = parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null);
  const rawFrom = req.query.from ? new Date(String(req.query.from)) : fy?.gte ?? null;
  const rawTo = req.query.to ? new Date(String(req.query.to) + "T23:59:59.999Z") : fy?.lte ?? null;
  const branchId = req.query.branchId ? String(req.query.branchId) : undefined;
  return {
    branchId,
    from: rawFrom && !isNaN(rawFrom.getTime()) ? rawFrom : undefined,
    to: rawTo && !isNaN(rawTo.getTime()) ? rawTo : undefined,
  };
}

// 1. GSTR-1 / GST vs Non-GST Sales Tax Register
router.get("/gst-summary", asyncHandler(async (req, res) => {
  const { from, to } = parseDateRange(req);
  const branchWhere = await buildBranchScopeWhere(req);
  const invoices = await req.tenantDb.invoice.findMany({
    where: {
      deletedAt: null,
      status: { not: "CANCELLED" },
      ...branchWhere,
      ...(from || to ? { invoiceDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    },
    include: {
      client: { select: { companyName: true, gstin: true, state: true, stateCode: true } },
      branch: { select: { name: true, branchCode: true } },
    },
    orderBy: { invoiceDate: "desc" },
  });

  const gstRows = invoices.filter((i) => i.billingType === "GST");
  const nonGstRows = invoices.filter((i) => i.billingType === "NON_GST");

  const totals = {
    invoiceCount: invoices.length,
    gstCount: gstRows.length,
    nonGstCount: nonGstRows.length,
    taxableSubtotal: round2(invoices.reduce((s, i) => s + Number(i.subtotal), 0)),
    totalDiscount: round2(invoices.reduce((s, i) => s + Number(i.discountAmount), 0)),
    cgstTotal: round2(gstRows.reduce((s, i) => s + Number(i.cgstAmount), 0)),
    sgstTotal: round2(gstRows.reduce((s, i) => s + Number(i.sgstAmount), 0)),
    igstTotal: round2(gstRows.reduce((s, i) => s + Number(i.igstAmount), 0)),
    totalTax: round2(gstRows.reduce((s, i) => s + Number(i.cgstAmount) + Number(i.sgstAmount) + Number(i.igstAmount), 0)),
    gstGrandTotal: round2(gstRows.reduce((s, i) => s + Number(i.grandTotal), 0)),
    nonGstGrandTotal: round2(nonGstRows.reduce((s, i) => s + Number(i.grandTotal), 0)),
    grandTotal: round2(invoices.reduce((s, i) => s + Number(i.grandTotal), 0)),
  };

  return sendSuccess(res, {
    totals,
    register: invoices.map((i) => ({
      id: i.id,
      invoiceNo: i.invoiceNo,
      invoiceDate: i.invoiceDate,
      billingType: i.billingType,
      sourceType: i.sourceType,
      branch: i.branch.name,
      clientName: i.client.companyName,
      clientGstin: i.client.gstin || "URD / Non-GST",
      placeOfSupply: i.placeOfSupplyStateCode || i.client.stateCode || "—",
      subtotal: Number(i.subtotal),
      discount: Number(i.discountAmount),
      cgst: Number(i.cgstAmount),
      sgst: Number(i.sgstAmount),
      igst: Number(i.igstAmount),
      grandTotal: Number(i.grandTotal),
      amountPaid: Number(i.amountPaid),
      balanceDue: Number(i.balanceDue),
      status: i.status,
    })),
  });
}));

// 2. Receivables Aging Report (Current, 1-30, 31-60, 61-90, 90+ Days)
router.get("/receivables-aging", asyncHandler(async (req, res) => {
  const branchWhere = await buildBranchScopeWhere(req);
  const dueInvoices = await req.tenantDb.invoice.findMany({
    where: {
      deletedAt: null,
      status: { notIn: ["CANCELLED", "PAID"] },
      balanceDue: { gt: 0 },
      ...branchWhere,
    },
    include: {
      client: { select: { id: true, clientCode: true, companyName: true, phone: true } },
    },
    orderBy: { dueDate: "asc" },
  });

  const nowMs = Date.now();
  const buckets = { current: 0, days1To30: 0, days31To60: 0, days61To90: 0, days90Plus: 0, totalDue: 0 };

  const rows = dueInvoices.map((inv) => {
    const dueAmt = Number(inv.balanceDue);
    const daysOverdue = Math.floor((nowMs - new Date(inv.dueDate).getTime()) / 86400000);
    let bucket: string;
    if (daysOverdue <= 0) { buckets.current = round2(buckets.current + dueAmt); bucket = "CURRENT"; }
    else if (daysOverdue <= 30) { buckets.days1To30 = round2(buckets.days1To30 + dueAmt); bucket = "1_30_DAYS"; }
    else if (daysOverdue <= 60) { buckets.days31To60 = round2(buckets.days31To60 + dueAmt); bucket = "31_60_DAYS"; }
    else if (daysOverdue <= 90) { buckets.days61To90 = round2(buckets.days61To90 + dueAmt); bucket = "61_90_DAYS"; }
    else { buckets.days90Plus = round2(buckets.days90Plus + dueAmt); bucket = "90_PLUS_DAYS"; }
    buckets.totalDue = round2(buckets.totalDue + dueAmt);

    return {
      id: inv.id,
      invoiceNo: inv.invoiceNo,
      billingType: inv.billingType,
      clientId: inv.client.id,
      clientCode: inv.client.clientCode,
      clientName: inv.client.companyName,
      phone: inv.client.phone,
      dueDate: inv.dueDate,
      daysOverdue: Math.max(0, daysOverdue),
      bucket,
      grandTotal: Number(inv.grandTotal),
      amountPaid: Number(inv.amountPaid),
      balanceDue: dueAmt,
    };
  });

  return sendSuccess(res, { buckets, rows });
}));

// 3. CRM Sales Funnel & Field Visit Conversion Report
router.get("/sales-funnel", asyncHandler(async (req, res) => {
  const { from, to } = parseDateRange(req);
  const branchWhere = await buildBranchScopeWhere(req);
  const dateFilter = from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {};

  const [leads, visits] = await Promise.all([
    req.tenantDb.lead.findMany({
      where: { deletedAt: null, ...branchWhere, ...dateFilter },
      select: { status: true, source: true, estimatedBudget: true, convertedClientId: true, isLocked: true },
    }),
    req.tenantDb.clientVisit.findMany({
      where: { ...branchWhere, ...dateFilter },
      select: { status: true, outcome: true },
    }),
  ]);

  const byStageMap = new Map<string, { status: string; count: number; estimatedValue: number }>();
  const bySourceMap = new Map<string, { source: string; count: number; wonCount: number }>();

  let wonCount = 0;
  let lostCount = 0;
  let convertedCount = 0;
  let lockedCount = 0;

  for (const l of leads) {
    const budget = Number(l.estimatedBudget || 0);
    const st = byStageMap.get(l.status) ?? { status: l.status, count: 0, estimatedValue: 0 };
    st.count += 1;
    st.estimatedValue = round2(st.estimatedValue + budget);
    byStageMap.set(l.status, st);

    const srcKey = l.source || "Direct / Unspecified";
    const sr = bySourceMap.get(srcKey) ?? { source: srcKey, count: 0, wonCount: 0 };
    sr.count += 1;
    if (l.status === "WON") { sr.wonCount += 1; wonCount += 1; }
    if (l.status === "LOST") lostCount += 1;
    if (l.convertedClientId) convertedCount += 1;
    if (l.isLocked) lockedCount += 1;
    bySourceMap.set(srcKey, sr);
  }

  const closedTotal = wonCount + lostCount;
  const winRatePercent = closedTotal > 0 ? round2((wonCount / closedTotal) * 100) : 0;

  return sendSuccess(res, {
    summary: {
      totalLeads: leads.length,
      wonCount,
      lostCount,
      convertedCount,
      lockedCount,
      winRatePercent,
      totalFieldVisits: visits.length,
      positiveVisits: visits.filter((v) => v.outcome === "POSITIVE" || v.outcome === "QUOTATION_REQUESTED" || v.outcome === "CLOSED_WON").length,
    },
    byStage: Array.from(byStageMap.values()),
    bySource: Array.from(bySourceMap.values()).sort((a, b) => b.count - a.count),
  });
}));

// 4. Commissions & Referral Payouts Report (Project + Recurring DM + Referral)
router.get("/commissions-payout", asyncHandler(async (req, res) => {
  const { from, to } = parseDateRange(req);
  const earnings = await req.tenantDb.userEarningLedger.findMany({
    where: from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {},
    include: {
      user: { select: { id: true, fullName: true, email: true } },
      project: { select: { projectCode: true, title: true } },
      invoice: { select: { invoiceNo: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const summary = {
    pendingCompletion: 0,
    awaitingPayment: 0,
    eligible: 0,
    approved: 0,
    paid: 0,
    forfeitedOrCancelled: 0,
  };

  const byUserMap = new Map<string, { userId: string; fullName: string; email: string; eligible: number; paid: number; awaiting: number; totalCount: number }>();

  for (const e of earnings) {
    const amt = Number(e.earnedAmount);
    if (e.status === "PENDING_COMPLETION") summary.pendingCompletion = round2(summary.pendingCompletion + amt);
    else if (e.status === "AWAITING_CLIENT_PAYMENT" || e.status === "PENDING_ADMIN_VERIFICATION") summary.awaitingPayment = round2(summary.awaitingPayment + amt);
    else if (e.status === "ELIGIBLE") summary.eligible = round2(summary.eligible + amt);
    else if (e.status === "APPROVED") summary.approved = round2(summary.approved + amt);
    else if (e.status === "PAID") summary.paid = round2(summary.paid + amt);
    else summary.forfeitedOrCancelled = round2(summary.forfeitedOrCancelled + amt);

    const u = byUserMap.get(e.userId) ?? { userId: e.userId, fullName: e.user.fullName, email: e.user.email, eligible: 0, paid: 0, awaiting: 0, totalCount: 0 };
    u.totalCount += 1;
    if (e.status === "ELIGIBLE" || e.status === "APPROVED") u.eligible = round2(u.eligible + amt);
    else if (e.status === "PAID") u.paid = round2(u.paid + amt);
    else if (e.status === "PENDING_COMPLETION" || e.status === "AWAITING_CLIENT_PAYMENT") u.awaiting = round2(u.awaiting + amt);
    byUserMap.set(e.userId, u);
  }

  return sendSuccess(res, {
    summary,
    byUser: Array.from(byUserMap.values()).sort((a, b) => b.eligible + b.paid - (a.eligible + a.paid)),
    entries: earnings.slice(0, 150).map((e) => ({
      id: e.id,
      userName: e.user.fullName,
      sourceType: e.sourceType,
      roleLabel: e.roleLabel,
      ref: e.project?.projectCode || e.invoice?.invoiceNo || "—",
      basisAmount: Number(e.grandTotalBasisAmount),
      rateApplied: Number(e.rateApplied),
      earnedAmount: Number(e.earnedAmount),
      status: e.status,
      createdAt: e.createdAt,
    })),
  });
}));

// 5. Monthly Attendance Summary Report
router.get("/attendance-monthly", asyncHandler(async (req, res) => {
  const now = new Date();
  const month = Math.min(12, Math.max(1, Number(req.query.month || now.getUTCMonth() + 1)));
  const year = Math.max(2024, Number(req.query.year || now.getUTCFullYear()));
  const branchWhere = await buildBranchScopeWhere(req);

  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));

  const [employees, attendance] = await Promise.all([
    req.tenantDb.employeeProfile.findMany({
      where: { employmentStatus: "ACTIVE", ...branchWhere },
      include: { user: { select: { fullName: true, email: true } }, branch: { select: { name: true } } },
      orderBy: { employeeCode: "asc" },
    }),
    req.tenantDb.dailyAttendance.findMany({
      where: { attendanceDate: { gte: start, lt: end } },
      select: { employeeId: true, status: true },
    }),
  ]);

  const byEmp = new Map<string, { present: number; wfh: number; late: number; halfDay: number; leave: number; absent: number }>();
  for (const a of attendance) {
    const rec = byEmp.get(a.employeeId) ?? { present: 0, wfh: 0, late: 0, halfDay: 0, leave: 0, absent: 0 };
    if (a.status === "PRESENT") rec.present += 1;
    else if (a.status === "WORK_FROM_HOME") rec.wfh += 1;
    else if (a.status === "LATE") rec.late += 1;
    else if (a.status === "HALF_DAY") rec.halfDay += 1;
    else if (a.status === "ON_LEAVE") rec.leave += 1;
    else if (a.status === "ABSENT") rec.absent += 1;
    byEmp.set(a.employeeId, rec);
  }

  const rows = employees.map((emp) => {
    const c = byEmp.get(emp.id) ?? { present: 0, wfh: 0, late: 0, halfDay: 0, leave: 0, absent: 0 };
    return {
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.user.fullName,
      branch: emp.branch.name,
      category: emp.employeeCategory,
      workMode: emp.workMode,
      ...c,
      totalLoggedDays: c.present + c.wfh + c.late + c.halfDay + c.leave,
    };
  });

  return sendSuccess(res, { month, year, employeeCount: employees.length, rows });
}));


router.get("/branch-performance", asyncHandler(async (req, res) => {
  const { from, to } = parseDateRange(req);
  const branchWhere = await buildBranchScopeWhere(req);
  const branchFilterId = req.query.branchId ? String(req.query.branchId) : undefined;
  const subBranchFilterId = req.query.subBranchId ? String(req.query.subBranchId) : undefined;

  const [branches, invoices, expenses, leadsCount, clientsCount] = await Promise.all([
    req.tenantDb.branch.findMany({
      where: { isActive: true, ...(branchFilterId ? { id: branchFilterId } : {}) },
      include: { subBranches: { where: { isActive: true }, select: { id: true, subBranchCode: true, name: true } } },
      orderBy: [{ isHeadOffice: "desc" }, { name: "asc" }],
    }),
    req.tenantDb.invoice.findMany({
      where: {
        deletedAt: null, status: { not: "CANCELLED" }, ...branchWhere,
        ...(branchFilterId ? { branchId: branchFilterId } : {}),
        ...(subBranchFilterId ? { subBranchId: subBranchFilterId } : {}),
        ...(from || to ? { invoiceDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      },
      include: { branch: { select: { id: true, branchCode: true, name: true } }, subBranch: { select: { id: true, subBranchCode: true, name: true } }, primaryCategory: { select: { name: true } }, client: { select: { id: true, clientCode: true, companyName: true } } },
    }),
    req.tenantDb.expense.findMany({
      where: {
        deletedAt: null, approvalStatus: "APPROVED", ...branchWhere,
        ...(branchFilterId ? { branchId: branchFilterId } : {}),
        ...(subBranchFilterId ? { subBranchId: subBranchFilterId } : {}),
        ...(from || to ? { expenseDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      },
      include: { branch: { select: { id: true, branchCode: true, name: true } }, subBranch: { select: { id: true, subBranchCode: true, name: true } }, category: { select: { name: true } } },
    }),
    req.tenantDb.lead.count({
      where: {
        deletedAt: null, ...branchWhere,
        ...(branchFilterId ? { branchId: branchFilterId } : {}),
        ...(subBranchFilterId ? { subBranchId: subBranchFilterId } : {}),
        ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      },
    }),
    req.tenantDb.client.count({
      where: { deletedAt: null, ...branchWhere, ...(branchFilterId ? { branchId: branchFilterId } : {}), ...(subBranchFilterId ? { subBranchId: subBranchFilterId } : {}) },
    }),
  ]);

  const bySource: Record<string, number> = {};
  const byCategory: Record<string, number> = {};
  const expenseByCategory: Record<string, number> = {};

  type UnitRow = {
    key: string; branchId: string; branchName: string; branchCode: string;
    subBranchId: string | null; subBranchName: string | null; invoiceCount: number;
    gstRevenue: number; nonGstRevenue: number; totalInvoiced: number; totalCollected: number;
    totalDue: number; totalExpenses: number; netProfit: number; marginPct: number;
  };
  const unitMap = new Map<string, UnitRow>();
  const ensureUnit = (bId: string, bName: string, bCode: string, sbId: string | null, sbName: string | null) => {
    const key = sbId ? `${bId}:${sbId}` : `${bId}:MAIN`;
    let row = unitMap.get(key);
    if (!row) {
      row = { key, branchId: bId, branchName: bName, branchCode: bCode, subBranchId: sbId, subBranchName: sbName, invoiceCount: 0, gstRevenue: 0, nonGstRevenue: 0, totalInvoiced: 0, totalCollected: 0, totalDue: 0, totalExpenses: 0, netProfit: 0, marginPct: 0 };
      unitMap.set(key, row);
    }
    return row;
  };

  for (const b of branches) {
    ensureUnit(b.id, b.name, b.branchCode, null, null);
    for (const sb of b.subBranches) ensureUnit(b.id, b.name, b.branchCode, sb.id, sb.name);
  }
  for (const inv of invoices) {
    const u = ensureUnit(inv.branch.id, inv.branch.name, inv.branch.branchCode, inv.subBranch?.id ?? null, inv.subBranch?.name ?? null);
    const gt = Number(inv.grandTotal), paid = Number(inv.amountPaid), due = Number(inv.balanceDue);
    u.invoiceCount += 1; u.totalInvoiced = round2(u.totalInvoiced + gt); u.totalCollected = round2(u.totalCollected + paid); u.totalDue = round2(u.totalDue + due);
    if (inv.billingType === "GST") u.gstRevenue = round2(u.gstRevenue + gt); else u.nonGstRevenue = round2(u.nonGstRevenue + gt);
    const src = inv.sourceType || "DIRECT"; bySource[src] = round2((bySource[src] || 0) + gt);
    const cat = inv.primaryCategory?.name || src.replaceAll("_", " "); byCategory[cat] = round2((byCategory[cat] || 0) + gt);
  }
  for (const exp of expenses) {
    const u = ensureUnit(exp.branch.id, exp.branch.name, exp.branch.branchCode, exp.subBranch?.id ?? null, exp.subBranch?.name ?? null);
    const amt = Number(exp.amount); u.totalExpenses = round2(u.totalExpenses + amt);
    const cat = exp.category?.name || "Operational"; expenseByCategory[cat] = round2((expenseByCategory[cat] || 0) + amt);
  }

  const rows = Array.from(unitMap.values()).map((u) => {
    const netProfit = round2(u.totalCollected - u.totalExpenses);
    const marginPct = u.totalCollected > 0 ? Math.round((netProfit / u.totalCollected) * 100) : 0;
    return { ...u, netProfit, marginPct };
  });

  const totals = {
    totalInvoiced: round2(rows.reduce((s, r) => s + r.totalInvoiced, 0)),
    totalCollected: round2(rows.reduce((s, r) => s + r.totalCollected, 0)),
    totalDue: round2(rows.reduce((s, r) => s + r.totalDue, 0)),
    gstRevenue: round2(rows.reduce((s, r) => s + r.gstRevenue, 0)),
    nonGstRevenue: round2(rows.reduce((s, r) => s + r.nonGstRevenue, 0)),
    totalExpenses: round2(rows.reduce((s, r) => s + r.totalExpenses, 0)),
    netProfit: round2(rows.reduce((s, r) => s + r.totalCollected - r.totalExpenses, 0)),
    leadsCount, clientsCount,
  };

  // 6-Month Revenue vs Expense Trend & Top Clients Leaderboard
  const mMap = new Map<string, { month: string; invoiced: number; collected: number; expenses: number }>();
  const nowRef = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(nowRef.getUTCFullYear(), nowRef.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    mMap.set(key, { month: d.toLocaleString("en-IN", { month: "short", year: "2-digit" }), invoiced: 0, collected: 0, expenses: 0 });
  }
  const clientAgg = new Map<string, { id: string; clientCode: string; companyName: string; invoiced: number; collected: number; due: number; invoiceCount: number }>();
  for (const inv of invoices) {
    const d = new Date(inv.invoiceDate);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const slot = mMap.get(key);
    if (slot) {
      slot.invoiced = round2(slot.invoiced + Number(inv.grandTotal));
      slot.collected = round2(slot.collected + Number(inv.amountPaid));
    }
    if (inv.client) {
      const c = clientAgg.get(inv.client.id) ?? { id: inv.client.id, clientCode: inv.client.clientCode, companyName: inv.client.companyName, invoiced: 0, collected: 0, due: 0, invoiceCount: 0 };
      c.invoiced = round2(c.invoiced + Number(inv.grandTotal));
      c.collected = round2(c.collected + Number(inv.amountPaid));
      c.due = round2(c.due + Number(inv.balanceDue));
      c.invoiceCount += 1;
      clientAgg.set(inv.client.id, c);
    }
  }
  for (const exp of expenses) {
    const d = new Date(exp.expenseDate);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const slot = mMap.get(key);
    if (slot) slot.expenses = round2(slot.expenses + Number(exp.amount));
  }
  const topClients = Array.from(clientAgg.values()).sort((a, b) => b.invoiced - a.invoiced).slice(0, 10);

  return sendSuccess(res, {
    totals,
    rows,
    monthlyTrend: Array.from(mMap.values()),
    topClients,
    incomeBySource: Object.entries(bySource).map(([source, amount]) => ({ source, amount })).sort((a, b) => b.amount - a.amount),
    incomeByCategory: Object.entries(byCategory).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
    expensesByCategory: Object.entries(expenseByCategory).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
  });
}));

export default router;
