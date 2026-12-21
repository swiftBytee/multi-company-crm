import type { InvoiceRecord } from "../schemas/invoice.schema";

export interface NormalizedScheduleRow {
  key: string;
  no: number;
  label: string;
  dueDate: string;
  amount: number;
  paidAmount: number;
  remaining: number;
  status: "PAID" | "PARTIAL" | "UNPAID" | "UPCOMING" | "DUE" | "OVERDUE" | string;
  notes?: string | null;
  source: "INVOICE_SPLIT" | "SUBSCRIPTION_INSTALLMENT";
  daysUntil: number | null;
  isOverdue: boolean;
  isDueToday: boolean;
  isDueSoon: boolean;
}

export interface InvoicePaymentPlanSummary {
  rows: NormalizedScheduleRow[];
  isEmiOrSplit: boolean;
  planKind: "EMI_SPLIT" | "SUBSCRIPTION_INSTALLMENT" | "ONE_TIME";
  planLabel: string;
  totalSplits: number;
  paidSplits: number;
  partialSplits: number;
  unpaidSplits: number;
  overdueSplits: number;
  overdueAmountNow: number;
  futureScheduledAmount: number;
  nextDueSplit: NormalizedScheduleRow | null;
  collectionPct: number;
  isInvoiceOverdue: boolean;
  invoiceDaysUntilDue: number | null;
}

export function getDaysUntilIso(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const clean = String(dateStr).slice(0, 10);
  const target = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export function analyzeInvoicePaymentPlan(inv: InvoiceRecord): InvoicePaymentPlanSummary {
  const isCancelled = inv.status === "CANCELLED";
  const grandTotal = Number(inv.grandTotal || 0);
  const amountPaid = Number(inv.amountPaid || 0);
  const balanceDue = Math.max(0, Number(inv.balanceDue || 0));
  const collectionPct = grandTotal > 0 ? Math.min(100, Math.round((amountPaid / grandTotal) * 100)) : 0;

  let rows: NormalizedScheduleRow[] = [];
  let planKind: "EMI_SPLIT" | "SUBSCRIPTION_INSTALLMENT" | "ONE_TIME" = "ONE_TIME";

  if (Array.isArray(inv.paymentScheduleJson) && inv.paymentScheduleJson.length > 0) {
    planKind = inv.paymentScheduleJson.length > 1 ? "EMI_SPLIT" : "ONE_TIME";
    rows = inv.paymentScheduleJson.map((s) => {
      const amt = Math.round(Number(s.amount || 0) * 100) / 100;
      const paid = Math.round(Number(s.paidAmount || 0) * 100) / 100;
      const rem = Math.max(0, Math.round((amt - paid) * 100) / 100);
      const daysUntil = getDaysUntilIso(s.dueDate);
      const isPaid = s.status === "PAID" || rem <= 0.01;
      const isOverdue = !isCancelled && !isPaid && daysUntil !== null && daysUntil < 0;
      const isDueToday = !isCancelled && !isPaid && daysUntil === 0;
      const isDueSoon = !isCancelled && !isPaid && daysUntil !== null && daysUntil > 0 && daysUntil <= 7;
      return {
        key: `split-${s.installmentNo}`,
        no: s.installmentNo,
        label: s.label,
        dueDate: String(s.dueDate || "").slice(0, 10),
        amount: amt,
        paidAmount: paid,
        remaining: rem,
        status: isPaid ? "PAID" : paid > 0 ? "PARTIAL" : isOverdue ? "OVERDUE" : "UNPAID",
        notes: s.notes ?? null,
        source: "INVOICE_SPLIT",
        daysUntil,
        isOverdue,
        isDueToday,
        isDueSoon,
      };
    });
  } else if (Array.isArray(inv.installments) && inv.installments.length > 0) {
    planKind = "SUBSCRIPTION_INSTALLMENT";
    rows = inv.installments.map((ins) => {
      const amt = Math.round(Number(ins.totalAmount || 0) * 100) / 100;
      const paid = Math.round(Number(ins.paidAmount || 0) * 100) / 100;
      const rem = Math.max(0, Math.round((amt - paid) * 100) / 100);
      const dueStr = String(ins.dueDate || "").slice(0, 10);
      const daysUntil = getDaysUntilIso(dueStr);
      const isPaid = ins.status === "PAID" || rem <= 0.01;
      const isOverdue = !isCancelled && !isPaid && daysUntil !== null && daysUntil < 0;
      const isDueToday = !isCancelled && !isPaid && daysUntil === 0;
      const isDueSoon = !isCancelled && !isPaid && daysUntil !== null && daysUntil > 0 && daysUntil <= 7;
      return {
        key: ins.id,
        no: ins.installmentNo,
        label: ins.label,
        dueDate: dueStr,
        amount: amt,
        paidAmount: paid,
        remaining: rem,
        status: isPaid ? "PAID" : paid > 0 ? "PARTIAL" : isOverdue ? "OVERDUE" : ins.status,
        notes: null,
        source: "SUBSCRIPTION_INSTALLMENT",
        daysUntil,
        isOverdue,
        isDueToday,
        isDueSoon,
      };
    });
  }

  const isEmiOrSplit = rows.length > 1 || planKind === "SUBSCRIPTION_INSTALLMENT";
  const paidSplits = rows.filter((r) => r.status === "PAID").length;
  const partialSplits = rows.filter((r) => r.status === "PARTIAL").length;
  const unpaidSplits = rows.filter((r) => r.status !== "PAID").length;
  const overdueSplits = rows.filter((r) => r.isOverdue).length;

  const nextDueSplit = rows.find((r) => r.status !== "PAID" && r.remaining > 0.01) ?? null;

  const invoiceDaysUntilDue = getDaysUntilIso(inv.dueDate);
  const isInvoiceOverdue =
    !isCancelled &&
    balanceDue > 0.01 &&
    (overdueSplits > 0 || (rows.length === 0 && invoiceDaysUntilDue !== null && invoiceDaysUntilDue < 0));

  let overdueAmountNow = 0;
  let futureScheduledAmount = 0;

  if (rows.length > 0 && !isCancelled) {
    for (const r of rows) {
      if (r.remaining <= 0.01) continue;
      if (r.daysUntil !== null && r.daysUntil <= 0) {
        overdueAmountNow = Math.round((overdueAmountNow + r.remaining) * 100) / 100;
      } else {
        futureScheduledAmount = Math.round((futureScheduledAmount + r.remaining) * 100) / 100;
      }
    }
  } else if (!isCancelled && balanceDue > 0.01) {
    if (invoiceDaysUntilDue !== null && invoiceDaysUntilDue <= 0) {
      overdueAmountNow = balanceDue;
    } else {
      futureScheduledAmount = balanceDue;
    }
  }

  const planLabel =
    planKind === "EMI_SPLIT"
      ? `EMI / Split (${rows.length})`
      : planKind === "SUBSCRIPTION_INSTALLMENT"
        ? `Sub EMI (${rows.length})`
        : "One-Time Full";

  return {
    rows,
    isEmiOrSplit,
    planKind,
    planLabel,
    totalSplits: rows.length,
    paidSplits,
    partialSplits,
    unpaidSplits,
    overdueSplits,
    overdueAmountNow,
    futureScheduledAmount,
    nextDueSplit,
    collectionPct,
    isInvoiceOverdue,
    invoiceDaysUntilDue,
  };
}
