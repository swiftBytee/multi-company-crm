"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { normalizePaginationMeta } from "@/common/constants/types";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Kanban,
  Layers,
  List,
  ListChecks,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { DataTable } from "@/common/components/DataTable";
import { KpiCard } from "@/common/components/KpiCard";
import { RowActions } from "@/common/components/RowActions";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Tabs } from "@/common/components/Tabs";
import { UserAvatar } from "@/common/components/UserAvatar";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Textarea } from "@/common/components/ui/textarea";
import { useConfirm } from "@/common/hooks/useConfirm";
import { useModulePermission, useTenantStore } from "@/store/useTenantStore";
import { UnifiedDeadlinesView } from "./components/UnifiedDeadlinesView";
import type { TaskItem, UnifiedTasksFeedResponse, UnifiedWorkSource } from "./types";

const TASK_COLS: Array<{ id: TaskItem["status"]; label: string; border: string; header: string }> = [
  { id: "TODO", label: "To Do", border: "border-t-slate-400", header: "bg-slate-50 dark:bg-slate-900" },
  { id: "IN_PROGRESS", label: "In Progress", border: "border-t-blue-500", header: "bg-blue-50/70 dark:bg-blue-950/30" },
  { id: "REVIEW", label: "In Review", border: "border-t-amber-500", header: "bg-amber-50/70 dark:bg-amber-950/30" },
  { id: "DONE", label: "Done", border: "border-t-emerald-500", header: "bg-emerald-50/70 dark:bg-emerald-950/30" },
];

