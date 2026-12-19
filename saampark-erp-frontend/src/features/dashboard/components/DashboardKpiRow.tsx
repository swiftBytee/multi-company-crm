"use client";

import Link from "next/link";
import { ArrowUpRight, Clock, LayoutGrid, Receipt, Wallet } from "lucide-react";
import { KpiCard } from "@/common/components/KpiCard";
import type { DashboardSummaryData } from "../hooks/useDashboardSummary";

export function DashboardKpiRow({ data }: { data?: DashboardSummaryData }) {
  const shifts = data?.teamSummary?.activeShiftsToday ?? 0;
  const openTasks = data?.tasksBreakdown?.open ?? 0;
  const totalTasks = data?.tasksBreakdown?.total ?? 0;
  const totalInvoiced = data?.financials?.totalInvoiced ?? 0;
  const invoiceCount = data?.invoicesBreakdown?.totalCount ?? 0;
  const balanceDue = data?.financials?.totalReceivable ?? 0;
  const dueCount = data?.invoicesBreakdown?.dueCount ?? 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <KpiCard
        icon={Clock}
        colorClass="bg-gradient-to-br from-blue-500 to-blue-600"
        shadowClass="shadow-blue-500/35"
        value={`${shifts} Active`}
        label="Live Team Shifts"
        topChip={
          <Link
            href="/attendance"
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm bg-blue-50 text-blue-600 border border-blue-200 text-[10px] font-bold hover:bg-blue-100"
          >
            Hub <ArrowUpRight size={10} />
          </Link>
        }
        footerNode={
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
            <span>Staff Clocked In</span>
            <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live Monitoring
            </span>
          </span>
        }
      />

      <KpiCard
        icon={LayoutGrid}
        colorClass="bg-gradient-to-br from-sky-500 to-blue-600"
        shadowClass="shadow-sky-500/35"
        value={`${openTasks} Open`}
        label="Active Tasks"
        badgeText={`${totalTasks} Total Tasks`}
        badgeTone="blue"
      />

      <KpiCard
        icon={Wallet}
        colorClass="bg-gradient-to-br from-indigo-500 to-violet-600"
        shadowClass="shadow-indigo-500/35"
        value={`₹${totalInvoiced.toLocaleString("en-IN")}`}
        label="Total Invoiced"
        badgeText={`${invoiceCount} Invoices`}
        badgeTone="purple"
      />

      <KpiCard
        icon={Receipt}
        colorClass="bg-gradient-to-br from-rose-500 to-pink-600"
        shadowClass="shadow-rose-500/35"
        value={`₹${balanceDue.toLocaleString("en-IN")}`}
        label="Balance Due"
        footerNode={
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm badge-rose text-[11px] font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
            {dueCount} Invoices Due
          </span>
        }
      />
    </div>
  );
}
