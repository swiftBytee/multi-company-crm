"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, Check, Megaphone, Plus, RotateCcw, ShieldAlert, Upload, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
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
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";

export function HrmLifecycleIndex() {
  const qc = useQueryClient();
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const [tab, setTab] = useState("assets");

  const assetsTbl = useServerTableState({ defaultLimit: 12 });
  const docsTbl = useServerTableState({ defaultLimit: 15 });
  const resigTbl = useServerTableState({ defaultLimit: 15 });
  const reimbTbl = useServerTableState({ defaultLimit: 15 });
  const { data: employees = [] } = useQuery({ queryKey: ["hr-employees", "all"], queryFn: async () => (await apiClient.get<Array<{ id: string; employeeCode: string; user: { fullName: string } }>>("/api/hr/employees", { all: "true" })).data });
  const { data: branches = [] } = useQuery({ queryKey: ["topbar-branches", "all"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>("/api/org/branches", { all: "true" })).data });
  const { data: assetsRes, isFetching: fetchingAssets } = usePaginatedApi<{ id: string; assetCode: string; category: string; name: string; status: string; allocations: Array<{ id: string; returnedAt: string | null; employee: { user: { fullName: string } } }> }>(["lc-assets"], "/api/hrm-lifecycle/assets", assetsTbl.queryParams);
  const { data: docsRes, isFetching: fetchingDocs } = usePaginatedApi<{ id: string; docType: string; title: string; fileUrl: string; verificationStatus: string; employee: { user: { fullName: string } } }>(["lc-docs"], "/api/hrm-lifecycle/documents", docsTbl.queryParams);
  const { data: resigRes, isFetching: fetchingResig } = usePaginatedApi<{ id: string; exitType: string; requestedLastWorkingDay: string; status: string; employee: { user: { fullName: string } }; clearanceItems: Array<{ id: string; department: string; itemLabel: string; status: string }>; fnfSettlement?: { settlementNo: string; netSettlementAmount: number | string } | null }>(["lc-resig"], "/api/hrm-lifecycle/resignations", resigTbl.queryParams);
  const { data: reimbRes, isFetching: fetchingReimb } = usePaginatedApi<{ id: string; claimNo: string; title: string; amount: number | string; status: string; employee: { user: { fullName: string } }; category: { name: string } }>(["lc-reimbs"], "/api/hrm-lifecycle/reimbursements", reimbTbl.queryParams);
  const assets = assetsRes?.items ?? [];
  const docs = docsRes?.items ?? [];
  const resignations = resigRes?.items ?? [];
  const reimbs = reimbRes?.items ?? [];
  const { data: reimbCats = [] } = useQuery({ queryKey: ["lc-reimb-cats"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>("/api/hrm-lifecycle/reimbursement-categories")).data });
  const { data: policies = [] } = useQuery({ queryKey: ["lc-policies"], queryFn: async () => (await apiClient.get<Array<{ id: string; policyCode: string; title: string; category: string; version: string }>>("/api/hrm-lifecycle/policies")).data });
  const { data: announcements = [] } = useQuery({ queryKey: ["lc-ann"], queryFn: async () => (await apiClient.get<Array<{ id: string; title: string; message: string; priority: string; isPinned: boolean; publishAt: string }>>("/api/hrm-lifecycle/announcements")).data });
  const { data: appraisals = [] } = useQuery({ queryKey: ["lc-appraisals"], queryFn: async () => (await apiClient.get<Array<{ id: string; title: string; periodStart: string; periodEnd: string; status: string; _count: { reviews: number } }>>("/api/hrm-lifecycle/appraisals/cycles")).data });
  const { data: warnings = [] } = useQuery({ queryKey: ["lc-warnings"], queryFn: async () => (await apiClient.get<Array<{ id: string; noticeNo: string; severity: string; subject: string; createdAt: string; employee: { user: { fullName: string } } }>>("/api/hrm-lifecycle/warnings")).data });
  const { data: jobs = [] } = useQuery({ queryKey: ["lc-jobs"], queryFn: async () => (await apiClient.get<Array<{ id: string; jobCode: string; title: string; status: string; _count: { candidates: number } }>>("/api/hrm-lifecycle/jobs")).data });
  const { data: candidates = [] } = useQuery({ queryKey: ["lc-candidates"], queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string; phone: string | null; stage: string; job?: { jobCode: string; title: string } }>>("/api/hrm-lifecycle/candidates")).data });
  const { data: rules = [] } = useQuery({ queryKey: ["lc-stat-rules"], queryFn: async () => (await apiClient.get<Array<{ id: string; financialYear: string; ruleType: string; isActive: boolean }>>("/api/hrm-lifecycle/statutory/rules")).data });

  // Modals state
  const [assetOpen, setAssetOpen] = useState(false);
  const [aName, setAName] = useState("");
  const [aCat, setACat] = useState("LAPTOP");
  const [allocAssetId, setAllocAssetId] = useState<string | null>(null);
  const [allocEmpId, setAllocEmpId] = useState("");
  const [returnAllocId, setReturnAllocId] = useState<string | null>(null);
  const [returnDamage, setReturnDamage] = useState(0);
  const [returnCond, setReturnCond] = useState("GOOD");

  const [resigOpen, setResigOpen] = useState(false);
  const [rEmpId, setREmpId] = useState("");
  const [rLwd, setRLwd] = useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));

  const [reimbOpen, setReimbOpen] = useState(false);
  const [rbCatId, setRbCatId] = useState("");
  const [rbTitle, setRbTitle] = useState("");
  const [rbAmt, setRbAmt] = useState(500);

  const [kycOpen, setKycOpen] = useState(false);
  const [kEmpId, setKEmpId] = useState("");
  const [kType, setKType] = useState("PAN");
  const [kTitle, setKTitle] = useState("PAN Card");
  const [kFile, setKFile] = useState<File | null>(null);

  const [polOpen, setPolOpen] = useState(false);
  const [polCode, setPolCode] = useState("POL-2026-01");
  const [polTitle, setPolTitle] = useState("");

  const [annTitle, setAnnTitle] = useState("");
  const [annMsg, setAnnMsg] = useState("");
  const [appTitle, setAppTitle] = useState("");
  const [warnEmpId, setWarnEmpId] = useState("");
  const [warnSubj, setWarnSubj] = useState("");
  const [warnSev, setWarnSev] = useState("VERBAL");

  const [jobOpen, setJobOpen] = useState(false);
  const [jTitle, setJTitle] = useState("");
  const [candOpen, setCandOpen] = useState(false);
  const [cJobId, setCJobId] = useState("");
  const [cName, setCName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cPhone, setCPhone] = useState("");

  const empOptions = employees.map((e) => ({ value: e.id, label: e.user.fullName, badge: e.employeeCode }));

  // Mutations
  const addAssetMut = useMutation({ mutationFn: async () => apiClient.post("/api/hrm-lifecycle/assets", { branchId: activeBranchId || branches[0]?.id, category: aCat, name: aName }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-assets"] }); setAssetOpen(false); setAName(""); toast.success("Asset registered"); } });
  const allocMut = useMutation({ mutationFn: async () => apiClient.post(`/api/hrm-lifecycle/assets/${allocAssetId}/allocate`, { employeeId: allocEmpId }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-assets"] }); setAllocAssetId(null); toast.success("Asset allocated"); } });
  const returnMut = useMutation({ mutationFn: async () => apiClient.post(`/api/hrm-lifecycle/asset-allocations/${returnAllocId}/return`, { conditionOnReturn: returnCond, damageChargeAmount: returnDamage }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-assets"] }); setReturnAllocId(null); setReturnDamage(0); toast.success("Asset returned cleanly"); } });
  const uploadKycMut = useMutation({ mutationFn: async () => { const fd = new FormData(); if (kFile) fd.append("file", kFile); fd.append("employeeId", kEmpId); fd.append("docType", kType); fd.append("title", kTitle); return apiClient.post("/api/hrm-lifecycle/documents", fd); }, onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-docs"] }); setKycOpen(false); setKFile(null); toast.success("KYC uploaded"); }, onError: (e) => toast.error(e instanceof Error ? e.message : "Failed") });
  const verifyDocMut = useMutation({ mutationFn: async ({ id, status }: { id: string; status: "VERIFIED" | "REJECTED" }) => apiClient.patch(`/api/hrm-lifecycle/documents/${id}/verify`, { verificationStatus: status }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-docs"] }); toast.success("KYC updated"); } });
  const resigMut = useMutation({ mutationFn: async () => apiClient.post("/api/hrm-lifecycle/resignations", { employeeId: rEmpId, exitType: "VOLUNTARY_RESIGNATION", requestedLastWorkingDay: rLwd }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-resig"] }); setResigOpen(false); toast.success("Resignation submitted & clearance generated"); } });
  const clearItemMut = useMutation({ mutationFn: async (id: string) => apiClient.patch(`/api/hrm-lifecycle/clearance/${id}`, { status: "CLEARED" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-resig"] }); toast.success("Clearance item marked CLEARED"); } });
  const fnfMut = useMutation({ mutationFn: async (id: string) => apiClient.post(`/api/hrm-lifecycle/resignations/${id}/fnf`, { unpaidSalaryAmount: 0, leaveEncashmentAmount: 0 }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-resig"] }); toast.success("FnF finalized & ID card auto-revoked!"); }, onError: (e) => toast.error(e instanceof Error ? e.message : "Super Admin required") });
  const addReimbMut = useMutation({ mutationFn: async () => apiClient.post("/api/hrm-lifecycle/reimbursements", { categoryId: rbCatId, title: rbTitle, claimDate: new Date().toISOString().slice(0, 10), amount: rbAmt, payoutPreference: "ADD_TO_PAYSLIP" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-reimbs"] }); setReimbOpen(false); setRbTitle(""); toast.success("Reimbursement submitted"); }, onError: (e) => toast.error(e instanceof Error ? e.message : "Employee profile required") });
  const reviewReimbMut = useMutation({ mutationFn: async ({ id, status }: { id: string; status: "APPROVED" | "REJECTED" }) => apiClient.patch(`/api/hrm-lifecycle/reimbursements/${id}/review`, { status }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-reimbs"] }); toast.success("Reimbursement reviewed"); } });
  const addPolMut = useMutation({ mutationFn: async () => apiClient.post("/api/hrm-lifecycle/policies", { policyCode: polCode, title: polTitle, category: "GENERAL", contentHtml: `<p>${polTitle}</p>`, effectiveFrom: new Date().toISOString().slice(0, 10) }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-policies"] }); setPolOpen(false); setPolTitle(""); toast.success("HR policy published"); } });
  const addAnnMut = useMutation({ mutationFn: async () => apiClient.post("/api/hrm-lifecycle/announcements", { branchId: activeBranchId || null, title: annTitle, message: annMsg, isPinned: true }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-ann"] }); setAnnTitle(""); setAnnMsg(""); toast.success("Announcement published"); } });
  const addAppMut = useMutation({ mutationFn: async () => apiClient.post("/api/hrm-lifecycle/appraisals/cycles", { title: appTitle, periodStart: new Date().toISOString().slice(0, 10), periodEnd: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10) }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-appraisals"] }); setAppTitle(""); toast.success("Appraisal cycle created"); } });
  const addWarnMut = useMutation({ mutationFn: async () => apiClient.post("/api/hrm-lifecycle/warnings", { employeeId: warnEmpId, severity: warnSev, subject: warnSubj, details: warnSubj }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-warnings"] }); setWarnSubj(""); toast.success("Disciplinary notice issued"); } });
  const addJobMut = useMutation({ mutationFn: async () => apiClient.post("/api/hrm-lifecycle/jobs", { branchId: activeBranchId || branches[0]?.id, title: jTitle, status: "OPEN" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-jobs"] }); setJobOpen(false); setJTitle(""); toast.success("Job opening published"); } });
  const addCandMut = useMutation({ mutationFn: async () => apiClient.post(`/api/hrm-lifecycle/jobs/${cJobId}/candidates`, { fullName: cName, email: cEmail, phone: cPhone || undefined }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-candidates"] }); qc.invalidateQueries({ queryKey: ["lc-jobs"] }); setCandOpen(false); setCName(""); setCEmail(""); toast.success("Candidate added to ATS"); } });
  const hireCandMut = useMutation({ mutationFn: async (id: string) => apiClient.post(`/api/hrm-lifecycle/candidates/${id}/hire-convert`, { branchId: activeBranchId || branches[0]?.id }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-candidates"] }); toast.success("Candidate marked HIRED!"); }, onError: (e) => toast.error(e instanceof Error ? e.message : "Failed") });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Briefcase size={18} className="text-primary" /> Hire-to-Retire HRM Lifecycle</h1>
          <p className="text-xs text-muted-foreground">IT assets + returns, KYC vault, exit clearances &amp; FnF, reimbursements, announcements, appraisals, warnings &amp; ATS hiring.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => setKycOpen(true)}><Upload size={13} /> KYC</Button>
          <Button variant="secondary" size="sm" onClick={() => setReimbOpen(true)}><Plus size={13} /> Claim</Button>
          <Button variant="secondary" size="sm" onClick={() => setPolOpen(true)}><Plus size={13} /> Policy</Button>
          <Button variant="secondary" size="sm" onClick={() => setJobOpen(true)}><Plus size={13} /> ATS Job</Button>
          <Button variant="secondary" size="sm" onClick={() => setCandOpen(true)}><Plus size={13} /> Candidate</Button>
          <Button variant="secondary" size="sm" onClick={() => setResigOpen(true)}><ShieldAlert size={13} /> Exit</Button>
          <Button size="sm" onClick={() => setAssetOpen(true)}><Plus size={13} /> Asset</Button>
        </div>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "assets", label: `Assets (${assets.length})` },
          { id: "kyc", label: `KYC (${docs.length})` },
          { id: "exit", label: `Exit & FnF (${resignations.length})` },
          { id: "reimbs", label: `Reimbursements (${reimbs.length})` },
          { id: "engage", label: `Culture, Appraisals & Warnings` },
          { id: "ats", label: `ATS & Hiring (${candidates.length})` },
          { id: "statutory", label: `Statutory (${rules.length})` },
        ]}
      />

      {tab === "assets" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {assets.map((a) => {
            const activeAlloc = a.allocations.find((al) => !al.returnedAt) ?? a.allocations[0];
            return (
              <div key={a.id} className="card-3d p-4 space-y-2 text-xs">
                <div className="flex justify-between items-start"><div><p className="font-bold text-sm">{a.name}</p><p className="font-mono text-muted-foreground">{a.assetCode} • {a.category}</p></div><StatusBadge status={a.status} /></div>
                <div className="flex justify-between items-center pt-2 border-t border-border">
                  <span className="text-muted-foreground">{activeAlloc?.employee.user.fullName || "Unallocated"}</span>
                  {a.status === "AVAILABLE" ? (
                    <Button size="sm" variant="secondary" onClick={() => setAllocAssetId(a.id)}>Allocate</Button>
                  ) : activeAlloc ? (
                    <Button size="sm" variant="secondary" onClick={() => setReturnAllocId(activeAlloc.id)}><RotateCcw size={12} /> Return</Button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === "assets" && (<PaginationBar page={assetsTbl.page} limit={assetsTbl.limit} total={assetsRes?.meta.total ?? assets.length} totalPages={assetsRes?.meta.totalPages} isFetching={fetchingAssets} onPageChange={assetsTbl.setPage} onLimitChange={assetsTbl.setLimit} pageSizeOptions={[6, 12, 24, 48]} />)}

      {tab === "kyc" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Employee</th><th className="p-2.5 text-left">Document</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {docs.map((d) => (
                <tr key={d.id}>
                  <td className="p-2.5 font-bold">{d.employee.user.fullName}</td>
                  <td className="p-2.5"><a href={resolveUploadUrl(d.fileUrl)} target="_blank" rel="noreferrer" className="text-primary underline font-semibold">{d.docType} — {d.title}</a></td>
                  <td className="p-2.5 text-center"><StatusBadge status={d.verificationStatus} /></td>
                  <td className="p-2.5 text-right">{d.verificationStatus === "PENDING" && <Button size="sm" variant="success" onClick={() => verifyDocMut.mutate({ id: d.id, status: "VERIFIED" })}><Check size={12} /> Verify</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "kyc" && (<PaginationBar page={docsTbl.page} limit={docsTbl.limit} total={docsRes?.meta.total ?? docs.length} totalPages={docsRes?.meta.totalPages} isFetching={fetchingDocs} onPageChange={docsTbl.setPage} onLimitChange={docsTbl.setLimit} />)}

      {tab === "exit" && (
        <div className="space-y-3">
          {resignations.map((r) => (
            <div key={r.id} className="card-3d p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div><p className="font-extrabold text-sm">{r.employee.user.fullName}</p><p className="text-muted-foreground">{r.exitType} • LWD: {String(r.requestedLastWorkingDay).slice(0, 10)}</p></div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={r.status} />
                  {!r.fnfSettlement && <Button size="sm" variant="danger" onClick={() => fnfMut.mutate(r.id)}>Finalize FnF &amp; Revoke ID</Button>}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {r.clearanceItems.map((ci) => (
                  <button
                    key={ci.id}
                    type="button"
                    disabled={ci.status === "CLEARED"}
                    onClick={() => clearItemMut.mutate(ci.id)}
                    className={`px-2 py-1 rounded-sm border text-[11px] font-semibold ${ci.status === "CLEARED" ? "bg-emerald-50 border-emerald-300 text-emerald-700" : "bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100 cursor-pointer"}`}
                    title={ci.status === "CLEARED" ? "Cleared" : "Click to mark cleared"}
                  >
                    {ci.department}: {ci.itemLabel} ({ci.status})
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "exit" && (<PaginationBar page={resigTbl.page} limit={resigTbl.limit} total={resigRes?.meta.total ?? resignations.length} totalPages={resigRes?.meta.totalPages} isFetching={fetchingResig} onPageChange={resigTbl.setPage} onLimitChange={resigTbl.setLimit} />)}

      {tab === "reimbs" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Claim</th><th className="p-2.5 text-left">Employee</th><th className="p-2.5 text-right">Amount</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Review</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {reimbs.map((rb) => (
                <tr key={rb.id}>
                  <td className="p-2.5"><p className="font-bold">{rb.title}</p><p className="text-[11px] text-muted-foreground">{rb.claimNo} • {rb.category.name}</p></td>
                  <td className="p-2.5 font-semibold">{rb.employee.user.fullName}</td>
                  <td className="p-2.5 text-right font-bold">₹{Number(rb.amount).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={rb.status} /></td>
                  <td className="p-2.5 text-right">{rb.status === "PENDING" && <Button size="sm" variant="success" onClick={() => reviewReimbMut.mutate({ id: rb.id, status: "APPROVED" })}>Approve</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "reimbs" && (<PaginationBar page={reimbTbl.page} limit={reimbTbl.limit} total={reimbRes?.meta.total ?? reimbs.length} totalPages={reimbRes?.meta.totalPages} isFetching={fetchingReimb} onPageChange={reimbTbl.setPage} onLimitChange={reimbTbl.setLimit} />)}

      {tab === "engage" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="card-3d p-4 space-y-2.5">
            <p className="text-xs font-extrabold uppercase inline-flex items-center gap-1.5"><Megaphone size={13} className="text-primary" /> Announcements ({announcements.length})</p>
            <Input value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="Announcement title" />
            <Textarea value={annMsg} onChange={(e) => setAnnMsg(e.target.value)} placeholder="Broadcast message..." />
            <Button size="sm" onClick={() => addAnnMut.mutate()} disabled={!annTitle || !annMsg}>Publish</Button>
            <div className="space-y-1.5 pt-2 border-t border-border text-xs">
              {announcements.map((a) => <div key={a.id} className="p-2 rounded-sm bg-muted/40 border border-border"><p className="font-bold">{a.title}</p><p className="text-muted-foreground">{a.message}</p></div>)}
            </div>
          </div>

          <div className="card-3d p-4 space-y-2.5">
            <p className="text-xs font-extrabold uppercase">Appraisal Cycles ({appraisals.length}) &amp; Policies ({policies.length})</p>
            <div className="flex gap-1.5">
              <Input value={appTitle} onChange={(e) => setAppTitle(e.target.value)} placeholder="e.g. FY 2026-27 Annual Appraisal" />
              <Button size="sm" onClick={() => addAppMut.mutate()} disabled={!appTitle}>Create</Button>
            </div>
            <div className="space-y-1.5 text-xs">
              {appraisals.map((ap) => <div key={ap.id} className="p-2 rounded-sm border border-border flex justify-between"><span className="font-bold">{ap.title}</span><Badge tone="blue">{ap.status}</Badge></div>)}
              {policies.map((p) => <div key={p.id} className="p-2 rounded-sm bg-muted/30 flex justify-between"><span>{p.policyCode} — {p.title}</span><Badge tone="slate">v{p.version}</Badge></div>)}
            </div>
          </div>

          <div className="card-3d p-4 space-y-2.5">
            <p className="text-xs font-extrabold uppercase">Disciplinary Warnings ({warnings.length})</p>
            <SearchableSelect options={empOptions} value={warnEmpId} onChange={setWarnEmpId} placeholder="Select employee..." />
            <div className="flex gap-1.5">
              <SearchableSelect isClearable={false} value={warnSev} onChange={setWarnSev} options={["VERBAL", "WRITTEN", "FINAL_WARNING", "SUSPENSION"].map((s) => ({ value: s, label: s }))} />
              <Input value={warnSubj} onChange={(e) => setWarnSubj(e.target.value)} placeholder="Reason / Subject" />
            </div>
            <Button size="sm" variant="danger" onClick={() => addWarnMut.mutate()} disabled={!warnEmpId || !warnSubj}>Issue Notice</Button>
            <div className="space-y-1.5 pt-2 border-t border-border text-xs">
              {warnings.map((w) => <div key={w.id} className="p-2 rounded-sm border border-border flex justify-between"><div><p className="font-bold">{w.employee.user.fullName}</p><p className="text-muted-foreground">{w.subject}</p></div><Badge tone="rose">{w.severity}</Badge></div>)}
            </div>
          </div>
        </div>
      )}

      {tab === "ats" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="card-3d p-4 space-y-2.5">
            <p className="text-xs font-extrabold uppercase">Open Job Requisitions ({jobs.length})</p>
            {jobs.map((j) => (
              <div key={j.id} className="p-3 rounded-sm border border-border flex justify-between items-center text-xs">
                <div><p className="font-bold text-sm">{j.title}</p><p className="font-mono text-muted-foreground">{j.jobCode} • {j._count.candidates} candidates</p></div>
                <StatusBadge status={j.status} />
              </div>
            ))}
          </div>
          <div className="card-3d p-4 space-y-2.5">
            <p className="text-xs font-extrabold uppercase">ATS Candidates ({candidates.length})</p>
            {candidates.length === 0 ? <p className="text-xs text-muted-foreground py-4">No candidates added yet.</p> : candidates.map((c) => (
              <div key={c.id} className="p-3 rounded-sm border border-border flex flex-wrap justify-between items-center gap-2 text-xs">
                <div><p className="font-bold">{c.fullName}</p><p className="text-muted-foreground">{c.email} • {c.job?.title || "Applicant"}</p></div>
                <div className="flex items-center gap-1.5">
                  <StatusBadge status={c.stage} />
                  {c.stage !== "HIRED" && <Button size="sm" variant="success" onClick={() => hireCandMut.mutate(c.id)}><UserCheck size={12} /> Hire</Button>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "statutory" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {rules.map((r) => (
            <div key={r.id} className="card-3d p-4 flex justify-between items-center text-xs">
              <div><p className="font-bold">{r.ruleType}</p><p className="font-mono text-muted-foreground">FY {r.financialYear}</p></div>
              <StatusBadge status={r.isActive ? "ACTIVE" : "INACTIVE"} />
            </div>
          ))}
        </div>
      )}

      {/* Modals */}
      <AppPopup visible={assetOpen} onClose={() => setAssetOpen(false)} title="Register IT / Company Asset" size="sm" footer={<><Button onClick={() => addAssetMut.mutate()}>Save Asset</Button><Button variant="secondary" onClick={() => setAssetOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label>Category</Label><SearchableSelect isClearable={false} value={aCat} onChange={setACat} options={["LAPTOP", "MOBILE", "SIM_CARD", "ID_BADGE", "VEHICLE", "ACCESSORY"].map((c) => ({ value: c, label: c }))} /></div>
          <div><Label required>Asset Name / Model</Label><Input value={aName} onChange={(e) => setAName(e.target.value)} placeholder="MacBook Air M3 / Dell Latitude" /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(allocAssetId)} onClose={() => setAllocAssetId(null)} title="Allocate Asset to Employee" size="sm" footer={<><Button onClick={() => allocMut.mutate()}>Allocate</Button><Button variant="secondary" onClick={() => setAllocAssetId(null)}>Cancel</Button></>}>
        <div><Label required>Employee</Label><SearchableSelect options={empOptions} value={allocEmpId} onChange={setAllocEmpId} placeholder="Search employee..." /></div>
      </AppPopup>

      <AppPopup visible={Boolean(returnAllocId)} onClose={() => setReturnAllocId(null)} title="Return Asset & Damage Check" size="sm" footer={<><Button onClick={() => returnMut.mutate()} isLoading={returnMut.isPending}>Confirm Return</Button><Button variant="secondary" onClick={() => setReturnAllocId(null)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label>Return Condition</Label><SearchableSelect isClearable={false} value={returnCond} onChange={setReturnCond} options={["GOOD", "MINOR_WEAR", "DAMAGED", "LOST"].map((c) => ({ value: c, label: c }))} /></div>
          <div><Label>Damage Charge (₹)</Label><Input type="number" min={0} value={returnDamage} onChange={(e) => setReturnDamage(Number(e.target.value))} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={reimbOpen} onClose={() => setReimbOpen(false)} title="Submit Reimbursement Claim" size="sm" footer={<><Button onClick={() => addReimbMut.mutate()} isLoading={addReimbMut.isPending} disabled={!rbCatId || !rbTitle}>Submit Claim</Button><Button variant="secondary" onClick={() => setReimbOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Category</Label><SearchableSelect options={reimbCats.map((c) => ({ value: c.id, label: c.name }))} value={rbCatId} onChange={setRbCatId} placeholder="Travel / Client Meal..." /></div>
          <div><Label required>Title</Label><Input value={rbTitle} onChange={(e) => setRbTitle(e.target.value)} placeholder="Client visit cab fare" /></div>
          <div><Label required>Amount (₹)</Label><Input type="number" min={1} value={rbAmt} onChange={(e) => setRbAmt(Number(e.target.value))} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={resigOpen} onClose={() => setResigOpen(false)} title="Initiate Resignation & Exit Clearance" size="sm" footer={<><Button onClick={() => resigMut.mutate()}>Submit Exit</Button><Button variant="secondary" onClick={() => setResigOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Employee</Label><SearchableSelect options={empOptions} value={rEmpId} onChange={setREmpId} placeholder="Search employee..." /></div>
          <div><Label required>Requested Last Working Day</Label><Input type="date" value={rLwd} onChange={(e) => setRLwd(e.target.value)} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={kycOpen} onClose={() => setKycOpen(false)} title="Upload Employee KYC Document" size="md" footer={<><Button onClick={() => uploadKycMut.mutate()} isLoading={uploadKycMut.isPending} disabled={!kEmpId || !kFile}>Upload KYC</Button><Button variant="secondary" onClick={() => setKycOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Employee</Label><SearchableSelect options={empOptions} value={kEmpId} onChange={setKEmpId} placeholder="Search employee..." /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label>Doc Type</Label><SearchableSelect isClearable={false} value={kType} onChange={(v) => { setKType(v); setKTitle(v); }} options={["PAN", "AADHAAR", "BANK_PASSBOOK", "OFFER_SIGNED", "DEGREE", "OTHER"].map((t) => ({ value: t, label: t }))} /></div>
            <div><Label required>Title</Label><Input value={kTitle} onChange={(e) => setKTitle(e.target.value)} /></div>
          </div>
          <label className="flex items-center justify-center gap-2 h-10 border border-dashed border-border rounded-sm bg-muted/40 cursor-pointer text-xs font-semibold">
            <Upload size={14} /> {kFile ? kFile.name : "Choose PDF / Image"}
            <input type="file" accept=".pdf,image/*" className="hidden" onChange={(e) => setKFile(e.target.files?.[0] || null)} />
          </label>
        </div>
      </AppPopup>

      <AppPopup visible={jobOpen} onClose={() => setJobOpen(false)} title="Publish ATS Job Opening" size="sm" footer={<><Button onClick={() => addJobMut.mutate()} isLoading={addJobMut.isPending} disabled={!jTitle}>Publish Job</Button><Button variant="secondary" onClick={() => setJobOpen(false)}>Cancel</Button></>}>
        <div><Label required>Job Title</Label><Input value={jTitle} onChange={(e) => setJTitle(e.target.value)} placeholder="Full Stack Engineer / Digital Marketer" /></div>
      </AppPopup>

      <AppPopup visible={candOpen} onClose={() => setCandOpen(false)} title="Add ATS Candidate" size="sm" footer={<><Button onClick={() => addCandMut.mutate()} isLoading={addCandMut.isPending} disabled={!cJobId || !cName || !cEmail}>Add Candidate</Button><Button variant="secondary" onClick={() => setCandOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Job Opening</Label><SearchableSelect options={jobs.map((j) => ({ value: j.id, label: j.title, badge: j.jobCode }))} value={cJobId} onChange={setCJobId} placeholder="Select job..." /></div>
          <div><Label required>Candidate Full Name</Label><Input value={cName} onChange={(e) => setCName(e.target.value)} /></div>
          <div><Label required>Email</Label><Input type="email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} /></div>
          <div><Label>Phone</Label><Input value={cPhone} onChange={(e) => setCPhone(e.target.value)} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={polOpen} onClose={() => setPolOpen(false)} title="Publish HR Policy" size="sm" footer={<><Button onClick={() => addPolMut.mutate()} isLoading={addPolMut.isPending} disabled={!polTitle}>Publish Policy</Button><Button variant="secondary" onClick={() => setPolOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Policy Code</Label><Input value={polCode} onChange={(e) => setPolCode(e.target.value)} className="font-mono" /></div>
          <div><Label required>Policy Title</Label><Input value={polTitle} onChange={(e) => setPolTitle(e.target.value)} placeholder="WFH & Attendance Compliance Policy" /></div>
        </div>
      </AppPopup>
    </div>
  );
}
