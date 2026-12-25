"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  LayoutGrid,
  List,
  Plus,
  Receipt,
  Repeat,
  ShieldCheck,
  TrendingUp,
  UserCheck,
} from "lucide-react";
import { DataTable } from "@/common/components/DataTable";
import { KpiCard } from "@/common/components/KpiCard";
import { RowActions } from "@/common/components/RowActions";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Tabs } from "@/common/components/Tabs";
import { CardGridSkeleton } from "@/common/components/Skeleton";
import { Badge, type BadgeTone } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { useModulePermission, useTenantStore } from "@/store/useTenantStore";
import { PaginationBar } from "@/common/components/PaginationBar";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedEngagements, usePaginatedMyDeliverables, type EngagementRecord } from "./hooks/useEngagements";
import { EngagementForm } from "./components/EngagementForm";
import { MyDeliverablesTab } from "./components/MyDeliverablesTab";

function isDigitalMarketingEngagement(eng: EngagementRecord): boolean {
  if (eng.domainOrServerMeta?.isComplimentary) return false;
  const slug = (eng.service.category?.slug || "").toLowerCase();
  const catName = (eng.service.category?.name || "").toLowerCase();
  const srvName = (eng.service.name || "").toLowerCase();
  if (["domain-service", "cloud-service", "maintenance-service", "cloud-and-maintenance-service"].includes(slug) || /domain|hosting|server|ssl|amc|maintenance/.test(srvName)) {
    return false;
  }
  return (
    slug === "digital-marketing" ||
    catName.includes("digital marketing") ||
    /digital\s*marketing|seo|smm|meta\s*ads|google\s*ads|social\s*media|digital\s*ads/.test(srvName)
  );
}

type HealthState = "READY_TO_VERIFY" | "OVERDUE" | "AT_RISK" | "ON_TRACK" | "COMPLETED";

interface EnrichedEngagement extends EngagementRecord {
  doneSum: number;
  targetSum: number;
  pct: number;
  verifiedCycles: number;
  assignees: string[];
  activeCycleLabel: string;
  nextDueDate: string | null;
  health: HealthState;
}

const HEALTH_META: Record<HealthState, { label: string; tone: BadgeTone }> = {
  READY_TO_VERIFY: { label: "Ready to Verify", tone: "emerald" },
  OVERDUE: { label: "Overdue Work", tone: "rose" },
  AT_RISK: { label: "Unassigned / At Risk", tone: "amber" },
  ON_TRACK: { label: "On Track", tone: "blue" },
  COMPLETED: { label: "All Verified", tone: "purple" },
};

function enrichEngagement(eng: EngagementRecord): EnrichedEngagement {
  const allDels = eng.serviceCycles.flatMap((c) => c.deliverables);
  const targetSum = allDels.reduce((s, d) => s + d.targetCount, 0);
  const doneSum = allDels.reduce((s, d) => s + Math.min(d.completedCount, d.targetCount), 0);
  const pct = targetSum > 0 ? Math.round((doneSum / targetSum) * 100) : 0;
  const verifiedCycles = eng.serviceCycles.filter((c) => c.commissionVerification?.isVerified).length;
  const assignees = Array.from(
    new Set(
      allDels
        .map((d) => d.assignedToUser?.fullName || (d.assignedTeam ? `Team: ${d.assignedTeam.name}` : null))
        .filter(Boolean) as string[]
    )
  );
  const openCycle =
    eng.serviceCycles.find((c) => !c.commissionVerification?.isVerified) ??
    eng.serviceCycles[eng.serviceCycles.length - 1];
  const acDels = openCycle?.deliverables ?? [];
  const acTarget = acDels.reduce((s, d) => s + d.targetCount, 0);
  const acDone = acDels.reduce((s, d) => s + Math.min(d.completedCount, d.targetCount), 0);
  const nextUnpaidInst = eng.installments.find((i) => i.status !== "PAID");
  const nextDueDate = nextUnpaidInst ? String(nextUnpaidInst.dueDate).slice(0, 10) : null;

  const hasReadyToVerify = eng.serviceCycles.some(
    (c) =>
      !c.commissionVerification?.isVerified &&
      c.deliverables.length > 0 &&
      c.deliverables.every((d) => d.completedCount >= d.targetCount && d.status === "COMPLETED")
  );
  const hasOverdue = openCycle
    ? !openCycle.commissionVerification?.isVerified &&
      new Date(openCycle.periodEnd).getTime() < Date.now() &&
      acDone < acTarget
    : false;

  let health: HealthState = "ON_TRACK";
  if (eng.serviceCycles.length > 0 && verifiedCycles === eng.serviceCycles.length) health = "COMPLETED";
  else if (hasReadyToVerify) health = "READY_TO_VERIFY";
  else if (hasOverdue) health = "OVERDUE";
  else if (assignees.length === 0 && targetSum > 0) health = "AT_RISK";

  return {
    ...eng,
    doneSum,
    targetSum,
    pct,
    verifiedCycles,
    assignees,
    activeCycleLabel: openCycle?.cycleLabel || "Cycle 1",
    nextDueDate,
    health,
  };
}

