"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Building2, DollarSign, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { KpiCard } from "@/common/components/KpiCard";
import { TableRowsSkeleton } from "@/common/components/Skeleton";
import { Badge } from "@/common/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/common/components/ui/card";
import { useTenantStore } from "@/store/useTenantStore";

interface BranchPerfResponse {
  totals: {
    totalInvoiced: number; totalCollected: number; totalDue: number;
    gstRevenue: number; nonGstRevenue: number; totalExpenses: number;
    netProfit: number; leadsCount: number; clientsCount: number;
  };
  rows: Array<{
    key: string; branchId: string; branchName: string; branchCode: string;
    subBranchId: string | null; subBranchName: string | null; invoiceCount: number;
    gstRevenue: number; nonGstRevenue: number; totalInvoiced: number; totalCollected: number;
    totalDue: number; totalExpenses: number; netProfit: number; marginPct: number;
  }>;
  monthlyTrend?: Array<{ month: string; invoiced: number; collected: number; expenses: number }>;
  topClients?: Array<{ id: string; clientCode: string; companyName: string; invoiced: number; collected: number; due: number; invoiceCount: number }>;
  incomeBySource: Array<{ source: string; amount: number }>;
  incomeByCategory: Array<{ category: string; amount: number }>;
  expensesByCategory: Array<{ category: string; amount: number }>;
}

