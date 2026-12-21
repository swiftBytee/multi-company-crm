"use client";

import * as React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Kanban,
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

interface TaskItem {
  id: string;
  branchId: string;
  projectId: string | null;
  engagementId: string | null;
  title: string;
  description: string | null;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "TODO" | "IN_PROGRESS" | "REVIEW" | "DONE";
  assignedToId: string | null;
  dueDate: string | null;
  completedAt: string | null;
  createdAt: string;
  branch?: { id: string; name: string; branchCode: string } | null;
  project?: { id: string; projectCode: string; title: string } | null;
  engagement?: { id: string; engagementCode: string; service?: { name: string } } | null;
  assignedTo?: { id: string; fullName: string; email?: string; avatarUrl?: string | null } | null;
  createdBy?: { id: string; fullName: string; avatarUrl?: string | null } | null;
}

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
  const { activeBranchId, activeFinancialYear } = useTenantStore();

  const [scopeTab, setScopeTab] = React.useState("ALL");
  const [viewMode, setViewMode] = React.useState<"list" | "kanban">("list");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editId, setEditId] = React.useState<string | null>(null);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [priority, setPriority] = React.useState<TaskItem["priority"]>("HIGH");
  const [status, setStatus] = React.useState<TaskItem["status"]>("TODO");
  const [assignedToId, setAssignedToId] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [dueDate, setDueDate] = React.useState(new Date().toISOString().slice(0, 10));

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ["erp-tasks-hub", activeBranchId, activeFinancialYear],
    queryFn: async () =>
      (
        await apiClient.get<TaskItem[]>("/api/projects/tasks", {
          financialYear: activeFinancialYear !== "ALL" ? activeFinancialYear : undefined,
        })
      ).data,
  });

  const { data: users = [] } = useQuery({
    queryKey: ["rbac-users"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users")).data,
  });
  const { data: projects = [] } = useQuery({
    queryKey: ["erp-projects-mini"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; projectCode: string; title: string }>>("/api/projects")).data,
  });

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
      qc.invalidateQueries({ queryKey: ["erp-tasks-hub"] });
      qc.invalidateQueries({ queryKey: ["erp-dashboard-summary"] });
      toast.success(editId ? "Task updated" : "Task assigned");
      setModalOpen(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to save task"),
  });

  const statusMut = useMutation({
    mutationFn: async ({ id, nextStatus }: { id: string; nextStatus: TaskItem["status"] }) =>
      apiClient.patch(`/api/projects/tasks/${id}/status`, { status: nextStatus }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-tasks-hub"] });
      qc.invalidateQueries({ queryKey: ["erp-dashboard-summary"] });
    },
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/projects/tasks/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-tasks-hub"] });
      toast.success("Task deleted");
    },
  });

  const todayIso = new Date().toISOString().slice(0, 10);
  const todayTasks = tasks.filter((t) => t.status !== "DONE" && String(t.dueDate || "").slice(0, 10) === todayIso);
  const overdueTasks = tasks.filter((t) => t.status !== "DONE" && t.dueDate && String(t.dueDate).slice(0, 10) < todayIso);
  const doneTasks = tasks.filter((t) => t.status === "DONE");

  const displayed = React.useMemo(() => {
    if (scopeTab === "TODAY") return todayTasks;
    if (scopeTab === "OVERDUE") return overdueTasks;
    if (scopeTab === "DONE") return doneTasks;
    if (scopeTab === "OPEN") return tasks.filter((t) => t.status !== "DONE");
    return tasks;
  }, [scopeTab, tasks, todayTasks, overdueTasks, doneTasks]);

  const openCreate = (presetToday = true) => {
    setEditId(null);
    setTitle("");
    setDescription("");
    setPriority("HIGH");
    setStatus("TODO");
    setAssignedToId("");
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

  const columns = React.useMemo<ColumnDef<TaskItem>[]>(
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <ListChecks size={18} className="text-primary" /> Daily Tasks &amp; Deadline Tracker
          </h1>
          <p className="text-xs text-muted-foreground">
            Assign daily or deadline-bound tasks across teams, track today&apos;s priorities, and move tasks from To Do to Done.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-sm border border-border bg-surface p-0.5">
            <button type="button" onClick={() => setViewMode("list")} className={`px-2.5 py-1 rounded-sm text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${viewMode === "list" ? "bg-primary text-white" : "text-muted-foreground"}`}>
              <List size={13} /> List
            </button>
            <button type="button" onClick={() => setViewMode("kanban")} className={`px-2.5 py-1 rounded-sm text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${viewMode === "kanban" ? "bg-primary text-white" : "text-muted-foreground"}`}>
              <Kanban size={13} /> Kanban
            </button>
          </div>
          {perm.canCreate && (
            <Button size="sm" onClick={() => openCreate(true)}>
              <Plus size={14} /> Assign Task
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard icon={CalendarClock} colorClass="bg-gradient-to-br from-amber-500 to-orange-600" value={todayTasks.length} label="Due Today" badgeText={todayIso} badgeTone="amber" />
        <KpiCard icon={AlertTriangle} colorClass="bg-gradient-to-br from-rose-500 to-red-600" value={overdueTasks.length} label="Overdue Tasks" badgeText={overdueTasks.length > 0 ? "Needs Action" : "On Track"} badgeTone={overdueTasks.length > 0 ? "rose" : "emerald"} />
        <KpiCard icon={ListChecks} colorClass="bg-gradient-to-br from-blue-500 to-indigo-600" value={tasks.filter((t) => t.status !== "DONE").length} label="Open Tasks" badgeText={`${tasks.length} Total`} badgeTone="blue" />
        <KpiCard icon={CheckCircle2} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={doneTasks.length} label="Completed Tasks" badgeText={`${tasks.length > 0 ? Math.round((doneTasks.length / tasks.length) * 100) : 0}% Rate`} badgeTone="emerald" />
      </div>

      <Tabs
        activeTab={scopeTab}
        onChange={setScopeTab}
        tabs={[
          { id: "ALL", label: `All Tasks (${tasks.length})` },
          { id: "TODAY", label: `Today (${todayTasks.length})` },
          { id: "OVERDUE", label: `Overdue (${overdueTasks.length})` },
          { id: "OPEN", label: `Open (${tasks.length - doneTasks.length})` },
          { id: "DONE", label: `Completed (${doneTasks.length})` },
        ]}
      />

      {viewMode === "list" ? (
        <DataTable
          columns={columns}
          data={displayed}
          isLoading={isLoading}
          dateFieldKey="dueDate"
          exportFilename="daily-tasks.csv"
          quickFilters={[
            { id: "priority", label: "Priorities", options: ["URGENT", "HIGH", "MEDIUM", "LOW"].map((p) => ({ value: p, label: p })), predicate: (r, val) => r.priority === val },
            { id: "status", label: "Statuses", options: ["TODO", "IN_PROGRESS", "REVIEW", "DONE"].map((s) => ({ value: s, label: s.replaceAll("_", " ") })), predicate: (r, val) => r.status === val },
          ]}
          searchPlaceholder="Search task title, project, assignee..."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {TASK_COLS.map((col) => {
            const colItems = displayed.filter((t) => t.status === col.id);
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
