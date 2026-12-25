"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight, CheckCircle2, Clock, DollarSign, Edit3, FolderKanban, Gift, Trash2,
  ListChecks, Plus, Receipt, UserMinus, UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { DataTable } from "@/common/components/DataTable";
import { KpiCard } from "@/common/components/KpiCard";
import { RowActions } from "@/common/components/RowActions";
import { Tabs } from "@/common/components/Tabs";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { UserAvatar } from "@/common/components/UserAvatar";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { PaginationBar } from "@/common/components/PaginationBar";
import { useConfirm } from "@/common/hooks/useConfirm";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { useModulePermission, useTenantStore } from "@/store/useTenantStore";
import { CompleteProjectModal } from "./components/CompleteProjectModal";
import {
  useAssignProject, useCreateProject, useCreateTask, useDeleteProject, usePaginatedMyEarnings, useUpdateProject,
  usePaginatedProjects, useSetupProjectCommissions, usePaginatedTasks, useUnassignProject,
  useUpdateTaskStatus, type ProjectRecord, type TaskRow,
} from "./hooks/useProjects";

export function ProjectsIndex() {
  const router = useRouter();
  const perm = useModulePermission("PROJECTS");
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const activeSubBranchId = useTenantStore((s) => s.activeSubBranchId);
  const [tab, setTab] = useState("projects");

  const activeFinancialYear = useTenantStore((s) => s.activeFinancialYear);
  const projTbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "createdAt" });
  const taskTbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "dueDate", defaultSortOrder: "asc" });
  const earnTbl = useServerTableState({ defaultLimit: 15 });

  const { data: projRes, isLoading, isFetching: fetchingProj } = usePaginatedProjects({
    ...projTbl.queryParams,
    financialYear: activeFinancialYear && activeFinancialYear !== "ALL" ? activeFinancialYear : undefined,
  });
  const { data: taskRes, isLoading: loadingTasks, isFetching: fetchingTasks } = usePaginatedTasks(taskTbl.queryParams);
  const { data: earnRes, isFetching: fetchingEarn } = usePaginatedMyEarnings(earnTbl.queryParams);

  const projects = projRes?.items ?? [];
  const tasks = taskRes?.items ?? [];
  const earnings = earnRes?.items ?? [];
  const projSummary = projRes?.meta.summary;
  const taskSummary = taskRes?.meta.summary;

  const { data: branches = [] } = useQuery({
    queryKey: ["topbar-branches", "all"],
    queryFn: async () =>
      (await apiClient.get<Array<{ id: string; name: string; branchCode: string; subBranches?: Array<{ id: string; name: string; subBranchCode: string }> }>>("/api/org/branches", { all: "true" })).data,
  });
  const { data: clients = [] } = useQuery({
    queryKey: ["erp-clients", "all"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; companyName: string; clientCode: string }>>("/api/crm/clients", { all: "true" })).data,
  });
  const { data: users = [] } = useQuery({
    queryKey: ["rbac-users", "all"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users", { all: "true" })).data,
  });

  const confirm = useConfirm();
  const createProj = useCreateProject();
  const updateProj = useUpdateProject();
  const deleteProj = useDeleteProject();
  const [editProj, setEditProj] = useState<{ id: string; title: string; deadlineDate: string; repoOrLiveUrl: string } | null>(null);
  const [completeState, setCompleteState] = useState<{ mode: "complete" | "add-offer"; project: ProjectRecord } | null>(null);
  const assignMut = useAssignProject();
  const unassignMut = useUnassignProject();
  const commMut = useSetupProjectCommissions();
  const createTaskMut = useCreateTask();
  const taskStatusMut = useUpdateTaskStatus();

  const [newProjOpen, setNewProjOpen] = useState(false);
  const [pTitle, setPTitle] = useState("");
  const [pClientId, setPClientId] = useState("");
  const [pBranchId, setPBranchId] = useState("");
  const [pSubBranchId, setPSubBranchId] = useState("");
  const [pDeadline, setPDeadline] = useState("");

  const [assignProjId, setAssignProjId] = useState<string | null>(null);
  const [assignUserId, setAssignUserId] = useState("");
  const [assignRole, setAssignRole] = useState("Lead Developer");

  const [unassignId, setUnassignId] = useState<string | null>(null);
  const [unassignReason, setUnassignReason] = useState("");

  const [commProjId, setCommProjId] = useState<string | null>(null);
  const [commBasisAmt, setCommBasisAmt] = useState(50000);
  const [commUserId, setCommUserId] = useState("");
  const [commRate, setCommRate] = useState(15);

  const [taskOpen, setTaskOpen] = useState(false);
  const [tTitle, setTTitle] = useState("");
  const [tProjId, setTProjId] = useState("");
  const [tUserId, setTUserId] = useState("");

  const userOptions = users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }));

  const activeCount = projects.filter((p) => p.status !== "COMPLETED" && p.status !== "CANCELLED").length;
  const completedCount = projects.filter((p) => p.status === "COMPLETED").length;
  const overdueCount = projects.filter((p) => p.status !== "COMPLETED" && p.deadlineDate && new Date(p.deadlineDate).getTime() < Date.now()).length;
  const avgProgress = projects.length > 0 ? Math.round(projects.reduce((s, p) => s + p.progressPercent, 0) / projects.length) : 0;

  const projectColumns = useMemo<ColumnDef<ProjectRecord>[]>(
    () => [
      {
        accessorKey: "title",
        header: "Project",
        cell: ({ row }) => (
          <div>
            <Link href={`/projects/${row.original.id}`} className="font-extrabold text-sm text-foreground hover:text-primary hover:underline">
              {row.original.title}
            </Link>
            <p className="text-[11px] font-mono text-muted-foreground">{row.original.projectCode}</p>
          </div>
        ),
      },
      {
        accessorKey: "client.companyName",
        header: "Client",
        cell: ({ row }) => (
          <Link href={`/clients/${row.original.client.id}`} className="font-semibold text-primary hover:underline">
            {row.original.client.companyName}
          </Link>
        ),
      },
      {
        id: "team",
        header: "Assigned Squad",
        cell: ({ row }) =>
          row.original.assignments.length === 0 ? (
            <Badge tone="amber">Unassigned</Badge>
          ) : (
            <div className="flex flex-wrap gap-1 max-w-[210px]">
              {row.original.assignments.map((a) => (
                <span key={a.id} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-blue-50 text-blue-700 border border-blue-200 text-[10.5px] font-semibold">
                  {a.user?.fullName || a.team?.name}
                  {perm.canEdit && (
                    <button type="button" onClick={() => { setUnassignId(a.id); setUnassignReason(""); }} className="text-rose-500 hover:text-rose-700 cursor-pointer" title="Unassign with reason">
                      <UserMinus size={10} />
                    </button>
                  )}
                </span>
              ))}
            </div>
          ),
      },
      {
        accessorKey: "progressPercent",
        header: "Progress",
        cell: ({ row }) => {
          const p = row.original.progressPercent;
          const msDone = (row.original.milestones ?? []).filter((m) => m.isCompleted).length;
          const msTot = (row.original.milestones ?? []).length;
          return (
            <div className="min-w-[140px] space-y-1">
              <div className="flex justify-between font-mono text-[11px] font-bold">
                <span>{msTot > 0 ? `${msDone}/${msTot} ms` : "Progress"}</span>
                <span className="text-primary">{p}%</span>
              </div>
              <div className="h-1.5 rounded-sm bar-groove-3d overflow-hidden">
                <div style={{ width: `${p}%` }} className={`h-full ${p === 100 ? "bg-emerald-500" : "bg-blue-600"}`} />
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "deadlineDate",
        header: "Deadline",
        cell: ({ row }) => {
          const d = row.original.deadlineDate;
          if (!d) return <span className="text-muted-foreground">—</span>;
          const late = row.original.status !== "COMPLETED" && new Date(d).getTime() < Date.now();
          return <span className={`font-mono text-xs ${late ? "text-rose-600 font-bold" : "text-foreground"}`}>{String(d).slice(0, 10)}</span>;
        },
      },
      { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <RowActions
              extraActions={[
                { label: "Workspace", icon: <ArrowRight size={13} className="text-primary" />, onClick: () => router.push(`/projects/${p.id}`) },
                ...(perm.canEdit
                  ? [
                      { label: "Assign", icon: <UserPlus size={13} className="text-blue-600" />, onClick: () => { setAssignProjId(p.id); setAssignUserId(""); } },
                      { label: "Commission", icon: <DollarSign size={13} className="text-emerald-600" />, onClick: () => { setCommProjId(p.id); setCommUserId(""); } },
                    ]
                  : []),
                ...(perm.canEdit ? [{ label: "Edit", icon: <Edit3 size={13} className="text-amber-600" />, onClick: () => setEditProj({ id: p.id, title: p.title, deadlineDate: p.deadlineDate ? String(p.deadlineDate).slice(0, 10) : "", repoOrLiveUrl: p.repoOrLiveUrl || "" }) }] : []),
                ...(perm.canEdit && p.status !== "COMPLETED"
                  ? [{ label: "Complete Project", icon: <CheckCircle2 size={13} className="text-emerald-600" />, onClick: () => setCompleteState({ mode: "complete", project: p }) }]
                  : []),
                ...(perm.canEdit
                  ? [{ label: "Add Free Offer", icon: <Gift size={13} className="text-purple-600" />, onClick: () => setCompleteState({ mode: "add-offer", project: p }) }]
                  : []),
                { label: "Bill", icon: <Receipt size={13} className="text-indigo-600" />, onClick: () => router.push(`/invoices?new=1&sourceType=PROJECT&clientId=${p.client.id}&projectId=${p.id}`) },
                ...(perm.canDelete ? [{ label: "Delete", icon: <Trash2 size={13} className="text-danger" />, onClick: async () => { const ok = await confirm({ title: `Move '${p.title}' to Recycle Bin?`, message: "You can restore this project later from Recycle Bin.", confirmLabel: "Move to Bin" }); if (ok) { await deleteProj.mutateAsync(p.id); toast.success("Project moved to Recycle Bin"); } } }] : []),
              ]}
            />
          );
        },
      },
    ],
    [router, perm.canEdit]
  );

  const taskColumns = useMemo<ColumnDef<TaskRow>[]>(
    () => [
      { accessorKey: "title", header: "Task", cell: ({ row }) => <span className="font-bold">{row.original.title}</span> },
      { id: "project", header: "Project", cell: ({ row }) => row.original.project ? <span className="font-mono text-primary font-semibold">{row.original.project.projectCode} — {row.original.project.title}</span> : "General" },
      { id: "assignee", header: "Assignee", cell: ({ row }) => <UserAvatar name={row.original.assignedTo?.fullName} avatarUrl={row.original.assignedTo?.avatarUrl} size="xs" /> },
      { accessorKey: "priority", header: "Priority", cell: ({ row }) => <Badge tone={row.original.priority === "HIGH" || row.original.priority === "URGENT" ? "rose" : "blue"}>{row.original.priority}</Badge> },
      { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: "actions",
        header: () => <span className="ml-auto">Action</span>,
        enableSorting: false,
        cell: ({ row }) =>
          row.original.status !== "DONE" ? (
            <div className="flex justify-end">
              <Button size="sm" variant="success" onClick={() => taskStatusMut.mutate({ id: row.original.id, status: "DONE" })}>
                <CheckCircle2 size={12} /> Mark Done
              </Button>
            </div>
          ) : null,
      },
    ],
    [taskStatusMut]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><FolderKanban size={18} className="text-primary" /> Projects, Tasks &amp; Commissions</h1>
          <p className="text-xs text-muted-foreground">Track delivery milestones, team assignments, mandatory-reason unassigns &amp; Grand Total commissions.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setTaskOpen(true)}><Plus size={13} /> Add Task</Button>
          {perm.canCreate && (
            <Button size="sm" onClick={() => { setPBranchId(activeBranchId || branches[0]?.id || ""); setPSubBranchId(activeSubBranchId || ""); setNewProjOpen(true); }}>
              <Plus size={13} /> New Project
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard icon={FolderKanban} colorClass="bg-gradient-to-br from-blue-500 to-indigo-600" value={activeCount} label="Active Projects" badgeText={`${avgProgress}% Avg Progress`} badgeTone="blue" />
        <KpiCard icon={CheckCircle2} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={projSummary?.completedCount ?? completedCount} label="Completed Projects" badgeText={`${projSummary?.totalAll ?? projRes?.meta.total ?? projects.length} Total`} badgeTone="emerald" />
        <KpiCard icon={Clock} colorClass={(projSummary?.overdueCount ?? overdueCount) > 0 ? "bg-gradient-to-br from-rose-500 to-pink-600" : "bg-gradient-to-br from-amber-500 to-orange-600"} value={projSummary?.overdueCount ?? overdueCount} label="Past Deadline" badgeText={(projSummary?.overdueCount ?? overdueCount) > 0 ? "Needs Review" : "On Schedule"} badgeTone={(projSummary?.overdueCount ?? overdueCount) > 0 ? "rose" : "emerald"} />
        <KpiCard icon={ListChecks} colorClass="bg-gradient-to-br from-violet-500 to-purple-600" value={taskSummary?.openCount ?? tasks.filter((t) => t.status !== "DONE").length} label="Open Project Tasks" badgeText={`${taskSummary?.totalAll ?? taskRes?.meta.total ?? tasks.length} Total Tasks`} badgeTone="purple" />
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "projects", label: `Projects (${projSummary?.totalAll ?? projRes?.meta.total ?? projects.length})` },
          { id: "tasks", label: `Tasks (${taskSummary?.totalAll ?? taskRes?.meta.total ?? tasks.length})` },
          { id: "earnings", label: `My Earnings (${earnRes?.meta.total ?? earnings.length})` },
        ]}
      />

      {tab === "projects" && <DataTable columns={projectColumns} data={projects} isLoading={isLoading} serverPagination={projTbl.bindServerPagination(projRes?.meta, fetchingProj)} searchPlaceholder="Search project code, title, client..." />}
      {tab === "tasks" && <DataTable columns={taskColumns} data={tasks} isLoading={loadingTasks} serverPagination={taskTbl.bindServerPagination(taskRes?.meta, fetchingTasks)} searchPlaceholder="Search tasks..." />}
      {tab === "earnings" && (
        <div className="space-y-3">
          <div className="card-3d overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted border-b border-border">
                <tr><th className="p-2.5 text-left">Source / Project</th><th className="p-2.5 text-left">Role</th><th className="p-2.5 text-right">Basis &amp; Rate</th><th className="p-2.5 text-right">Earned</th><th className="p-2.5 text-center">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {earnings.length === 0 ? <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">No commission earnings yet.</td></tr> : earnings.map((e) => (
                  <tr key={e.id}>
                    <td className="p-2.5 font-bold">{e.sourceType} {e.project ? `• ${e.project.projectCode}` : ""} {e.invoice ? `• ${e.invoice.invoiceNo}` : ""}</td>
                    <td className="p-2.5">{e.roleLabel}</td>
                    <td className="p-2.5 text-right font-mono">₹{Number(e.grandTotalBasisAmount).toLocaleString("en-IN")} ({Number(e.rateApplied)}%)</td>
                    <td className="p-2.5 text-right font-extrabold text-emerald-600">₹{Number(e.earnedAmount).toLocaleString("en-IN")}</td>
                    <td className="p-2.5 text-center"><StatusBadge status={e.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar page={earnTbl.page} limit={earnTbl.limit} total={earnRes?.meta.total ?? earnings.length} totalPages={earnRes?.meta.totalPages} isFetching={fetchingEarn} onPageChange={earnTbl.setPage} onLimitChange={earnTbl.setLimit} />
        </div>
      )}

      {/* New Project Modal with Sub-Branch Picker */}
      <AppPopup visible={newProjOpen} onClose={() => setNewProjOpen(false)} title="Create Project" size="md" footer={<><Button onClick={async () => { try { await createProj.mutateAsync({ branchId: pBranchId, subBranchId: pSubBranchId || null, clientId: pClientId, title: pTitle, deadlineDate: pDeadline || undefined }); toast.success("Project created"); setNewProjOpen(false); setPTitle(""); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }} isLoading={createProj.isPending} disabled={!pTitle || !pClientId || !pBranchId}>Create Project</Button><Button variant="secondary" onClick={() => setNewProjOpen(false)}>Cancel</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label required>Branch</Label><SearchableSelect options={branches.map((b) => ({ value: b.id, label: b.name, badge: b.branchCode }))} value={pBranchId} onChange={(v) => { setPBranchId(v); setPSubBranchId(""); }} /></div>
          <div><Label>Sub-Branch (Optional)</Label><SearchableSelect options={(branches.find((b) => b.id === pBranchId)?.subBranches ?? []).map((sb) => ({ value: sb.id, label: sb.name, badge: sb.subBranchCode }))} value={pSubBranchId} onChange={setPSubBranchId} placeholder="Entire branch..." /></div>
          <div className="sm:col-span-2"><Label required>Client</Label><SearchableSelect options={clients.map((c) => ({ value: c.id, label: c.companyName, badge: c.clientCode }))} value={pClientId} onChange={setPClientId} placeholder="Search client..." /></div>
          <div className="sm:col-span-2"><Label required>Project Title</Label><Input value={pTitle} onChange={(e) => setPTitle(e.target.value)} placeholder="Enterprise E-Commerce Website" /></div>
          <div className="sm:col-span-2"><Label>Target Deadline</Label><Input type="date" value={pDeadline} onChange={(e) => setPDeadline(e.target.value)} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(assignProjId)} onClose={() => setAssignProjId(null)} title="Assign Developer / Staff" size="sm" footer={<><Button onClick={async () => { if (!assignProjId) return; try { await assignMut.mutateAsync({ projectId: assignProjId, body: { userId: assignUserId, roleInProj: assignRole } }); toast.success("Assigned & email sent"); setAssignProjId(null); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>Assign</Button><Button variant="secondary" onClick={() => setAssignProjId(null)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>User</Label><SearchableSelect options={userOptions} value={assignUserId} onChange={setAssignUserId} placeholder="Search staff..." /></div>
          <div><Label required>Role in Project</Label><Input value={assignRole} onChange={(e) => setAssignRole(e.target.value)} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(unassignId)} onClose={() => setUnassignId(null)} title="Unassign With Mandatory Reason" subtitle="Forfeits pending commission share & preserves audit." size="sm" footer={<><Button variant="danger" onClick={async () => { if (!unassignId) return; try { await unassignMut.mutateAsync({ assignmentId: unassignId, reason: unassignReason }); toast.success("Unassigned with audit reason"); setUnassignId(null); } catch (e) { toast.error(e instanceof Error ? e.message : "Reason min 5 chars"); } }}>Confirm Unassign</Button><Button variant="secondary" onClick={() => setUnassignId(null)}>Cancel</Button></>}>
        <div><Label required>Reason (min 5 characters)</Label><Input value={unassignReason} onChange={(e) => setUnassignReason(e.target.value)} placeholder="Reassigned to another enterprise project" /></div>
      </AppPopup>

      <AppPopup visible={Boolean(commProjId)} onClose={() => setCommProjId(null)} title="Configure Project Commission (Grand Total Basis)" size="md" footer={<><Button onClick={async () => { if (!commProjId) return; try { await commMut.mutateAsync({ projectId: commProjId, body: { grandTotalBasisAmount: commBasisAmt, allocations: [{ userId: commUserId, roleLabel: "Lead Developer", commissionBasis: "GRAND_TOTAL", payoutType: "PERCENTAGE", rateValue: commRate }] } }); toast.success("Commission split configured"); setCommProjId(null); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>Save Commission</Button><Button variant="secondary" onClick={() => setCommProjId(null)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Earner</Label><SearchableSelect options={userOptions} value={commUserId} onChange={setCommUserId} placeholder="Search staff..." /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label required>Grand Total Basis (₹)</Label><Input type="number" value={commBasisAmt} onChange={(e) => setCommBasisAmt(Number(e.target.value))} /></div>
            <div><Label required>Commission Rate (%)</Label><Input type="number" step="0.5" value={commRate} onChange={(e) => setCommRate(Number(e.target.value))} /></div>
          </div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(editProj)} onClose={() => setEditProj(null)} title="Edit Project Details" size="sm" footer={<><Button size="sm" isLoading={updateProj.isPending} onClick={async () => { if (!editProj) return; try { await updateProj.mutateAsync({ id: editProj.id, body: { title: editProj.title, deadlineDate: editProj.deadlineDate || null, repoOrLiveUrl: editProj.repoOrLiveUrl || null } }); toast.success("Project updated"); setEditProj(null); } catch (e) { toast.error(e instanceof Error ? e.message : "Update failed"); } }}>Save Project</Button><Button size="sm" variant="secondary" onClick={() => setEditProj(null)}>Cancel</Button></>}>
        {editProj && (
          <div className="space-y-3">
            <div><Label required>Project Title</Label><Input value={editProj.title} onChange={(e) => setEditProj({ ...editProj, title: e.target.value })} /></div>
            <div><Label>Target Deadline</Label><Input type="date" value={editProj.deadlineDate} onChange={(e) => setEditProj({ ...editProj, deadlineDate: e.target.value })} /></div>
            <div><Label>Live / Repo URL</Label><Input value={editProj.repoOrLiveUrl} onChange={(e) => setEditProj({ ...editProj, repoOrLiveUrl: e.target.value })} placeholder="https://..." /></div>
          </div>
        )}
      </AppPopup>

      <AppPopup visible={taskOpen} onClose={() => setTaskOpen(false)} title="Create Project Task" size="md" footer={<><Button onClick={async () => { try { await createTaskMut.mutateAsync({ branchId: activeBranchId || branches[0]?.id, projectId: tProjId || null, title: tTitle, assignedToId: tUserId || null, priority: "HIGH" }); toast.success("Task created"); setTaskOpen(false); setTTitle(""); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>Save Task</Button><Button variant="secondary" onClick={() => setTaskOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Task Title</Label><Input value={tTitle} onChange={(e) => setTTitle(e.target.value)} /></div>
          <div><Label>Project</Label><SearchableSelect options={projects.map((p) => ({ value: p.id, label: p.title, badge: p.projectCode }))} value={tProjId} onChange={setTProjId} placeholder="Optional project..." /></div>
          <div><Label>Assignee</Label><SearchableSelect options={userOptions} value={tUserId} onChange={setTUserId} placeholder="Search staff..." /></div>
        </div>
      </AppPopup>
      <CompleteProjectModal
        visible={Boolean(completeState)}
        mode={completeState?.mode ?? "complete"}
        project={completeState?.project ?? null}
        onClose={() => setCompleteState(null)}
      />
    </div>
  );
}
