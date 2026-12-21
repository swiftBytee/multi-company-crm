"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, ArrowRight, Calendar, CheckCircle2, Clock, CreditCard, ExternalLink, PauseCircle, PlayCircle, RefreshCw,
  Edit3, FileDown, Film, Gift, Globe, Image as ImageIcon, Kanban, LayoutList, ListChecks,
  Lock, Plus, Receipt, RotateCcw, Server, ShieldCheck, Sparkles, UserCheck, UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Tabs } from "@/common/components/Tabs";
import { DetailPageSkeleton } from "@/common/components/Skeleton";
import { AppPopup } from "@/common/components/AppPopup";
import { WorkTabsPanel } from "@/common/components/WorkTabsPanel";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useConfirm } from "@/common/hooks/useConfirm";
import { useRouter } from "next/navigation";
import { useTenantStore } from "@/store/useTenantStore";
import { useDeliverableTasks } from "@/features/services/hooks/useServices";
import {
  useAddDeliverable, useBulkAssignEngagement, useEngagementById,
  useLogDeliverableProgress, useRecordInstallmentPayment,
  useCarryForwardDeliverable, useRenewEngagement, useRescheduleEngagementStart, useUnverifyCycleCommission, useUpdateDeliverable, useUpdateDomainServerMeta, useUpdateEngagementStatus, useVerifyCycleCommission,
  type CycleDeliverableItem,
} from "./hooks/useEngagements";
import { DeliverableProgressCard } from "./components/DeliverableProgressCard";
import { printClientMonthlyDeliveryReport } from "./utils/monthlyReportPrint";

function RadialRing({ pct, size = 76 }: { pct: number; size?: number }) {
  const stroke = 7;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = circ - (clamped / 100) * circ;
  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={clamped === 100 ? "#34d399" : "#60a5fa"} strokeWidth={stroke} strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round" />
      </svg>
      <span className="absolute text-sm font-black text-white font-mono">{clamped}%</span>
    </div>
  );
}

