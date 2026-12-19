"use client";

import Link from "next/link";
import { CheckSquare, DollarSign, Users } from "lucide-react";
import { StatusBadge } from "@/common/components/StatusBadge";
import type { DashboardSummaryData } from "../hooks/useDashboardSummary";

export function BottomWidgetsRow({ data }: { data?: DashboardSummaryData }) {
  const tb = data?.tasksBreakdown ?? { total: 0, open: 0, todo: 0, inProgress: 0, review: 0, done: 0 };
  const tm = data?.teamSummary ?? { totalEmployees: 0, activeShiftsToday: 0, fixedSalary: 0, commissionBased: 0, salesField: 0 };
  const recent = data?.invoicesBreakdown?.recent ?? [];
  const donePct = tb.total > 0 ? Math.round((tb.done / tb.total) * 100) : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* 1. All Tasks Overview */}
      <div className="card-3d p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-sm bg-sky-50 dark:bg-sky-500/15 text-sky-600 border border-sky-100 dark:border-sky-500/25 flex items-center justify-center">
              <CheckSquare size={15} />
            </div>
            <h3 className="text-sm font-extrabold text-foreground">All Tasks Overview</h3>
          </div>
          <Link href="/projects" className="text-[11px] font-bold text-blue-600 hover:underline">Tasks</Link>
        </div>

        <div className="grid grid-cols-4 gap-2 text-center">
          {[
            { label: "To Do", val: tb.todo, cls: "bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700" },
            { label: "Active", val: tb.inProgress, cls: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30" },
            { label: "Review", val: tb.review, cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30" },
            { label: "Done", val: tb.done, cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30" },
          ].map((b) => (
            <div key={b.label} className={`p-2.5 rounded-sm border ${b.cls}`}>
              <p className="text-lg font-black leading-none">{b.val}</p>
              <p className="text-[10px] font-bold mt-1">{b.label}</p>
            </div>
          ))}
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px] font-semibold">
            <span className="text-muted-foreground">Completion Rate</span>
            <span className="text-emerald-600 font-bold">{donePct}%</span>
          </div>
          <div className="h-2 rounded-sm bar-groove-3d overflow-hidden">
            <div style={{ width: `${donePct}%` }} className="h-full bg-gradient-to-r from-blue-500 to-emerald-500 bar-fill-3d" />
          </div>
        </div>
      </div>

      {/* 2. Team Members Overview */}
      <div className="card-3d p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-sm bg-violet-50 dark:bg-violet-500/15 text-violet-600 border border-violet-100 dark:border-violet-500/25 flex items-center justify-center">
              <Users size={15} />
            </div>
            <h3 className="text-sm font-extrabold text-foreground">Team Members Overview</h3>
          </div>
          <Link href="/rbac" className="text-[11px] font-bold text-blue-600 hover:underline">Directory</Link>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="p-2.5 rounded-sm bg-blue-50/70 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/25">
            <p className="text-xl font-black text-blue-600 dark:text-blue-400">{tm.fixedSalary}</p>
            <p className="text-[10px] font-bold text-muted-foreground mt-1">Fixed Salary</p>
          </div>
          <div className="p-2.5 rounded-sm bg-purple-50/70 dark:bg-purple-500/10 border border-purple-100 dark:border-purple-500/25">
            <p className="text-xl font-black text-purple-600 dark:text-purple-400">{tm.commissionBased}</p>
            <p className="text-[10px] font-bold text-muted-foreground mt-1">Commission</p>
          </div>
          <div className="p-2.5 rounded-sm bg-amber-50/70 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/25">
            <p className="text-xl font-black text-amber-600 dark:text-amber-400">{tm.salesField}</p>
            <p className="text-[10px] font-bold text-muted-foreground mt-1">Sales Field</p>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-border/70 text-xs">
          <span className="text-muted-foreground font-medium">Total Active Employees: <strong className="text-foreground">{tm.totalEmployees}</strong></span>
          <span className="text-emerald-600 font-bold">Legal Cases: {data?.upcomingLegal ?? 0}</span>
        </div>
      </div>

      {/* 3. Recent Orders & Billing */}
      <div className="card-3d p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-sm bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 border border-emerald-100 dark:border-emerald-500/25 flex items-center justify-center">
              <DollarSign size={15} />
            </div>
            <h3 className="text-sm font-extrabold text-foreground">Recent Invoices &amp; Billing</h3>
          </div>
          <Link href="/invoices" className="text-[11px] font-bold text-blue-600 hover:underline">All Invoices</Link>
        </div>

        <div className="divide-y divide-border/60">
          {recent.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">No invoices issued yet.</p>
          ) : (
            recent.map((inv) => (
              <div key={inv.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-foreground truncate">{inv.clientName}</p>
                  <p className="text-[10.5px] font-mono text-muted-foreground">{inv.invoiceNo} • {inv.billingType}</p>
                </div>
                <div className="text-right shrink-0 flex items-center gap-2">
                  <span className="font-extrabold">₹{inv.grandTotal.toLocaleString("en-IN")}</span>
                  <StatusBadge status={inv.status} />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