export function EngagementsIndex() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const trackParam = searchParams.get("track");
  const perm = useModulePermission("SUBSCRIPTIONS");

  const [tab, setTab] = useState<string>(() => {
    if (trackParam === "digital-marketing") return "digital-marketing";
    if (trackParam === "retainers") return "retainers";
    return perm.canCreate ? "all" : "mine";
  });
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [healthFilter, setHealthFilter] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (trackParam === "digital-marketing") setTab("digital-marketing");
    else if (trackParam === "retainers") setTab("retainers");
  }, [trackParam]);

  const activeFinancialYear = useTenantStore((s) => s.activeFinancialYear);
  const tbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "createdAt" });
  const { data: res, isLoading, isFetching } = usePaginatedEngagements({
    ...tbl.queryParams,
    financialYear: activeFinancialYear && activeFinancialYear !== "ALL" ? activeFinancialYear : undefined,
    track: tab === "digital-marketing" || tab === "retainers" ? tab : undefined,
    health: healthFilter || undefined,
    assignee: assigneeFilter || undefined,
  });
  const { data: myTasksRes } = usePaginatedMyDeliverables({ page: 1, limit: 1 });
  const data = res?.items ?? [];
  const engSummary = res?.meta.summary;
  const myTasksTotal = myTasksRes?.meta.total ?? 0;

  const enrichedAll = useMemo(() => data.map(enrichEngagement), [data]);
  const baseTrackList = enrichedAll;

  const allAssigneeOptions = useMemo(() => {
    const names = Array.from(new Set(enrichedAll.flatMap((e) => e.assignees))).sort();
    return names.map((n) => ({ value: n, label: n }));
  }, [enrichedAll]);

  const displayedList = enrichedAll;

  const activeCount = baseTrackList.filter((e) => e.status === "ACTIVE").length;
  const mrrValue = Math.round(
    baseTrackList.filter((e) => e.status === "ACTIVE").reduce((s, e) => s + Number(e.unitCyclePrice || 0), 0)
  );
  const readyVerifyCount = baseTrackList.filter((e) => e.health === "READY_TO_VERIFY").length;
  const overdueOrRiskCount = baseTrackList.filter((e) => e.health === "OVERDUE" || e.health === "AT_RISK").length;

  const headingTitle =
    tab === "digital-marketing"
      ? "Digital Marketing Retainers & Deliverables"
      : tab === "retainers"
        ? "Retainers & AMC (Cloud, Domain & Maintenance)"
        : "Subscriptions & Agency Command Center";

  const handleTabChange = (next: string) => {
    setTab(next);
    tbl.setPage(1);
    if (next === "digital-marketing") router.replace("/engagements?track=digital-marketing");
    else if (next === "retainers") router.replace("/engagements?track=retainers");
    else if (trackParam) router.replace("/engagements");
  };

  const columns = useMemo<ColumnDef<EnrichedEngagement>[]>(
    () => [
      {
        accessorKey: "client.companyName",
        header: "Client & Package",
        cell: ({ row }) => {
          const e = row.original;
          return (
            <div className="min-w-[200px]">
              <Link href={`/engagements/${e.id}`} className="font-extrabold text-sm text-foreground hover:text-primary hover:underline">
                {e.client.companyName}
              </Link>
              <div className="flex flex-wrap items-center gap-1 mt-0.5">
                <span className="font-mono text-[10.5px] font-bold text-primary">{e.engagementCode}</span>
                <Badge tone="blue">{e.domainOrServerMeta?.title || e.service.name}</Badge>
                {e.domainOrServerMeta?.isComplimentary && <Badge tone="emerald">FREE OFFER</Badge>}
                {e.plan && <Badge tone="purple">{e.plan.name}</Badge>}
              </div>
              {(e.domainOrServerMeta?.domainName || e.domainOrServerMeta?.serverProvider) && (
                <p className="text-[10.5px] font-mono text-muted-foreground mt-0.5">
                  {[e.domainOrServerMeta.domainName, e.domainOrServerMeta.serverProvider].filter(Boolean).join(" • ")} • Exp: {String(e.serviceEndDate).slice(0, 10)}
                </p>
              )}
            </div>
          );
        },
      },
      {
        id: "cycleProgress",
        header: "Active Cycle & Overall",
        cell: ({ row }) => {
          const e = row.original;
          return (
            <div className="min-w-[175px] space-y-1">
              <div className="flex justify-between text-[11px] font-semibold">
                <span className="text-foreground truncate max-w-[110px]">{e.activeCycleLabel}</span>
                <span className="font-mono font-bold text-primary">{e.doneSum}/{e.targetSum} ({e.pct}%)</span>
              </div>
              <div className="h-2 rounded-sm bar-groove-3d overflow-hidden">
                <div
                  style={{ width: `${e.pct}%` }}
                  className={`h-full bar-fill-3d ${e.pct === 100 ? "bg-gradient-to-r from-emerald-500 to-teal-500" : "bg-gradient-to-r from-blue-500 to-indigo-600"}`}
                />
              </div>
              <p className="text-[10px] text-muted-foreground">{e.verifiedCycles}/{e.serviceCycles.length} cycles verified</p>
            </div>
          );
        },
      },
      {
        id: "team",
        header: "Assigned Team",
        cell: ({ row }) =>
          row.original.assignees.length > 0 ? (
            <div className="flex flex-wrap gap-1 max-w-[180px]">
              {row.original.assignees.slice(0, 2).map((name) => (
                <Badge key={name} tone="blue"><UserCheck size={10} /> {name}</Badge>
              ))}
              {row.original.assignees.length > 2 && <Badge tone="slate">+{row.original.assignees.length - 2}</Badge>}
            </div>
          ) : (
            <Badge tone="amber">Unassigned</Badge>
          ),
      },
      {
        accessorKey: "unitCyclePrice",
        header: "Billing / Cycle",
        cell: ({ row }) => (
          <div>
            <p className="font-mono font-extrabold text-foreground">₹{Number(row.original.unitCyclePrice).toLocaleString("en-IN")}/mo</p>
            <p className="text-[10.5px] text-muted-foreground">
              Total ₹{Number(row.original.totalContractValue).toLocaleString("en-IN")}
              {row.original.nextDueDate ? ` • Due ${row.original.nextDueDate}` : ""}
            </p>
          </div>
        ),
      },
      {
        id: "health",
        header: "Delivery Health",
        cell: ({ row }) => {
          const hm = HEALTH_META[row.original.health];
          return (
            <div className="space-y-1">
              <Badge tone={hm.tone}>{hm.label}</Badge>
              <div><StatusBadge status={row.original.status} /></div>
            </div>
          );
        },
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => {
          const e = row.original;
          return (
            <RowActions
              extraActions={[
                { label: "Command Center", icon: <ArrowRight size={13} className="text-primary" />, onClick: () => router.push(`/engagements/${e.id}`) },
                { label: "Invoice", icon: <Receipt size={13} className="text-indigo-600" />, onClick: () => router.push(`/invoices?new=1&sourceType=SUBSCRIPTION_DM&clientId=${e.client.id}&engagementId=${e.id}`) },
              ]}
            />
          );
        },
      },
    ],
    [router]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <Repeat size={18} className="text-primary" /> {headingTitle}
          </h1>
          <p className="text-xs text-muted-foreground">
            Track monthly deliverable commitments, team ownership, live proofs &amp; cycle commissions across all client retainers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab !== "mine" && (
            <div className="inline-flex rounded-sm border border-border bg-surface p-0.5">
              <button type="button" onClick={() => setViewMode("table")} className={`px-2.5 py-1 rounded-sm text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${viewMode === "table" ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground"}`}>
                <List size={13} /> Table
              </button>
              <button type="button" onClick={() => setViewMode("cards")} className={`px-2.5 py-1 rounded-sm text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${viewMode === "cards" ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground"}`}>
                <LayoutGrid size={13} /> Board
              </button>
            </div>
          )}
          {perm.canCreate && (
            <Button size="sm" onClick={() => setCreateOpen(true)}><Plus size={14} /> New Subscription</Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard icon={Repeat} colorClass="bg-gradient-to-br from-blue-500 to-indigo-600" value={activeCount} label="Active Retainers" badgeText={`${baseTrackList.length} Total`} badgeTone="blue" />
        <KpiCard icon={TrendingUp} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={`₹${mrrValue.toLocaleString("en-IN")}`} label="Monthly Recurring Revenue" badgeText="Active Cycle Rate" badgeTone="emerald" />
        <KpiCard icon={ShieldCheck} colorClass="bg-gradient-to-br from-violet-500 to-purple-600" value={readyVerifyCount} label="Ready for Verification" badgeText={readyVerifyCount > 0 ? "100% Tasks Done" : "None Pending"} badgeTone={readyVerifyCount > 0 ? "emerald" : "slate"} />
        <KpiCard icon={AlertTriangle} colorClass={overdueOrRiskCount > 0 ? "bg-gradient-to-br from-rose-500 to-pink-600" : "bg-gradient-to-br from-amber-500 to-orange-600"} value={overdueOrRiskCount} label="Overdue / Unassigned" badgeText={overdueOrRiskCount > 0 ? "Needs Attention" : "Healthy Pipeline"} badgeTone={overdueOrRiskCount > 0 ? "rose" : "emerald"} />
      </div>

      <Tabs
        activeTab={tab}
        onChange={handleTabChange}
        tabs={[
          { id: "retainers", label: `Retainers & AMC (${engSummary?.retainerCount ?? 0})` },
          { id: "digital-marketing", label: `Digital Marketing (${engSummary?.dmCount ?? 0})` },
          { id: "all", label: `All Subscriptions (${engSummary?.allCount ?? res?.meta.total ?? enrichedAll.length})` },
          { id: "mine", label: `My Assigned Tasks (${myTasksTotal})` },
        ]}
      />

      {tab === "mine" ? (
        <MyDeliverablesTab />
      ) : viewMode === "table" ? (
        <DataTable
          columns={columns}
          data={displayedList}
          isLoading={isLoading}
          serverPagination={tbl.bindServerPagination(res?.meta, isFetching)}
          searchPlaceholder="Search client, engagement code, service, plan..."
          toolbarRight={
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-44">
                <SearchableSelect
                  value={healthFilter}
                  onChange={(v) => { setHealthFilter(v); tbl.setPage(1); }}
                  placeholder="All Health States"
                  options={[
                    { value: "READY_TO_VERIFY", label: "Ready to Verify" },
                    { value: "OVERDUE", label: "Overdue Work" },
                    { value: "AT_RISK", label: "Unassigned / At Risk" },
                    { value: "ON_TRACK", label: "On Track" },
                    { value: "COMPLETED", label: "All Verified" },
                  ]}
                />
              </div>
              <div className="w-44">
                <SearchableSelect value={assigneeFilter} onChange={(v) => { setAssigneeFilter(v); tbl.setPage(1); }} placeholder="All Assignees" options={allAssigneeOptions} />
              </div>
            </div>
          }
        />
      ) : isLoading ? (
        <CardGridSkeleton count={4} cols={2} />
      ) : displayedList.length === 0 ? (
        <div className="card-3d p-8 text-center text-xs text-muted-foreground">No subscriptions match the selected filter.</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {displayedList.map((eng) => {
            const hm = HEALTH_META[eng.health];
            return (
              <div key={eng.id} className="card-3d p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-xs text-primary">{eng.engagementCode}</span>
                        <Badge tone="blue">{eng.service.name}</Badge>
                        {eng.plan && <Badge tone="purple">{eng.plan.name}</Badge>}
                      </div>
                      <Link href={`/engagements/${eng.id}`} className="text-sm font-extrabold text-foreground hover:text-primary hover:underline block mt-1 truncate">
                        {eng.client.companyName}
                      </Link>
                      <p className="text-[11px] text-muted-foreground">
                        ₹{Number(eng.unitCyclePrice).toLocaleString("en-IN")}/mo • Contract ₹{Number(eng.totalContractValue).toLocaleString("en-IN")}
                      </p>
                    </div>
                    <Badge tone={hm.tone}>{hm.label}</Badge>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span className="text-muted-foreground">{eng.activeCycleLabel} • {eng.verifiedCycles}/{eng.serviceCycles.length} verified</span>
                      <span className="font-mono font-bold text-primary">{eng.doneSum}/{eng.targetSum} ({eng.pct}%)</span>
                    </div>
                    <div className="h-2 rounded-sm bar-groove-3d overflow-hidden">
                      <div style={{ width: `${eng.pct}%` }} className="h-full bg-gradient-to-r from-blue-500 to-emerald-500 bar-fill-3d" />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {eng.assignees.length > 0 ? eng.assignees.map((name) => <Badge key={name} tone="blue"><UserCheck size={10} /> {name}</Badge>) : <Badge tone="amber">Unassigned</Badge>}
                    {eng.health === "READY_TO_VERIFY" && <Badge tone="emerald"><CheckCircle2 size={10} /> 100% Complete</Badge>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
                  <Link href={`/invoices?new=1&sourceType=SUBSCRIPTION_DM&clientId=${eng.client.id}&engagementId=${eng.id}`}>
                    <Button size="sm" variant="secondary"><Receipt size={12} /> Invoice</Button>
                  </Link>
                  <Link href={`/engagements/${eng.id}`}>
                    <Button size="sm">Open Command Center <ArrowRight size={13} /></Button>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <EngagementForm visible={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
