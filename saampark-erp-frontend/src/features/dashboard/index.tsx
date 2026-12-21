"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  Clock,
  Gift,
  ListChecks,
  Lock,
  Plus,
  Receipt,
  Sun,
  Target,
  Ticket,
  TrendingUp,
  UserCheck,
} from "lucide-react";
import { formatTime12Hr } from "@/common/utility/timeFormat";
import { useTenantStore } from "@/store/useTenantStore";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/common/components/ui/card";
import { StatusBadge } from "@/common/components/StatusBadge";
import { UserAvatar } from "@/common/components/UserAvatar";
import { DashboardSkeleton } from "@/common/components/Skeleton";
import { useDashboardSummary } from "./hooks/useDashboardSummary";
import { DashboardKpiRow } from "./components/DashboardKpiRow";
import { ProjectsOverviewCard } from "./components/ProjectsOverviewCard";
import { InvoiceBillingCard } from "./components/InvoiceBillingCard";
import { RevenueExpensesDonutCard } from "./components/RevenueExpensesDonutCard";
import { BottomWidgetsRow } from "./components/BottomWidgetsRow";

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good Morning";
  if (hr < 17) return "Good Afternoon";
  return "Good Evening";
}

export function DashboardIndex() {
  const { user, company, activeBranchId, activeSubBranchId, activeFinancialYear } = useTenantStore();
  const isClientPortal = Boolean(user?.linkedClientId);
  const { data, isLoading } = useDashboardSummary(activeBranchId, activeSubBranchId, activeFinancialYear);

  if (isLoading && !data) {
    return <DashboardSkeleton />;
  }

  const firstName = (user?.fullName || "there").split(/\s+/)[0];
  const todayLabel = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "2-digit", month: "short", year: "numeric" });
  const trend = data?.monthlyTrend ?? [];
  const maxTrendVal = Math.max(1, ...trend.flatMap((m) => [m.invoiced, m.collected, m.expenses]));

  return (
    <div className="space-y-5">
      {/* Executive Greeting Hero Banner */}
      <div className="rounded-sm bg-gradient-to-r from-[#0A1128] via-[#172a5e] to-[#1d4ed8] text-white p-5 shadow-lg border border-blue-900/50 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            <Sun size={13} /> {todayLabel} • FY {activeFinancialYear}
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            {getGreeting()}, {firstName}!
          </h1>
          <p className="text-xs text-blue-100/90">
            {company?.legalName || company?.name} — Live command center for revenue, leads, daily tasks, renewals, attendance &amp; delivery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isClientPortal ? (
            <>
              <Link href="/tasks"><Button size="sm" variant="secondary"><ListChecks size={13} /> Daily Tasks</Button></Link>
              <Link href="/leads"><Button size="sm" variant="secondary"><Target size={13} /> Leads Kanban</Button></Link>
              <Link href="/invoices?new=1"><Button size="sm" variant="success"><Receipt size={13} /> Issue Invoice</Button></Link>
              {user?.isSuperAdmin && (
                <Link href="/vault"><Button size="sm" variant="secondary"><Lock size={13} className="text-rose-600" /> Secrets Vault</Button></Link>
              )}
            </>
          ) : (
            user?.linkedClientId && (
              <Link href={`/clients/${user.linkedClientId}`}>
                <Button size="sm" variant="success">My 360° Portal <ArrowRight size={13} /></Button>
              </Link>
            )
          )}
        </div>
      </div>

      {/* Row 1: Core KPI Strip */}
      <DashboardKpiRow data={data} />

      {/* Row 2: 6-Month Cashflow Trend + Live Attendance & Alert Pulse */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between w-full">
              <CardTitle className="text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5">
                <TrendingUp size={14} className="text-primary" /> 6-Month Revenue, Collection &amp; Expense Pulse
              </CardTitle>
              <Link href="/reports" className="text-[11px] font-bold text-primary hover:underline">Full Reports →</Link>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-36 flex items-end justify-between gap-2 pt-2">
              {trend.map((pt) => (
                <div key={pt.month} className="flex-1 flex flex-col items-center gap-1">
                  <div className="flex items-end gap-1 h-28">
                    <div style={{ height: Math.max(4, Math.round((pt.invoiced / maxTrendVal) * 104)) }} title={`Invoiced: ₹${pt.invoiced.toLocaleString("en-IN")}`} className="w-3 rounded-t-sm bg-blue-500" />
                    <div style={{ height: Math.max(4, Math.round((pt.collected / maxTrendVal) * 104)) }} title={`Collected: ₹${pt.collected.toLocaleString("en-IN")}`} className="w-3 rounded-t-sm bg-emerald-500" />
                    <div style={{ height: Math.max(4, Math.round((pt.expenses / maxTrendVal) * 104)) }} title={`Expenses: ₹${pt.expenses.toLocaleString("en-IN")}`} className="w-3 rounded-t-sm bg-rose-500" />
                  </div>
                  <span className="text-[10px] font-mono text-muted-foreground">{pt.month}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-center gap-5 text-[10.5px] text-muted-foreground pt-2 border-t border-border mt-2">
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-blue-500 rounded-xs" /> Invoiced</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-emerald-500 rounded-xs" /> Collected</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-rose-500 rounded-xs" /> Expenses</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5">
              <UserCheck size={14} className="text-emerald-600" /> Today&apos;s Team &amp; Alert Pulse
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {!isClientPortal && (
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-sm bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200"><p className="text-[10px] font-bold uppercase text-emerald-700">Present Today</p><p className="text-lg font-black font-mono text-emerald-700">{data?.attendanceToday?.present ?? 0}</p></div>
                <div className="p-2.5 rounded-sm bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200"><p className="text-[10px] font-bold uppercase text-blue-700">Work From Home</p><p className="text-lg font-black font-mono text-blue-700">{data?.attendanceToday?.wfh ?? 0}</p></div>
                <div className="p-2.5 rounded-sm bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200"><p className="text-[10px] font-bold uppercase text-amber-700">On Leave</p><p className="text-lg font-black font-mono text-amber-700">{data?.attendanceToday?.onLeave ?? 0}</p></div>
                <div className="p-2.5 rounded-sm bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200"><p className="text-[10px] font-bold uppercase text-rose-700">Pending Approvals</p><p className="text-lg font-black font-mono text-rose-700">{data?.pendingApprovals ?? 0}</p></div>
              </div>
            )}
            <div className="space-y-1.5 pt-1 border-t border-border">
              <div className="flex justify-between"><span>Active Reminders</span><Link href="/reminders" className="font-mono font-bold text-primary hover:underline">{data?.activeReminders ?? 0}</Link></div>
              <div className="flex justify-between"><span>Open Support Tickets</span><Link href="/tickets" className="font-mono font-bold text-rose-600 hover:underline">{data?.openTickets ?? 0}</Link></div>
              <div className="flex justify-between"><span>Upcoming Legal Filings</span><Link href="/legal-services" className="font-mono font-bold text-amber-600 hover:underline">{data?.upcomingLegal ?? 0}</Link></div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Row 3: Projects, Billing & Revenue/Expense Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ProjectsOverviewCard data={data} />
        <InvoiceBillingCard data={data} />
        <RevenueExpensesDonutCard data={data} />
      </div>

      {/* Row 4: Actionable Command Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
        {!isClientPortal && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between w-full">
                <CardTitle className="text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5">
                  <ListChecks size={14} className="text-primary" /> Active Tasks &amp; Deadlines ({data?.todayTasksList?.length ?? 0})
                </CardTitle>
                <Link href="/tasks" className="text-[11px] font-bold text-primary hover:underline inline-flex items-center gap-0.5"><Plus size={11} /> Manage</Link>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 max-h-64 overflow-y-auto">
              {!(data?.todayTasksList?.length) ? (
                <p className="text-muted-foreground text-center py-6">All tasks completed!</p>
              ) : (
                data.todayTasksList.map((t) => (
                  <div key={t.id} className="p-2 rounded-sm border border-border flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold truncate">{t.title}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <UserAvatar name={t.assignedTo?.fullName} avatarUrl={t.assignedTo?.avatarUrl} size="xs" />
                        {t.dueDate && <span className="font-mono text-[10px] text-amber-600 font-semibold">{String(t.dueDate).slice(0, 10)}</span>}
                      </div>
                    </div>
                    <Badge tone={t.priority === "HIGH" || t.priority === "URGENT" ? "rose" : "blue"}>{t.priority}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        )}

        {!isClientPortal && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between w-full">
                <CardTitle className="text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5">
                  <CalendarClock size={14} className="text-amber-600" /> Lead Follow-Ups ({data?.upcomingFollowUps?.length ?? 0})
                </CardTitle>
                <Link href="/leads" className="text-[11px] font-bold text-primary hover:underline">Kanban →</Link>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 max-h-64 overflow-y-auto">
              {!(data?.upcomingFollowUps?.length) ? (
                <p className="text-muted-foreground text-center py-6">No scheduled follow-ups.</p>
              ) : (
                data.upcomingFollowUps.map((l) => (
                  <div key={l.id} className={`p-2 rounded-sm border flex items-center justify-between gap-2 ${l.isLocked ? "border-rose-300 bg-rose-50/30" : "border-border"}`}>
                    <div className="min-w-0">
                      <p className="font-bold truncate">{l.businessName} <span className="font-mono text-[10px] text-muted-foreground">({l.phone})</span></p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <UserAvatar name={l.assignedTo?.fullName} avatarUrl={l.assignedTo?.avatarUrl} size="xs" />
                        <span className={`font-mono text-[10px] font-bold ${l.isLocked ? "text-rose-600" : "text-amber-600"}`}>
                          {l.reminderDate ? String(l.reminderDate).slice(0, 10) : ""} {formatTime12Hr(l.reminderTime)}
                        </span>
                      </div>
                    </div>
                    {l.isLocked ? <Badge tone="rose">LOCKED</Badge> : <StatusBadge status={l.status} />}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        )}

        <Card className={isClientPortal ? "lg:col-span-3" : ""}>
          <CardHeader>
            <div className="flex items-center justify-between w-full">
              <CardTitle className="text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5">
                <Gift size={14} className="text-emerald-600" /> Expiring Offers &amp; Open Tickets
              </CardTitle>
              <Link href="/engagements?track=retainers" className="text-[11px] font-bold text-primary hover:underline">Retainers →</Link>
            </div>
          </CardHeader>
          <CardContent className="space-y-2 max-h-64 overflow-y-auto">
            {(data?.expiringOffers ?? []).map((ex) => (
              <Link key={ex.id} href={`/engagements/${ex.id}`} className="p-2 rounded-sm border border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/20 flex items-center justify-between gap-2 hover:border-emerald-400">
                <div className="min-w-0">
                  <p className="font-bold truncate">{ex.domainOrServerMeta?.title || ex.service.name} — {ex.client.companyName}</p>
                  <p className="text-[10px] font-mono text-rose-600 font-bold inline-flex items-center gap-1"><Clock size={10} /> Expires: {String(ex.serviceEndDate).slice(0, 10)}</p>
                </div>
                {ex.domainOrServerMeta?.isComplimentary ? <Badge tone="emerald">FREE</Badge> : <Badge tone="amber">RENEW</Badge>}
              </Link>
            ))}
            {(data?.openTicketsList ?? []).map((tk) => (
              <Link key={tk.id} href="/tickets" className="p-2 rounded-sm border border-border flex items-center justify-between gap-2 hover:border-primary/50">
                <div className="min-w-0">
                  <p className="font-bold truncate inline-flex items-center gap-1"><Ticket size={11} className="text-rose-500 shrink-0" /> {tk.ticketNo} — {tk.subject}</p>
                  <p className="text-[10px] text-muted-foreground">{tk.client.companyName}</p>
                </div>
                <StatusBadge status={tk.status} />
              </Link>
            ))}
            {!(data?.expiringOffers?.length) && !(data?.openTicketsList?.length) && (
              <p className="text-muted-foreground text-center py-6">No expiring retainers or open tickets.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 5: Recent Invoices & Pipeline Summary */}
      <BottomWidgetsRow data={data} />
    </div>
  );
}
