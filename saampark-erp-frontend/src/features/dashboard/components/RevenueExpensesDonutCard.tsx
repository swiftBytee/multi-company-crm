"use client";

import Link from "next/link";
import { TrendingUp } from "lucide-react";
import type { DashboardSummaryData } from "../hooks/useDashboardSummary";

export function RevenueExpensesDonutCard({ data }: { data?: DashboardSummaryData }) {
  const collected = data?.financials?.totalCollected ?? 0;
  const expenses = data?.financials?.approvedExpenses ?? 0;
  const netMargin = data?.financials?.netOperatingMargin ?? 0;
  const total = collected + expenses;

  const r = 46;
  const circ = 2 * Math.PI * r;
  const revLen = total > 0 ? (collected / total) * circ : 0;
  const expLen = total > 0 ? (expenses / total) * circ : 0;

  return (
    <div className="card-3d p-5 flex flex-col justify-between gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-sm bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-500/25 flex items-center justify-center">
            <TrendingUp size={15} />
          </div>
          <h3 className="text-sm font-extrabold text-foreground tracking-tight">Revenue vs Expenses</h3>
        </div>
        <Link href="/accounts" className="text-[11px] font-bold text-blue-600 hover:underline">
          Ledger
        </Link>
      </div>

      <div className="flex items-center justify-around gap-4 py-1">
        {/* Crisp SVG Donut Chart */}
        <svg viewBox="0 0 120 120" className="w-32 h-32 shrink-0 -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeWidth="14" />
          {revLen > 0 && (
            <circle
              cx="60"
              cy="60"
              r={r}
              fill="none"
              stroke="#10b981"
              strokeWidth="14"
              strokeDasharray={`${revLen} ${circ}`}
              strokeDashoffset="0"
            />
          )}
          {expLen > 0 && (
            <circle
              cx="60"
              cy="60"
              r={r}
              fill="none"
              stroke="#ec4899"
              strokeWidth="14"
              strokeDasharray={`${expLen} ${circ}`}
              strokeDashoffset={-revLen}
            />
          )}
        </svg>

        <div className="space-y-3 min-w-0">
          <div>
            <p className="text-[11px] font-semibold text-muted-foreground">Total Revenue Collected</p>
            <p className="text-sm font-black text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5 mt-0.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              ₹{collected.toLocaleString("en-IN")}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-muted-foreground">Logged Expenses</p>
            <p className="text-sm font-black text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5 mt-0.5">
              <span className="w-2 h-2 rounded-full bg-pink-500" />
              ₹{expenses.toLocaleString("en-IN")}
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-border/70 text-xs">
        <span className="font-semibold text-muted-foreground">Net Operating Margin</span>
        <span className={`text-sm font-black ${netMargin >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600"}`}>
          ₹{netMargin.toLocaleString("en-IN")}
        </span>
      </div>
    </div>
  );
}
