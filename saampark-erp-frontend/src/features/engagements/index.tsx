"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Lock, Plus, Receipt, Repeat, UserCheck } from "lucide-react";
import { Tabs } from "@/common/components/Tabs";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { useTenantStore } from "@/store/useTenantStore";
import { useEngagements, useMyDeliverables } from "./hooks/useEngagements";
import { EngagementForm } from "./components/EngagementForm";
import { MyDeliverablesTab } from "./components/MyDeliverablesTab";

export function EngagementsIndex() {
  const { user, activeRole } = useTenantStore();
  const isAdmin =
    Boolean(user?.isSuperAdmin) ||
    activeRole?.slug === "super-admin" ||
    activeRole?.slug === "admin";

  const [tab, setTab] = React.useState(isAdmin ? "all" : "mine");
  const [createOpen, setCreateOpen] = React.useState(false);

  const { data = [], isLoading } = useEngagements();
  const { data: myTasks = [] } = useMyDeliverables();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <Repeat size={18} className="text-primary" /> Subscriptions &amp; Recurring Progress
          </h1>
          <p className="text-xs text-muted-foreground">
            Open any client&apos;s dedicated Recurring Progress page to assign tasks, track live proofs across every cycle &amp; verify completed cycles.
          </p>
        </div>
        {isAdmin && (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus size={14} /> New Subscription
          </Button>
        )}
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "all", label: `All Client Subscriptions (${data.length})` },
          { id: "mine", label: `My Assigned Tasks (${myTasks.length})` },
        ]}
      />

      {tab === "mine" ? (
        <MyDeliverablesTab />
      ) : isLoading ? (
        <p className="text-xs text-muted-foreground py-6 text-center">Loading engagements...</p>
      ) : data.length === 0 ? (
        <div className="card-3d p-8 text-center text-xs text-muted-foreground">
          No service engagements created yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.map((eng) => {
            const allDels = eng.serviceCycles.flatMap((c) => c.deliverables);
            const targetSum = allDels.reduce((s, d) => s + d.targetCount, 0);
            const doneSum = allDels.reduce((s, d) => s + Math.min(d.completedCount, d.targetCount), 0);
            const pct = targetSum > 0 ? Math.round((doneSum / targetSum) * 100) : 0;
            const assignees = Array.from(
              new Set(
                allDels
                  .map((d) => d.assignedToUser?.fullName || (d.assignedTeam ? `Team: ${d.assignedTeam.name}` : null))
                  .filter(Boolean) as string[]
              )
            );
            const verifiedCount = eng.serviceCycles.filter((c) => c.commissionVerification?.isVerified).length;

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
                      <Link
                        href={`/engagements/${eng.id}`}
                        className="text-sm font-extrabold text-foreground hover:text-primary hover:underline block mt-1 truncate"
                      >
                        {eng.client.companyName}
                      </Link>
                      <p className="text-[11px] text-muted-foreground">
                        {String(eng.serviceStartDate).slice(0, 10)} → {String(eng.serviceEndDate).slice(0, 10)} •{" "}
                        <strong>₹{Number(eng.totalContractValue).toLocaleString("en-IN")}</strong>
                      </p>
                    </div>
                    <StatusBadge status={eng.status} />
                  </div>

                  {/* Overall Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span className="text-muted-foreground">
                        Overall Progress ({eng.serviceCycles.length} cycles • {verifiedCount} verified)
                      </span>
                      <span className="font-mono font-bold text-primary">
                        {doneSum} / {targetSum} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-sm bar-groove-3d overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className="h-full bg-gradient-to-r from-blue-500 to-emerald-500 bar-fill-3d"
                      />
                    </div>
                  </div>

                  {/* Assignee Summary */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {assignees.length > 0 ? (
                      assignees.map((name) => (
                        <Badge key={name} tone="blue">
                          <UserCheck size={10} /> {name}
                        </Badge>
                      ))
                    ) : (
                      <Badge tone="amber">Unassigned — open progress page to assign</Badge>
                    )}
                    {doneSum < targetSum ? (
                      <Badge tone="slate"><Lock size={10} /> Pending Work</Badge>
                    ) : targetSum > 0 ? (
                      <Badge tone="emerald"><CheckCircle2 size={10} /> Ready to Verify</Badge>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
                  <Link href={`/invoices?new=1&sourceType=SUBSCRIPTION_DM&clientId=${eng.client.id}&engagementId=${eng.id}`}>
                    <Button size="sm" variant="secondary"><Receipt size={12} /> Invoice</Button>
                  </Link>
                  <Link href={`/engagements/${eng.id}`}>
                    <Button size="sm">
                      Open Recurring Progress <ArrowRight size={13} />
                    </Button>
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
