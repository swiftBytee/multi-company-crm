"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  DollarSign,
  ExternalLink,
  FolderKanban,
  Gift,
  Globe,
  ListChecks,
  Lock,
  Plus,
  Receipt,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { KpiCard } from "@/common/components/KpiCard";
import { DetailPageSkeleton } from "@/common/components/Skeleton";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { AppPopup } from "@/common/components/AppPopup";
import { Tabs } from "@/common/components/Tabs";
import { UserAvatar } from "@/common/components/UserAvatar";
import { WorkTabsPanel } from "@/common/components/WorkTabsPanel";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";
import { CompleteProjectModal } from "./components/CompleteProjectModal";
import {
  useAddMilestone,
  useAssignProject,
  useCreateTask,
  useDeleteMilestone,
  useProjectById,
  useSetupProjectCommissions,
  useToggleMilestone,
  useUnassignProject,
  useCreateProjectAddon,
  useDeleteProjectAddon,
  useGenerateProjectAddonInvoice,
  useUpdateProjectStatus,
  useUpdateTaskStatus,
} from "./hooks/useProjects";

const TASK_FLOW: Record<string, string> = {
  TODO: "IN_PROGRESS",
  IN_PROGRESS: "REVIEW",
  REVIEW: "DONE",
};

export function ProjectDetailPage({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const { user, activeRole } = useTenantStore();
  const [projTab, setProjTab] = useState("overview");
  const [addonTitle, setAddonTitle] = useState("");
  const [addonDesc, setAddonDesc] = useState("");
  const [addonAmount, setAddonAmount] = useState("");
  const [addonBillingType, setAddonBillingType] = useState<"GST" | "NON_GST">("GST");
  const [addonGstRate, setAddonGstRate] = useState("18");
  const [addonSendNow, setAddonSendNow] = useState(true);
  const createAddonMut = useCreateProjectAddon();
  const deleteAddonMut = useDeleteProjectAddon();
  const genAddonInvMut = useGenerateProjectAddonInvoice();
  const isClient = Boolean(user?.linkedClientId);
  const isAdmin =
    Boolean(user?.isSuperAdmin) ||
    activeRole?.slug === "super-admin" ||
    activeRole?.slug === "admin";

  const { data: project, isLoading, error } = useProjectById(projectId);
  const addMilestoneMut = useAddMilestone();
  const toggleMilestoneMut = useToggleMilestone();
  const deleteMilestoneMut = useDeleteMilestone();
  const createTaskMut = useCreateTask();
  const taskStatusMut = useUpdateTaskStatus();
  const assignMut = useAssignProject();
  const unassignMut = useUnassignProject();
  const commMut = useSetupProjectCommissions();
  const statusMut = useUpdateProjectStatus();

  const { data: users = [] } = useQuery({
    queryKey: ["rbac-users"],
    enabled: isAdmin,
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users", { all: "true" })).data,
  });
  const { data: teams = [] } = useQuery({
    queryKey: ["rbac-teams"],
    enabled: isAdmin,
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>("/api/rbac/teams", { all: "true" })).data,
  });

  // Inline Milestone composer
  const [msTitle, setMsTitle] = useState("");
  const [msDue, setMsDue] = useState("");

  // Inline Task composer
  const [taskTitle, setTaskTitle] = useState("");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [taskPriority, setTaskPriority] = useState("HIGH");

  // Inline Team assignment
  const [assignUserId, setAssignUserId] = useState("");
  const [assignTeamId, setAssignTeamId] = useState("");
  const [assignRole, setAssignRole] = useState("Developer");

  // Unassign with mandatory reason modal
  const [unassignId, setUnassignId] = useState<string | null>(null);
  const [unassignReason, setUnassignReason] = useState("");

  // Inline Commission setup
  const [showCommForm, setShowCommForm] = useState(false);
  const [commUserId, setCommUserId] = useState("");
  const [commRoleLabel, setCommRoleLabel] = useState("Lead Developer");
  const [commBasis, setCommBasis] = useState<string>("");
  const [commRate, setCommRate] = useState<string>("15");

  // Complete Project + Complimentary Free Offers Modal
  const [completeModalMode, setCompleteModalMode] = useState<"complete" | "add-offer" | null>(null);

  // Live URL / Repo inline edit
  const [liveUrl, setLiveUrl] = useState("");
  useEffect(() => {
    if (project?.repoOrLiveUrl !== undefined) setLiveUrl(project.repoOrLiveUrl || "");
  }, [project?.repoOrLiveUrl]);

  if (isLoading) return <DetailPageSkeleton />;
  if (error || !project) return <p className="text-xs text-danger p-8 text-center">{error instanceof Error ? error.message : "Project not found"}</p>;

  const milestones = project.milestones ?? [];
  const doneMilestones = milestones.filter((m) => m.isCompleted).length;
  const pendingMilestones = milestones.length - doneMilestones;
  const activeAssignments = project.assignments.filter((a) => a.isActive);
  const pastAssignments = project.assignments.filter((a) => !a.isActive);
  const tasks = project.tasks ?? [];
  const invoices = project.invoices ?? [];
  const tickets = project.tickets ?? [];

  const totalInvoiced = invoices.reduce((s, i) => s + Number(i.grandTotal), 0);
  const totalDue = invoices.reduce((s, i) => s + Number(i.balanceDue), 0);
  const canMarkCompleted = project.status !== "COMPLETED" && (milestones.length === 0 || pendingMilestones === 0);

  const userOptions = users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }));
  const teamOptions = teams.map((t) => ({ value: t.id, label: t.name }));

  const handleAddMilestone = async (e: FormEvent) => {
    e.preventDefault();
    if (!msTitle.trim()) return;
    try {
      await addMilestoneMut.mutateAsync({ projectId: project.id, title: msTitle.trim(), dueDate: msDue || null });
      setMsTitle("");
      setMsDue("");
      toast.success("Milestone added");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add milestone");
    }
  };

  const handleAddTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    try {
      await createTaskMut.mutateAsync({
        branchId: project.branchId,
        projectId: project.id,
        title: taskTitle.trim(),
        priority: taskPriority,
        assignedToId: taskAssignee || null,
      });
      setTaskTitle("");
      setTaskAssignee("");
      toast.success("Task added to project");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add task");
    }
  };

  const handleAssign = async () => {
    if (!assignUserId && !assignTeamId) return toast.error("Pick a user or team pod");
    try {
      await assignMut.mutateAsync({
        projectId: project.id,
        body: { userId: assignUserId || null, teamId: assignTeamId || null, roleInProj: assignRole || "Member" },
      });
      setAssignUserId("");
      setAssignTeamId("");
      toast.success("Team member assigned & notified");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Assign failed");
    }
  };

  const handleSaveCommission = async () => {
    const basisVal = Number(commBasis || totalInvoiced);
    const rateVal = Number(commRate);
    if (!commUserId || basisVal <= 0 || rateVal <= 0) {
      return toast.error("Select earner and enter valid Grand Total basis & rate");
    }
    try {
      await commMut.mutateAsync({
        projectId: project.id,
        body: {
          grandTotalBasisAmount: basisVal,
          allocations: [{ userId: commUserId, roleLabel: commRoleLabel, commissionBasis: "GRAND_TOTAL", payoutType: "PERCENTAGE", rateValue: rateVal }],
        },
      });
      setShowCommForm(false);
      setCommUserId("");
      toast.success("Project commission split saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save commission");
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Action Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/projects" className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary mb-1">
            <ArrowLeft size={13} /> Back to Projects
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-extrabold tracking-tight text-foreground">{project.title}</h1>
            <Badge tone="blue">{project.projectCode}</Badge>
            <StatusBadge status={project.status} />
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Client:{" "}
            <Link href={`/clients/${project.client.id}`} className="font-bold text-primary hover:underline">
              {project.client.companyName}
            </Link>
            {project.deadlineDate ? ` • Deadline: ${String(project.deadlineDate).slice(0, 10)}` : ""}
            {project.repoOrLiveUrl ? (
              <>
                {" • "}
                <a href={project.repoOrLiveUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-blue-600 hover:underline font-semibold">
                  Live / Repo <ExternalLink size={11} />
                </a>
              </>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/invoices?new=1&sourceType=PROJECT&clientId=${project.client.id}&projectId=${project.id}`}>
            <Button size="sm" variant="secondary"><Receipt size={13} /> Bill Project</Button>
          </Link>

          {project.status === "COMPLETED" ? (
            <>
              <Badge tone="emerald"><CheckCircle2 size={12} /> Completed</Badge>
              <Button size="sm" variant="secondary" onClick={() => setCompleteModalMode("add-offer")}>
                <Gift size={13} className="text-emerald-600" /> + Free Offer
              </Button>
            </>
          ) : canMarkCompleted ? (
            <Button size="sm" variant="success" onClick={() => setCompleteModalMode("complete")}>
              <CheckCircle2 size={13} /> Complete Project
            </Button>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-semibold">
              <Lock size={12} /> Complete {pendingMilestones} milestone(s) to finish
            </div>
          )}
        </div>
      </div>

      {/* 4 Colorful 3D KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          icon={FolderKanban}
          colorClass="bg-gradient-to-br from-blue-500 to-indigo-600"
          value={`${project.progressPercent}%`}
          label="Project Progress"
          badgeText={project.status.replaceAll("_", " ")}
          badgeTone="blue"
        />
        <KpiCard
          icon={ListChecks}
          colorClass="bg-gradient-to-br from-emerald-500 to-teal-600"
          value={`${doneMilestones} / ${milestones.length}`}
          label="Milestones Completed"
          badgeText={`${tasks.filter((t) => t.status === "DONE").length}/${tasks.length} Tasks Done`}
          badgeTone="emerald"
        />
        <KpiCard
          icon={Users}
          colorClass="bg-gradient-to-br from-violet-500 to-purple-600"
          value={activeAssignments.length}
          label="Active Team Members"
          badgeText={pastAssignments.length ? `${pastAssignments.length} Past Unassigned` : "Active Squad"}
          badgeTone="purple"
        />
        <KpiCard
          icon={DollarSign}
          colorClass="bg-gradient-to-br from-rose-500 to-pink-600"
          value={`₹${totalInvoiced.toLocaleString("en-IN")}`}
          label="Project Invoiced"
          badgeText={totalDue > 0 ? `Due: ₹${totalDue.toLocaleString("en-IN")}` : invoices.length ? "100% Paid" : "Not Billed Yet"}
          badgeTone={totalDue > 0 ? "rose" : "emerald"}
        />
      </div>

      <Tabs
        activeTab={projTab}
        onChange={setProjTab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "invoices", label: `Invoices (${invoices.length})` },
          { id: "tasks-list", label: `Tasks List (${tasks.length})` },
          { id: "tasks-kanban", label: "Tasks Kanban" },
          { id: "milestones", label: `Milestones (${doneMilestones}/${milestones.length})` },
          { id: "gantt", label: "Gantt" },
          { id: "notes", label: "Notes" },
          { id: "files", label: "Files" },
          { id: "comments", label: "Comments" },
          { id: "timesheets", label: "Timesheets" },
          { id: "addons", label: `Add-ons (${project.addons?.length ?? 0})` },
          { id: "expenses", label: `Expenses (${project.expenses?.length ?? 0})` },
        ]}
      />

      {projTab === "addons" && (
        <div className="card-3d p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h3 className="text-sm font-extrabold">Project Add-ons &amp; Extra Billable Scope</h3><p className="text-muted-foreground">Add extra features or change requests with add-on billing amount and generate a linked invoice in 1 click.</p></div>
            <Badge tone="blue" className="font-mono">Total Add-ons: ₹{(project.addons ?? []).reduce((s, a) => s + Number(a.amount || 0), 0).toLocaleString("en-IN")}</Badge>
          </div>
          {!isClient && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.5fr_1.5fr_120px_110px_80px_auto] gap-2 items-end p-3 rounded-xl bg-muted/30 border border-border">
              <div><Label required>Add-on Title</Label><Input value={addonTitle} onChange={(e) => setAddonTitle(e.target.value)} placeholder="e.g. WhatsApp Alert Module" /></div>
              <div><Label>Description</Label><Input value={addonDesc} onChange={(e) => setAddonDesc(e.target.value)} placeholder="Optional scope details..." /></div>
              <div><Label required>Amount (₹)</Label><Input type="number" min={1} value={addonAmount} onChange={(e) => setAddonAmount(e.target.value)} placeholder="5000" /></div>
              <div><Label>Tax Mode</Label><select value={addonBillingType} onChange={(e) => setAddonBillingType(e.target.value as "GST" | "NON_GST")} className="inputField"><option value="GST">GST</option><option value="NON_GST">Non-GST</option></select></div>
              <div><Label>GST %</Label><Input type="number" min={0} max={28} disabled={addonBillingType === "NON_GST"} value={addonBillingType === "NON_GST" ? "0" : addonGstRate} onChange={(e) => setAddonGstRate(e.target.value)} /></div>
              <Button size="sm" isLoading={createAddonMut.isPending} disabled={addonTitle.trim().length < 2 || Number(addonAmount) <= 0} onClick={async () => {
                try {
                  await createAddonMut.mutateAsync({ projectId: project.id, body: { title: addonTitle.trim(), description: addonDesc.trim() || undefined, amount: Number(addonAmount), billingType: addonBillingType, gstRate: addonBillingType === "NON_GST" ? 0 : Number(addonGstRate || 18) } });
                  setAddonTitle(""); setAddonDesc(""); setAddonAmount("");
                  toast.success("Project add-on added");
                } catch (e) { toast.error(e instanceof Error ? e.message : "Failed to add project add-on"); }
              }}><Plus size={13} /> Add</Button>
            </div>
          )}
          {(project.addons ?? []).length === 0 ? <p className="text-center text-muted-foreground py-6">No project add-ons added yet.</p> : (
            <div className="overflow-x-auto">
              <div className="flex justify-end mb-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground cursor-pointer">
                  <input type="checkbox" checked={addonSendNow} onChange={(e) => setAddonSendNow(e.target.checked)} className="accent-primary" />
                  <span>Auto-send Add-on Invoice to Client (Email + WhatsApp)</span>
                </label>
              </div>
              <table className="w-full text-xs">
                <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Add-on Scope</th><th className="p-2.5 text-right">Base Amount</th><th className="p-2.5 text-center">Tax</th><th className="p-2.5 text-left">Linked Invoice</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Actions</th></tr></thead>
                <tbody className="divide-y divide-border/70">
                  {(project.addons ?? []).map((ad) => (
                    <tr key={ad.id}>
                      <td className="p-2.5"><p className="font-bold">{ad.title}</p>{ad.description && <p className="text-[11px] text-muted-foreground">{ad.description}</p>}</td>
                      <td className="p-2.5 text-right font-mono font-bold">₹{Number(ad.amount).toLocaleString("en-IN")}</td>
                      <td className="p-2.5 text-center"><Badge tone="slate">{ad.billingType === "GST" ? `GST ${Number(ad.gstRate)}%` : "Non-GST"}</Badge></td>
                      <td className="p-2.5">{ad.invoice ? <Link href={`/invoices/${ad.invoice.id}`} className="font-mono font-bold text-primary hover:underline">{ad.invoice.invoiceNo} (₹{Number(ad.invoice.grandTotal).toLocaleString("en-IN")})</Link> : <span className="text-muted-foreground">Not Billed Yet</span>}</td>
                      <td className="p-2.5 text-center"><StatusBadge status={ad.status} /></td>
                      <td className="p-2.5 text-right">
                        {!ad.invoice && !isClient && (
                          <div className="inline-flex items-center gap-1.5">
                            <Button size="sm" isLoading={genAddonInvMut.isPending} onClick={async () => { try { const res = await genAddonInvMut.mutateAsync({ addonId: ad.id, body: { billingType: ad.billingType, showDueDate: true, sendImmediately: addonSendNow } }); toast.success(`Generated invoice ${res.invoice.invoiceNo}`); } catch (e) { toast.error(e instanceof Error ? e.message : "Invoice generation failed"); } }}>Generate Invoice</Button>
                            <Button size="sm" variant="ghost" className="text-rose-600" onClick={async () => { try { await deleteAddonMut.mutateAsync(ad.id); toast.success("Add-on removed"); } catch (e) { toast.error(e instanceof Error ? e.message : "Delete failed"); } }}><Trash2 size={13} /></Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {projTab === "invoices" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Invoice No</th><th className="p-2.5 text-left">Type / Date</th><th className="p-2.5 text-right">Total</th><th className="p-2.5 text-right">Due</th><th className="p-2.5 text-center">Status</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {invoices.length === 0 ? <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">No invoices linked yet.</td></tr> : invoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="p-2.5 font-mono font-bold"><Link href={`/invoices/${inv.id}`} className="text-primary hover:underline">{inv.invoiceNo}</Link></td>
                  <td className="p-2.5">{inv.billingType} • {String(inv.invoiceDate).slice(0, 10)}</td>
                  <td className="p-2.5 text-right font-mono font-bold">₹{Number(inv.grandTotal).toLocaleString("en-IN")}</td>
                  <td className={`p-2.5 text-right font-mono font-extrabold ${Number(inv.balanceDue) > 0 ? "text-rose-600" : "text-emerald-600"}`}>₹{Number(inv.balanceDue).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={inv.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {["tasks-list", "tasks-kanban", "gantt", "notes", "files", "comments", "timesheets", "expenses"].includes(projTab) && (
        <WorkTabsPanel
          activeTab={projTab as "tasks-list" | "tasks-kanban" | "gantt" | "notes" | "files" | "comments" | "timesheets" | "expenses"}
          entityType="PROJECT"
          entityId={project.id}
          branchId={project.branchId}
          tasks={tasks}
          ganttItems={[
            ...milestones.map((m) => ({ id: m.id, title: `Milestone: ${m.title}`, startDate: project.startDate, endDate: m.dueDate, progressPct: m.isCompleted ? 100 : 25, status: m.isCompleted ? "COMPLETED" : "IN_PROGRESS" })),
            ...tasks.map((t) => ({ id: t.id, title: `Task: ${t.title}`, startDate: project.startDate, endDate: t.dueDate, progressPct: t.status === "DONE" ? 100 : t.status === "REVIEW" ? 80 : t.status === "IN_PROGRESS" ? 50 : 10, status: t.status })),
          ]}
          expenses={project.expenses ?? []}
          users={users}
          onInvalidate={() => { qc.invalidateQueries({ queryKey: ["erp-project-detail", project.id] }); }}
        />
      )}

      {/* Main 3-Column Workspace (Overview & Milestones) */}
      {(projTab === "overview" || projTab === "milestones") && (
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Left 2 Columns: Milestones + Tasks + Commissions */}
        <div className="xl:col-span-2 space-y-5">
          {/* 1. Milestones Panel (Inline — Auto-Calculates Progress %) */}
          <div className="card-3d p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-foreground">
                Project Milestones ({doneMilestones}/{milestones.length})
              </h2>
              <div className="w-40 h-2 rounded-sm bar-groove-3d overflow-hidden">
                <div
                  style={{ width: `${project.progressPercent}%` }}
                  className="h-full bg-gradient-to-r from-blue-500 to-emerald-500 bar-fill-3d transition-all"
                />
              </div>
            </div>

            <form onSubmit={handleAddMilestone} className="grid grid-cols-1 sm:grid-cols-[1fr_140px_auto] gap-2">
              <Input value={msTitle} onChange={(e) => setMsTitle(e.target.value)} placeholder="Add milestone (e.g. UI Wireframes, Backend API, Go-Live)..." />
              <Input type="date" value={msDue} onChange={(e) => setMsDue(e.target.value)} />
              <Button type="submit" size="sm" isLoading={addMilestoneMut.isPending} disabled={!msTitle.trim()}>
                <Plus size={13} /> Add Milestone
              </Button>
            </form>

            {milestones.length === 0 ? (
              <p className="text-xs text-muted-foreground py-3 text-center">No milestones yet — add one above to track % progress automatically.</p>
            ) : (
              <div className="divide-y divide-border/70 border border-border rounded-sm">
                {milestones.map((m) => (
                  <div key={m.id} className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs bg-surface hover:bg-muted/30">
                    <label className="inline-flex items-center gap-2.5 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={m.isCompleted}
                        onChange={() => toggleMilestoneMut.mutate({ milestoneId: m.id, isCompleted: !m.isCompleted })}
                        className="accent-primary h-4 w-4 cursor-pointer"
                      />
                      <span className={`font-semibold truncate ${m.isCompleted ? "line-through text-muted-foreground" : "text-foreground"}`}>
                        {m.title}
                      </span>
                    </label>
                    <div className="flex items-center gap-2 shrink-0">
                      {m.dueDate && <span className="text-[10.5px] font-mono text-muted-foreground">{String(m.dueDate).slice(0, 10)}</span>}
                      <Badge tone={m.isCompleted ? "emerald" : "slate"}>{m.isCompleted ? "Done" : "Pending"}</Badge>
                      {isAdmin && (
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-danger" onClick={() => deleteMilestoneMut.mutate(m.id)}>
                          <Trash2 size={12} />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. Project Tasks Panel (Inline Add + Status Progression) */}
          <div className="card-3d p-4 space-y-3">
            <h2 className="text-sm font-extrabold text-foreground">Project Tasks ({tasks.length})</h2>

            <form onSubmit={handleAddTask} className="grid grid-cols-1 sm:grid-cols-[1fr_180px_110px_auto] gap-2">
              <Input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Add task for this project..." />
              {isAdmin ? (
                <SearchableSelect options={userOptions} value={taskAssignee} onChange={setTaskAssignee} placeholder="Assign to..." />
              ) : (
                <div />
              )}
              <SearchableSelect
                isClearable={false}
                value={taskPriority}
                onChange={setTaskPriority}
                options={["LOW", "MEDIUM", "HIGH", "URGENT"].map((p) => ({ value: p, label: p }))}
              />
              <Button type="submit" size="sm" isLoading={createTaskMut.isPending} disabled={!taskTitle.trim()}>
                <Plus size={13} /> Add Task
              </Button>
            </form>

            {tasks.length === 0 ? (
              <p className="text-xs text-muted-foreground py-3 text-center">No tasks logged for this project yet.</p>
            ) : (
              <div className="divide-y divide-border/70 border border-border rounded-sm">
                {tasks.map((t) => {
                  const nextState = TASK_FLOW[t.status];
                  return (
                    <div key={t.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className={`font-bold ${t.status === "DONE" ? "line-through text-muted-foreground" : "text-foreground"}`}>{t.title}</p>
                        <p className="text-[10.5px] text-muted-foreground">Assignee: {t.assignedTo?.fullName || "Unassigned"}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge tone={t.priority === "HIGH" || t.priority === "URGENT" ? "rose" : "blue"}>{t.priority}</Badge>
                        <StatusBadge status={t.status} />
                        {nextState && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => taskStatusMut.mutate({ id: t.id, status: nextState })}
                          >
                            → {nextState.replaceAll("_", " ")}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Project Commissions & Earnings (Admin) */}
          {isAdmin && (
            <div className="card-3d p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-extrabold text-foreground">Project Commissions (Grand Total Full-Payment Gate)</h2>
                  <p className="text-[11px] text-muted-foreground">Automatically releases to ELIGIBLE only when Project is COMPLETED and client invoices have ₹0 due.</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => { setCommBasis(String(totalInvoiced || "")); setShowCommForm((v) => !v); }}>
                  <DollarSign size={12} /> {showCommForm ? "Hide" : "Add Split"}
                </Button>
              </div>

              {showCommForm && (
                <div className="p-3 rounded-sm border border-border bg-muted/30 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 items-end">
                  <div className="lg:col-span-2">
                    <Label required>Earner</Label>
                    <SearchableSelect options={userOptions} value={commUserId} onChange={setCommUserId} placeholder="Search staff..." />
                  </div>
                  <div><Label required>Role</Label><Input value={commRoleLabel} onChange={(e) => setCommRoleLabel(e.target.value)} /></div>
                  <div><Label required>Grand Total Basis (₹)</Label><Input type="number" value={commBasis} onChange={(e) => setCommBasis(e.target.value)} placeholder="50000" /></div>
                  <div className="flex gap-1.5 items-end">
                    <div className="flex-1"><Label required>Rate %</Label><Input type="number" step="0.5" value={commRate} onChange={(e) => setCommRate(e.target.value)} /></div>
                    <Button size="sm" onClick={handleSaveCommission} isLoading={commMut.isPending}>Save</Button>
                  </div>
                </div>
              )}

              {(project.earnings ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">No commission splits configured for this project yet.</p>
              ) : (
                <div className="overflow-x-auto border border-border rounded-sm">
                  <table className="w-full text-xs">
                    <thead className="bg-muted border-b border-border">
                      <tr><th className="p-2 text-left">Earner</th><th className="p-2 text-right">Basis &amp; Rate</th><th className="p-2 text-right">Earned</th><th className="p-2 text-center">Status</th></tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {(project.earnings ?? []).map((e) => (
                        <tr key={e.id}>
                          <td className="p-2"><p className="font-bold">{e.user.fullName}</p><p className="text-[10.5px] text-muted-foreground">{e.roleLabel}</p></td>
                          <td className="p-2 text-right">₹{Number(e.grandTotalBasisAmount).toLocaleString("en-IN")} ({Number(e.rateApplied)}%)</td>
                          <td className="p-2 text-right font-extrabold text-emerald-600">₹{Number(e.earnedAmount).toLocaleString("en-IN")}</td>
                          <td className="p-2 text-center"><StatusBadge status={e.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Team Assignment + Repo/Live URL + Linked Invoices + Support Tickets */}
        <div className="space-y-4">
          {/* Team & Unassign Panel */}
          <div className="card-3d p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-foreground">Assigned Team ({activeAssignments.length})</h3>
            {isAdmin && (
              <div className="space-y-2 p-2.5 rounded-sm bg-muted/30 border border-border">
                <SearchableSelect options={userOptions} value={assignUserId} onChange={setAssignUserId} placeholder="Assign Staff Member..." />
                <SearchableSelect options={teamOptions} value={assignTeamId} onChange={setAssignTeamId} placeholder="Or Assign Team Pod..." />
                <div className="flex gap-2">
                  <Input value={assignRole} onChange={(e) => setAssignRole(e.target.value)} placeholder="Role (e.g. Frontend Dev)" />
                  <Button size="sm" onClick={handleAssign} isLoading={assignMut.isPending}><UserPlus size={12} /> Assign</Button>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              {activeAssignments.length === 0 ? (
                <p className="text-xs text-amber-600 font-semibold">Unassigned — tickets will broadcast to fallback roles.</p>
              ) : (
                activeAssignments.map((a) => (
                  <div key={a.id} className="p-2 rounded-sm border border-border flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      {a.user ? <UserAvatar name={a.user.fullName} avatarUrl={a.user.avatarUrl} size="sm" /> : <p className="font-bold">Team: {a.team?.name}</p>}
                      <p className="text-[10.5px] text-muted-foreground">{a.roleInProj || "Member"} • Assigned {new Date(a.assignedAt).toLocaleDateString("en-IN")}</p>
                    </div>
                    {isAdmin && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-danger h-7 px-2"
                        onClick={() => { setUnassignId(a.id); setUnassignReason(""); }}
                      >
                        <UserMinus size={12} /> Unassign
                      </Button>
                    )}
                  </div>
                ))
              )}
            </div>

            {pastAssignments.length > 0 && (
              <div className="pt-2 border-t border-border space-y-1">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Unassignment Audit ({pastAssignments.length})</p>
                {pastAssignments.map((pa) => (
                  <div key={pa.id} className="text-[11px] text-muted-foreground bg-muted/40 border border-border/60 p-2 rounded-sm space-y-0.5">
                    <p className="font-semibold text-foreground">{pa.user?.fullName || pa.team?.name} ({pa.roleInProj || "Member"})</p>
                    <p className="font-mono text-[10px] text-rose-600 font-semibold">
                      Unassigned: {pa.unassignedAt ? new Date(pa.unassignedAt).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"}
                      {pa.unassignedBy?.fullName ? ` by ${pa.unassignedBy.fullName}` : ""}
                    </p>
                    <p>Reason: {pa.unassignedReason || "—"}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Complimentary Free Offers (Domain / Server / SSL / AMC) */}
          <div className="card-3d p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-foreground inline-flex items-center gap-1.5">
                <Gift size={14} className="text-emerald-600" /> Complimentary Offers ({project.complimentaryEngagements?.length ?? 0})
              </h3>
              <Button size="sm" variant="secondary" className="h-7 px-2 text-[11px]" onClick={() => setCompleteModalMode("add-offer")}>
                <Plus size={11} /> Add Offer
              </Button>
            </div>
            {!(project.complimentaryEngagements?.length) ? (
              <p className="text-[11px] text-muted-foreground">
                No complimentary domain/server offers logged yet. Click &quot;Complete Project&quot; or &quot;Add Offer&quot; to track free hosting &amp; 60-day renewal alerts.
              </p>
            ) : (
              <div className="space-y-2">
                {project.complimentaryEngagements.map((ce) => {
                  const m = ce.domainOrServerMeta;
                  const daysLeft = Math.ceil((new Date(ce.serviceEndDate).getTime() - Date.now()) / 86400000);
                  return (
                    <div key={ce.id} className="p-2.5 rounded-sm border border-border bg-muted/30 space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-1.5">
                        <Link href={`/engagements/${ce.id}`} className="font-bold text-primary hover:underline truncate">
                          {m?.title || ce.service?.name || ce.engagementCode}
                        </Link>
                        <Badge tone={daysLeft < 0 ? "rose" : daysLeft <= 30 ? "amber" : "emerald"}>
                          {daysLeft < 0 ? `Expired ${Math.abs(daysLeft)}d ago` : `${daysLeft}d left`}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[10.5px] text-muted-foreground">
                        {m?.isComplimentary && <Badge tone="emerald">FREE TERM</Badge>}
                        {m?.domainName && <span className="inline-flex items-center gap-0.5 font-mono text-foreground"><Globe size={10} /> {m.domainName}</span>}
                        {m?.serverProvider && <span>• {m.serverProvider}</span>}
                      </div>
                      <div className="flex items-center justify-between text-[10.5px] pt-1 border-t border-border/60">
                        <span className="font-mono text-muted-foreground">Exp: {String(ce.serviceEndDate).slice(0, 10)}</span>
                        {Number(m?.postFreeRenewalPrice || 0) > 0 && (
                          <span className="font-mono font-bold text-emerald-700">
                            Renew: ₹{Number(m?.postFreeRenewalPrice).toLocaleString("en-IN")}/{(m?.renewalBillingCycle || "YEARLY").toLowerCase()}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Live / Repository URL Quick Save */}
          <div className="card-3d p-4 space-y-2">
            <Label>Staging / Live / Repository URL</Label>
            <div className="flex gap-2">
              <Input value={liveUrl} onChange={(e) => setLiveUrl(e.target.value)} placeholder="https://staging.client.com" />
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  try {
                    await statusMut.mutateAsync({ id: project.id, status: project.status, repoOrLiveUrl: liveUrl.trim() || null });
                    toast.success("Project URL updated");
                  } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
                }}
              >
                Save
              </Button>
            </div>
          </div>

          {/* Linked Invoices */}
          <div className="card-3d p-4 space-y-2.5">
            <h3 className="text-sm font-extrabold text-foreground">Linked Invoices ({invoices.length})</h3>
            {invoices.length === 0 ? (
              <p className="text-xs text-muted-foreground">No invoices linked to this project yet.</p>
            ) : (
              <div className="divide-y divide-border/60 text-xs">
                {invoices.map((inv) => (
                  <div key={inv.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <Link href={`/invoices/${inv.id}`} className="font-mono font-bold text-primary hover:underline">{inv.invoiceNo}</Link>
                      <p className="text-[10.5px] text-muted-foreground">Due ₹{Number(inv.balanceDue).toLocaleString("en-IN")}</p>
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

          {/* Project Support Tickets */}
          <div className="card-3d p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-foreground">Support Tickets ({tickets.length})</h3>
              <Link href="/tickets" className="text-[11px] font-bold text-primary hover:underline">All Tickets</Link>
            </div>
            {tickets.length === 0 ? (
              <p className="text-xs text-muted-foreground">No open tickets for this project.</p>
            ) : (
              tickets.map((tk) => (
                <div key={tk.id} className="p-2 rounded-sm border border-border flex items-center justify-between text-xs">
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-primary text-[11px]">{tk.ticketNo}</p>
                    <p className="font-semibold truncate">{tk.subject}</p>
                  </div>
                  <StatusBadge status={tk.status} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      )}

      {/* Unassign Mandatory Reason Popup */}
      <AppPopup
        visible={Boolean(unassignId)}
        onClose={() => setUnassignId(null)}
        title="Unassign With Mandatory Reason"
        subtitle="Deactivates assignment, forfeits pending commission share & emails user."
        size="sm"
        footer={
          <>
            <Button
              variant="danger"
              onClick={async () => {
                if (!unassignId) return;
                try {
                  await unassignMut.mutateAsync({ assignmentId: unassignId, reason: unassignReason });
                  toast.success("Unassigned with audit reason");
                  setUnassignId(null);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Reason min 5 characters");
                }
              }}
            >
              Confirm Unassign
            </Button>
            <Button variant="secondary" onClick={() => setUnassignId(null)}>Cancel</Button>
          </>
        }
      >
        <div>
          <Label required>Reason (min 5 characters)</Label>
          <Input value={unassignReason} onChange={(e) => setUnassignReason(e.target.value)} placeholder="Reassigned to another enterprise project" />
        </div>
      </AppPopup>
      <CompleteProjectModal
        visible={Boolean(completeModalMode)}
        mode={completeModalMode ?? "complete"}
        project={project}
        onClose={() => setCompleteModalMode(null)}
      />
    </div>
  );
}
