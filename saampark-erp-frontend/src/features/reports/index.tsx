"use client";

import * as React from "react";
import { BarChart3, Printer } from "lucide-react";
import { Tabs } from "@/common/components/Tabs";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { useTenantStore } from "@/store/useTenantStore";
import {
  useAgingReport,
  useAttendanceMonthlyReport,
  useCommissionsReport,
  useGstReport,
  useSalesFunnelReport,
} from "./hooks/useReports";
import { GstReportTab } from "./components/GstReportTab";
import { ReceivablesAgingTab } from "./components/ReceivablesAgingTab";
import { SalesFunnelTab } from "./components/SalesFunnelTab";
import { CommissionsReportTab } from "./components/CommissionsReportTab";
import { AttendanceReportTab } from "./components/AttendanceReportTab";
import { BranchPerformanceTab } from "./components/BranchPerformanceTab";

export function ReportsIndex() {
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const activeFinancialYear = useTenantStore((s) => s.activeFinancialYear);
  const now = new Date();
  const [tab, setTab] = React.useState("branch");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [month, setMonth] = React.useState(now.getMonth() + 1);
  const [year, setYear] = React.useState(now.getFullYear());

  const gst = useGstReport({ from: from || undefined, to: to || undefined, branchId: activeBranchId, financialYear: activeFinancialYear });
  const aging = useAgingReport(activeBranchId);
  const funnel = useSalesFunnelReport({ from: from || undefined, to: to || undefined, branchId: activeBranchId, financialYear: activeFinancialYear });
  const comm = useCommissionsReport({ from: from || undefined, to: to || undefined });
  const att = useAttendanceMonthlyReport({ month, year, branchId: activeBranchId });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <BarChart3 size={18} className="text-primary" /> Reports &amp; Analytics Hub
          </h1>
          <p className="text-xs text-muted-foreground">
            Live GSTR-1 sales registers, receivables aging, lead conversion funnels, commission ledgers &amp; monthly attendance exports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
          {tab === "attendance" ? (
            <>
              <Input type="number" min={1} max={12} value={month} onChange={(e) => setMonth(Number(e.target.value))} className="w-20 h-8" />
              <Input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-24 h-8" />
            </>
          ) : tab !== "aging" ? (
            <>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-36 h-8" title="From Date" />
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-36 h-8" title="To Date" />
            </>
          ) : null}
          <Button variant="secondary" size="sm" onClick={() => window.print()} className="shrink-0">
            <Printer size={13} /> Print A4
          </Button>
        </div>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "branch", label: "Branch & Sub-Branch P&L" },
          { id: "gst", label: "GST & Sales Register" },
          { id: "aging", label: "Receivables Aging" },
          { id: "funnel", label: "Sales Funnel" },
          { id: "commissions", label: "Commissions & Referrals" },
          { id: "attendance", label: "Monthly Attendance" },
        ]}
      />

      {tab === "branch" && <BranchPerformanceTab from={from || undefined} to={to || undefined} />}
      {tab === "gst" && <GstReportTab data={gst.data} isLoading={gst.isLoading} />}
      {tab === "aging" && <ReceivablesAgingTab data={aging.data} isLoading={aging.isLoading} />}
      {tab === "funnel" && <SalesFunnelTab data={funnel.data} />}
      {tab === "commissions" && <CommissionsReportTab data={comm.data} />}
      {tab === "attendance" && <AttendanceReportTab data={att.data} />}
    </div>
  );
}
