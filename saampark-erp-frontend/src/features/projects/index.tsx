"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { CheckCircle2, DollarSign, FolderKanban, Plus, Receipt, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";
import {
  useAssignProject,
  useCreateProject,
  useCreateTask,
  useMyEarnings,
  useProjects,
  useSetupProjectCommissions,
  useTasks,
  useUnassignProject,
  useUpdateProjectStatus,
  useUpdateTaskStatus,
} from "./hooks/useProjects";

export function ProjectsIndex() {
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const [tab, setTab] = React.useState("projects");

  const { data: projects = [], isLoading } = useProjects();
  const { data: tasks = [] } = useTasks();
  const { data: earnings = [] } = useMyEarnings();
  const { data: branches = [] } = useQuery({ queryKey: ["topbar-branches"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string }>>("/api/org/branches")).data });
  const { data: clients = [] } = useQuery({ queryKey: ["erp-clients", null], queryFn: async () => (await apiClient.get<Array<{ id: string; companyName: string; clientCode: string }>>("/api/crm/clients")).data });
  const { data: users = [] } = useQuery({ queryKey: ["rbac-users"], queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users")).data });

  const createProj = useCreateProject();
  const assignMut = useAssignProject();
  const unassignMut = useUnassignProject();
  const commMut = useSetupProjectCommissions();
  const statusMut = useUpdateProjectStatus();
  const createTaskMut = useCreateTask();
  const taskStatusMut = useUpdateTaskStatus();

  const [newProjOpen, setNewProjOpen] = React.useState(false);
  const [pTitle, setPTitle] = React.useState("");
  const [pClientId, setPClientId] = React.useState("");
  const [pBranchId, setPBranchId] = React.useState("");

  const [assignProjId, setAssignProjId] = React.useState<string | null>(null);
  const [assignUserId, setAssignUserId] = React.useState("");
  const [assignRole, setAssignRole] = React.useState("Lead Developer");

  const [unassignId, setUnassignId] = React.useState<string | null>(null);
  const [unassignReason, setUnassignReason] = React.useState("");

  const [commProjId, setCommProjId] = React.useState<string | null>(null);
  const [commBasisAmt, setCommBasisAmt] = React.useState(50000);
  const [commUserId, setCommUserId] = React.useState("");
  const [commRate, setCommRate] = React.useState(15);

  const [taskOpen, setTaskOpen] = React.useState(false);
  const [tTitle, setTTitle] = React.useState("");
  const [tProjId, setTProjId] = React.useState("");
  const [tUserId, setTUserId] = React.useState("");

  const userOptions = users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><FolderKanban size={18} className="text-primary" /> Projects, Tasks &amp; Commissions</h1>
          <p className="text-xs text-muted-foreground">Assign users/teams, unassign with mandatory reason, Grand Total % splits &amp; full-payment commission release.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setTaskOpen(true)}><Plus size={13} /> Add Task</Button>
          <Button size="sm" onClick={() => { setPBranchId(activeBranchId || branches[0]?.id || ""); setNewProjOpen(true); }}><Plus size={13} /> New Project</Button>
        </div>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "projects", label: `Projects (${projects.length})` },
          { id: "tasks", label: `Tasks (${tasks.length})` },
          { id: "earnings", label: `My Earnings (${earnings.length})` },
        ]}
      />

      {tab === "projects" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {isLoading ? <p className="text-xs text-muted-foreground">Loading...</p> : projects.map((p) => (
            <div key={p.id} className="card-3d p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-extrabold">{p.title}</p>
                  <p className="text-[11px] text-muted-foreground">{p.projectCode} • {p.client.companyName}</p>
                </div>
                <StatusBadge status={p.status} />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-semibold"><span>Progress</span><span>{p.progressPercent}%</span></div>
                <div className="h-2 rounded-sm bar-groove-3d overflow-hidden">
                  <div style={{ width: `${p.progressPercent}%` }} className="h-full bg-gradient-to-r from-blue-500 to-teal-500 bar-fill-3d" />
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-muted-foreground">Active Team ({p.assignments.length})</p>
                <div className="flex flex-wrap gap-1.5">
                  {p.assignments.map((a) => (
                    <span key={a.id} className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold">
                      {a.user?.fullName || a.team?.name} ({a.roleInProj || "Member"})
                      <button
                        type="button"
                        onClick={() => { setUnassignId(a.id); setUnassignReason(""); }}
                        className="text-rose-500 hover:text-rose-700 cursor-pointer"
                        title="Unassign with mandatory reason"
                      >
                        <UserMinus size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-border">
                <Button size="sm" variant="secondary" onClick={() => setAssignProjId(p.id)}><UserPlus size={12} /> Assign</Button>
                <Button size="sm" variant="secondary" onClick={() => setCommProjId(p.id)}><DollarSign size={12} /> Commissions</Button>
                <Link href={`/invoices?new=1&sourceType=PROJECT&clientId=${p.client.id}&projectId=${p.id}`}>
                  <Button size="sm" variant="secondary"><Receipt size={12} /> Bill Project</Button>
                </Link>
                {p.status !== "COMPLETED" && (
                  <Button
                    size="sm"
                    variant="success"
                    onClick={async () => {
                      try {
                        await statusMut.mutateAsync({ id: p.id, status: "COMPLETED", progressPercent: 100 });
                        toast.success("Marked COMPLETED — commission gate synced with client invoices");
                      } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
                    }}
                  >
                    <CheckCircle2 size={12} /> Mark Completed
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "tasks" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Task</th><th className="p-2.5 text-left">Project</th><th className="p-2.5 text-left">Assignee</th><th className="p-2.5 text-center">Priority</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {tasks.map((t) => (
                <tr key={t.id}>
                  <td className="p-2.5 font-bold">{t.title}</td>
                  <td className="p-2.5 text-muted-foreground">{t.project?.projectCode || "—"}</td>
                  <td className="p-2.5">{t.assignedTo?.fullName || "Unassigned"}</td>
                  <td className="p-2.5 text-center"><Badge tone={t.priority === "HIGH" || t.priority === "URGENT" ? "rose" : "blue"}>{t.priority}</Badge></td>
                  <td className="p-2.5 text-center"><StatusBadge status={t.status} /></td>
                  <td className="p-2.5 text-right">
                    {t.status !== "DONE" && (
                      <Button size="sm" variant="secondary" onClick={() => taskStatusMut.mutate({ id: t.id, status: "DONE" })}>Done</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "earnings" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Source</th><th className="p-2.5 text-left">Reference</th><th className="p-2.5 text-right">Grand Total Basis</th><th className="p-2.5 text-right">Earned</th><th className="p-2.5 text-center">Status</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {earnings.map((e) => (
                <tr key={e.id}>
                  <td className="p-2.5 font-bold">{e.sourceType} • {e.roleLabel}</td>
                  <td className="p-2.5 font-mono">{e.project?.projectCode || e.invoice?.invoiceNo || "—"}</td>
                  <td className="p-2.5 text-right">₹{Number(e.grandTotalBasisAmount).toLocaleString("en-IN")} ({Number(e.rateApplied)}%)</td>
                  <td className="p-2.5 text-right font-extrabold text-emerald-600">₹{Number(e.earnedAmount).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={e.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AppPopup visible={newProjOpen} onClose={() => setNewProjOpen(false)} title="Create Project" size="md" footer={<><Button onClick={async () => { try { await createProj.mutateAsync({ branchId: pBranchId, clientId: pClientId, title: pTitle }); toast.success("Project created"); setNewProjOpen(false); setPTitle(""); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>Save Project</Button><Button variant="secondary" onClick={() => setNewProjOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Branch</Label><SearchableSelect options={branches.map((b) => ({ value: b.id, label: b.name, badge: b.branchCode }))} value={pBranchId} onChange={setPBranchId} /></div>
          <div><Label required>Client</Label><SearchableSelect options={clients.map((c) => ({ value: c.id, label: c.companyName, badge: c.clientCode }))} value={pClientId} onChange={setPClientId} placeholder="Search client..." /></div>
          <div><Label required>Project Title</Label><Input value={pTitle} onChange={(e) => setPTitle(e.target.value)} placeholder="VoltGo EV Showroom & ERP" /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(assignProjId)} onClose={() => setAssignProjId(null)} title="Assign Team Member" size="sm" footer={<><Button onClick={async () => { if (!assignProjId || !assignUserId) return; try { await assignMut.mutateAsync({ projectId: assignProjId, body: { userId: assignUserId, roleInProj: assignRole } }); toast.success("Assigned & emailed"); setAssignProjId(null); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>Assign</Button><Button variant="secondary" onClick={() => setAssignProjId(null)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>User</Label><SearchableSelect options={userOptions} value={assignUserId} onChange={setAssignUserId} placeholder="Search staff..." /></div>
          <div><Label required>Role in Project</Label><Input value={assignRole} onChange={(e) => setAssignRole(e.target.value)} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(unassignId)} onClose={() => setUnassignId(null)} title="Unassign With Mandatory Reason" subtitle="Deactivates assignment, forfeits pending commission share & emails user." size="sm" footer={<><Button variant="danger" onClick={async () => { if (!unassignId) return; try { await unassignMut.mutateAsync({ assignmentId: unassignId, reason: unassignReason }); toast.success("Unassigned with audit reason"); setUnassignId(null); } catch (e) { toast.error(e instanceof Error ? e.message : "Reason min 5 chars"); } }}>Confirm Unassign</Button><Button variant="secondary" onClick={() => setUnassignId(null)}>Cancel</Button></>}>
        <div><Label required>Reason (min 5 characters)</Label><Input value={unassignReason} onChange={(e) => setUnassignReason(e.target.value)} placeholder="Reassigned to enterprise ERP rollout" /></div>
      </AppPopup>

      <AppPopup visible={Boolean(commProjId)} onClose={() => setCommProjId(null)} title="Setup Project Commission (Grand Total)" size="sm" footer={<><Button onClick={async () => { if (!commProjId || !commUserId) return; try { await commMut.mutateAsync({ projectId: commProjId, body: { grandTotalBasisAmount: commBasisAmt, allocations: [{ userId: commUserId, roleLabel: "Developer", commissionBasis: "GRAND_TOTAL", payoutType: "PERCENTAGE", rateValue: commRate }] } }); toast.success("Commission allocation saved"); setCommProjId(null); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>Save Split</Button><Button variant="secondary" onClick={() => setCommProjId(null)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Earner</Label><SearchableSelect options={userOptions} value={commUserId} onChange={setCommUserId} placeholder="Search user..." /></div>
          <div><Label required>Project Grand Total Basis (₹)</Label><Input type="number" value={commBasisAmt} onChange={(e) => setCommBasisAmt(Number(e.target.value))} /></div>
          <div><Label required>Commission Rate (%)</Label><Input type="number" step="0.5" value={commRate} onChange={(e) => setCommRate(Number(e.target.value))} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={taskOpen} onClose={() => setTaskOpen(false)} title="Create Task" size="sm" footer={<><Button onClick={async () => { try { await createTaskMut.mutateAsync({ branchId: activeBranchId || branches[0]?.id, projectId: tProjId || null, title: tTitle, assignedToId: tUserId || null, priority: "HIGH" }); toast.success("Task created"); setTaskOpen(false); setTTitle(""); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>Save Task</Button><Button variant="secondary" onClick={() => setTaskOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Task Title</Label><Input value={tTitle} onChange={(e) => setTTitle(e.target.value)} placeholder="Verify Razorpay webhook" /></div>
          <div><Label>Project</Label><SearchableSelect options={projects.map((p) => ({ value: p.id, label: p.title, badge: p.projectCode }))} value={tProjId} onChange={setTProjId} placeholder="Optional project..." /></div>
          <div><Label>Assign To</Label><SearchableSelect options={userOptions} value={tUserId} onChange={setTUserId} placeholder="Search staff..." /></div>
        </div>
      </AppPopup>
    </div>
  );
}
