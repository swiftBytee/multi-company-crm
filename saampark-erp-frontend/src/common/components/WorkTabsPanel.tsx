"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  DollarSign,
  FileText,
  MessageSquare,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { formatDateDMY } from "@/common/utility/dateFormat";
import { StatusBadge } from "@/common/components/StatusBadge";
import { UserAvatar } from "@/common/components/UserAvatar";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Textarea } from "@/common/components/ui/textarea";
import { MediaRecorderBar } from "@/common/components/MediaRecorderBar";
import { SearchableSelect } from "@/common/components/SearchableSelect";

export interface WorkspaceTaskItem {
  id: string;
  title: string;
  description?: string | null;
  priority: string;
  status: string;
  dueDate: string | null;
  assignedTo?: { id?: string; fullName: string; avatarUrl?: string | null } | null;
}

export interface WorkspaceGanttItem {
  id: string;
  title: string;
  startDate?: string | null;
  endDate?: string | null;
  progressPct: number;
  status: string;
}

export interface WorkspaceExpenseItem {
  id: string;
  expenseCode: string;
  title: string;
  amount: number | string;
  expenseDate: string;
  paymentMode: string;
  approvalStatus: string;
  category?: { name: string } | null;
}

export function WorkTabsPanel({
  activeTab,
  entityType,
  entityId,
  branchId,
  tasks,
  ganttItems,
  expenses,
  users,
  onInvalidate,
}: {
  activeTab: "tasks-list" | "tasks-kanban" | "gantt" | "notes" | "files" | "comments" | "timesheets" | "expenses";
  entityType: "PROJECT" | "ENGAGEMENT";
  entityId: string;
  branchId: string;
  tasks: WorkspaceTaskItem[];
  ganttItems: WorkspaceGanttItem[];
  expenses: WorkspaceExpenseItem[];
  users: Array<{ id: string; fullName: string; email?: string }>;
  onInvalidate: () => void;
}) {
  const qc = useQueryClient();
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPriority, setTaskPriority] = useState("HIGH");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [taskDue, setTaskDue] = useState(new Date().toISOString().slice(0, 10));

  const [noteText, setNoteText] = useState("");
  const [tsDate, setTsDate] = useState(new Date().toISOString().slice(0, 10));
  const [tsHours, setTsHours] = useState("2");
  const [tsDesc, setTsDesc] = useState("");
  const [tsBillable, setTsBillable] = useState(true);

  const [expTitle, setExpTitle] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expCatId, setExpCatId] = useState("");
  const [expMode, setExpMode] = useState("UPI");

  const fileEntityType = entityType === "PROJECT" ? "Project" : "ServiceEngagement";

  const { data: notes = [] } = useQuery({
    queryKey: ["work-notes", entityType, entityId],
    enabled: activeTab === "notes" || activeTab === "comments",
    queryFn: async () =>
      (
        await apiClient.get<
          Array<{ id: string; note: string; visibility: string; isPinned: boolean; createdAt: string; author: { fullName: string; avatarUrl?: string | null } }>
        >("/api/profiles/notes", { targetType: entityType, targetId: entityId })
      ).data,
  });

  const { data: files = [] } = useQuery({
    queryKey: ["work-files", fileEntityType, entityId],
    enabled: activeTab === "files",
    queryFn: async () =>
      (
        await apiClient.get<
          Array<{ id: string; fileName: string; fileUrl: string; mimeType: string; fileSizeKb: number; createdAt: string; uploadedBy?: { fullName: string; avatarUrl?: string | null } }>
        >("/api/collab/files", { entityType: fileEntityType, entityId })
      ).data,
  });

  const { data: timesheets = [] } = useQuery({
    queryKey: ["work-timesheets", entityType, entityId],
    enabled: activeTab === "timesheets",
    queryFn: async () =>
      (
        await apiClient.get<
          Array<{ id: string; workDate: string; hours: number | string; description: string; isBillable: boolean; user: { fullName: string; avatarUrl?: string | null } }>
        >("/api/collab/timesheets", entityType === "PROJECT" ? { projectId: entityId } : { engagementId: entityId })
      ).data,
  });

  const { data: expCategories = [] } = useQuery({
    queryKey: ["erp-exp-cats"],
    enabled: activeTab === "expenses",
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>("/api/billing/expense-categories")).data,
  });

  const addTaskMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/projects/tasks", {
        branchId: branchId || undefined,
        ...(entityType === "PROJECT" ? { projectId: entityId } : { engagementId: entityId }),
        title: taskTitle.trim(),
        priority: taskPriority,
        assignedToId: taskAssignee || null,
        dueDate: taskDue || null,
      }),
    onSuccess: () => {
      setTaskTitle("");
      setTaskAssignee("");
      onInvalidate();
      toast.success("Task added");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const taskStatusMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) =>
      apiClient.patch(`/api/projects/tasks/${id}/status`, { status }),
    onSuccess: () => onInvalidate(),
  });

  const addNoteMut = useMutation({
    mutationFn: async (visibility: "ADMIN_ONLY" | "VISIBLE_TO_SUBJECT") =>
      apiClient.post("/api/profiles/notes", { targetType: entityType, targetId: entityId, note: noteText.trim(), visibility }),
    onSuccess: () => {
      setNoteText("");
      qc.invalidateQueries({ queryKey: ["work-notes", entityType, entityId] });
      toast.success(activeTab === "comments" ? "Comment posted" : "Note saved");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const uploadFileMut = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("entityType", fileEntityType);
      fd.append("entityId", entityId);
      return apiClient.post("/api/collab/files/upload", fd);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["work-files", fileEntityType, entityId] });
      toast.success("File uploaded");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Upload failed"),
  });

  const addTsMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/collab/timesheets", {
        branchId: branchId || undefined,
        ...(entityType === "PROJECT" ? { projectId: entityId } : { engagementId: entityId }),
        workDate: tsDate,
        hours: Number(tsHours),
        description: tsDesc.trim(),
        isBillable: tsBillable,
      }),
    onSuccess: () => {
      setTsDesc("");
      qc.invalidateQueries({ queryKey: ["work-timesheets", entityType, entityId] });
      toast.success("Timesheet logged");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const addExpMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/billing/expenses", {
        branchId,
        ...(expCatId || expCategories[0]?.id ? { categoryId: expCatId || expCategories[0]?.id } : { categoryName: entityType === "PROJECT" ? "Project Expense" : "Retainer Expense" }),
        ...(entityType === "PROJECT" ? { projectId: entityId } : { engagementId: entityId }),
        title: expTitle.trim(),
        amount: Number(expAmount),
        expenseDate: new Date().toISOString().slice(0, 10),
        paymentMode: expMode,
      }),
    onSuccess: () => {
      setExpTitle(""); setExpAmount("");
      qc.invalidateQueries({ queryKey: ["erp-expenses"] });
      qc.invalidateQueries({ queryKey: ["work-exp-cats"] });
      onInvalidate();
      toast.success("Project expense recorded");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to record expense"),
  });

  if (activeTab === "tasks-list") {
    return (
      <div className="card-3d p-4 space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_165px_125px_100px_auto] gap-2">
          <Input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Add task title..." />
          <SearchableSelect value={taskAssignee} onChange={setTaskAssignee} options={users.map((u) => ({ value: u.id, label: u.fullName }))} placeholder="Assignee..." />
          <Input type="date" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
          <select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value)} className="inputField">
            <option value="URGENT">Urgent</option><option value="HIGH">High</option><option value="MEDIUM">Medium</option><option value="LOW">Low</option>
          </select>
          <Button size="sm" disabled={taskTitle.trim().length < 2} isLoading={addTaskMut.isPending} onClick={() => addTaskMut.mutate()}><Plus size={13} /> Add</Button>
        </div>

        {tasks.length === 0 ? (
          <p className="text-muted-foreground text-center py-6">No tasks yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Task</th><th className="p-2.5 text-left">Assignee</th><th className="p-2.5 text-left">Due</th><th className="p-2.5 text-center">Priority</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Action</th></tr></thead>
              <tbody className="divide-y divide-border/70">
                {tasks.map((t) => (
                  <tr key={t.id}>
                    <td className={`p-2.5 font-bold ${t.status === "DONE" ? "line-through text-muted-foreground" : ""}`}>{t.title}</td>
                    <td className="p-2.5"><UserAvatar name={t.assignedTo?.fullName} avatarUrl={t.assignedTo?.avatarUrl} size="xs" /></td>
                    <td className="p-2.5 font-mono">{t.dueDate ? String(t.dueDate).slice(0, 10) : "—"}</td>
                    <td className="p-2.5 text-center"><Badge tone={t.priority === "HIGH" || t.priority === "URGENT" ? "rose" : "blue"}>{t.priority}</Badge></td>
                    <td className="p-2.5 text-center"><StatusBadge status={t.status} /></td>
                    <td className="p-2.5 text-right">
                      {t.status !== "DONE" && (
                        <Button size="sm" variant="success" className="h-7 px-2" onClick={() => taskStatusMut.mutate({ id: t.id, status: "DONE" })}>
                          <CheckCircle2 size={12} /> Done
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (activeTab === "tasks-kanban") {
    const cols = [
      { id: "TODO", label: "To Do", border: "border-t-slate-400" },
      { id: "IN_PROGRESS", label: "In Progress", border: "border-t-blue-500" },
      { id: "REVIEW", label: "Review", border: "border-t-amber-500" },
      { id: "DONE", label: "Done", border: "border-t-emerald-500" },
    ];
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {cols.map((c) => {
          const list = tasks.filter((t) => t.status === c.id);
          return (
            <div key={c.id} className={`rounded-sm border border-border border-t-4 ${c.border} bg-muted/20 p-2.5 space-y-2`}>
              <div className="flex justify-between items-center text-xs font-extrabold px-1"><span>{c.label}</span><Badge tone="slate">{list.length}</Badge></div>
              {list.length === 0 ? <p className="text-[11px] text-muted-foreground text-center py-5">Empty</p> : list.map((t) => (
                <div key={t.id} className="p-2.5 rounded-sm bg-surface border border-border space-y-2 text-xs shadow-2xs">
                  <div className="flex justify-between gap-1"><span className="font-bold">{t.title}</span><Badge tone={t.priority === "HIGH" || t.priority === "URGENT" ? "rose" : "blue"}>{t.priority}</Badge></div>
                  <div className="flex items-center justify-between"><UserAvatar name={t.assignedTo?.fullName} avatarUrl={t.assignedTo?.avatarUrl} size="xs" /><span className="font-mono text-[10px] text-muted-foreground">{t.dueDate ? String(t.dueDate).slice(0, 10) : "—"}</span></div>
                  {c.id !== "DONE" && (
                    <Button size="sm" variant="secondary" className="w-full h-6 text-[10.5px]" onClick={() => taskStatusMut.mutate({ id: t.id, status: c.id === "TODO" ? "IN_PROGRESS" : c.id === "IN_PROGRESS" ? "REVIEW" : "DONE" })}>
                      Advance → {c.id === "TODO" ? "In Progress" : c.id === "IN_PROGRESS" ? "Review" : "Done"}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    );
  }

  if (activeTab === "gantt") {
    return (
      <div className="card-3d p-4 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold">Gantt Timeline &amp; Progress Bars ({ganttItems.length})</h3>
          <Badge tone="blue">Live Schedule</Badge>
        </div>
        {ganttItems.length === 0 ? (
          <p className="text-muted-foreground text-center py-6">Add milestones, tasks, or service cycles with dates to visualize the Gantt timeline.</p>
        ) : (
          <div className="space-y-2.5">
            {ganttItems.map((g, idx) => (
              <div key={g.id} className="p-2.5 rounded-sm border border-border bg-muted/20 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-foreground">{idx + 1}. {g.title}</span>
                  <div className="flex items-center gap-2 font-mono text-[10.5px] text-muted-foreground">
                    <span>{g.startDate ? String(g.startDate).slice(0, 10) : "—"} → {g.endDate ? String(g.endDate).slice(0, 10) : "—"}</span>
                    <StatusBadge status={g.status} />
                  </div>
                </div>
                <div className="h-3 rounded-sm bar-groove-3d overflow-hidden">
                  <div
                    style={{ width: `${Math.max(4, Math.min(100, g.progressPct))}%` }}
                    className={`h-full transition-all ${g.progressPct >= 100 ? "bg-emerald-500" : "bg-gradient-to-r from-blue-500 to-indigo-600"}`}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (activeTab === "notes" || activeTab === "comments") {
    const isComments = activeTab === "comments";
    const visFilter = isComments ? "VISIBLE_TO_SUBJECT" : "ADMIN_ONLY";
    const filtered = notes.filter((n) => n.visibility === visFilter);
    return (
      <div className="card-3d p-4 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold inline-flex items-center gap-1.5">
            <MessageSquare size={14} className="text-primary" /> {isComments ? "Discussion Comments" : "Internal Notes"} ({filtered.length})
          </h3>
          <Badge tone={isComments ? "emerald" : "amber"}>{isComments ? "Shared / Visible" : "Staff Internal Only"}</Badge>
        </div>
        <div className="flex gap-2">
          <Textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder={isComments ? "Write a comment or client update..." : "Write an internal note..."} className="min-h-[60px]" />
          <Button size="sm" disabled={noteText.trim().length < 2} isLoading={addNoteMut.isPending} onClick={() => addNoteMut.mutate(visFilter)}>
            Post
          </Button>
        </div>
        <div className="space-y-2">
          {filtered.length === 0 ? (
            <p className="text-muted-foreground text-center py-4">No {isComments ? "comments" : "notes"} yet.</p>
          ) : (
            filtered.map((n) => (
              <div key={n.id} className="p-3 rounded-sm border border-border bg-surface space-y-1">
                <div className="flex items-center justify-between">
                  <UserAvatar name={n.author?.fullName} avatarUrl={n.author?.avatarUrl} size="xs" />
                  <span className="font-mono text-[10px] text-muted-foreground">{new Date(n.createdAt).toLocaleString()}</span>
                </div>
                <p className="whitespace-pre-line text-foreground pt-1">{n.note}</p>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (activeTab === "files") {
    return (
      <div className="card-3d p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold inline-flex items-center gap-1.5"><FileText size={14} className="text-primary" /> Uploaded Files &amp; Assets ({files.length})</h3>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-primary text-white font-bold cursor-pointer hover:opacity-90">
            <Upload size={13} /> Upload File
            <input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadFileMut.mutate(f); e.target.value = ""; }} />
          </label>
        </div>
        <MediaRecorderBar compact onRecorded={(file) => uploadFileMut.mutate(file)} />
        {files.length === 0 ? (
          <p className="text-muted-foreground text-center py-6">No files uploaded yet.</p>
        ) : (
          <div className="divide-y divide-border/70">
            {files.map((f) => (
              <div key={f.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <a href={resolveUploadUrl(f.fileUrl)} target="_blank" rel="noreferrer" className="font-bold text-primary hover:underline truncate block">{f.fileName}</a>
                  <p className="text-[10.5px] text-muted-foreground font-mono">{f.fileSizeKb} KB • {f.uploadedBy?.fullName || "Staff"} • {new Date(f.createdAt).toLocaleDateString()}</p>
                </div>
                <Button size="icon" variant="ghost" className="h-7 w-7 text-danger" onClick={async () => { await apiClient.delete(`/api/collab/files/${f.id}`); qc.invalidateQueries({ queryKey: ["work-files", fileEntityType, entityId] }); toast.success("File removed"); }}>
                  <Trash2 size={12} />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (activeTab === "timesheets") {
    const totalHrs = timesheets.reduce((s, r) => s + Number(r.hours || 0), 0);
    return (
      <div className="card-3d p-4 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold inline-flex items-center gap-1.5"><Clock size={14} className="text-primary" /> Timesheets ({totalHrs.toFixed(1)} hrs logged)</h3>
          <Badge tone="emerald">{timesheets.filter((t) => t.isBillable).reduce((s, t) => s + Number(t.hours), 0).toFixed(1)}h Billable</Badge>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-[130px_90px_1fr_auto_auto] gap-2 items-end">
          <div><Label>Date</Label><Input type="date" value={tsDate} onChange={(e) => setTsDate(e.target.value)} /></div>
          <div><Label>Hours</Label><Input type="number" step="0.5" min={0.5} max={24} value={tsHours} onChange={(e) => setTsHours(e.target.value)} /></div>
          <div><Label>Work Description</Label><Input value={tsDesc} onChange={(e) => setTsDesc(e.target.value)} placeholder="What was completed..." /></div>
          <label className="inline-flex items-center gap-1.5 h-9 px-2 text-xs font-semibold cursor-pointer"><input type="checkbox" checked={tsBillable} onChange={(e) => setTsBillable(e.target.checked)} className="accent-primary" /> Billable</label>
          <Button size="sm" disabled={tsDesc.trim().length < 2} isLoading={addTsMut.isPending} onClick={() => addTsMut.mutate()}><Plus size={13} /> Log Hours</Button>
        </div>
        {timesheets.length === 0 ? (
          <p className="text-muted-foreground text-center py-6">No timesheet entries logged yet.</p>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2 text-left">Date</th><th className="p-2 text-left">Staff</th><th className="p-2 text-left">Work Done</th><th className="p-2 text-right">Hours</th><th className="p-2 text-right">Del</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {timesheets.map((ts) => (
                <tr key={ts.id}>
                  <td className="p-2 font-mono">{String(ts.workDate).slice(0, 10)}</td>
                  <td className="p-2"><UserAvatar name={ts.user?.fullName} avatarUrl={ts.user?.avatarUrl} size="xs" /></td>
                  <td className="p-2">{ts.description} {ts.isBillable && <Badge tone="emerald" className="ml-1">Billable</Badge>}</td>
                  <td className="p-2 text-right font-mono font-bold text-primary">{Number(ts.hours).toFixed(1)}h</td>
                  <td className="p-2 text-right"><Button size="icon" variant="ghost" className="h-6 w-6 text-danger" onClick={async () => { await apiClient.delete(`/api/collab/timesheets/${ts.id}`); qc.invalidateQueries({ queryKey: ["work-timesheets", entityType, entityId] }); }}><Trash2 size={11} /></Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  const totalExp = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  return (
    <div className="card-3d p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-extrabold inline-flex items-center gap-1.5"><DollarSign size={14} className="text-rose-600" /> Linked Expenses (₹{totalExp.toLocaleString("en-IN")})</h3>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px_110px_110px_auto] gap-2 items-end">
        <div><Label>Expense Title</Label><Input value={expTitle} onChange={(e) => setExpTitle(e.target.value)} placeholder="e.g. Meta Ad Spend / VPS Server / Plugin" /></div>
        <div>
          <Label>Category</Label>
          <select value={expCatId || expCategories[0]?.id || ""} onChange={(e) => setExpCatId(e.target.value)} className="inputField">
            {expCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div><Label>Amount (₹)</Label><Input type="number" min={1} value={expAmount} onChange={(e) => setExpAmount(e.target.value)} /></div>
        <div>
          <Label>Mode</Label>
          <select value={expMode} onChange={(e) => setExpMode(e.target.value)} className="inputField">
            <option value="UPI">UPI</option><option value="BANK_TRANSFER">Bank</option><option value="CARD">Card</option><option value="CASH">Cash</option>
          </select>
        </div>
        <Button size="sm" disabled={expTitle.trim().length < 2 || Number(expAmount) <= 0 || !branchId} isLoading={addExpMut.isPending} onClick={() => addExpMut.mutate()}><Plus size={13} /> Add</Button>
      </div>
      {expenses.length === 0 ? (
        <p className="text-muted-foreground text-center py-6">No linked expenses recorded yet.</p>
      ) : (
        <table className="w-full text-xs">
          <thead className="bg-muted border-b border-border"><tr><th className="p-2 text-left">Code</th><th className="p-2 text-left">Title &amp; Category</th><th className="p-2 text-left">Date</th><th className="p-2 text-right">Amount</th><th className="p-2 text-center">Status</th></tr></thead>
          <tbody className="divide-y divide-border/70">
            {expenses.map((ex) => (
              <tr key={ex.id}>
                <td className="p-2 font-mono font-bold">{ex.expenseCode}</td>
                <td className="p-2"><strong>{ex.title}</strong><span className="text-muted-foreground ml-1.5">({ex.category?.name || "General"})</span></td>
                <td className="p-2 font-mono">{formatDateDMY(ex.expenseDate)}</td>
                <td className="p-2 text-right font-mono font-bold text-rose-600">₹{Number(ex.amount).toLocaleString("en-IN")}</td>
                <td className="p-2 text-center"><StatusBadge status={ex.approvalStatus} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
