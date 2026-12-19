"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus, UserCheck, X } from "lucide-react";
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

interface EmpRow {
  id: string; employeeCode: string; employmentType: string; employeeCategory: string; workMode: string; employmentStatus: string; biometricDevicePin: string | null;
  user: { id: string; fullName: string; email: string };
  branch: { name: string };
  department?: { name: string } | null;
  designation?: { title: string } | null;
}
interface LeaveRow { id: string; fromDate: string; toDate: string; totalDays: number; reason: string; status: string; employee: { employeeCode: string; user: { fullName: string } }; leaveType: { name: string; code: string } }
interface AdvanceRow { id: string; principalAmount: number | string; monthlyEmiDeduction: number | string; remainingBalance: number | string; status: string; employee: { user: { fullName: string } } }

export function HrIndex() {
  const qc = useQueryClient();
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const [tab, setTab] = React.useState("employees");

  const { data: employees = [] } = useQuery({ queryKey: ["hr-employees"], queryFn: async () => (await apiClient.get<EmpRow[]>("/api/hr/employees")).data });
  const { data: depts = [] } = useQuery({ queryKey: ["hr-depts"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; code: string; designations: Array<{ id: string; title: string }> }>>("/api/hr/departments")).data });
  const { data: shifts = [] } = useQuery({ queryKey: ["hr-shifts"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; startTime: string; endTime: string }>>("/api/hr/shifts")).data });
  const { data: leaves = [] } = useQuery({ queryKey: ["hr-leaves"], queryFn: async () => (await apiClient.get<LeaveRow[]>("/api/hr/leaves")).data });
  const { data: leaveTypes = [] } = useQuery({ queryKey: ["hr-leave-types"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; code: string }>>("/api/hr/leave-types")).data });
  const { data: advances = [] } = useQuery({ queryKey: ["hr-advances"], queryFn: async () => (await apiClient.get<AdvanceRow[]>("/api/hr/advances")).data });
  const { data: branches = [] } = useQuery({ queryKey: ["topbar-branches"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string }>>("/api/org/branches")).data });
  const { data: users = [] } = useQuery({ queryKey: ["rbac-users"], queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users")).data });

  // Modals
  const [empOpen, setEmpOpen] = React.useState(false);
  const [eUserId, setEUserId] = React.useState("");
  const [eBranchId, setEBranchId] = React.useState("");
  const [eType, setEType] = React.useState("FULL_TIME");
  const [eCat, setECat] = React.useState("FIXED_SALARY");
  const [eMode, setEMode] = React.useState("OFFICE");
  const [eDeptId, setEDeptId] = React.useState("");
  const [eShiftId, setEShiftId] = React.useState("");
  const [ePin, setEPin] = React.useState("");
  const [eDoj, setEDoj] = React.useState(new Date().toISOString().slice(0, 10));

  const [deptName, setDeptName] = React.useState("");
  const [deptCode, setDeptCode] = React.useState("");
  const [leaveOpen, setLeaveOpen] = React.useState(false);
  const [lTypeId, setLTypeId] = React.useState("");
  const [lFrom, setLFrom] = React.useState(new Date().toISOString().slice(0, 10));
  const [lTo, setLTo] = React.useState(new Date().toISOString().slice(0, 10));
  const [lReason, setLReason] = React.useState("");

  const createEmpMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/hr/employees", {
        userId: eUserId,
        branchId: eBranchId || activeBranchId || branches[0]?.id,
        employmentType: eType,
        employeeCategory: eCat,
        workMode: eMode,
        departmentId: eDeptId || null,
        shiftId: eShiftId || null,
        biometricDevicePin: ePin || undefined,
        dateOfJoining: eDoj,
      }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-employees"] }); toast.success("Employee profile & onboarding tasks created"); setEmpOpen(false); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const createDeptMut = useMutation({
    mutationFn: async () => apiClient.post("/api/hr/departments", { name: deptName, code: deptCode }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-depts"] }); setDeptName(""); setDeptCode(""); toast.success("Department created"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const applyLeaveMut = useMutation({
    mutationFn: async () => apiClient.post("/api/hr/leaves/apply", { leaveTypeId: lTypeId, fromDate: lFrom, toDate: lTo, totalDays: 1, reason: lReason }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-leaves"] }); setLeaveOpen(false); toast.success("Leave submitted"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const reviewLeaveMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "APPROVED" | "REJECTED" }) => apiClient.post(`/api/hr/leaves/${id}/review`, { status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-leaves"] }); toast.success("Leave updated"); },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><UserCheck size={18} className="text-primary" /> HR, Employees &amp; Leave Management</h1>
          <p className="text-xs text-muted-foreground">Manage Fixed-Salary, Commission-Based &amp; Sales Field staff, departments, shifts, leaves &amp; advances.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setLeaveOpen(true)}>Apply Leave</Button>
          <Button size="sm" onClick={() => { setEBranchId(activeBranchId || branches[0]?.id || ""); setEmpOpen(true); }}><Plus size={14} /> Add Employee</Button>
        </div>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "employees", label: `Employees (${employees.length})` },
          { id: "leaves", label: `Leaves (${leaves.length})` },
          { id: "depts", label: `Departments & Shifts (${depts.length})` },
          { id: "advances", label: `Advances / Loans (${advances.length})` },
        ]}
      />

      {tab === "employees" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Employee</th><th className="p-2.5 text-left">Category &amp; Mode</th><th className="p-2.5 text-left">Branch / Dept</th><th className="p-2.5 text-left">Biometric PIN</th><th className="p-2.5 text-center">Status</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {employees.map((e) => (
                <tr key={e.id}>
                  <td className="p-2.5"><p className="font-bold">{e.user.fullName}</p><p className="text-[11px] font-mono text-muted-foreground">{e.employeeCode} • {e.employmentType}</p></td>
                  <td className="p-2.5"><div className="flex flex-wrap gap-1"><Badge tone="blue">{e.employeeCategory}</Badge><Badge tone="slate">{e.workMode}</Badge></div></td>
                  <td className="p-2.5">{e.branch.name} {e.department ? `• ${e.department.name}` : ""}</td>
                  <td className="p-2.5 font-mono">{e.biometricDevicePin || "—"}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={e.employmentStatus} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "leaves" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Employee</th><th className="p-2.5 text-left">Leave Type &amp; Dates</th><th className="p-2.5 text-left">Reason</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Review</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {leaves.map((l) => (
                <tr key={l.id}>
                  <td className="p-2.5 font-bold">{l.employee.user.fullName}</td>
                  <td className="p-2.5">{l.leaveType.name} • {String(l.fromDate).slice(0, 10)} → {String(l.toDate).slice(0, 10)} ({l.totalDays}d)</td>
                  <td className="p-2.5 text-muted-foreground">{l.reason}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={l.status} /></td>
                  <td className="p-2.5 text-right">
                    {l.status === "PENDING" && (
                      <div className="inline-flex gap-1">
                        <Button size="sm" variant="success" onClick={() => reviewLeaveMut.mutate({ id: l.id, status: "APPROVED" })}><Check size={12} /></Button>
                        <Button size="sm" variant="danger" onClick={() => reviewLeaveMut.mutate({ id: l.id, status: "REJECTED" })}><X size={12} /></Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "depts" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="card-3d p-4 space-y-3">
            <p className="text-xs font-extrabold uppercase">Departments ({depts.length})</p>
            <div className="flex gap-2">
              <Input value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="Department name" />
              <Input value={deptCode} onChange={(e) => setDeptCode(e.target.value)} placeholder="CODE" className="w-28" />
              <Button size="sm" onClick={() => createDeptMut.mutate()} disabled={!deptName || !deptCode}>Add</Button>
            </div>
            <div className="divide-y divide-border/60 text-xs">
              {depts.map((d) => <div key={d.id} className="py-2 flex justify-between"><span className="font-bold">{d.name}</span><Badge tone="blue">{d.code}</Badge></div>)}
            </div>
          </div>
          <div className="card-3d p-4 space-y-2">
            <p className="text-xs font-extrabold uppercase">Shifts ({shifts.length})</p>
            {shifts.map((s) => (
              <div key={s.id} className="p-2.5 border border-border rounded-sm flex justify-between text-xs">
                <span className="font-bold">{s.name}</span>
                <span className="font-mono text-primary">{s.startTime} – {s.endTime}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "advances" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Employee</th><th className="p-2.5 text-right">Principal</th><th className="p-2.5 text-right">Monthly EMI</th><th className="p-2.5 text-right">Remaining</th><th className="p-2.5 text-center">Status</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {advances.map((a) => (
                <tr key={a.id}><td className="p-2.5 font-bold">{a.employee.user.fullName}</td><td className="p-2.5 text-right">₹{Number(a.principalAmount).toLocaleString("en-IN")}</td><td className="p-2.5 text-right">₹{Number(a.monthlyEmiDeduction).toLocaleString("en-IN")}</td><td className="p-2.5 text-right font-bold">₹{Number(a.remainingBalance).toLocaleString("en-IN")}</td><td className="p-2.5 text-center"><StatusBadge status={a.status} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AppPopup visible={empOpen} onClose={() => setEmpOpen(false)} title="Create Employee Profile" size="lg" footer={<><Button onClick={() => createEmpMut.mutate()} isLoading={createEmpMut.isPending}>Create Employee</Button><Button variant="secondary" onClick={() => setEmpOpen(false)}>Cancel</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label required>Tenant User</Label><SearchableSelect options={users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))} value={eUserId} onChange={setEUserId} placeholder="Search user..." /></div>
          <div><Label required>Branch</Label><SearchableSelect options={branches.map((b) => ({ value: b.id, label: b.name, badge: b.branchCode }))} value={eBranchId} onChange={setEBranchId} /></div>
          <div><Label>Employee Category</Label><SearchableSelect isClearable={false} value={eCat} onChange={setECat} options={[{ value: "FIXED_SALARY", label: "Fixed Salary" }, { value: "COMMISSION_BASED", label: "Commission-Based (WFH)" }, { value: "SALES_FIELD", label: "Sales Field (Route Tracking)" }]} /></div>
          <div><Label>Employment Type (ID Card Gate)</Label><SearchableSelect isClearable={false} value={eType} onChange={setEType} options={[{ value: "FULL_TIME", label: "Full-Time (ID Card Eligible)" }, { value: "PART_TIME", label: "Part-Time" }, { value: "INTERN", label: "Intern" }, { value: "CONTRACT", label: "Contract" }]} /></div>
          <div><Label>Work Mode</Label><SearchableSelect isClearable={false} value={eMode} onChange={setEMode} options={[{ value: "OFFICE", label: "Office (5m Geofence)" }, { value: "REMOTE_WFH", label: "Remote WFH" }, { value: "FIELD", label: "Field" }, { value: "HYBRID", label: "Hybrid" }]} /></div>
          <div><Label>Department</Label><SearchableSelect options={depts.map((d) => ({ value: d.id, label: d.name, badge: d.code }))} value={eDeptId} onChange={setEDeptId} placeholder="Optional..." /></div>
          <div><Label>Shift</Label><SearchableSelect options={shifts.map((s) => ({ value: s.id, label: `${s.name} (${s.startTime}-${s.endTime})` }))} value={eShiftId} onChange={setEShiftId} placeholder="Optional..." /></div>
          <div><Label>Biometric Device PIN (ADMS)</Label><Input value={ePin} onChange={(e) => setEPin(e.target.value)} placeholder="e.g. 101" className="font-mono" /></div>
          <div><Label required>Date of Joining</Label><Input type="date" value={eDoj} onChange={(e) => setEDoj(e.target.value)} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={leaveOpen} onClose={() => setLeaveOpen(false)} title="Apply for Leave" size="sm" footer={<><Button onClick={() => applyLeaveMut.mutate()} isLoading={applyLeaveMut.isPending}>Submit Request</Button><Button variant="secondary" onClick={() => setLeaveOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Leave Type</Label><SearchableSelect options={leaveTypes.map((lt) => ({ value: lt.id, label: lt.name, badge: lt.code }))} value={lTypeId} onChange={setLTypeId} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label required>From</Label><Input type="date" value={lFrom} onChange={(e) => setLFrom(e.target.value)} /></div>
            <div><Label required>To</Label><Input type="date" value={lTo} onChange={(e) => setLTo(e.target.value)} /></div>
          </div>
          <div><Label required>Reason</Label><Input value={lReason} onChange={(e) => setLReason(e.target.value)} /></div>
        </div>
      </AppPopup>
    </div>
  );
}
