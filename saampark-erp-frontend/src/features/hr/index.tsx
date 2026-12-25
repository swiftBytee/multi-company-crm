"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Edit3, Plus, UserCheck, UserPlus, X } from "lucide-react";
import { CreateUserKycModal } from "@/features/rbac/components/CreateUserKycModal";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { PaginationBar } from "@/common/components/PaginationBar";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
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
  branch: { name: string; branchCode?: string };
  subBranch?: { name: string; subBranchCode?: string } | null;
  department?: { name: string } | null;
  designation?: { title: string } | null;
}
interface LeaveRow { id: string; fromDate: string; toDate: string; totalDays: number; reason: string; status: string; employee: { employeeCode: string; user: { fullName: string } }; leaveType: { name: string; code: string } }
interface AdvanceRow { id: string; principalAmount: number | string; monthlyEmiDeduction: number | string; remainingBalance: number | string; status: string; employee: { user: { fullName: string } } }

export function HrIndex() {
  const qc = useQueryClient();
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const [tab, setTab] = useState("employees");
  const [empSearch, setEmpSearch] = useState("");

  const empTbl = useServerTableState({ defaultLimit: 15 });
  const leaveTbl = useServerTableState({ defaultLimit: 15 });
  const advTbl = useServerTableState({ defaultLimit: 15 });
  const { data: empRes, isFetching: fetchingEmp } = usePaginatedApi<EmpRow>(["hr-employees"], "/api/hr/employees", empTbl.queryParams);
  const { data: allEmployees = [] } = useQuery({ queryKey: ["hr-employees", "all"], queryFn: async () => (await apiClient.get<EmpRow[]>("/api/hr/employees", { all: "true" })).data });
  const { data: depts = [] } = useQuery({ queryKey: ["hr-depts"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; code: string; designations: Array<{ id: string; title: string }> }>>("/api/hr/departments")).data });
  const { data: shifts = [] } = useQuery({ queryKey: ["hr-shifts"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; startTime: string; endTime: string }>>("/api/hr/shifts")).data });
  const { data: holidays = [] } = useQuery({ queryKey: ["hr-holidays"], queryFn: async () => (await apiClient.get<Array<{ id: string; title: string; holidayDate: string; isOptional: boolean }>>("/api/hr/holidays")).data });
  const { data: leavesRes, isFetching: fetchingLeaves } = usePaginatedApi<LeaveRow>(["hr-leaves"], "/api/hr/leaves", leaveTbl.queryParams);
  const { data: leaveTypes = [] } = useQuery({ queryKey: ["hr-leave-types"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; code: string }>>("/api/hr/leave-types")).data });
  const { data: advRes, isFetching: fetchingAdv } = usePaginatedApi<AdvanceRow>(["hr-advances"], "/api/hr/advances", advTbl.queryParams);
  const { data: branches = [] } = useQuery({ queryKey: ["topbar-branches", "all"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string; subBranches?: Array<{ id: string; name: string; subBranchCode: string }> }>>("/api/org/branches", { all: "true" })).data });
  const { data: users = [] } = useQuery({ queryKey: ["rbac-users", "all"], queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users", { all: "true" })).data });
  const employees = empRes?.items ?? [];
  const leaves = leavesRes?.items ?? [];
  const advances = advRes?.items ?? [];

  // Modals
  const [empOpen, setEmpOpen] = useState(false);
  const [createUserKycOpen, setCreateUserKycOpen] = useState(false);
  const [eUserId, setEUserId] = useState("");
  const [eBranchId, setEBranchId] = useState("");
  const [eSubBranchId, setESubBranchId] = useState("");
  const [eSyncAccess, setESyncAccess] = useState(true);
  const [eType, setEType] = useState("FULL_TIME");
  const [eCat, setECat] = useState("FIXED_SALARY");
  const [eMode, setEMode] = useState("OFFICE");
  const [eDeptId, setEDeptId] = useState("");
  const [eShiftId, setEShiftId] = useState("");
  const [ePin, setEPin] = useState("");
  const [eDoj, setEDoj] = useState(new Date().toISOString().slice(0, 10));

  const [deptName, setDeptName] = useState("");
  const [deptCode, setDeptCode] = useState("");
  const [desigDeptId, setDesigDeptId] = useState("");
  const [desigTitle, setDesigTitle] = useState("");
  const [shiftName, setShiftName] = useState("");
  const [shiftStart, setShiftStart] = useState("09:30");
  const [shiftEnd, setShiftEnd] = useState("18:30");
  const [holTitle, setHolTitle] = useState("");
  const [holDate, setHolDate] = useState(new Date().toISOString().slice(0, 10));
  const [editEmp, setEditEmp] = useState<{ id: string; fullName: string; employeeCategory: string; employmentType: string; workMode: string; employmentStatus: string; biometricDevicePin: string } | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [lTypeId, setLTypeId] = useState("");
  const [lFrom, setLFrom] = useState(new Date().toISOString().slice(0, 10));
  const [lTo, setLTo] = useState(new Date().toISOString().slice(0, 10));
  const [lReason, setLReason] = useState("");
  const [advOpen, setAdvOpen] = useState(false);
  const [advEmpId, setAdvEmpId] = useState("");
  const [advPrincipal, setAdvPrincipal] = useState(10000);
  const [advEmi, setAdvEmi] = useState(2000);
  const [advReason, setAdvReason] = useState("");

  const updateEmpMut = useMutation({
    mutationFn: async () => {
      if (!editEmp) return;
      return apiClient.patch(`/api/hr/employees/${editEmp.id}`, {
        employeeCategory: editEmp.employeeCategory,
        employmentType: editEmp.employmentType,
        workMode: editEmp.workMode,
        employmentStatus: editEmp.employmentStatus,
        biometricDevicePin: editEmp.biometricDevicePin || null,
        hasFixedSalary: editEmp.employeeCategory === "FIXED_SALARY",
        hasCommission: editEmp.employeeCategory !== "FIXED_SALARY",
        enableRouteTracking: editEmp.employeeCategory === "SALES_FIELD",
      });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-employees"] }); toast.success("Employee profile updated"); setEditEmp(null); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Update failed"),
  });

  const createEmpMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/hr/employees", {
        userId: eUserId,
        branchId: eBranchId || activeBranchId || branches[0]?.id,
        subBranchId: eSubBranchId || null,
        syncBranchAccess: eSyncAccess,
        employmentType: eType,
        employeeCategory: eCat,
        workMode: eMode,
        departmentId: eDeptId || null,
        shiftId: eShiftId || null,
        biometricDevicePin: ePin || undefined,
        dateOfJoining: eDoj,
      }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-employees"] }); qc.invalidateQueries({ queryKey: ["rbac-users"] }); toast.success("Employee profile & onboarding tasks created"); setEmpOpen(false); setESubBranchId(""); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const createDeptMut = useMutation({
    mutationFn: async () => apiClient.post("/api/hr/departments", { name: deptName, code: deptCode }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-depts"] }); setDeptName(""); setDeptCode(""); toast.success("Department created"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });
  const createDesigMut = useMutation({
    mutationFn: async () => apiClient.post("/api/hr/designations", { departmentId: desigDeptId, title: desigTitle }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-depts"] }); setDesigTitle(""); toast.success("Designation added"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });
  const createShiftMut = useMutation({
    mutationFn: async () => apiClient.post("/api/hr/shifts", { name: shiftName, startTime: shiftStart, endTime: shiftEnd }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-shifts"] }); setShiftName(""); toast.success("Shift created"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });
  const createHolMut = useMutation({
    mutationFn: async () => apiClient.post("/api/hr/holidays", { branchId: activeBranchId || null, title: holTitle, holidayDate: holDate }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-holidays"] }); setHolTitle(""); toast.success("Holiday added"); },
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

  const createAdvMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/hr/advances", {
        employeeId: advEmpId,
        principalAmount: advPrincipal,
        monthlyEmiDeduction: advEmi,
        reason: advReason || undefined,
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["hr-advances"] });
      qc.invalidateQueries({ queryKey: ["erp-approval-reqs"] });
      toast.success(res.message || "Salary advance submitted");
      setAdvOpen(false);
      setAdvReason("");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const reviewAdvMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "ACTIVE" | "REJECTED" }) =>
      apiClient.post(`/api/hr/advances/${id}/review`, { status }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["hr-advances"] });
      qc.invalidateQueries({ queryKey: ["erp-approval-reqs"] });
      toast.success(vars.status === "ACTIVE" ? "Advance activated — Payroll will auto-deduct monthly EMI" : "Advance rejected");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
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
          <Button variant="secondary" size="sm" onClick={() => { setEBranchId(activeBranchId || branches[0]?.id || ""); setEmpOpen(true); }}><Plus size={14} /> Link Existing User</Button>
          <Button size="sm" onClick={() => setCreateUserKycOpen(true)}><UserPlus size={14} /> Create User &amp; KYC</Button>
        </div>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "employees", label: `Employees (${empRes?.meta.total ?? employees.length})` },
          { id: "leaves", label: `Leaves (${leavesRes?.meta.total ?? leaves.length})` },
          { id: "depts", label: `Departments & Shifts (${depts.length})` },
          { id: "advances", label: `Advances / Loans (${advRes?.meta.total ?? advances.length})` },
        ]}
      />

      {tab === "employees" && (
        <div className="space-y-2.5">
          <div className="flex justify-end">
            <Input value={empTbl.search} onChange={(e) => empTbl.setSearch(e.target.value)} placeholder="Search employee code (EMP-...), name, PIN, email..." className="h-8 w-72" />
          </div>
          <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Employee</th><th className="p-2.5 text-left">Category &amp; Mode</th><th className="p-2.5 text-left">Branch / Dept</th><th className="p-2.5 text-left">Biometric PIN</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Edit</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {employees.map((e) => (
                <tr key={e.id}>
                  <td className="p-2.5"><Link href={`/users/${e.user.id}`} className="font-bold text-primary hover:underline">{e.user.fullName}</Link><p className="text-[11px] font-mono text-muted-foreground">{e.employeeCode} • {e.employmentType}</p></td>
                  <td className="p-2.5"><div className="flex flex-wrap gap-1"><Badge tone="blue">{e.employeeCategory}</Badge><Badge tone="slate">{e.workMode}</Badge></div></td>
                  <td className="p-2.5">{e.branch.name}{e.subBranch ? ` / ${e.subBranch.name}` : ""} {e.department ? `• ${e.department.name}` : ""}</td>
                  <td className="p-2.5 font-mono">{e.biometricDevicePin || "—"}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={e.employmentStatus} /></td>
                  <td className="p-2.5 text-right">
                    <Button size="sm" variant="secondary" onClick={() => setEditEmp({ id: e.id, fullName: e.user.fullName, employeeCategory: e.employeeCategory, employmentType: e.employmentType, workMode: e.workMode, employmentStatus: e.employmentStatus, biometricDevicePin: e.biometricDevicePin || "" })}>
                      <Edit3 size={12} /> Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <PaginationBar page={empTbl.page} limit={empTbl.limit} total={empRes?.meta.total ?? employees.length} totalPages={empRes?.meta.totalPages} isFetching={fetchingEmp} onPageChange={empTbl.setPage} onLimitChange={empTbl.setLimit} />
        </div>
      )}

      {tab === "leaves" && (
        <div className="space-y-3">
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
        <PaginationBar page={leaveTbl.page} limit={leaveTbl.limit} total={leavesRes?.meta.total ?? leaves.length} totalPages={leavesRes?.meta.totalPages} isFetching={fetchingLeaves} onPageChange={leaveTbl.setPage} onLimitChange={leaveTbl.setLimit} />
        </div>
      )}

      {tab === "depts" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="card-3d p-4 space-y-3">
            <p className="text-xs font-extrabold uppercase">Departments &amp; Designations ({depts.length})</p>
            <div className="flex gap-1.5">
              <Input value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="Department" />
              <Input value={deptCode} onChange={(e) => setDeptCode(e.target.value)} placeholder="CODE" className="w-24" />
              <Button size="sm" onClick={() => createDeptMut.mutate()} disabled={!deptName || !deptCode}>Add</Button>
            </div>
            <div className="flex gap-1.5 pt-2 border-t border-border">
              <div className="w-36"><SearchableSelect options={depts.map((d) => ({ value: d.id, label: d.name }))} value={desigDeptId} onChange={setDesigDeptId} placeholder="Dept..." /></div>
              <Input value={desigTitle} onChange={(e) => setDesigTitle(e.target.value)} placeholder="Designation title" />
              <Button size="sm" variant="secondary" onClick={() => createDesigMut.mutate()} disabled={!desigDeptId || !desigTitle}>+Role</Button>
            </div>
            <div className="divide-y divide-border/60 text-xs">
              {depts.map((d) => (
                <div key={d.id} className="py-2 space-y-1">
                  <div className="flex justify-between"><span className="font-bold">{d.name}</span><Badge tone="blue">{d.code}</Badge></div>
                  {d.designations.length > 0 && <div className="flex flex-wrap gap-1">{d.designations.map((g) => <Badge key={g.id} tone="slate">{g.title}</Badge>)}</div>}
                </div>
              ))}
            </div>
          </div>

          <div className="card-3d p-4 space-y-3">
            <p className="text-xs font-extrabold uppercase">Work Shifts ({shifts.length})</p>
            <div className="space-y-2">
              <Input value={shiftName} onChange={(e) => setShiftName(e.target.value)} placeholder="Shift Name (e.g. Morning Shift)" />
              <div className="flex gap-1.5">
                <Input type="time" value={shiftStart} onChange={(e) => setShiftStart(e.target.value)} />
                <Input type="time" value={shiftEnd} onChange={(e) => setShiftEnd(e.target.value)} />
                <Button size="sm" onClick={() => createShiftMut.mutate()} disabled={!shiftName}>Add</Button>
              </div>
            </div>
            <div className="space-y-1.5">
              {shifts.map((s) => (
                <div key={s.id} className="p-2.5 border border-border rounded-sm flex justify-between text-xs">
                  <span className="font-bold">{s.name}</span>
                  <span className="font-mono text-primary">{s.startTime} – {s.endTime}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card-3d p-4 space-y-3">
            <p className="text-xs font-extrabold uppercase">Holiday Calendar ({holidays.length})</p>
            <div className="space-y-2">
              <Input value={holTitle} onChange={(e) => setHolTitle(e.target.value)} placeholder="Holiday title (e.g. Durga Puja)" />
              <div className="flex gap-1.5">
                <Input type="date" value={holDate} onChange={(e) => setHolDate(e.target.value)} />
                <Button size="sm" onClick={() => createHolMut.mutate()} disabled={!holTitle || !holDate}>Add</Button>
              </div>
            </div>
            <div className="divide-y divide-border/60 text-xs max-h-60 overflow-y-auto">
              {holidays.length === 0 ? <p className="text-muted-foreground py-3">No holidays configured.</p> : holidays.map((h) => (
                <div key={h.id} className="py-2 flex justify-between"><span className="font-semibold">{h.title}</span><span className="font-mono text-primary">{String(h.holidayDate).slice(0, 10)}</span></div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "advances" && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setAdvOpen(true)}><Plus size={13} /> Issue / Request Salary Advance</Button>
          </div>
          <div className="card-3d overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted border-b border-border">
                <tr>
                  <th className="p-2.5 text-left">Employee</th>
                  <th className="p-2.5 text-right">Principal</th>
                  <th className="p-2.5 text-right">Monthly EMI</th>
                  <th className="p-2.5 text-right">Remaining</th>
                  <th className="p-2.5 text-center">Status</th>
                  <th className="p-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {advances.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No salary advances recorded.</td></tr>
                ) : (
                  advances.map((a) => (
                    <tr key={a.id}>
                      <td className="p-2.5 font-bold">{a.employee.user.fullName}</td>
                      <td className="p-2.5 text-right">₹{Number(a.principalAmount).toLocaleString("en-IN")}</td>
                      <td className="p-2.5 text-right">₹{Number(a.monthlyEmiDeduction).toLocaleString("en-IN")}</td>
                      <td className="p-2.5 text-right font-bold">₹{Number(a.remainingBalance).toLocaleString("en-IN")}</td>
                      <td className="p-2.5 text-center"><StatusBadge status={a.status} /></td>
                      <td className="p-2.5 text-right">
                        {a.status === "PENDING_APPROVAL" && (
                          <div className="inline-flex gap-1">
                            <Button size="sm" variant="success" onClick={() => reviewAdvMut.mutate({ id: a.id, status: "ACTIVE" })}><Check size={12} /> Activate</Button>
                            <Button size="sm" variant="danger" onClick={() => reviewAdvMut.mutate({ id: a.id, status: "REJECTED" })}><X size={12} /></Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar page={advTbl.page} limit={advTbl.limit} total={advRes?.meta.total ?? advances.length} totalPages={advRes?.meta.totalPages} isFetching={fetchingAdv} onPageChange={advTbl.setPage} onLimitChange={advTbl.setLimit} />
        </div>
      )}

      <AppPopup visible={empOpen} onClose={() => setEmpOpen(false)} title="Create Employee Profile" size="lg" footer={<><Button onClick={() => createEmpMut.mutate()} isLoading={createEmpMut.isPending}>Create Employee</Button><Button variant="secondary" onClick={() => setEmpOpen(false)}>Cancel</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label required>Tenant User</Label><SearchableSelect options={users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))} value={eUserId} onChange={setEUserId} placeholder="Search user..." /></div>
          <div>
            <Label required>Branch</Label>
            <SearchableSelect
              options={branches.map((b) => ({ value: b.id, label: b.name, badge: b.branchCode }))}
              value={eBranchId}
              onChange={(val) => { setEBranchId(val); setESubBranchId(""); }}
            />
          </div>
          <div>
            <Label>Sub-Branch (Optional)</Label>
            <SearchableSelect
              options={(branches.find((b) => b.id === eBranchId)?.subBranches ?? []).map((sb) => ({
                value: sb.id,
                label: sb.name,
                badge: sb.subBranchCode,
              }))}
              value={eSubBranchId}
              onChange={setESubBranchId}
              placeholder="Entire parent branch..."
            />
          </div>
          <div><Label>Employee Category</Label><SearchableSelect isClearable={false} value={eCat} onChange={setECat} options={[{ value: "FIXED_SALARY", label: "Fixed Salary" }, { value: "COMMISSION_BASED", label: "Commission-Based (WFH)" }, { value: "SALES_FIELD", label: "Sales Field (Route Tracking)" }]} /></div>
          <div><Label>Employment Type (ID Card Gate)</Label><SearchableSelect isClearable={false} value={eType} onChange={setEType} options={[{ value: "FULL_TIME", label: "Full-Time (ID Card Eligible)" }, { value: "PART_TIME", label: "Part-Time" }, { value: "INTERN", label: "Intern" }, { value: "CONTRACT", label: "Contract" }]} /></div>
          <div><Label>Work Mode</Label><SearchableSelect isClearable={false} value={eMode} onChange={setEMode} options={[{ value: "OFFICE", label: "Office (5m Geofence)" }, { value: "REMOTE_WFH", label: "Remote WFH" }, { value: "FIELD", label: "Field" }, { value: "HYBRID", label: "Hybrid" }]} /></div>
          <div><Label>Department</Label><SearchableSelect options={depts.map((d) => ({ value: d.id, label: d.name, badge: d.code }))} value={eDeptId} onChange={setEDeptId} placeholder="Optional..." /></div>
          <div><Label>Shift</Label><SearchableSelect options={shifts.map((s) => ({ value: s.id, label: `${s.name} (${s.startTime}-${s.endTime})` }))} value={eShiftId} onChange={setEShiftId} placeholder="Optional..." /></div>
          <div><Label>Biometric Device PIN (ADMS)</Label><Input value={ePin} onChange={(e) => setEPin(e.target.value)} placeholder="e.g. 101" className="font-mono" /></div>
          <div><Label required>Date of Joining</Label><Input type="date" value={eDoj} onChange={(e) => setEDoj(e.target.value)} /></div>
          <label className="sm:col-span-2 inline-flex items-center gap-2 text-xs font-semibold cursor-pointer pt-1">
            <input type="checkbox" checked={eSyncAccess} onChange={(e) => setESyncAccess(e.target.checked)} className="accent-primary" />
            <span>Also restrict this user&apos;s ERP Branch Access to the selected Branch / Sub-Branch</span>
          </label>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(editEmp)} onClose={() => setEditEmp(null)} title={editEmp ? `Edit Employee — ${editEmp.fullName}` : "Edit Employee"} size="md" footer={<><Button onClick={() => updateEmpMut.mutate()} isLoading={updateEmpMut.isPending}>Save Employee</Button><Button variant="secondary" onClick={() => setEditEmp(null)}>Cancel</Button></>}>
        {editEmp && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><Label>Category</Label><SearchableSelect isClearable={false} value={editEmp.employeeCategory} onChange={(v) => setEditEmp({ ...editEmp, employeeCategory: v })} options={[{ value: "FIXED_SALARY", label: "Fixed Salary" }, { value: "COMMISSION_BASED", label: "Commission-Based" }, { value: "SALES_FIELD", label: "Sales Field" }]} /></div>
            <div><Label>Employment Type</Label><SearchableSelect isClearable={false} value={editEmp.employmentType} onChange={(v) => setEditEmp({ ...editEmp, employmentType: v })} options={[{ value: "FULL_TIME", label: "Full-Time" }, { value: "PART_TIME", label: "Part-Time" }, { value: "INTERN", label: "Intern" }, { value: "CONTRACT", label: "Contract" }]} /></div>
            <div><Label>Work Mode</Label><SearchableSelect isClearable={false} value={editEmp.workMode} onChange={(v) => setEditEmp({ ...editEmp, workMode: v })} options={[{ value: "OFFICE", label: "Office" }, { value: "REMOTE_WFH", label: "Remote WFH" }, { value: "FIELD", label: "Field" }, { value: "HYBRID", label: "Hybrid" }]} /></div>
            <div><Label>Status</Label><SearchableSelect isClearable={false} value={editEmp.employmentStatus} onChange={(v) => setEditEmp({ ...editEmp, employmentStatus: v })} options={[{ value: "ACTIVE", label: "Active" }, { value: "ON_NOTICE", label: "On Notice" }, { value: "RESIGNED", label: "Resigned" }, { value: "TERMINATED", label: "Terminated" }]} /></div>
            <div className="sm:col-span-2"><Label>Biometric Device PIN</Label><Input value={editEmp.biometricDevicePin} onChange={(e) => setEditEmp({ ...editEmp, biometricDevicePin: e.target.value })} className="font-mono" placeholder="e.g. 101" /></div>
          </div>
        )}
      </AppPopup>

      <AppPopup visible={advOpen} onClose={() => setAdvOpen(false)} title="Issue / Request Salary Advance Loan" size="sm" footer={<><Button onClick={() => createAdvMut.mutate()} isLoading={createAdvMut.isPending} disabled={!advEmpId}>Submit Advance</Button><Button variant="secondary" onClick={() => setAdvOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Employee</Label><SearchableSelect options={allEmployees.map((e) => ({ value: e.id, label: e.user.fullName, badge: e.employeeCode }))} value={advEmpId} onChange={setAdvEmpId} placeholder="Search employee..." /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label required>Principal (₹)</Label><Input type="number" min={1} value={advPrincipal} onChange={(e) => setAdvPrincipal(Number(e.target.value))} /></div>
            <div><Label required>Monthly EMI (₹)</Label><Input type="number" min={1} value={advEmi} onChange={(e) => setAdvEmi(Number(e.target.value))} /></div>
          </div>
          <div><Label>Reason</Label><Input value={advReason} onChange={(e) => setAdvReason(e.target.value)} placeholder="Medical / Personal advance" /></div>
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
      <CreateUserKycModal visible={createUserKycOpen} onClose={() => setCreateUserKycOpen(false)} />
    </div>
  );
}