export function BranchPerformanceTab({ from, to }: { from?: string; to?: string }) {
  const { activeBranchId, activeSubBranchId, activeFinancialYear } = useTenantStore();
  const [branchFilter, setBranchFilter] = React.useState("");
  const [subBranchFilter, setSubBranchFilter] = React.useState("");

  const { data: branches = [] } = useQuery({
    queryKey: ["topbar-branches"],
    queryFn: async () =>
      (await apiClient.get<Array<{ id: string; name: string; branchCode: string; subBranches?: Array<{ id: string; name: string; subBranchCode: string }> }>>("/api/org/branches")).data,
  });

  const effBranch = branchFilter || activeBranchId || undefined;
  const effSubBranch = subBranchFilter || activeSubBranchId || undefined;

  const { data, isLoading } = useQuery({
    queryKey: ["report-branch-perf", effBranch, effSubBranch, activeFinancialYear, from, to],
    queryFn: async () =>
      (
        await apiClient.get<BranchPerfResponse>("/api/reports/branch-performance", {
          branchId: effBranch,
          subBranchId: effSubBranch,
          financialYear: activeFinancialYear !== "ALL" ? activeFinancialYear : undefined,
          from: from || undefined,
          to: to || undefined,
        })
      ).data,
  });

  const t = data?.totals;
  const selectedBranchObj = branches.find((b) => b.id === (branchFilter || activeBranchId));
  const subOpts = selectedBranchObj?.subBranches ?? [];

  return (
    <div className="space-y-4">
      <div className="surface-card p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-extrabold inline-flex items-center gap-1.5 text-foreground">
            <Building2 size={14} className="text-primary" /> Branch / Sub-Branch Scope:
          </span>
          <select value={branchFilter} onChange={(e) => { setBranchFilter(e.target.value); setSubBranchFilter(""); }} className="inputField w-auto min-w-[180px] h-8 px-2.5 text-xs font-semibold">
            <option value="">All Branches (or Topbar Scope)</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.branchCode} — {b.name}</option>)}
          </select>
          {subOpts.length > 0 && (
            <select value={subBranchFilter} onChange={(e) => setSubBranchFilter(e.target.value)} className="inputField w-auto min-w-[160px] h-8 px-2.5 text-xs font-semibold">
              <option value="">All Sub-Branches</option>
              {subOpts.map((sb) => <option key={sb.id} value={sb.id}>{sb.subBranchCode} — {sb.name}</option>)}
            </select>
          )}
        </div>
        <Badge tone="purple">FY: {activeFinancialYear}</Badge>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard icon={DollarSign} colorClass="bg-gradient-to-br from-blue-600 to-indigo-600" value={`₹${(t?.totalInvoiced ?? 0).toLocaleString("en-IN")}`} label="Total Revenue Invoiced" badgeText={`GST ₹${(t?.gstRevenue ?? 0).toLocaleString("en-IN")} • NG ₹${(t?.nonGstRevenue ?? 0).toLocaleString("en-IN")}`} badgeTone="blue" />
        <KpiCard icon={Wallet} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={`₹${(t?.totalCollected ?? 0).toLocaleString("en-IN")}`} label="Collected Cashflow" badgeText={`Due: ₹${(t?.totalDue ?? 0).toLocaleString("en-IN")}`} badgeTone={(t?.totalDue ?? 0) > 0 ? "rose" : "emerald"} />
        <KpiCard icon={TrendingDown} colorClass="bg-gradient-to-br from-rose-500 to-pink-600" value={`₹${(t?.totalExpenses ?? 0).toLocaleString("en-IN")}`} label="Total Expenses" badgeText="Payouts, Payroll & Bills" badgeTone="rose" />
        <KpiCard icon={TrendingUp} colorClass={(t?.netProfit ?? 0) >= 0 ? "bg-gradient-to-br from-violet-500 to-purple-600" : "bg-gradient-to-br from-rose-600 to-red-700"} value={`₹${(t?.netProfit ?? 0).toLocaleString("en-IN")}`} label="Net Operating Profit" badgeText={`${t?.clientsCount ?? 0} Clients • ${t?.leadsCount ?? 0} Leads`} badgeTone={(t?.netProfit ?? 0) >= 0 ? "emerald" : "rose"} />
      </div>

      {/* 6-Month Revenue vs Collected vs Expense Visual Chart & Top Clients Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-xs font-extrabold uppercase tracking-wider">6-Month Revenue, Collection &amp; Expense Trend</CardTitle></CardHeader>
          <CardContent>
            {(() => {
              const trend = data?.monthlyTrend ?? [];
              const maxV = Math.max(1, ...trend.flatMap((x) => [x.invoiced, x.collected, x.expenses]));
              return (
                <>
                  <div className="h-36 flex items-end justify-between gap-2 pt-2">
                    {trend.map((pt) => (
                      <div key={pt.month} className="flex-1 flex flex-col items-center gap-1">
                        <div className="flex items-end gap-1 h-28">
                          <div style={{ height: Math.max(4, Math.round((pt.invoiced / maxV) * 104)) }} title={`Invoiced: ₹${pt.invoiced.toLocaleString("en-IN")}`} className="w-2.5 rounded-t-sm bg-blue-500" />
                          <div style={{ height: Math.max(4, Math.round((pt.collected / maxV) * 104)) }} title={`Collected: ₹${pt.collected.toLocaleString("en-IN")}`} className="w-2.5 rounded-t-sm bg-emerald-500" />
                          <div style={{ height: Math.max(4, Math.round((pt.expenses / maxV) * 104)) }} title={`Expenses: ₹${pt.expenses.toLocaleString("en-IN")}`} className="w-2.5 rounded-t-sm bg-rose-500" />
                        </div>
                        <span className="text-[10px] font-mono text-muted-foreground">{pt.month}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-center gap-4 text-[10px] text-muted-foreground pt-2 border-t border-border mt-2">
                    <span className="inline-flex items-center gap-1"><span className="w-2 h-2 bg-blue-500 rounded-xs" /> Invoiced</span>
                    <span className="inline-flex items-center gap-1"><span className="w-2 h-2 bg-emerald-500 rounded-xs" /> Collected</span>
                    <span className="inline-flex items-center gap-1"><span className="w-2 h-2 bg-rose-500 rounded-xs" /> Expenses</span>
                  </div>
                </>
              );
            })()}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-xs font-extrabold uppercase tracking-wider">Top Clients by Revenue ({data?.topClients?.length ?? 0})</CardTitle></CardHeader>
          <CardContent className="space-y-1.5 text-xs max-h-48 overflow-y-auto">
            {!(data?.topClients?.length) ? (
              <p className="text-muted-foreground py-3">No client billing recorded in this period.</p>
            ) : (
              data.topClients.map((cl, idx) => (
                <div key={cl.id} className="flex items-center justify-between gap-2 py-1 border-b border-border/50 last:border-0">
                  <div className="min-w-0 truncate">
                    <span className="font-mono text-muted-foreground mr-1.5">#{idx + 1}</span>
                    <Link href={`/clients/${cl.id}`} className="font-bold text-primary hover:underline">{cl.companyName}</Link>
                    <span className="text-[10px] text-muted-foreground ml-1.5">({cl.invoiceCount} bills)</span>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <span className="font-bold text-foreground">₹{cl.invoiced.toLocaleString("en-IN")}</span>
                    {cl.due > 0 && <span className="ml-2 text-[10.5px] font-bold text-rose-600">Due ₹{cl.due.toLocaleString("en-IN")}</span>}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-xs font-extrabold uppercase tracking-wider">Income by Source</CardTitle></CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {!(data?.incomeBySource?.length) ? (
              <p className="text-muted-foreground py-3">No revenue recorded in this period.</p>
            ) : (
              data.incomeBySource.map((item) => {
                const max = Math.max(1, data.incomeBySource[0].amount);
                const pct = Math.round((item.amount / max) * 100);
                return (
                  <div key={item.source} className="space-y-1">
                    <div className="flex justify-between font-semibold">
                      <span>{item.source.replaceAll("_", " ")}</span>
                      <span className="font-mono font-bold text-primary">₹{item.amount.toLocaleString("en-IN")}</span>
                    </div>
                    <div className="h-2 rounded-sm bar-groove-3d overflow-hidden"><div style={{ width: `${pct}%` }} className="h-full bg-gradient-to-r from-blue-500 to-indigo-600" /></div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-xs font-extrabold uppercase tracking-wider">Expenses by Category (Incl. Auto Payouts, Payroll &amp; Recurring)</CardTitle></CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {!(data?.expensesByCategory?.length) ? (
              <p className="text-muted-foreground py-3">No approved expenses recorded in this period.</p>
            ) : (
              data.expensesByCategory.map((item) => {
                const max = Math.max(1, data.expensesByCategory[0].amount);
                const pct = Math.round((item.amount / max) * 100);
                return (
                  <div key={item.category} className="space-y-1">
                    <div className="flex justify-between font-semibold">
                      <span>{item.category}</span>
                      <span className="font-mono font-bold text-rose-600">₹{item.amount.toLocaleString("en-IN")}</span>
                    </div>
                    <div className="h-2 rounded-sm bar-groove-3d overflow-hidden"><div style={{ width: `${pct}%` }} className="h-full bg-gradient-to-r from-rose-500 to-orange-500" /></div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      <div className="card-3d overflow-x-auto">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <h3 className="text-sm font-extrabold">Branch &amp; Sub-Branch P&amp;L Matrix</h3>
          <Badge tone="blue">{data?.rows.length ?? 0} Units</Badge>
        </div>
        <table className="w-full text-xs">
          <thead className="bg-muted border-b border-border">
            <tr>
              <th className="p-2.5 text-left">Branch / Sub-Branch</th>
              <th className="p-2.5 text-right">Bills</th>
              <th className="p-2.5 text-right">GST / Non-GST</th>
              <th className="p-2.5 text-right">Collected</th>
              <th className="p-2.5 text-right">Total Due</th>
              <th className="p-2.5 text-right">Expenses</th>
              <th className="p-2.5 text-right">Net Profit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {isLoading ? (
              <TableRowsSkeleton rows={4} cols={7} />
            ) : (data?.rows ?? []).map((r) => (
              <tr key={r.key} className="hover:bg-primary/[0.02]">
                <td className="p-2.5">
                  <p className="font-bold">{r.branchName} <span className="font-mono text-[10.5px] text-muted-foreground">[{r.branchCode}]</span></p>
                  <p className="text-[10.5px] text-primary font-semibold">{r.subBranchName ? `Sub-Branch: ${r.subBranchName}` : "Main Branch"}</p>
                </td>
                <td className="p-2.5 text-right font-mono">{r.invoiceCount}</td>
                <td className="p-2.5 text-right font-mono">
                  <p>₹{r.gstRevenue.toLocaleString("en-IN")} GST</p>
                  <p className="text-[10.5px] text-muted-foreground">₹{r.nonGstRevenue.toLocaleString("en-IN")} NG</p>
                </td>
                <td className="p-2.5 text-right font-mono font-bold text-emerald-700">₹{r.totalCollected.toLocaleString("en-IN")}</td>
                <td className={`p-2.5 text-right font-mono font-extrabold ${r.totalDue > 0 ? "text-rose-600" : "text-emerald-600"}`}>₹{r.totalDue.toLocaleString("en-IN")}</td>
                <td className="p-2.5 text-right font-mono font-semibold text-rose-600">₹{r.totalExpenses.toLocaleString("en-IN")}</td>
                <td className={`p-2.5 text-right font-mono font-extrabold ${r.netProfit >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                  ₹{r.netProfit.toLocaleString("en-IN")} <span className="text-[10px]">({r.marginPct}%)</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
