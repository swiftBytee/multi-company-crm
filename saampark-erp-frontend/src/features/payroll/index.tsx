"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ExternalLink, Play, Plus, Receipt } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { PaginationBar } from "@/common/components/PaginationBar";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { TableRowsSkeleton } from "@/common/components/Skeleton";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";

interface PayrollRunRow {
  id: string;
  month: number;
  year: number;
  totalGross: number | string;
  totalDeduction: number | string;
  totalNetPay: number | string;
  status: string;
  branch?: { name: string } | null;
  _count: { payslips: number };
  kycPayoutPolicy?: "SOFT_WARNING" | "HARD_BLOCK";
  unverifiedKycCount?: number;
  unverifiedEmployees?: string[];
}
interface PayslipRow {
  id: string;
  payslipNo: string;
  publicVerifyToken?: string;
  workingDays?: number | string;
  presentDays?: number | string;
  unpaidLeaveDays?: number | string;
  grossEarnings: number | string;
  totalDeductions: number | string;
  netPayable: number | string;
  paymentStatus: string;
  employee: { employeeCode: string; user: { fullName: string } };
}

export function PayrollIndex() {
  const qc = useQueryClient();
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [structOpen, setStructOpen] = useState(false);
  const [empId, setEmpId] = useState("");
  const [basic, setBasic] = useState(18000);
  const [hra, setHra] = useState(7200);
  const [pf, setPf] = useState(1800);
  const [pt, setPt] = useState(150);
  const [slipRunId, setSlipRunId] = useState<string | null>(null);

  const runsTbl = useServerTableState({ defaultLimit: 15 });
  const slipsTbl = useServerTableState({ defaultLimit: 20 });
  const { data: runsRes, isLoading: loadingRuns, isFetching: fetchingRuns } = usePaginatedApi<PayrollRunRow>(["hr-payroll-runs"], "/api/hr/payroll/runs", runsTbl.queryParams);
  const runs = runsRes?.items ?? [];
  const { data: employees = [] } = useQuery({ queryKey: ["hr-employees", "all"], queryFn: async () => (await apiClient.get<Array<{ id: string; employeeCode: string; employeeCategory: string; user: { fullName: string } }>>("/api/hr/employees", { all: "true" })).data });
  const { data: slipsRes, isLoading: loadingSlips, isFetching: fetchingSlips } = usePaginatedApi<PayslipRow>(["hr-payslips", slipRunId], `/api/hr/payroll/runs/${slipRunId}/payslips`, slipsTbl.queryParams, { enabled: Boolean(slipRunId) });
  const payslips = slipsRes?.items ?? [];

  const runMut = useMutation({
    mutationFn: async () => apiClient.post("/api/hr/payroll/run", { month, year, branchId: activeBranchId || null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-payroll-runs"] });
      qc.invalidateQueries({ queryKey: ["erp-approval-reqs"] });
      toast.success("Payroll drafted & queued for Super Admin approval");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const disburseMut = useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/hr/payroll/${id}/disburse`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-payroll-runs"] });
      qc.invalidateQueries({ queryKey: ["hr-advances"] });
      qc.invalidateQueries({ queryKey: ["erp-approval-reqs"] });
      toast.success("Payroll marked DISBURSED & active loan EMIs deducted");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Super Admin required"),
  });

  const saveStructMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/hr/salary-structures", {
        employeeId: empId,
        effectiveFrom: new Date().toISOString().slice(0, 10),
        basicPay: basic,
        hra,
        pfEmployee: pf,
        professionalTax: pt,
      }),
    onSuccess: () => { toast.success("Salary structure saved"); setStructOpen(false); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Receipt size={18} className="text-primary" /> Payroll &amp; QR-Verified Payslips</h1>
          <p className="text-xs text-muted-foreground">Runs exclusively for Fixed-Salary staff, bundles approved reimbursements &amp; registers every payslip in the QR registry.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input type="number" min={1} max={12} value={month} onChange={(e) => setMonth(Number(e.target.value))} className="w-20" />
          <Input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-24" />
          <Button variant="secondary" size="sm" onClick={() => setStructOpen(true)}><Plus size={13} /> Salary Structure</Button>
          <Button size="sm" onClick={() => runMut.mutate()} isLoading={runMut.isPending}><Play size={13} /> Run Payroll</Button>
        </div>
      </div>

      {runs.some((r) => r.status !== "DISBURSED" && (r.unverifiedKycCount ?? 0) > 0) && (
        <div className="p-3 rounded-sm border border-amber-300 bg-amber-50/80 dark:bg-amber-950/30 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-semibold">
            <AlertTriangle size={15} className="shrink-0 text-amber-600" />
            <span>
              Unverified KYC Alert ({runs[0]?.kycPayoutPolicy === "SOFT_WARNING" ? "Soft Warning" : "Hard Block Active"}):{" "}
              {runs.filter((r) => r.status !== "DISBURSED").reduce((s, r) => s + (r.unverifiedKycCount ?? 0), 0)} payslip(s) belong to staff whose KYC is not verified yet.
            </span>
          </div>
          <Link href="/kyc-verification"><Button size="sm" variant="secondary">Open KYC Verification Queue</Button></Link>
        </div>
      )}

      <div className="card-3d overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted border-b border-border">
            <tr>
              <th className="p-2.5 text-left">Period</th>
              <th className="p-2.5 text-right">Payslips</th>
              <th className="p-2.5 text-right">Gross</th>
              <th className="p-2.5 text-right">Deductions</th>
              <th className="p-2.5 text-right">Net Pay</th>
              <th className="p-2.5 text-center">Status</th>
              <th className="p-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {loadingRuns ? (
              <TableRowsSkeleton rows={5} cols={7} />
            ) : runs.length === 0 ? (
              <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">No payroll runs yet. Configure a salary structure and click Run Payroll.</td></tr>
            ) : (
              runs.map((r) => (
                <tr key={r.id}>
                  <td className="p-2.5 font-bold">{r.month}/{r.year} {r.branch ? `• ${r.branch.name}` : ""}</td>
                  <td className="p-2.5 text-right">{r._count.payslips}</td>
                  <td className="p-2.5 text-right">₹{Number(r.totalGross || 0).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 text-right text-rose-600">-₹{Number(r.totalDeduction || 0).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 text-right font-extrabold text-emerald-600">₹{Number(r.totalNetPay || 0).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={r.status} /></td>
                  <td className="p-2.5 text-right">
                    <div className="inline-flex gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => { setSlipRunId(r.id); slipsTbl.setPage(1); }}>Payslips</Button>
                      {r.status !== "DISBURSED" && (
                        <Button size="sm" variant="success" onClick={() => disburseMut.mutate(r.id)} isLoading={disburseMut.isPending}>
                          <CheckCircle2 size={12} /> Disburse
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <PaginationBar page={runsTbl.page} limit={runsTbl.limit} total={runsRes?.meta.total ?? runs.length} totalPages={runsRes?.meta.totalPages} isFetching={fetchingRuns} onPageChange={runsTbl.setPage} onLimitChange={runsTbl.setLimit} />

      <AppPopup visible={structOpen} onClose={() => setStructOpen(false)} title="Configure Fixed Salary Structure" size="md" footer={<><Button onClick={() => saveStructMut.mutate()} isLoading={saveStructMut.isPending} disabled={!empId}>Save Structure</Button><Button variant="secondary" onClick={() => setStructOpen(false)}>Cancel</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2"><Label required>Employee</Label><SearchableSelect options={employees.map((e) => ({ value: e.id, label: e.user.fullName, badge: e.employeeCode, subtitle: e.employeeCategory }))} value={empId} onChange={setEmpId} placeholder="Search employee..." /></div>
          <div><Label required>Basic Pay (₹)</Label><Input type="number" value={basic} onChange={(e) => setBasic(Number(e.target.value))} /></div>
          <div><Label>HRA (₹)</Label><Input type="number" value={hra} onChange={(e) => setHra(Number(e.target.value))} /></div>
          <div><Label>PF Employee (₹)</Label><Input type="number" value={pf} onChange={(e) => setPf(Number(e.target.value))} /></div>
          <div><Label>Professional Tax (₹)</Label><Input type="number" value={pt} onChange={(e) => setPt(Number(e.target.value))} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(slipRunId)} onClose={() => setSlipRunId(null)} title="Generated Payslips" size="lg">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border">
              <tr>
                <th className="p-2 text-left">Payslip No</th>
                <th className="p-2 text-left">Employee</th>
                <th className="p-2 text-center">Days (P/LOP)</th>
                <th className="p-2 text-right">Gross</th>
                <th className="p-2 text-right">Deductions</th>
                <th className="p-2 text-right">Net Payable</th>
                <th className="p-2 text-center">Status</th>
                <th className="p-2 text-right">QR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {loadingSlips ? (
                <TableRowsSkeleton rows={4} cols={8} />
              ) : (
                payslips.map((ps) => (
                  <tr key={ps.id}>
                    <td className="p-2 font-mono font-bold">{ps.payslipNo}</td>
                    <td className="p-2 font-semibold">{ps.employee.user.fullName}</td>
                    <td className="p-2 text-center font-mono text-[11px]">
                      {Number(ps.presentDays ?? 30)}/{Number(ps.workingDays ?? 30)}
                      {Number(ps.unpaidLeaveDays || 0) > 0 ? (
                        <span className="text-rose-600 font-bold"> ({Number(ps.unpaidLeaveDays)} LOP)</span>
                      ) : null}
                    </td>
                    <td className="p-2 text-right">₹{Number(ps.grossEarnings).toLocaleString("en-IN")}</td>
                    <td className="p-2 text-right">₹{Number(ps.totalDeductions).toLocaleString("en-IN")}</td>
                    <td className="p-2 text-right font-extrabold text-emerald-600">₹{Number(ps.netPayable).toLocaleString("en-IN")}</td>
                    <td className="p-2 text-center"><StatusBadge status={ps.paymentStatus} /></td>
                    <td className="p-2 text-right">
                      {ps.publicVerifyToken && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => window.open(`/public/verify?token=${encodeURIComponent(ps.publicVerifyToken!)}`, "_blank", "noopener,noreferrer")}
                        >
                          <ExternalLink size={12} /> Verify
                        </Button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar compact page={slipsTbl.page} limit={slipsTbl.limit} total={slipsRes?.meta.total ?? payslips.length} totalPages={slipsRes?.meta.totalPages} isFetching={fetchingSlips} onPageChange={slipsTbl.setPage} onLimitChange={slipsTbl.setLimit} />
      </AppPopup>
    </div>
  );
}
