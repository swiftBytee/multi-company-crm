"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Building2, CheckCircle2, ExternalLink, History, LayoutDashboard, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { KpiCard } from "@/common/components/KpiCard";
import { Button } from "@/common/components/ui/button";
import { Badge } from "@/common/components/ui/badge";
import { StatusBadge } from "@/common/components/StatusBadge";
import { useCompanies } from "@/features/companies/hooks/useCompanies";
import { useGlobalUsers } from "@/features/users/hooks/useUsers";
import { useRoles } from "@/features/roles/hooks/useRoles";
import { useGroupAuditLogs } from "@/features/audit-logs/hooks/useAuditLogs";
import { useSelectContext } from "@/features/auth/hooks/useGroupAuth";

export function DashboardIndex() {
  const { data: companies = [] } = useCompanies();
  const { data: users = [] } = useGlobalUsers();
  const { data: roles = [] } = useRoles();
  const { data: logs = [] } = useGroupAuditLogs({ limit: 8 });
  const selectContextMutation = useSelectContext();

  const activeCompanies = companies.filter((c) => c.status === "ACTIVE").length;
  const globalRolesCount = roles.filter((r) => r.scope === "GLOBAL").length;

  const launchCompany = async (companyId: string, domain: string, name: string) => {
    try {
      const res = await selectContextMutation.mutateAsync({ companyId, targetDomain: domain });
      if (res.redirectUrl) {
        toast.success(`Launching ${name} via SSO...`);
        window.open(res.redirectUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to launch SSO");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-sm bg-blue-50 dark:bg-blue-500/15 text-blue-600 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center mt-0.5 shrink-0">
            <LayoutDashboard size={16} />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-foreground tracking-tight">
              Group Multi-Tenant Control Plane
            </h1>
            <p className="text-xs text-muted-foreground">
              Manage isolated company databases, unified credentials, dynamic roles &amp; instant cross-domain SSO.
            </p>
          </div>
        </div>
        <Link href="/companies">
          <Button size="sm">Manage Companies <ArrowRight size={14} /></Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          icon={Building2}
          colorClass="bg-gradient-to-br from-blue-500 to-blue-600"
          shadowClass="shadow-blue-500/35"
          value={companies.length}
          label="Total Companies"
          badgeText="Isolated MySQL DBs"
          badgeTone="blue"
        />
        <KpiCard
          icon={CheckCircle2}
          colorClass="bg-gradient-to-br from-emerald-500 to-teal-600"
          shadowClass="shadow-emerald-500/35"
          value={`${activeCompanies} Active`}
          label="Live Tenants"
          badgeText="SSO Online"
          badgeTone="emerald"
        />
        <KpiCard
          icon={Users}
          colorClass="bg-gradient-to-br from-indigo-500 to-violet-600"
          shadowClass="shadow-indigo-500/35"
          value={users.length}
          label="Global Users"
          badgeText="Single Unified Login"
          badgeTone="purple"
        />
        <KpiCard
          icon={ShieldCheck}
          colorClass="bg-gradient-to-br from-rose-500 to-pink-600"
          shadowClass="shadow-rose-500/35"
          value={roles.length}
          label="Dynamic Roles"
          badgeText={`${globalRolesCount} Global Roles`}
          badgeTone="rose"
        />
      </div>

      <div id="launcher" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card-3d p-5 lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-sm bg-blue-50 dark:bg-blue-500/15 text-blue-600 border border-blue-100 flex items-center justify-center">
                <Building2 size={15} />
              </div>
              <h2 className="text-sm font-extrabold text-foreground">Company SSO Launcher</h2>
            </div>
            <Link href="/companies" className="text-[11px] font-bold text-blue-600 hover:underline">View all</Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {companies.map((c) => {
              const accent = c.accentColorHex || "#2563eb";
              return (
                <div key={c.id} className="surface-card overflow-hidden flex flex-col justify-between">
                  <div style={{ backgroundColor: accent }} className="h-1 w-full" />
                  <div className="p-3.5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          style={{ backgroundColor: accent }}
                          className="w-10 h-10 rounded-sm text-white flex items-center justify-center font-black text-xs shrink-0 kpi-plate-3d"
                        >
                          {c.code.slice(0, 3)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-foreground truncate">{c.name}</p>
                          <p className="text-[11px] text-muted-foreground truncate">{c.primaryDomain}</p>
                        </div>
                      </div>
                      <StatusBadge status={c.status} />
                    </div>
                    <div className="flex items-center justify-between pt-2.5 border-t border-border/70">
                      <span className="text-[10.5px] font-mono text-muted-foreground">{c.dbName}</span>
                      <Button
                        size="sm"
                        disabled={c.status !== "ACTIVE"}
                        onClick={() => launchCompany(c.id, c.primaryDomain, c.name)}
                      >
                        <ExternalLink size={12} /> Open SSO
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card-3d p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-sm bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 border border-indigo-100 flex items-center justify-center">
                <History size={15} />
              </div>
              <h2 className="text-sm font-extrabold text-foreground">Recent Security &amp; SSO</h2>
            </div>
            <Link href="/audit-logs" className="text-[11px] font-bold text-blue-600 hover:underline">Full log</Link>
          </div>

          <div className="space-y-2.5">
            {logs.slice(0, 8).map((log) => (
              <div key={log.id} className="border-b border-border/60 pb-2 last:border-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="blue">{log.action}</Badge>
                  <span className="text-[10px] text-muted-foreground">
                    {new Date(log.createdAt).toLocaleTimeString()}
                  </span>
                </div>
                <p className="text-[11px] text-foreground mt-1 line-clamp-2">{log.description}</p>
              </div>
            ))}
            {logs.length === 0 && <p className="text-xs text-muted-foreground">No audit activity yet.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
