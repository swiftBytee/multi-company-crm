"use client";

import Link from "next/link";
import { ArrowRight, LayoutDashboard } from "lucide-react";
import { useTenantStore } from "@/store/useTenantStore";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { useDashboardSummary } from "./hooks/useDashboardSummary";
import { DashboardKpiRow } from "./components/DashboardKpiRow";
import { ProjectsOverviewCard } from "./components/ProjectsOverviewCard";
import { InvoiceBillingCard } from "./components/InvoiceBillingCard";
import { RevenueExpensesDonutCard } from "./components/RevenueExpensesDonutCard";
import { BottomWidgetsRow } from "./components/BottomWidgetsRow";

export function DashboardIndex() {
  const { user, company, activeBranchId } = useTenantStore();
  const isClientPortal = Boolean(user?.linkedClientId);
  const { data } = useDashboardSummary(activeBranchId);

  return (
    <div className="space-y-5">
      {/* Executive Page Header (exact vibe of reference screenshot) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-sm bg-blue-50 dark:bg-blue-500/15 text-blue-600 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center mt-0.5 shrink-0">
            <LayoutDashboard size={16} />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-foreground tracking-tight">
              Operational Management &amp; Shift Tracking
            </h1>
            <p className="text-xs text-muted-foreground">
              Live attendance, project pipelines, GST/Non-GST billing breakdown &amp; compliance monitoring for{" "}
              <span className="font-semibold text-foreground/80">{company?.legalName || company?.name}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge tone={isClientPortal ? "purple" : "emerald"}>
            {isClientPortal ? "Client Portal" : `${data?.clientsCount ?? 0} Clients • ${data?.pendingApprovals ?? 0} Approvals`}
          </Badge>
          {isClientPortal && user?.linkedClientId && (
            <Link href={`/clients/${user.linkedClientId}`}>
              <Button size="sm">My 360° Portal <ArrowRight size={13} /></Button>
            </Link>
          )}
        </div>
      </div>

      {/* Row 1: 4 Colorful 3D KPI Cards */}
      <DashboardKpiRow data={data} />

      {/* Row 2: 3 Rich Visual Analytical Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ProjectsOverviewCard data={data} />
        <InvoiceBillingCard data={data} />
        <RevenueExpensesDonutCard data={data} />
      </div>

      {/* Row 3: Operational Bottom Widgets */}
      <BottomWidgetsRow data={data} />
    </div>
  );
}
