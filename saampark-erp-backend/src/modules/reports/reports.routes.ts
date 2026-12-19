import { Router } from "express";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { round2 } from "../../shared/finance";
import { requireAuth } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";

const router = Router();
router.use(requireAuth, requirePermission("REPORTS", "canView"));

function parseDateRange(req: import("express").Request) {
  const from = req.query.from ? new Date(String(req.query.from)) : null;
  const to = req.query.to ? new Date(String(req.query.to) + "T23:59:59.999Z") : null;
  const branchId = req.query.branchId ? String(req.query.branchId) : undefined;
  return {
    branchId,
    from: from && !isNaN(from.getTime()) ? from : undefined,
    to: to && !isNaN(to.getTime()) ? to : undefined,
  };
}

// 1. GSTR-1 / GST vs Non-GST Sales Tax Register
router.get("/gst-summary", asyncHandler(async (req, res) => {
  const { branchId, from, to } = parseDateRange(req);
  const invoices = await req.tenantDb.invoice.findMany({
    where: {
      deletedAt: null,
      status: { not: "CANCELLED" },
      ...(branchId ? { branchId } : {}),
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
  const { branchId } = parseDateRange(req);
  const dueInvoices = await req.tenantDb.invoice.findMany({
    where: {
      deletedAt: null,
      status: { notIn: ["CANCELLED", "PAID"] },
      balanceDue: { gt: 0 },
      ...(branchId ? { branchId } : {}),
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
  const { branchId, from, to } = parseDateRange(req);
  const dateFilter = from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {};

  const [leads, visits] = await Promise.all([
    req.tenantDb.lead.findMany({
      where: { deletedAt: null, ...(branchId ? { branchId } : {}), ...dateFilter },
      select: { status: true, source: true, estimatedBudget: true, convertedClientId: true, isLocked: true },
    }),
    req.tenantDb.clientVisit.findMany({
      where: { ...(branchId ? { branchId } : {}), ...dateFilter },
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
  const branchId = req.query.branchId ? String(req.query.branchId) : undefined;

  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));

  const [employees, attendance] = await Promise.all([
    req.tenantDb.employeeProfile.findMany({
      where: { employmentStatus: "ACTIVE", ...(branchId ? { branchId } : {}) },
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

export default router;