export function EngagementDetailPage({ engagementId }: { engagementId: string }) {
  const qc = useQueryClient();
  const router = useRouter();
  const confirm = useConfirm();
  const { user, activeRole, company } = useTenantStore();
  const isAdmin = Boolean(user?.isSuperAdmin) || activeRole?.slug === "super-admin" || activeRole?.slug === "admin";

  const [mainTab, setMainTab] = React.useState("workboard");
  const [boardView, setBoardView] = React.useState<"checklist" | "kanban" | "detailed">("checklist");

  const { data: eng, isLoading, error } = useEngagementById(engagementId);
  const { data: taskMasters = [] } = useDeliverableTasks();

  const bulkAssignMut = useBulkAssignEngagement();
  const addDeliverableMut = useAddDeliverable();
  const quickLogMut = useLogDeliverableProgress();
  const updateDelMut = useUpdateDeliverable();
  const verifyCycleMut = useVerifyCycleCommission();
  const unverifyCycleMut = useUnverifyCycleCommission();
  const payInstMut = useRecordInstallmentPayment();
  const rescheduleMut = useRescheduleEngagementStart();
  const statusMut = useUpdateEngagementStatus();
  const renewMut = useRenewEngagement();
  const updateMetaMut = useUpdateDomainServerMeta();
  const [renewCycleUnit, setRenewCycleUnit] = React.useState<"MONTHLY" | "QUARTERLY" | "HALF_YEARLY" | "YEARLY">("MONTHLY");
  const [renewBillType, setRenewBillType] = React.useState<"GST" | "NON_GST">("GST");
  const [editMetaOpen, setEditMetaOpen] = React.useState(false);
  const [metaForm, setMetaForm] = React.useState({
    title: "", domainName: "", registrar: "", serverProvider: "", serverIpOrPanel: "",
    sslStatus: "", postFreeRenewalPrice: 0, renewalBillingCycle: "YEARLY" as "YEARLY" | "HALF_YEARLY" | "QUARTERLY" | "MONTHLY", notes: "",
  });
  const carryFwdMut = useCarryForwardDeliverable();

  const [startModalOpen, setStartModalOpen] = React.useState(false);
  const [newStartDt, setNewStartDt] = React.useState("");
  const [renewOpen, setRenewOpen] = React.useState(false);
  const [renewCycles, setRenewCycles] = React.useState(12);
  const [renewPrice, setRenewPrice] = React.useState(0);
  const [renewStart, setRenewStart] = React.useState("");

  const { data: users = [] } = useQuery({
    queryKey: ["rbac-users"], enabled: isAdmin,
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users")).data,
  });
  const { data: teams = [] } = useQuery({
    queryKey: ["rbac-teams"], enabled: isAdmin,
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>("/api/rbac/teams")).data,
  });

  const [selectedCycleId, setSelectedCycleId] = React.useState<string>("");
  const [bulkUserId, setBulkUserId] = React.useState("");
  const [bulkTeamId, setBulkTeamId] = React.useState("");
  const [verifyRemarks, setVerifyRemarks] = React.useState("");

  const [showAddCommit, setShowAddCommit] = React.useState(false);
  const [newTaskMasterId, setNewTaskMasterId] = React.useState("");
  const [newTitle, setNewTitle] = React.useState("");
  const [newTarget, setNewTarget] = React.useState(3);
  const [newUnit, setNewUnit] = React.useState("Nos");
  const [newAssigneeId, setNewAssigneeId] = React.useState("");
  const [newScope, setNewScope] = React.useState<"SINGLE_CYCLE" | "ALL_UNVERIFIED_CYCLES">("ALL_UNVERIFIED_CYCLES");
  const [newInstr, setNewInstr] = React.useState("");

  const [lightboxUrl, setLightboxUrl] = React.useState<string | null>(null);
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

  if (isLoading) return <DetailPageSkeleton />;
  if (error || !eng) return <p className="text-xs text-danger p-8 text-center">{error instanceof Error ? error.message : "Engagement not found"}</p>;

  const activeCycle = eng.serviceCycles.find((c) => c.id === selectedCycleId) ?? eng.serviceCycles[0];
  const allDeliverables = eng.serviceCycles.flatMap((c) => c.deliverables);
  const totalTarget = allDeliverables.reduce((s, d) => s + d.targetCount, 0);
  const totalDone = allDeliverables.reduce((s, d) => s + Math.min(d.completedCount, d.targetCount), 0);
  const overallPct = totalTarget > 0 ? Math.round((totalDone / totalTarget) * 100) : 0;
  const verifiedCyclesCount = eng.serviceCycles.filter((c) => c.commissionVerification?.isVerified).length;

  const cycleDeliverables = activeCycle?.deliverables ?? [];
  const cycleTarget = cycleDeliverables.reduce((s, d) => s + d.targetCount, 0);
  const cycleDone = cycleDeliverables.reduce((s, d) => s + Math.min(d.completedCount, d.targetCount), 0);
  const cyclePct = cycleTarget > 0 ? Math.round((cycleDone / cycleTarget) * 100) : 0;
  const cycleDaysLeft = activeCycle ? Math.ceil((new Date(activeCycle.periodEnd).getTime() - Date.now()) / 86400000) : 0;
  const isCycleVerified = Boolean(activeCycle?.commissionVerification?.isVerified);

  const incompleteDeliverables = cycleDeliverables.filter((d) => d.completedCount < d.targetCount || d.status !== "COMPLETED");
  const canVerifyActiveCycle = Boolean(activeCycle) && !isCycleVerified && cycleDeliverables.length > 0 && incompleteDeliverables.length === 0;

  const totalPaidInstallments = eng.installments.reduce((s, i) => s + Number(i.paidAmount), 0);
  const contractValue = Number(eng.totalContractValue || 0);
  const paidPct = contractValue > 0 ? Math.min(100, Math.round((totalPaidInstallments / contractValue) * 100)) : 0;

  const cycleProofs = cycleDeliverables.flatMap((del) =>
    (del.logs ?? []).flatMap((lg) => {
      const items: Array<{ key: string; deliverableTitle: string; by: string; loggedAt: string; kind: "image" | "video" | "link" | "file"; url: string; label: string; remarks: string | null }> = [];
      if (lg.proofUrl) {
        items.push({ key: `url-${lg.id}`, deliverableTitle: del.title, by: lg.completedBy?.fullName || "Staff", loggedAt: lg.loggedAt, kind: "link", url: lg.proofUrl, label: lg.proofUrl, remarks: lg.remarks });
      }
      for (const f of lg.proofAttachmentsJson ?? []) {
        items.push({ key: `file-${lg.id}-${f.url}`, deliverableTitle: del.title, by: lg.completedBy?.fullName || "Staff", loggedAt: lg.loggedAt, kind: f.mediaType === "image" ? "image" : f.mediaType === "video" ? "video" : "file", url: resolveUploadUrl(f.url), label: f.fileName, remarks: lg.remarks });
      }
      return items;
    })
  );

  const distinctTitles = Array.from(new Set(allDeliverables.map((d) => d.title)));
  const workloadMap = new Map<string, { label: string; tasks: number; target: number; done: number }>();
  for (const d of allDeliverables) {
    const key = d.assignedToUser?.id || (d.assignedTeam ? `team:${d.assignedTeam.id}` : "unassigned");
    const label = d.assignedToUser?.fullName || (d.assignedTeam ? `Team: ${d.assignedTeam.name}` : "Unassigned");
    const cur = workloadMap.get(key) ?? { label, tasks: 0, target: 0, done: 0 };
    cur.tasks += 1;
    cur.target += d.targetCount;
    cur.done += Math.min(d.completedCount, d.targetCount);
    workloadMap.set(key, cur);
  }
  const workloadRows = Array.from(workloadMap.values());

  const handleQuickPlusOne = async (d: CycleDeliverableItem) => {
    try {
      await quickLogMut.mutateAsync({ id: d.id, quantityAdded: 1, remarks: "Quick +1 update" });
      toast.success(`Logged +1 ${d.unitLabel} on ${d.title}`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };

  const handleBulkAssign = async (scope: "cycle" | "all") => {
    if (!bulkUserId && !bulkTeamId) return toast.error("Select a staff member or team pod first");
    try {
      await bulkAssignMut.mutateAsync({ engagementId: eng.id, cycleId: scope === "cycle" ? activeCycle?.id : null, assignedToUserId: bulkUserId || null, assignedTeamId: bulkTeamId || null });
      toast.success(scope === "cycle" ? "Assigned all tasks in this cycle!" : "Assigned all tasks across all cycles!");
    } catch (err) { toast.error(err instanceof Error ? err.message : "Bulk assign failed"); }
  };

  const handleAddCommitment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newTitle.trim().length < 2) return toast.error("Enter a deliverable name");
    try {
      await addDeliverableMut.mutateAsync({
        engagementId: eng.id,
        body: { cycleId: activeCycle?.id || null, applyToScope: newScope, taskMasterId: newTaskMasterId || null, title: newTitle.trim(), targetCount: Math.max(1, Number(newTarget) || 1), unitLabel: newUnit.trim() || "Nos", assignedToUserId: newAssigneeId || null, instructions: newInstr.trim() || null },
      });
      toast.success(`Added '${newTitle.trim()}' (${newTarget} ${newUnit})`);
      setNewTaskMasterId(""); setNewTitle(""); setNewTarget(3); setNewUnit("Nos"); setNewAssigneeId(""); setNewInstr(""); setShowAddCommit(false);
    } catch (err) { toast.error(err instanceof Error ? err.message : "Failed to add deliverable"); }
  };

  const handleVerifyCycle = async () => {
    if (!activeCycle || !canVerifyActiveCycle) return;
    try {
      await verifyCycleMut.mutateAsync({ cycleId: activeCycle.id, remarks: verifyRemarks.trim() || "All deliverables verified 100% completed" });
      toast.success("Cycle verified & commissions marked ELIGIBLE!");
      setVerifyRemarks("");
    } catch (err) { toast.error(err instanceof Error ? err.message : "Verification blocked"); }
  };

  const handleUnverifyCycle = async () => {
    if (!activeCycle) return;
    const ok = await confirm({ title: `Reopen & Unverify ${activeCycle.cycleLabel}?`, message: "Unlocks task updates and cancels unpaid ELIGIBLE commission rows for this cycle.", confirmLabel: "Reopen Cycle" });
    if (!ok) return;
    try {
      await unverifyCycleMut.mutateAsync({ cycleId: activeCycle.id, reason: "Reopened by Admin" });
      toast.success("Cycle reopened!");
    } catch (err) { toast.error(err instanceof Error ? err.message : "Unable to reopen cycle"); }
  };

  const taskOptions = taskMasters.map((t) => ({ value: t.id, label: t.name, badge: t.code, subtitle: `Unit: ${t.defaultUnitLabel}` }));
  const userOptions = users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }));

  const kanbanCols = [
    { id: "PENDING", title: "To Do / Pending", items: cycleDeliverables.filter((d) => d.status === "PENDING"), accent: "border-t-slate-400" },
    { id: "IN_PROGRESS", title: "In Progress", items: cycleDeliverables.filter((d) => d.status === "IN_PROGRESS"), accent: "border-t-blue-500" },
    { id: "COMPLETED", title: "Completed", items: cycleDeliverables.filter((d) => d.status === "COMPLETED"), accent: "border-t-emerald-500" },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-sm bg-gradient-to-r from-[#0A1128] via-[#172a5e] to-[#1d4ed8] text-white p-5 shadow-lg border border-blue-900/50 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-sm bg-white/15 border border-white/20 flex items-center justify-center text-lg font-black shrink-0">
              {eng.client.companyName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <Link href="/engagements" className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-200 hover:text-white mb-0.5">
                <ArrowLeft size={12} /> Back to Subscriptions
              </Link>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black tracking-tight truncate">{eng.client.companyName}</h1>
                <span className="px-2 py-0.5 rounded-sm bg-white/15 font-mono text-[11px] font-bold">{eng.engagementCode}</span>
                {eng.plan && <span className="px-2 py-0.5 rounded-sm bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px] font-bold">{eng.plan.name}</span>}
                {eng.domainOrServerMeta?.isComplimentary && (
                  <span className="px-2 py-0.5 rounded-sm bg-emerald-400/25 border border-emerald-300/50 text-emerald-100 text-[11px] font-extrabold inline-flex items-center gap-1">
                    <Gift size={11} /> COMPLIMENTARY FREE TERM
                  </span>
                )}
              </div>
              <p className="text-xs text-blue-100/90 mt-0.5">
                {eng.service.name} • {String(eng.serviceStartDate).slice(0, 10)} → {String(eng.serviceEndDate).slice(0, 10)} •{" "}
                <Link href={`/clients/${eng.client.id}`} className="underline font-semibold text-white">Client 360° Profile</Link>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <RadialRing pct={cyclePct} />
            <div className="space-y-1 text-right">
              <p className="text-[10.5px] uppercase tracking-wider text-blue-200 font-bold">{activeCycle?.cycleLabel || "Cycle 1"}</p>
              <p className="text-sm font-extrabold font-mono">{cycleDone} / {cycleTarget} Units Done</p>
              <p className="text-[11px] text-blue-200 inline-flex items-center gap-1 justify-end">
                <Clock size={11} />
                {isCycleVerified ? "Cycle Verified" : cycleDaysLeft > 0 ? `${cycleDaysLeft} days left in cycle` : cycleDaysLeft === 0 ? "Cycle ends today" : `${Math.abs(cycleDaysLeft)} days past period`}
              </p>
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-5 text-xs">
            <div><p className="text-[10px] uppercase text-blue-200 font-semibold">Contract Progress</p><p className="font-mono font-bold">{overallPct}% ({totalDone}/{totalTarget}) • {verifiedCyclesCount}/{eng.serviceCycles.length} Verified</p></div>
            <div><p className="text-[10px] uppercase text-blue-200 font-semibold">Collection ({paidPct}%)</p><p className="font-mono font-bold">₹{totalPaidInstallments.toLocaleString("en-IN")} / ₹{contractValue.toLocaleString("en-IN")}</p></div>
            <div><p className="text-[10px] uppercase text-blue-200 font-semibold">Cycle Proofs</p><p className="font-mono font-bold">{cycleProofs.length} Uploaded</p></div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeCycle && (
              <Button size="sm" variant="secondary" onClick={() => printClientMonthlyDeliveryReport(eng, activeCycle, company?.legalName || company?.name)}>
                <FileDown size={13} /> Client Report PDF
              </Button>
            )}
            {isAdmin && (
              <>
                <Button size="sm" variant="secondary" onClick={() => { setNewStartDt(String(eng.serviceStartDate).slice(0, 10)); setStartModalOpen(true); }}>
                  <Calendar size={13} /> Reschedule Start
                </Button>
                <Button size="sm" variant="secondary" onClick={() => statusMut.mutate({ id: eng.id, status: eng.status === "PAUSED" ? "ACTIVE" : "PAUSED" }, { onSuccess: () => toast.success(eng.status === "PAUSED" ? "Subscription resumed" : "Subscription paused") })}>
                  {eng.status === "PAUSED" ? <><PlayCircle size={13} /> Resume</> : <><PauseCircle size={13} /> Pause</>}
                </Button>
                <Button
                  size="sm"
                  variant={eng.domainOrServerMeta?.isComplimentary ? "success" : "secondary"}
                  onClick={() => {
                    const m = eng.domainOrServerMeta;
                    const isFree = Boolean(m?.isComplimentary);
                    const nextUnit = (isFree && m?.renewalBillingCycle ? m.renewalBillingCycle : eng.billingCycle === "ONE_TIME" ? "YEARLY" : eng.billingCycle) as "MONTHLY" | "QUARTERLY" | "HALF_YEARLY" | "YEARLY";
                    setRenewCycleUnit(nextUnit);
                    setRenewBillType(isFree ? "GST" : (eng.billingType === "NON_GST" ? "NON_GST" : "GST"));
                    setRenewCycles(isFree && nextUnit === "YEARLY" ? 1 : (eng.totalServiceCycles || 12));
                    setRenewPrice(isFree && Number(m?.postFreeRenewalPrice || 0) > 0 ? Number(m?.postFreeRenewalPrice) : Number(eng.unitCyclePrice || 0));
                    setRenewStart(String(eng.serviceEndDate).slice(0, 10));
                    setRenewOpen(true);
                  }}
                >
                  <RefreshCw size={13} /> {eng.domainOrServerMeta?.isComplimentary ? "Convert to Paid Renewal" : "Renew Term"}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => { setMainTab("workboard"); setShowAddCommit((v) => !v); }}>
                  <Plus size={13} /> Add Commitment
                </Button>
              </>
            )}
            <Link href={`/invoices?new=1&sourceType=SUBSCRIPTION_DM&clientId=${eng.client.id}&engagementId=${eng.id}`}>
              <Button size="sm" variant="success"><Receipt size={13} /> Generate Invoice</Button>
            </Link>
          </div>
        </div>
      </div>

      {eng.domainOrServerMeta && (eng.domainOrServerMeta.isComplimentary || eng.domainOrServerMeta.domainName || eng.domainOrServerMeta.serverProvider || eng.domainOrServerMeta.offerType) && (
        <div className="card-3d p-4 space-y-3 text-xs border-l-4 border-l-emerald-500">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-extrabold text-sm inline-flex items-center gap-1.5 text-foreground">
                <Server size={15} className="text-emerald-600" />
                {eng.domainOrServerMeta.title || "Domain & Server Hosting Details"}
              </span>
              {eng.domainOrServerMeta.isComplimentary ? (
                <Badge tone="emerald">Complimentary Free Term (₹0)</Badge>
              ) : (
                <Badge tone="blue">Paid Renewal Term</Badge>
              )}
              {eng.domainOrServerMeta.sourceProjectId && (
                <Link href={`/projects/${eng.domainOrServerMeta.sourceProjectId}`} className="text-primary font-mono font-bold hover:underline">
                  From Project: {eng.domainOrServerMeta.sourceProjectCode || "View Project"}
                </Link>
              )}
            </div>
            {isAdmin && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const m = eng.domainOrServerMeta!;
                  setMetaForm({
                    title: m.title || "",
                    domainName: m.domainName || "",
                    registrar: m.registrar || "",
                    serverProvider: m.serverProvider || "",
                    serverIpOrPanel: m.serverIpOrPanel || "",
                    sslStatus: m.sslStatus || "",
                    postFreeRenewalPrice: Number(m.postFreeRenewalPrice || 0),
                    renewalBillingCycle: m.renewalBillingCycle || "YEARLY",
                    notes: m.notes || "",
                  });
                  setEditMetaOpen(true);
                }}
              >
                <Edit3 size={12} /> Edit Infra Details
              </Button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="p-2 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">Domain Name</p><p className="font-mono font-bold mt-0.5 inline-flex items-center gap-1"><Globe size={11} className="text-primary" /> {eng.domainOrServerMeta.domainName || "—"}</p></div>
            <div className="p-2 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">Registrar</p><p className="font-semibold mt-0.5">{eng.domainOrServerMeta.registrar || "—"}</p></div>
            <div className="p-2 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">Server / Cloud</p><p className="font-semibold mt-0.5">{eng.domainOrServerMeta.serverProvider || "—"}</p></div>
            <div className="p-2 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">IP / Panel</p><p className="font-mono mt-0.5">{eng.domainOrServerMeta.serverIpOrPanel || "—"}</p></div>
            <div className="p-2 rounded-sm bg-muted/40 border border-border"><p className="text-[10px] uppercase font-bold text-muted-foreground">SSL Status</p><p className="font-semibold mt-0.5">{eng.domainOrServerMeta.sslStatus || "—"}</p></div>
            <div className="p-2 rounded-sm bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200"><p className="text-[10px] uppercase font-bold text-emerald-700">Post-Free Renewal Rate</p><p className="font-mono font-extrabold text-emerald-700 mt-0.5">₹{Number(eng.domainOrServerMeta.postFreeRenewalPrice || 0).toLocaleString("en-IN")} / {(eng.domainOrServerMeta.renewalBillingCycle || "YEARLY").toLowerCase()}</p></div>
          </div>
          {eng.domainOrServerMeta.notes && <p className="text-[11px] text-muted-foreground"><strong>Notes:</strong> {eng.domainOrServerMeta.notes}</p>}
        </div>
      )}

      <div className="card-3d p-3 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground mr-1 inline-flex items-center gap-1"><Calendar size={12} /> Cycles:</span>
        {eng.serviceCycles.map((cyc) => {
          const cT = cyc.deliverables.reduce((s, d) => s + d.targetCount, 0);
          const cD = cyc.deliverables.reduce((s, d) => s + Math.min(d.completedCount, d.targetCount), 0);
          const cP = cT > 0 ? Math.round((cD / cT) * 100) : 0;
          const isSel = cyc.id === activeCycle?.id;
          const isVer = Boolean(cyc.commissionVerification?.isVerified);
          return (
            <button key={cyc.id} type="button" onClick={() => setSelectedCycleId(cyc.id)} className={`px-3 py-1.5 rounded-sm border text-left transition-all cursor-pointer ${isSel ? "bg-primary text-white border-primary shadow-sm" : "bg-surface text-foreground border-border hover:border-primary/60"}`}>
              <div className="flex items-center gap-1.5 text-xs font-extrabold">
                <span>{cyc.cycleLabel}</span>
                {isVer && <CheckCircle2 size={12} className={isSel ? "text-emerald-200" : "text-emerald-600"} />}
                <span className={`font-mono text-[10.5px] ${isSel ? "text-blue-100" : "text-muted-foreground"}`}>{cP}%</span>
              </div>
            </button>
          );
        })}
      </div>

      <Tabs
        activeTab={mainTab}
        onChange={setMainTab}
        tabs={[
          { id: "workboard", label: `Deliverables Board (${cycleDeliverables.length})` },
          { id: "proofs", label: `Visual Proof Gallery (${cycleProofs.length})` },
          { id: "matrix", label: `All-Cycles Matrix (${eng.serviceCycles.length})` },
          { id: "billing", label: `Billing & Installments (${eng.installments.length})` },
          { id: "team", label: `Team & Commissions (${workloadRows.length})` },
          { id: "tasks-list", label: `Tasks List (${eng.tasks?.length ?? 0})` },
          { id: "tasks-kanban", label: "Tasks Kanban" },
          { id: "gantt", label: "Gantt" },
          { id: "notes", label: "Notes" },
          { id: "files", label: "Files" },
          { id: "comments", label: "Comments" },
          { id: "timesheets", label: "Timesheets" },
          { id: "expenses", label: `Expenses (${eng.expenses?.length ?? 0})` },
        ]}
      />

      {["tasks-list", "tasks-kanban", "gantt", "notes", "files", "comments", "timesheets", "expenses"].includes(mainTab) && (
        <WorkTabsPanel
          activeTab={mainTab as "tasks-list" | "tasks-kanban" | "gantt" | "notes" | "files" | "comments" | "timesheets" | "expenses"}
          entityType="ENGAGEMENT"
          entityId={eng.id}
          branchId={eng.branch?.id || ""}
          tasks={eng.tasks ?? []}
          ganttItems={eng.serviceCycles.map((c) => {
            const t = c.deliverables.reduce((s, d) => s + d.targetCount, 0);
            const d = c.deliverables.reduce((s, x) => s + Math.min(x.completedCount, x.targetCount), 0);
            return { id: c.id, title: c.cycleLabel, startDate: c.periodStart, endDate: c.periodEnd, progressPct: t > 0 ? Math.round((d / t) * 100) : c.commissionVerification?.isVerified ? 100 : 0, status: c.commissionVerification?.isVerified ? "VERIFIED" : c.status };
          })}
          expenses={eng.expenses ?? []}
          users={users}
          onInvalidate={() => { qc.invalidateQueries({ queryKey: ["erp-engagement-detail", eng.id] }); }}
        />
      )}

      {mainTab === "workboard" && (
        <div className="space-y-4">
          {isAdmin && showAddCommit && (
            <form onSubmit={handleAddCommitment} className="card-3d p-4 border-blue-300 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-extrabold uppercase tracking-wider text-primary inline-flex items-center gap-1.5"><Sparkles size={13} /> Add Plan Deliverable Commitment</p>
                <Button size="sm" variant="ghost" onClick={() => setShowAddCommit(false)}>Close</Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
                <div className="lg:col-span-2">
                  <Label>Pick from Task Catalog</Label>
                  <SearchableSelect options={taskOptions} value={newTaskMasterId} placeholder="Search Reels, Shorts, Meta Ads..." onChange={(val) => { setNewTaskMasterId(val); const t = taskMasters.find((x) => x.id === val); if (t) { setNewTitle(t.name); setNewUnit(t.defaultUnitLabel || "Nos"); } }} />
                </div>
                <div className="lg:col-span-2"><Label required>Deliverable Title</Label><Input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="e.g. Instagram Reels" /></div>
                <div><Label required>Target</Label><Input type="number" min={1} value={newTarget} onChange={(e) => setNewTarget(Math.max(1, Number(e.target.value) || 1))} /></div>
                <div><Label required>Unit</Label><Input value={newUnit} onChange={(e) => setNewUnit(e.target.value)} placeholder="Reels" /></div>
                <div className="lg:col-span-2"><Label>Assign Staff</Label><SearchableSelect options={userOptions} value={newAssigneeId} onChange={setNewAssigneeId} placeholder="Pick assignee..." /></div>
                <div className="lg:col-span-2">
                  <Label>Apply To</Label>
                  <SearchableSelect isClearable={false} value={newScope} onChange={(v) => setNewScope(v as "SINGLE_CYCLE" | "ALL_UNVERIFIED_CYCLES")} options={[{ value: "ALL_UNVERIFIED_CYCLES", label: "All Open Cycles (Recurring Plan)" }, { value: "SINGLE_CYCLE", label: `Only ${activeCycle?.cycleLabel || "This Cycle"}` }]} />
                </div>
                <div className="lg:col-span-2"><Label>Brief / Instructions</Label><Input value={newInstr} onChange={(e) => setNewInstr(e.target.value)} placeholder="Optional guidelines..." /></div>
              </div>
              <div className="flex justify-end"><Button type="submit" size="sm" isLoading={addDeliverableMut.isPending}><Plus size={13} /> Save Commitment</Button></div>
            </form>
          )}

          <div className="card-3d p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-sm border border-border bg-muted/40 p-0.5">
              {[
                { id: "checklist" as const, label: "Fast Checklist", icon: ListChecks },
                { id: "kanban" as const, label: "Kanban Board", icon: Kanban },
                { id: "detailed" as const, label: "Detailed & Proofs", icon: LayoutList },
              ].map((m) => {
                const Icon = m.icon;
                return (
                  <button key={m.id} type="button" onClick={() => setBoardView(m.id)} className={`px-3 py-1.5 rounded-sm text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${boardView === m.id ? "bg-primary text-white shadow-2xs" : "text-muted-foreground hover:text-foreground"}`}>
                    <Icon size={13} /> {m.label}
                  </button>
                );
              })}
            </div>

            {isCycleVerified ? (
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="emerald"><CheckCircle2 size={12} /> Verified &amp; Commission Released</Badge>
                {isAdmin && <Button size="sm" variant="secondary" onClick={handleUnverifyCycle} isLoading={unverifyCycleMut.isPending}><RotateCcw size={12} /> Reopen Cycle</Button>}
              </div>
            ) : isAdmin ? (
              canVerifyActiveCycle ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Input value={verifyRemarks} onChange={(e) => setVerifyRemarks(e.target.value)} placeholder="Verification note..." className="w-48 h-8" />
                  <Button size="sm" variant="success" onClick={handleVerifyCycle} isLoading={verifyCycleMut.isPending}><ShieldCheck size={13} /> Verify 100% &amp; Release Commission</Button>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-semibold">
                  <Lock size={13} /> Verification Locked ({incompleteDeliverables.length} incomplete commitment{incompleteDeliverables.length === 1 ? "" : "s"})
                </div>
              )
            ) : null}
          </div>

          {cycleDeliverables.length === 0 ? (
            <div className="card-3d p-10 text-center space-y-2">
              <p className="text-xs text-muted-foreground">No deliverable commitments in {activeCycle?.cycleLabel || "this cycle"}.</p>
              {isAdmin && <Button size="sm" onClick={() => setShowAddCommit(true)}><Plus size={13} /> Add Deliverable Commitment</Button>}
            </div>
          ) : boardView === "checklist" ? (
            <div className="card-3d overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted border-b border-border">
                  <tr>
                    <th className="p-2.5 text-left">Deliverable Commitment</th>
                    <th className="p-2.5 text-left">Assignee</th>
                    <th className="p-2.5 text-left min-w-[170px]">Progress</th>
                    <th className="p-2.5 text-center">Proofs</th>
                    <th className="p-2.5 text-center">Status</th>
                    <th className="p-2.5 text-right">Quick Update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {cycleDeliverables.map((d) => {
                    const p = Math.min(100, Math.round((d.completedCount / Math.max(1, d.targetCount)) * 100));
                    const pCount = (d.logs ?? []).reduce((acc, l) => acc + (l.proofUrl ? 1 : 0) + (l.proofAttachmentsJson?.length ?? 0), 0);
                    return (
                      <tr key={d.id} className="hover:bg-primary/[0.02]">
                        <td className="p-2.5">
                          <p className="font-bold text-foreground">{d.title}</p>
                          <p className="text-[10.5px] text-muted-foreground font-mono">Due {d.dueDate ? String(d.dueDate).slice(0, 10) : "—"}{d.instructions ? ` • ${d.instructions}` : ""}</p>
                        </td>
                        <td className="p-2.5">
                          {d.assignedToUser ? <Badge tone="blue"><UserCheck size={10} /> {d.assignedToUser.fullName}</Badge> : d.assignedTeam ? <Badge tone="purple">Team: {d.assignedTeam.name}</Badge> : <Badge tone="amber">Unassigned</Badge>}
                        </td>
                        <td className="p-2.5">
                          <div className="space-y-1">
                            <div className="flex justify-between font-mono text-[11px] font-bold"><span>{d.completedCount} / {d.targetCount} {d.unitLabel}</span><span className="text-primary">{p}%</span></div>
                            <div className="h-1.5 rounded-sm bar-groove-3d overflow-hidden"><div style={{ width: `${p}%` }} className={`h-full ${p === 100 ? "bg-emerald-500" : "bg-blue-600"}`} /></div>
                          </div>
                        </td>
                        <td className="p-2.5 text-center"><Badge tone={pCount > 0 ? "emerald" : "slate"}>{pCount} proof{pCount === 1 ? "" : "s"}</Badge></td>
                        <td className="p-2.5 text-center"><StatusBadge status={d.status} /></td>
                        <td className="p-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {!isCycleVerified && d.completedCount < d.targetCount && (
                              <Button size="sm" variant="success" onClick={() => handleQuickPlusOne(d)} isLoading={quickLogMut.isPending}>+1 Done</Button>
                            )}
                            {isAdmin && !isCycleVerified && d.completedCount < d.targetCount && activeCycle && activeCycle.cycleNumber < eng.serviceCycles.length && (
                              <Button size="sm" variant="secondary" title="Carry forward remaining units to next month" onClick={async () => { const ok = await confirm({ title: `Carry forward ${d.targetCount - d.completedCount} ${d.unitLabel} to next cycle?`, message: "Current month target adjusts to completed count and remaining units move to next month.", confirmLabel: "Carry Forward" }); if (ok) { try { await carryFwdMut.mutateAsync({ id: d.id }); toast.success("Carried forward to next cycle!"); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } } }}>
                                <ArrowRight size={12} /> Carry Fwd
                              </Button>
                            )}
                            <Button size="sm" variant="secondary" onClick={() => setBoardView("detailed")}>Proof / Edit</Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : boardView === "kanban" ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {kanbanCols.map((col) => (
                <div key={col.id} className={`card-3d border-t-4 ${col.accent} p-3 space-y-2.5`}>
                  <div className="flex items-center justify-between pb-2 border-b border-border">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider">{col.title}</h3>
                    <Badge tone="slate">{col.items.length}</Badge>
                  </div>
                  {col.items.length === 0 ? <p className="text-[11px] text-muted-foreground text-center py-6">No items here</p> : col.items.map((d) => {
                    const p = Math.min(100, Math.round((d.completedCount / Math.max(1, d.targetCount)) * 100));
                    return (
                      <div key={d.id} className="p-3 rounded-sm border border-border bg-surface space-y-2 text-xs">
                        <div className="flex justify-between items-start gap-2"><p className="font-bold text-foreground">{d.title}</p><span className="font-mono font-extrabold text-primary shrink-0">{d.completedCount}/{d.targetCount}</span></div>
                        <div className="h-1.5 rounded-sm bar-groove-3d overflow-hidden"><div style={{ width: `${p}%` }} className={`h-full ${p === 100 ? "bg-emerald-500" : "bg-blue-600"}`} /></div>
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                          <span className="text-[10.5px] text-muted-foreground truncate">{d.assignedToUser?.fullName || d.assignedTeam?.name || "Unassigned"}</span>
                          {!isCycleVerified && (
                            <div className="flex gap-1">
                              {d.status === "PENDING" && <Button size="sm" variant="secondary" className="h-6 px-2 text-[10.5px]" onClick={() => updateDelMut.mutate({ id: d.id, body: { status: "IN_PROGRESS" } })}>Start</Button>}
                              {d.completedCount < d.targetCount && <Button size="sm" variant="success" className="h-6 px-2 text-[10.5px]" onClick={() => handleQuickPlusOne(d)}>+1</Button>}
                              <Button size="sm" variant="ghost" className="h-6 px-2 text-[10.5px]" onClick={() => setBoardView("detailed")}>Proof</Button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {cycleDeliverables.map((del) => (
                <DeliverableProgressCard key={del.id} deliverable={del} canAssign={isAdmin} users={users} teams={teams} cycleVerified={isCycleVerified} />
              ))}
            </div>
          )}
        </div>
      )}

      {mainTab === "proofs" && (
        cycleProofs.length === 0 ? (
          <div className="card-3d p-10 text-center text-xs text-muted-foreground">No screenshots, videos, or live proof URLs submitted for {activeCycle?.cycleLabel || "this cycle"} yet.</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {cycleProofs.map((pf) => (
              <div key={pf.key} className="card-3d overflow-hidden flex flex-col justify-between">
                {pf.kind === "image" ? (
                  <button type="button" onClick={() => setLightboxUrl(pf.url)} className="block w-full bg-slate-950/5 cursor-pointer">
                    <img src={pf.url} alt={pf.label} className="w-full h-44 object-cover" />
                  </button>
                ) : pf.kind === "video" ? (
                  <video controls preload="metadata" src={pf.url} className="w-full h-44 bg-black" />
                ) : (
                  <div className="h-28 bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-slate-900 dark:to-slate-800 flex flex-col items-center justify-center p-4 text-center">
                    {pf.kind === "link" ? <ExternalLink size={24} className="text-primary mb-1" /> : <Film size={24} className="text-purple-600 mb-1" />}
                    <a href={pf.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-primary hover:underline break-all line-clamp-2">{pf.label}</a>
                  </div>
                )}
                <div className="p-3 space-y-1 text-xs border-t border-border">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-foreground truncate">{pf.deliverableTitle}</span>
                    <Badge tone={pf.kind === "image" ? "blue" : pf.kind === "video" ? "purple" : "emerald"}>{pf.kind === "image" ? <ImageIcon size={10} /> : null} {pf.kind.toUpperCase()}</Badge>
                  </div>
                  <p className="text-[10.5px] text-muted-foreground">By {pf.by} • {new Date(pf.loggedAt).toLocaleString()}</p>
                  {pf.remarks && <p className="text-[11px] text-foreground/80 line-clamp-2">{pf.remarks}</p>}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {mainTab === "matrix" && (
        <div className="card-3d overflow-x-auto">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <h2 className="text-sm font-extrabold">Full Contract Matrix ({distinctTitles.length} Commitments × {eng.serviceCycles.length} Cycles)</h2>
            <Badge tone="blue">{totalDone} / {totalTarget} Delivered ({overallPct}%)</Badge>
          </div>
          {distinctTitles.length === 0 ? <p className="p-8 text-center text-xs text-muted-foreground">No deliverable commitments configured yet.</p> : (
            <table className="w-full text-xs">
              <thead className="bg-muted border-b border-border">
                <tr>
                  <th className="p-2.5 text-left sticky left-0 bg-muted z-10 min-w-[200px]">Deliverable Commitment</th>
                  {eng.serviceCycles.map((c) => (
                    <th key={c.id} className="p-2.5 text-center min-w-[85px]">
                      <button type="button" onClick={() => { setSelectedCycleId(c.id); setMainTab("workboard"); }} className="font-bold text-primary hover:underline cursor-pointer">M{c.cycleNumber}</button>
                      <div className="text-[9.5px] font-normal text-muted-foreground">{c.commissionVerification?.isVerified ? "Verified" : "Open"}</div>
                    </th>
                  ))}
                  <th className="p-2.5 text-right font-extrabold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {distinctTitles.map((title) => {
                  let rowDone = 0, rowTarget = 0;
                  return (
                    <tr key={title} className="hover:bg-primary/[0.02]">
                      <td className="p-2.5 font-bold sticky left-0 bg-surface">{title}</td>
                      {eng.serviceCycles.map((c) => {
                        const match = c.deliverables.find((d) => d.title === title);
                        if (!match) return <td key={c.id} className="p-2.5 text-center text-muted-foreground">—</td>;
                        rowDone += Math.min(match.completedCount, match.targetCount);
                        rowTarget += match.targetCount;
                        const ok = match.completedCount >= match.targetCount;
                        return <td key={c.id} className="p-2.5 text-center font-mono"><Badge tone={ok ? "emerald" : match.completedCount > 0 ? "blue" : "slate"}>{match.completedCount}/{match.targetCount}</Badge></td>;
                      })}
                      <td className="p-2.5 text-right font-mono font-extrabold text-primary">{rowDone}/{rowTarget}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {mainTab === "billing" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="card-3d overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <h3 className="text-sm font-extrabold inline-flex items-center gap-1.5"><CreditCard size={14} className="text-primary" /> Payment Installments ({eng.installments.length})</h3>
              <Badge tone="purple">{eng.scheduleMode.replaceAll("_", " ")}</Badge>
            </div>
            {eng.installments.length === 0 ? <p className="p-6 text-xs text-muted-foreground text-center">No installments scheduled.</p> : (
              <table className="w-full text-xs">
                <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Installment</th><th className="p-2.5 text-left">Due</th><th className="p-2.5 text-right">Paid / Total</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Action</th></tr></thead>
                <tbody className="divide-y divide-border/70">
                  {eng.installments.map((ins) => {
                    const due = Math.max(0, Number(ins.totalAmount) - Number(ins.paidAmount));
                    return (
                      <tr key={ins.id}>
                        <td className="p-2.5"><p className="font-bold">{ins.label}</p>{ins.invoice && <p className="text-[10px] font-mono text-primary">Inv: {ins.invoice.invoiceNo}</p>}</td>
                        <td className="p-2.5 font-mono">{String(ins.dueDate).slice(0, 10)}</td>
                        <td className="p-2.5 text-right font-mono font-semibold">₹{Number(ins.paidAmount).toLocaleString("en-IN")} / ₹{Number(ins.totalAmount).toLocaleString("en-IN")}</td>
                        <td className="p-2.5 text-center"><StatusBadge status={ins.status} /></td>
                        <td className="p-2.5 text-right">{isAdmin && due > 0 && <Button size="sm" variant="secondary" onClick={() => { setPayTarget({ id: ins.id, label: ins.label, due }); setPayAmt(due); }}>Pay</Button>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <div className="card-3d overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <h3 className="text-sm font-extrabold">Linked Invoices ({eng.invoices?.length ?? 0})</h3>
              <Link href={`/invoices?new=1&sourceType=SUBSCRIPTION_DM&clientId=${eng.client.id}&engagementId=${eng.id}`}><Button size="sm" variant="secondary"><Receipt size={12} /> New Invoice</Button></Link>
            </div>
            {!eng.invoices?.length ? <p className="p-6 text-xs text-muted-foreground text-center">No invoices linked yet.</p> : (
              <table className="w-full text-xs">
                <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Invoice No</th><th className="p-2.5 text-left">Date</th><th className="p-2.5 text-right">Total / Due</th><th className="p-2.5 text-center">Status</th></tr></thead>
                <tbody className="divide-y divide-border/70">
                  {eng.invoices.map((inv) => (
                    <tr key={inv.id}><td className="p-2.5 font-mono font-bold"><Link href={`/invoices/${inv.id}`} className="text-primary hover:underline">{inv.invoiceNo}</Link></td><td className="p-2.5 font-mono">{String(inv.invoiceDate).slice(0, 10)}</td><td className="p-2.5 text-right"><p className="font-bold">₹{Number(inv.grandTotal).toLocaleString("en-IN")}</p><p className="text-[10.5px] text-rose-600">Due: ₹{Number(inv.balanceDue).toLocaleString("en-IN")}</p></td><td className="p-2.5 text-center"><StatusBadge status={inv.status} /></td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {mainTab === "team" && (
        <div className="space-y-4">
          {isAdmin && (
            <div className="card-3d p-4 grid grid-cols-1 lg:grid-cols-[1fr_1fr_auto] gap-3 items-end">
              <div><Label>Bulk Assign Staff Member</Label><SearchableSelect options={userOptions} value={bulkUserId} onChange={setBulkUserId} placeholder="Pick delivery executive..." /></div>
              <div><Label>Or Bulk Assign Team Pod</Label><SearchableSelect options={teams.map((t) => ({ value: t.id, label: t.name }))} value={bulkTeamId} onChange={setBulkTeamId} placeholder="Pick team pod..." /></div>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => handleBulkAssign("cycle")} isLoading={bulkAssignMut.isPending}><UserPlus size={12} /> Assign {activeCycle?.cycleLabel || "Cycle"}</Button>
                <Button size="sm" onClick={() => handleBulkAssign("all")} isLoading={bulkAssignMut.isPending}><UserPlus size={12} /> Assign All Cycles</Button>
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card-3d overflow-hidden">
              <div className="px-4 py-3 border-b border-border"><h3 className="text-sm font-extrabold">Assignee Workload Summary</h3></div>
              <table className="w-full text-xs">
                <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Staff / Team</th><th className="p-2.5 text-center">Deliverables</th><th className="p-2.5 text-center">Units Done</th><th className="p-2.5 text-right">Completion</th></tr></thead>
                <tbody className="divide-y divide-border/70">
                  {workloadRows.map((w) => {
                    const p = w.target > 0 ? Math.round((w.done / w.target) * 100) : 0;
                    return <tr key={w.label}><td className="p-2.5 font-bold">{w.label}</td><td className="p-2.5 text-center">{w.tasks}</td><td className="p-2.5 text-center font-mono">{w.done} / {w.target}</td><td className="p-2.5 text-right"><Badge tone={p === 100 ? "emerald" : "blue"}>{p}%</Badge></td></tr>;
                  })}
                </tbody>
              </table>
            </div>
            <div className="card-3d overflow-hidden">
              <div className="px-4 py-3 border-b border-border"><h3 className="text-sm font-extrabold">Recurring Cycle Commissions ({eng.earnings?.length ?? 0})</h3></div>
              {!eng.earnings?.length ? <p className="p-6 text-xs text-muted-foreground text-center">Verify a 100% completed cycle on the Board tab to release commissions.</p> : (
                <table className="w-full text-xs">
                  <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Earner</th><th className="p-2.5 text-right">Earned</th><th className="p-2.5 text-center">Status</th></tr></thead>
                  <tbody className="divide-y divide-border/70">
                    {eng.earnings.map((e) => (
                      <tr key={e.id}><td className="p-2.5"><p className="font-bold">{e.user.fullName}</p><p className="text-[10.5px] text-muted-foreground">{e.roleLabel}</p></td><td className="p-2.5 text-right font-extrabold text-emerald-600">₹{Number(e.earnedAmount).toLocaleString("en-IN")}</td><td className="p-2.5 text-center"><StatusBadge status={e.status} /></td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      <AppPopup visible={Boolean(lightboxUrl)} onClose={() => setLightboxUrl(null)} title="Proof Screenshot Preview" size="xl">
        {lightboxUrl && (
          <div className="flex flex-col items-center gap-3">
            <img src={lightboxUrl} alt="Proof" className="max-h-[70vh] object-contain rounded-sm border border-border" />
            <a href={lightboxUrl} target="_blank" rel="noreferrer" className="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1">Open Original File <ExternalLink size={12} /></a>
          </div>
        )}
      </AppPopup>

      <AppPopup visible={startModalOpen} onClose={() => setStartModalOpen(false)} title="Reschedule / Activate Service Start Date" subtitle="Automatically shifts all unverified cycles, deliverable due dates, contract expiry & renewal alerts." size="sm" footer={<><Button size="sm" isLoading={rescheduleMut.isPending} onClick={async () => { try { await rescheduleMut.mutateAsync({ id: eng.id, serviceStartDate: newStartDt }); toast.success("Service start date & open cycles rescheduled!"); setStartModalOpen(false); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>Update Start Date</Button><Button size="sm" variant="secondary" onClick={() => setStartModalOpen(false)}>Cancel</Button></>}>
        <div><Label required>Actual Service Start Date</Label><Input type="date" value={newStartDt} onChange={(e) => setNewStartDt(e.target.value)} /></div>
      </AppPopup>

      <AppPopup
        visible={renewOpen}
        onClose={() => setRenewOpen(false)}
        title={eng.domainOrServerMeta?.isComplimentary ? `Convert Free Term to Paid Renewal — ${eng.engagementCode}` : `Renew Subscription — ${eng.engagementCode}`}
        subtitle="Clones service, domain/server specs & assignees into a paid renewal term ready for invoicing."
        size="sm"
        footer={
          <>
            <Button
              size="sm"
              variant="success"
              isLoading={renewMut.isPending}
              onClick={async () => {
                try {
                  const created = await renewMut.mutateAsync({
                    id: eng.id,
                    body: {
                      serviceStartDate: renewStart,
                      totalServiceCycles: renewCycles,
                      unitCyclePrice: renewPrice,
                      billingCycle: renewCycleUnit,
                      billingType: renewBillType,
                    },
                  });
                  toast.success(`Paid renewal ${created.engagementCode} created!`);
                  setRenewOpen(false);
                  router.push(`/engagements/${created.id}`);
                } catch (e) { toast.error(e instanceof Error ? e.message : "Renew failed"); }
              }}
            >
              Create Paid Renewal
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setRenewOpen(false)}>Cancel</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div><Label required>Renewal Start Date</Label><Input type="date" value={renewStart} onChange={(e) => setRenewStart(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label required>Billing Cycle</Label>
              <select value={renewCycleUnit} onChange={(e) => setRenewCycleUnit(e.target.value as "MONTHLY" | "QUARTERLY" | "HALF_YEARLY" | "YEARLY")} className="inputField">
                <option value="YEARLY">Yearly</option>
                <option value="HALF_YEARLY">Half-Yearly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="MONTHLY">Monthly</option>
              </select>
            </div>
            <div>
              <Label required>Tax Mode</Label>
              <select value={renewBillType} onChange={(e) => setRenewBillType(e.target.value as "GST" | "NON_GST")} className="inputField">
                <option value="GST">GST</option>
                <option value="NON_GST">Non-GST</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label required>No. of Cycles</Label><Input type="number" min={1} value={renewCycles} onChange={(e) => setRenewCycles(Number(e.target.value))} /></div>
            <div><Label required>Rate per Cycle (₹)</Label><Input type="number" min={0} value={renewPrice} onChange={(e) => setRenewPrice(Number(e.target.value))} /></div>
          </div>
        </div>
      </AppPopup>

      <AppPopup
        visible={editMetaOpen}
        onClose={() => setEditMetaOpen(false)}
        title={`Edit Domain & Server Specs — ${eng.engagementCode}`}
        size="md"
        footer={
          <>
            <Button
              size="sm"
              isLoading={updateMetaMut.isPending}
              onClick={async () => {
                try {
                  await updateMetaMut.mutateAsync({ id: eng.id, body: metaForm });
                  toast.success("Domain & server details updated");
                  setEditMetaOpen(false);
                } catch (e) { toast.error(e instanceof Error ? e.message : "Update failed"); }
              }}
            >
              Save Details
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setEditMetaOpen(false)}>Cancel</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2"><Label>Offer / Service Title</Label><Input value={metaForm.title} onChange={(e) => setMetaForm({ ...metaForm, title: e.target.value })} /></div>
          <div><Label>Domain Name</Label><Input value={metaForm.domainName} onChange={(e) => setMetaForm({ ...metaForm, domainName: e.target.value })} /></div>
          <div><Label>Registrar</Label><Input value={metaForm.registrar} onChange={(e) => setMetaForm({ ...metaForm, registrar: e.target.value })} /></div>
          <div><Label>Server Provider</Label><Input value={metaForm.serverProvider} onChange={(e) => setMetaForm({ ...metaForm, serverProvider: e.target.value })} /></div>
          <div><Label>Server IP / Panel</Label><Input value={metaForm.serverIpOrPanel} onChange={(e) => setMetaForm({ ...metaForm, serverIpOrPanel: e.target.value })} className="font-mono" /></div>
          <div><Label>SSL Status</Label><Input value={metaForm.sslStatus} onChange={(e) => setMetaForm({ ...metaForm, sslStatus: e.target.value })} /></div>
          <div><Label>Post-Free Renewal Rate (₹)</Label><Input type="number" min={0} value={metaForm.postFreeRenewalPrice} onChange={(e) => setMetaForm({ ...metaForm, postFreeRenewalPrice: Number(e.target.value) })} /></div>
          <div>
            <Label>Renewal Cycle</Label>
            <select value={metaForm.renewalBillingCycle} onChange={(e) => setMetaForm({ ...metaForm, renewalBillingCycle: e.target.value as "YEARLY" | "HALF_YEARLY" | "QUARTERLY" | "MONTHLY" })} className="inputField">
              <option value="YEARLY">Yearly</option>
              <option value="HALF_YEARLY">Half-Yearly</option>
              <option value="QUARTERLY">Quarterly</option>
              <option value="MONTHLY">Monthly</option>
            </select>
          </div>
          <div className="sm:col-span-2"><Label>Notes</Label><Input value={metaForm.notes} onChange={(e) => setMetaForm({ ...metaForm, notes: e.target.value })} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`Record Installment — ${payTarget?.label || ""}`} size="sm" footer={<><Button onClick={async () => { if (!payTarget) return; try { await payInstMut.mutateAsync({ id: payTarget.id, amountPaid: payAmt, rollShortfallToNext: rollShortfall }); toast.success("Installment updated"); setPayTarget(null); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }} isLoading={payInstMut.isPending}>Record Payment</Button><Button variant="secondary" onClick={() => setPayTarget(null)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Amount Received (₹)</Label><Input type="number" step="0.01" value={payAmt} onChange={(e) => setPayAmt(Number(e.target.value))} /></div>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer"><input type="checkbox" checked={rollShortfall} onChange={(e) => setRollShortfall(e.target.checked)} className="accent-primary" /><span>Roll partial shortfall forward to next installment</span></label>
        </div>
      </AppPopup>
    </div>
  );
}
