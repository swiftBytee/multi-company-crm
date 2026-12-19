"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  CreditCard,
  Lock,
  Receipt,
  Repeat,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { KpiCard } from "@/common/components/KpiCard";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { AppPopup } from "@/common/components/AppPopup";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";
import {
  useBulkAssignEngagement,
  useEngagementById,
  useRecordInstallmentPayment,
  useVerifyCycleCommission,
} from "./hooks/useEngagements";
import { DeliverableProgressCard } from "./components/DeliverableProgressCard";

export function EngagementDetailPage({ engagementId }: { engagementId: string }) {
  const { user, activeRole } = useTenantStore();
  const isAdmin =
    Boolean(user?.isSuperAdmin) ||
    activeRole?.slug === "super-admin" ||
    activeRole?.slug === "admin";

  const { data: eng, isLoading, error } = useEngagementById(engagementId);
  const bulkAssignMut = useBulkAssignEngagement();
  const verifyCycleMut = useVerifyCycleCommission();
  const payInstMut = useRecordInstallmentPayment();

  const { data: users = [] } = useQuery({
    queryKey: ["rbac-users"],
    enabled: isAdmin,
    queryFn: async () =>
      (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users")).data,
  });
  const { data: teams = [] } = useQuery({
    queryKey: ["rbac-teams"],
    enabled: isAdmin,
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>("/api/rbac/teams")).data,
  });

  const [selectedCycleId, setSelectedCycleId] = React.useState<string>("");
  const [bulkUserId, setBulkUserId] = React.useState("");
  const [bulkTeamId, setBulkTeamId] = React.useState("");
  const [verifyRemarks, setVerifyRemarks] = React.useState("");

  const [payTarget, setPayTarget] = React.useState<{ id: string; label: string; due: number } | null>(null);
  const [payAmt, setPayAmt] = React.useState(0);
  const [rollShortfall, setRollShortfall] = React.useState(true);

  React.useEffect(() => {
    if (!eng?.serviceCycles?.length) return;
    if (!selectedCycleId || !eng.serviceCycles.some((c) => c.id === selectedCycleId)) {
      const active = eng.serviceCycles.find((c) => !c.commissionVerification?.isVerified) ?? eng.serviceCycles[0];
      setSelectedCycleId(active.id);
    }
  }, [eng, selectedCycleId]);

  if (isLoading) return <p className="text-xs text-muted-foreground p-8 text-center">Loading client recurring progress...</p>;
  if (error || !eng) return <p className="text-xs text-danger p-8 text-center">{error instanceof Error ? error.message : "Engagement not found"}</p>;

  const activeCycle = eng.serviceCycles.find((c) => c.id === selectedCycleId) ?? eng.serviceCycles[0];

  // Overall contract progress across ALL cycles
  const allDeliverables = eng.serviceCycles.flatMap((c) => c.deliverables);
  const totalTarget = allDeliverables.reduce((s, d) => s + d.targetCount, 0);
  const totalDone = allDeliverables.reduce((s, d) => s + Math.min(d.completedCount, d.targetCount), 0);
  const overallPct = totalTarget > 0 ? Math.round((totalDone / totalTarget) * 100) : 0;
  const verifiedCyclesCount = eng.serviceCycles.filter((c) => c.commissionVerification?.isVerified).length;

  // Selected cycle completion gate (STRICT 100% check!)
  const cycleDeliverables = activeCycle?.deliverables ?? [];
  const incompleteDeliverables = cycleDeliverables.filter(
    (d) => d.completedCount < d.targetCount || d.status !== "COMPLETED"
  );
  const canVerifyActiveCycle =
    Boolean(activeCycle) &&
    !activeCycle?.commissionVerification?.isVerified &&
    cycleDeliverables.length > 0 &&
    incompleteDeliverables.length === 0;

  const totalPaidInstallments = eng.installments.reduce((s, i) => s + Number(i.paidAmount), 0);

  const handleBulkAssign = async (scope: "cycle" | "all") => {
    if (!bulkUserId && !bulkTeamId) return toast.error("Select a staff member or team pod first");
    try {
      await bulkAssignMut.mutateAsync({
        engagementId: eng.id,
        cycleId: scope === "cycle" ? activeCycle?.id : null,
        assignedToUserId: bulkUserId || null,
        assignedTeamId: bulkTeamId || null,
      });
      toast.success(scope === "cycle" ? "Assigned all tasks in this cycle!" : "Assigned all tasks across all cycles!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk assign failed");
    }
  };

  const handleVerifyCycle = async () => {
    if (!activeCycle) return;
    if (!canVerifyActiveCycle) {
      toast.error("Complete 100% of deliverables in this cycle before verifying.");
      return;
    }
    try {
      await verifyCycleMut.mutateAsync({
        cycleId: activeCycle.id,
        remarks: verifyRemarks.trim() || "All deliverables verified 100% completed",
      });
      toast.success("Cycle verified & commissions marked ELIGIBLE!");
      setVerifyRemarks("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Verification blocked");
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Breadcrumb + Action Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/engagements" className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary mb-1">
            <ArrowLeft size={13} /> Back to Subscriptions &amp; Deliverables
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-extrabold tracking-tight text-foreground">
              {eng.client.companyName} — {eng.service.name}
            </h1>
            <Badge tone="blue">{eng.engagementCode}</Badge>
            {eng.plan && <Badge tone="purple">{eng.plan.name}</Badge>}
            <StatusBadge status={eng.status} />
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Service Period: <strong>{String(eng.serviceStartDate).slice(0, 10)}</strong> →{" "}
            <strong>{String(eng.serviceEndDate).slice(0, 10)}</strong>
            {eng.paymentClearTargetDate ? ` • Payment Target: ${String(eng.paymentClearTargetDate).slice(0, 10)}` : ""}
            {" • "}
            <Link href={`/clients/${eng.client.id}`} className="text-primary font-semibold hover:underline">
              Open Client 360° Profile
            </Link>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href={`/invoices?new=1&sourceType=SUBSCRIPTION_DM&clientId=${eng.client.id}&engagementId=${eng.id}`}>
            <Button size="sm"><Receipt size={13} /> Generate Invoice</Button>
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          icon={Repeat}
          colorClass="bg-gradient-to-br from-blue-500 to-indigo-600"
          value={`${overallPct}%`}
          label="Overall Delivery Progress"
          badgeText={`${totalDone} / ${totalTarget} Units Done`}
          badgeTone="blue"
        />
        <KpiCard
          icon={Calendar}
          colorClass="bg-gradient-to-br from-emerald-500 to-teal-600"
          value={`${verifiedCyclesCount} / ${eng.serviceCycles.length}`}
          label="Verified Cycles"
          badgeText={`${eng.totalServiceCycles} Contract Cycles`}
          badgeTone="emerald"
        />
        <KpiCard
          icon={CreditCard}
          colorClass="bg-gradient-to-br from-violet-500 to-purple-600"
          value={`₹${Number(eng.totalContractValue).toLocaleString("en-IN")}`}
          label="Total Contract Value"
          badgeText={eng.billingType}
          badgeTone="purple"
        />
        <KpiCard
          icon={CheckCircle2}
          colorClass="bg-gradient-to-br from-amber-500 to-orange-600"
          value={`₹${totalPaidInstallments.toLocaleString("en-IN")}`}
          label="Installments Collected"
          badgeText={`${eng.installments.length} Schedule Rows`}
          badgeTone="amber"
        />
      </div>

      {/* Admin Bulk Assignment Strip */}
      {isAdmin && (
        <div className="card-3d p-4 grid grid-cols-1 lg:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <div>
            <Label>Bulk Assign Staff Member (Appears on Their Screen Instantly)</Label>
            <SearchableSelect
              options={users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))}
              value={bulkUserId}
              onChange={setBulkUserId}
              placeholder="Pick delivery executive / digital marketer..."
            />
          </div>
          <div>
            <Label>Or Bulk Assign Team Pod</Label>
            <SearchableSelect
              options={teams.map((t) => ({ value: t.id, label: t.name }))}
              value={bulkTeamId}
              onChange={setBulkTeamId}
              placeholder="Pick team pod..."
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => handleBulkAssign("cycle")} isLoading={bulkAssignMut.isPending}>
              <UserPlus size={12} /> Assign This Cycle
            </Button>
            <Button size="sm" onClick={() => handleBulkAssign("all")} isLoading={bulkAssignMut.isPending}>
              <UserPlus size={12} /> Assign All Cycles
            </Button>
          </div>
        </div>
      )}

      {/* Cycle Timeline Selector Strip (Month 1 .. Month 12) */}
      <div className="card-3d p-3 space-y-2">
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
          Recurring Service Cycles ({eng.serviceCycles.length})
        </p>
        <div className="flex flex-wrap gap-2">
          {eng.serviceCycles.map((cyc) => {
            const cTarget = cyc.deliverables.reduce((s, d) => s + d.targetCount, 0);
            const cDone = cyc.deliverables.reduce((s, d) => s + Math.min(d.completedCount, d.targetCount), 0);
            const cPct = cTarget > 0 ? Math.round((cDone / cTarget) * 100) : 0;
            const isSelected = cyc.id === activeCycle?.id;
            const isVer = Boolean(cyc.commissionVerification?.isVerified);
            return (
              <button
                key={cyc.id}
                type="button"
                onClick={() => setSelectedCycleId(cyc.id)}
                className={`px-3 py-2 rounded-sm border text-left transition-all cursor-pointer min-w-[140px] ${
                  isSelected
                    ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white border-blue-600 shadow-sm"
                    : "bg-surface text-foreground border-border hover:border-blue-400"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-extrabold">{cyc.cycleLabel}</span>
                  {isVer ? <CheckCircle2 size={13} className={isSelected ? "text-emerald-200" : "text-emerald-600"} /> : null}
                </div>
                <p className={`text-[10.5px] mt-0.5 font-mono ${isSelected ? "text-blue-100" : "text-muted-foreground"}`}>
                  {cPct}% ({cDone}/{cTarget}) • {isVer ? "Verified" : "Open"}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split: Active Cycle Deliverables & Verification Gate + Installments/Invoices */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 space-y-4">
          {/* Cycle Verification Banner (STRICT 100% Gate!) */}
          {activeCycle && (
            <div className="card-3d p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-foreground">
                  {activeCycle.cycleLabel} — Deliverable Tasks ({cycleDeliverables.length})
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Period: {String(activeCycle.periodStart).slice(0, 10)} → {String(activeCycle.periodEnd).slice(0, 10)}
                </p>
              </div>

              {activeCycle.commissionVerification?.isVerified ? (
                <div className="text-right">
                  <Badge tone="emerald">
                    <CheckCircle2 size={12} /> Cycle Verified &amp; Commission Released
                  </Badge>
                  {activeCycle.commissionVerification.verifiedBy && (
                    <p className="text-[10.5px] text-muted-foreground mt-0.5">
                      By {activeCycle.commissionVerification.verifiedBy.fullName}
                    </p>
                  )}
                </div>
              ) : isAdmin ? (
                canVerifyActiveCycle ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={verifyRemarks}
                      onChange={(e) => setVerifyRemarks(e.target.value)}
                      placeholder="Verification remarks (optional)..."
                      className="w-56 h-8"
                    />
                    <Button size="sm" variant="success" onClick={handleVerifyCycle} isLoading={verifyCycleMut.isPending}>
                      <ShieldCheck size={13} /> Verify 100% &amp; Release Commission
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-sm border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-semibold">
                    <Lock size={13} />
                    <span>
                      Verification Locked: {incompleteDeliverables.length} incomplete task(s) remaining in this cycle
                    </span>
                  </div>
                )
              ) : null}
            </div>
          )}

          {/* Deliverable Cards (Full inline logging & proof history!) */}
          {cycleDeliverables.length === 0 ? (
            <div className="card-3d p-8 text-center text-xs text-muted-foreground">
              No deliverable tasks configured for this cycle.
            </div>
          ) : (
            <div className="space-y-3">
              {cycleDeliverables.map((del) => (
                <DeliverableProgressCard
                  key={del.id}
                  deliverable={del}
                  canAssign={isAdmin}
                  users={users}
                  teams={teams}
                  cycleVerified={Boolean(activeCycle?.commissionVerification?.isVerified)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Installment Schedule + Linked Invoices */}
        <div className="space-y-4">
          <div className="card-3d p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-foreground">
              Payment Installments ({eng.installments.length})
            </h3>
            {eng.installments.length === 0 ? (
              <p className="text-xs text-muted-foreground">No installment rows scheduled.</p>
            ) : (
              <div className="divide-y divide-border/60 border border-border rounded-sm max-h-[380px] overflow-y-auto">
                {eng.installments.map((ins) => {
                  const due = Math.max(0, Number(ins.totalAmount) - Number(ins.paidAmount));
                  return (
                    <div key={ins.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold truncate">{ins.label}</p>
                        <p className="text-[10.5px] text-muted-foreground">
                          Due {String(ins.dueDate).slice(0, 10)} • ₹{Number(ins.paidAmount).toLocaleString("en-IN")} / ₹{Number(ins.totalAmount).toLocaleString("en-IN")}
                        </p>
                        {ins.invoice && (
                          <p className="text-[10px] font-mono text-primary">Invoice: {ins.invoice.invoiceNo}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <StatusBadge status={ins.status} />
                        {isAdmin && due > 0 && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setPayTarget({ id: ins.id, label: ins.label, due });
                              setPayAmt(due);
                            }}
                          >
                            Pay
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card-3d p-4 space-y-2.5">
            <h3 className="text-sm font-extrabold text-foreground">
              Linked Invoices ({eng.invoices?.length ?? 0})
            </h3>
            {!eng.invoices?.length ? (
              <p className="text-xs text-muted-foreground">No invoices linked yet.</p>
            ) : (
              <div className="divide-y divide-border/60 text-xs">
                {eng.invoices.map((inv) => (
                  <div key={inv.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-mono font-bold text-primary">{inv.invoiceNo}</p>
                      <p className="text-[10.5px] text-muted-foreground">
                        {String(inv.invoiceDate).slice(0, 10)} • Due ₹{Number(inv.balanceDue).toLocaleString("en-IN")}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold">₹{Number(inv.grandTotal).toLocaleString("en-IN")}</p>
                      <StatusBadge status={inv.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <AppPopup
        visible={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Record Installment — ${payTarget?.label || ""}`}
        size="sm"
        footer={
          <>
            <Button
              onClick={async () => {
                if (!payTarget) return;
                try {
                  await payInstMut.mutateAsync({ id: payTarget.id, amountPaid: payAmt, rollShortfallToNext: rollShortfall });
                  toast.success("Installment updated");
                  setPayTarget(null);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Failed");
                }
              }}
              isLoading={payInstMut.isPending}
            >
              Record Payment
            </Button>
            <Button variant="secondary" onClick={() => setPayTarget(null)}>Cancel</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <Label required>Amount Received (₹)</Label>
            <Input type="number" step="0.01" value={payAmt} onChange={(e) => setPayAmt(Number(e.target.value))} />
          </div>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={rollShortfall} onChange={(e) => setRollShortfall(e.target.checked)} className="accent-primary" />
            <span>Roll partial shortfall forward to next installment</span>
          </label>
        </div>
      </AppPopup>
    </div>
  );
}