export function TasksIndex() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const perm = useModulePermission("TASKS");
  const { user, activeRole, activeBranchId, activeFinancialYear } = useTenantStore();
  const isAdmin = Boolean(user?.isSuperAdmin || ["super-admin", "admin"].includes(activeRole?.slug || ""));

  const [mainTab, setMainTab] = useState<"UNIFIED" | "MANUAL" | "DONE">("UNIFIED");
  const [horizon, setHorizon] = useState<"ALL" | "TODAY" | "OVERDUE" | "UPCOMING">("ALL");
  const [staffFilter, setStaffFilter] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "kanban">("list");
  const [completingId, setCompletingId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskItem["priority"]>("HIGH");
  const [status, setStatus] = useState<TaskItem["status"]>("TODO");
  const [assignedToId, setAssignedToId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));

  const [unifiedSource, setUnifiedSource] = useState<"ALL" | UnifiedWorkSource>("ALL");
  const unifiedTbl = useServerTableState({ defaultLimit: 15 });
  const manualTbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "dueDate", defaultSortOrder: "asc" });

  const { data: unifiedRes, isLoading: loadingUnified, isFetching: fetchingUnified, refetch: refetchUnified } = useQuery({
    queryKey: ["erp-tasks-unified", activeBranchId, staffFilter, horizon, unifiedSource, unifiedTbl.queryParams],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await apiClient.get<UnifiedTasksFeedResponse>("/api/projects/tasks/unified", {
        ...unifiedTbl.queryParams,
        assignedToId: isAdmin && staffFilter ? staffFilter : undefined,
        horizon,
        source: unifiedSource !== "ALL" ? unifiedSource : undefined,
      });
      return {
        feed: res.data,
        meta: normalizePaginationMeta(res.meta, res.data?.items?.length ?? 0, unifiedTbl.page, unifiedTbl.limit),
      };
    },
  });
  const unifiedFeed = unifiedRes?.feed;

  const { data: tasksRes, isLoading: loadingTasks, isFetching: fetchingTasks } = usePaginatedApi<
    TaskItem,
    { totalAll: number; doneCount: number; openCount: number }
  >(
    ["erp-tasks-hub", activeBranchId, activeFinancialYear, staffFilter, mainTab],
    "/api/projects/tasks",
    {
      ...manualTbl.queryParams,
      financialYear: activeFinancialYear !== "ALL" ? activeFinancialYear : undefined,
      assignedToId: isAdmin && staffFilter ? staffFilter : undefined,
      view: mainTab === "DONE" ? "DONE" : mainTab === "MANUAL" ? "OPEN" : undefined,
    }
  );
  const tasks = tasksRes?.items ?? [];
  const taskSummary = tasksRes?.meta.summary;

  const { data: users = [] } = useQuery({
    queryKey: ["rbac-users", "all"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users", { all: "true" })).data,
  });
  const { data: projects = [] } = useQuery({
    queryKey: ["erp-projects-mini", "all"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; projectCode: string; title: string }>>("/api/projects", { all: "true" })).data,
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["erp-tasks-unified"] });
    qc.invalidateQueries({ queryKey: ["erp-tasks-hub"] });
    qc.invalidateQueries({ queryKey: ["erp-dashboard-summary"] });
    qc.invalidateQueries({ queryKey: ["erp-projects"] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload = {
        branchId: activeBranchId || undefined,
        title: title.trim(),
        description: description.trim() || null,
        priority,
        status,
        assignedToId: assignedToId || null,
        projectId: projectId || null,
        dueDate: dueDate || null,
      };
      return editId ? apiClient.patch(`/api/projects/tasks/${editId}`, payload) : apiClient.post("/api/projects/tasks", payload);
    },
    onSuccess: () => {
      invalidateAll();
      toast.success(editId ? "Task updated" : "Task assigned");
      setModalOpen(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to save task"),
  });

  const statusMut = useMutation({
    mutationFn: async ({ id, nextStatus }: { id: string; nextStatus: TaskItem["status"] }) => {
      setCompletingId(id);
      return apiClient.patch(`/api/projects/tasks/${id}/status`, { status: nextStatus });
    },
    onSuccess: () => {
      invalidateAll();
      toast.success("Task status updated");
    },
    onSettled: () => setCompletingId(null),
  });

  const completeMilestoneMut = useMutation({
    mutationFn: async (milestoneId: string) => {
      setCompletingId(milestoneId);
      return apiClient.patch(`/api/projects/milestones/${milestoneId}`, { isCompleted: true });
    },
    onSuccess: () => {
      invalidateAll();
      toast.success("Milestone marked completed & project progress updated!");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not complete milestone"),
    onSettled: () => setCompletingId(null),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/projects/tasks/${id}`),
    onSuccess: () => {
      invalidateAll();
      toast.success("Task deleted");
    },
  });

  const todayIso = unifiedFeed?.todayIso || new Date().toISOString().slice(0, 10);
  const doneTasks = tasks.filter((t) => t.status === "DONE");
  const openManualTasks = tasks.filter((t) => t.status !== "DONE");
  const displayedManual = mainTab === "DONE" ? doneTasks : openManualTasks;

  const openCreate = (presetToday = true) => {
    setEditId(null);
    setTitle("");
    setDescription("");
    setPriority("HIGH");
    setStatus("TODO");
    setAssignedToId(staffFilter || "");
    setProjectId("");
    setDueDate(presetToday ? todayIso : "");
    setModalOpen(true);
  };

  const openEdit = (t: TaskItem) => {
    setEditId(t.id);
    setTitle(t.title);
    setDescription(t.description || "");
    setPriority(t.priority);
    setStatus(t.status);
    setAssignedToId(t.assignedToId || "");
    setProjectId(t.projectId || "");
    setDueDate(t.dueDate ? String(t.dueDate).slice(0, 10) : "");
    setModalOpen(true);
  };

  const columns = useMemo<ColumnDef<TaskItem>[]>(
    () => [
      {
        accessorKey: "title",
        header: "Task & Scope",
        cell: ({ row }) => {
          const t = row.original;
          return (
            <div className="min-w-[200px]">
              <p className={`font-bold ${t.status === "DONE" ? "line-through text-muted-foreground" : "text-foreground"}`}>{t.title}</p>
              <p className="text-[10.5px] text-muted-foreground truncate max-w-[320px]">
                {t.project ? (
                  <Link href={`/projects/${t.project.id}`} className="text-primary font-mono font-semibold hover:underline">
                    {t.project.projectCode} — {t.project.title}
                  </Link>
                ) : t.engagement ? (
                  <Link href={`/engagements/${t.engagement.id}`} className="text-emerald-700 font-mono font-semibold hover:underline">
                    {t.engagement.engagementCode}
                  </Link>
                ) : (
                  "General Daily Task"
                )}
              </p>
            </div>
          );
        },
      },
      {
        id: "assignee",
        header: "Assigned To",
        cell: ({ row }) => <UserAvatar name={row.original.assignedTo?.fullName} avatarUrl={row.original.assignedTo?.avatarUrl} size="sm" />,
      },
      {
        accessorKey: "dueDate",
        header: "Deadline",
        cell: ({ row }) => {
          const t = row.original;
          if (!t.dueDate) return <span className="text-muted-foreground text-[11px]">No deadline</span>;
          const d = String(t.dueDate).slice(0, 10);
          const late = t.status !== "DONE" && d < todayIso;
          const isToday = t.status !== "DONE" && d === todayIso;
          return (
            <span className={`font-mono text-xs font-bold ${late ? "text-rose-600" : isToday ? "text-amber-600" : "text-foreground"}`}>
              {d}{isToday ? " (Today)" : late ? " (Overdue)" : ""}
            </span>
          );
        },
      },
      {
        accessorKey: "priority",
        header: "Priority",
        cell: ({ row }) => (
          <Badge tone={row.original.priority === "URGENT" || row.original.priority === "HIGH" ? "rose" : row.original.priority === "MEDIUM" ? "amber" : "slate"}>
            {row.original.priority}
          </Badge>
        ),
      },
      { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => {
          const t = row.original;
          return (
            <RowActions
              onEdit={perm.canEdit ? () => openEdit(t) : undefined}
              onDelete={
                perm.canDelete
                  ? async () => {
                      const ok = await confirm({ title: `Delete task '${t.title}'?`, message: "This removes the task permanently.", confirmLabel: "Delete" });
                      if (ok) delMut.mutate(t.id);
                    }
                  : undefined
              }
              extraActions={
                t.status !== "DONE"
                  ? [{ label: "Mark Done", icon: <CheckCircle2 size={13} className="text-emerald-600" />, onClick: () => statusMut.mutate({ id: t.id, nextStatus: "DONE" }) }]
                  : [{ label: "Reopen", icon: <ListChecks size={13} className="text-blue-600" />, onClick: () => statusMut.mutate({ id: t.id, nextStatus: "IN_PROGRESS" }) }]
              }
            />
          );
        },
      },
    ],
    [confirm, delMut, perm.canDelete, perm.canEdit, statusMut, todayIso]
  );

  const summary = unifiedFeed?.summary;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <ListChecks size={18} className="text-primary" /> My Day — Unified Tasks, Follow-Ups &amp; Deadlines
          </h1>
          <p className="text-xs text-muted-foreground">
            Auto-syncs every assigned Task, Lead Follow-Up, Project Deadline, Milestone, DM Deliverable, Legal Filing &amp; Support Ticket in one queue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <div className="w-52">
              <SearchableSelect
                value={staffFilter}
                onChange={setStaffFilter}
                options={users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))}
                placeholder="All Staff (Filter Member)..."
              />
            </div>
          )}
          {mainTab === "MANUAL" && (
            <div className="inline-flex rounded-sm border border-border bg-surface p-0.5">
              <button type="button" onClick={() => setViewMode("list")} className={`px-2.5 py-1 rounded-sm text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${viewMode === "list" ? "bg-primary text-white" : "text-muted-foreground"}`}>
                <List size={13} /> List
              </button>
              <button type="button" onClick={() => setViewMode("kanban")} className={`px-2.5 py-1 rounded-sm text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${viewMode === "kanban" ? "bg-primary text-white" : "text-muted-foreground"}`}>
                <Kanban size={13} /> Kanban
              </button>
            </div>
          )}
          {perm.canCreate && (
            <Button size="sm" onClick={() => openCreate(true)}>
              <Plus size={14} /> Assign Task
            </Button>
          )}
        </div>
      </div>

      {/* Cross-Module KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          icon={CalendarClock}
          colorClass="bg-gradient-to-br from-amber-500 to-orange-600"
          value={summary?.todayCount ?? 0}
          label="Due Today (All Modules)"
          badgeText={todayIso}
          badgeTone="amber"
        />
        <KpiCard
          icon={AlertTriangle}
          colorClass="bg-gradient-to-br from-rose-500 to-red-600"
          value={summary?.overdueCount ?? 0}
          label="Overdue Work Items"
          badgeText={(summary?.overdueCount ?? 0) > 0 ? "Needs Immediate Action" : "On Track"}
          badgeTone={(summary?.overdueCount ?? 0) > 0 ? "rose" : "emerald"}
        />
        <KpiCard
          icon={Layers}
          colorClass="bg-gradient-to-br from-blue-500 to-indigo-600"
          value={summary?.total ?? 0}
          label="Total Active Workload"
          badgeText={`${summary?.bySource?.LEAD_FOLLOWUP ?? 0} Leads • ${(summary?.bySource?.PROJECT_DEADLINE ?? 0) + (summary?.bySource?.MILESTONE ?? 0)} Proj/MS`}
          badgeTone="blue"
        />
        <KpiCard
          icon={CheckCircle2}
          colorClass="bg-gradient-to-br from-emerald-500 to-teal-600"
          value={doneTasks.length}
          label="Completed Manual Tasks"
          badgeText={`${tasks.length > 0 ? Math.round((doneTasks.length / tasks.length) * 100) : 0}% Rate`}
          badgeTone="emerald"
        />
      </div>

      <Tabs
        activeTab={mainTab}
        onChange={(next) => { setMainTab(next as "UNIFIED" | "MANUAL" | "DONE"); manualTbl.setPage(1); }}
        tabs={[
          { id: "UNIFIED", label: `My Day & All Deadlines (${summary?.total ?? 0})` },
          { id: "MANUAL", label: `Manual Tasks (${taskSummary?.openCount ?? openManualTasks.length})` },
          { id: "DONE", label: `Completed Tasks (${taskSummary?.doneCount ?? doneTasks.length})` },
        ]}
      />

      {mainTab === "UNIFIED" && (
        <UnifiedDeadlinesView
          feed={unifiedFeed}
          isLoading={loadingUnified}
          horizon={horizon}
          onHorizonChange={(h) => { setHorizon(h); unifiedTbl.setPage(1); }}
          sourceFilter={unifiedSource}
          onSourceFilterChange={(s) => { setUnifiedSource(s); unifiedTbl.setPage(1); }}
          serverPagination={unifiedTbl.bindServerPagination(unifiedRes?.meta, fetchingUnified)}
          onQuickCompleteTask={(id) => statusMut.mutate({ id, nextStatus: "DONE" })}
          onQuickCompleteMilestone={(id) => completeMilestoneMut.mutate(id)}
          completingId={completingId}
          onRefresh={() => void refetchUnified()}
        />
      )}

      {(mainTab === "MANUAL" || mainTab === "DONE") && (
        viewMode === "list" || mainTab === "DONE" ? (
          <DataTable
            columns={columns}
            data={tasks}
            isLoading={loadingTasks}
            serverPagination={manualTbl.bindServerPagination(tasksRes?.meta, fetchingTasks)}
            dateFieldKey="dueDate"
            exportFilename="daily-tasks.csv"
            quickFilters={[
              { id: "priority", label: "Priorities", options: ["URGENT", "HIGH", "MEDIUM", "LOW"].map((p) => ({ value: p, label: p })) },
              { id: "status", label: "Statuses", options: ["TODO", "IN_PROGRESS", "REVIEW", "DONE"].map((s) => ({ value: s, label: s.replaceAll("_", " ") })) },
            ]}
            searchPlaceholder="Search task title, project, assignee..."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {TASK_COLS.map((col) => {
              const colItems = tasks.filter((t) => t.status === col.id);
              return (
                <div key={col.id} className={`rounded-sm border border-border border-t-4 ${col.border} bg-muted/20 flex flex-col max-h-[68vh]`}>
                  <div className={`px-3 py-2 border-b border-border flex items-center justify-between text-xs font-extrabold ${col.header}`}>
                    <span>{col.label}</span>
                    <Badge tone="slate">{colItems.length}</Badge>
                  </div>
                  <div className="p-2.5 space-y-2 overflow-y-auto">
                    {colItems.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground text-center py-6">No tasks</p>
                    ) : (
                      colItems.map((t) => (
                        <div key={t.id} className="p-3 rounded-sm bg-surface border border-border shadow-2xs space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-1.5">
                            <button type="button" onClick={() => openEdit(t)} className="font-bold text-left hover:text-primary cursor-pointer">{t.title}</button>
                            <Badge tone={t.priority === "URGENT" || t.priority === "HIGH" ? "rose" : "blue"}>{t.priority}</Badge>
                          </div>
                          {t.description && <p className="text-[11px] text-muted-foreground line-clamp-2">{t.description}</p>}
                          <div className="flex items-center justify-between pt-1.5 border-t border-border/60">
                            <UserAvatar name={t.assignedTo?.fullName} avatarUrl={t.assignedTo?.avatarUrl} size="xs" />
                            <span className="font-mono text-[10.5px] text-muted-foreground">{t.dueDate ? String(t.dueDate).slice(0, 10) : "—"}</span>
                          </div>
                          <div className="flex justify-between gap-1 pt-1">
                            {col.id !== "DONE" && (
                              <Button
                                size="sm"
                                variant="secondary"
                                className="h-6 px-2 text-[10.5px] flex-1"
                                onClick={() => statusMut.mutate({ id: t.id, nextStatus: col.id === "TODO" ? "IN_PROGRESS" : col.id === "IN_PROGRESS" ? "REVIEW" : "DONE" })}
                              >
                                Move → {col.id === "TODO" ? "In Progress" : col.id === "IN_PROGRESS" ? "Review" : "Done"}
                              </Button>
                            )}
                            {perm.canDelete && (
                              <Button size="icon" variant="ghost" className="h-6 w-6 text-danger" onClick={() => delMut.mutate(t.id)}>
                                <Trash2 size={11} />
                              </Button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      <AppPopup
        visible={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editId ? "Edit Task" : "Assign Daily / Deadline Task"}
        size="md"
        footer={
          <>
            <Button size="sm" isLoading={saveMut.isPending} disabled={title.trim().length < 2} onClick={() => saveMut.mutate()}>
              {editId ? "Update Task" : "Assign Task"}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div><Label required>Task Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Deploy SSL & verify live DNS for client" /></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Assign To Staff</Label>
              <SearchableSelect value={assignedToId} onChange={setAssignedToId} options={users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))} placeholder="Select staff member..." />
            </div>
            <div>
              <Label>Deadline / Target Date</Label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <div>
              <Label>Priority</Label>
              <select value={priority} onChange={(e) => setPriority(e.target.value as TaskItem["priority"])} className="inputField">
                <option value="URGENT">URGENT</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
            <div>
              <Label>Link Project (Optional)</Label>
              <SearchableSelect value={projectId} onChange={setProjectId} options={projects.map((p) => ({ value: p.id, label: `${p.projectCode} — ${p.title}` }))} placeholder="General task (optional project)" />
            </div>
          </div>
          <div><Label>Instructions / Description</Label><Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Detailed deliverables, acceptance criteria, or links..." /></div>
        </div>
      </AppPopup>
    </div>
  );
}
