"use client";

import Link from "next/link";
import { FileText } from "lucide-react";
import type { DashboardSummaryData } from "../hooks/useDashboardSummary";

export function InvoiceBillingCard({ data }: { data?: DashboardSummaryData }) {
  const ib = data?.invoicesBreakdown;
  const totalInvoiced = data?.financials?.totalInvoiced ?? 0;
  const denom = Math.max(totalInvoiced, 1);

  const rows = [
    {
      label: "Fully Paid",
      count: ib?.fullyPaid.count ?? 0,
      amount: ib?.fullyPaid.amount ?? 0,
      chipClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
      barClass: "bg-gradient-to-r from-emerald-500 to-teal-500",
    },
    {
      label: "Partially Paid",
      count: ib?.partiallyPaid.count ?? 0,
      amount: ib?.partiallyPaid.amount ?? 0,
      chipClass: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
      barClass: "bg-gradient-to-r from-amber-400 to-orange-500",
    },
    {
      label: "Outstanding Due",
      count: ib?.outstandingDue.count ?? 0,
      amount: ib?.outstandingDue.amount ?? 0,
      chipClass: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
      barClass: "bg-gradient-to-r from-rose-500 to-pink-600",
    },
  ];

  return (
    <div className="card-3d p-5 flex flex-col justify-between gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-sm bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-500/25 flex items-center justify-center">
            <FileText size={15} />
          </div>
          <h3 className="text-sm font-extrabold text-foreground tracking-tight">Invoice &amp; Billing Overview</h3>
        </div>
        <Link href="/invoices" className="text-[11px] font-bold text-blue-600 hover:underline">
          Open Billing
        </Link>
      </div>

      <div className="space-y-3.5 py-1">
        {rows.map((r) => {
          const widthPct = totalInvoiced > 0 ? Math.min(100, Math.max(r.amount > 0 ? 8 : 0, Math.round((r.amount / denom) * 100))) : 0;
          return (
            <div key={r.label} className="grid grid-cols-[auto_98px_1fr_auto] items-center gap-2.5">
              <span className={`min-w-[28px] h-6 px-1.5 rounded-sm border text-[11px] font-extrabold inline-flex items-center justify-center ${r.chipClass}`}>
                {r.count}
              </span>
              <span className="text-xs font-semibold text-foreground truncate">{r.label}</span>
              <div className="h-2.5 rounded-sm bar-groove-3d overflow-hidden">
                <div style={{ width: `${widthPct}%` }} className={`h-full rounded-sm bar-fill-3d transition-all duration-500 ${r.barClass}`} />
              </div>
              <span className="text-xs font-extrabold font-mono text-foreground text-right min-w-[78px]">
                ₹{r.amount.toLocaleString("en-IN")}
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex items-end justify-between gap-2 pt-3 border-t border-border/70">
        <div>
          <p className="text-[11px] text-muted-foreground font-medium">Total Invoiced</p>
          <p className="text-base font-black text-foreground">₹{totalInvoiced.toLocaleString("en-IN")}</p>
          <p className="text-[10px] text-muted-foreground">{ib?.totalCount ?? 0} Invoices Issued</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-muted-foreground font-medium">Outstanding Due</p>
          <p className="text-base font-black text-rose-600 dark:text-rose-400">
            ₹{(data?.financials?.totalReceivable ?? 0).toLocaleString("en-IN")}
          </p>
          <p className="text-[10px] text-rose-600 font-semibold">{ib?.dueCount ?? 0} Invoices with Due</p>
        </div>
      </div>
    </div>
  );
}
