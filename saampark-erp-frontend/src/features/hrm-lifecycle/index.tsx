"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, Check, Plus, ShieldAlert, Upload } from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";

export function HrmLifecycleIndex() {
  const qc = useQueryClient();
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const [tab, setTab] = React.useState("assets");

  const { data: employees = [] } = useQuery({ queryKey: ["hr-employees"], queryFn: async () => (await apiClient.get<Array<{ id: string; employeeCode: string; user: { fullName: string } }>>("/api/hr/employees")).data });
  const { data: branches = [] } = useQuery({ queryKey: ["topbar-branches"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>("/api/org/branches")).data });
  const { data: assets = [] } = useQuery({ queryKey: ["lc-assets"], queryFn: async () => (await apiClient.get<Array<{ id: string; assetCode: string; category: string; name: string; status: string; allocations: Array<{ id: string; employee: { user: { fullName: string } } }> }>>("/api/hrm-lifecycle/assets")).data });
  const { data: docs = [] } = useQuery({ queryKey: ["lc-docs"], queryFn: async () => (await apiClient.get<Array<{ id: string; docType: string; title: string; fileUrl: string; verificationStatus: string; employee: { user: { fullName: string } } }>>("/api/hrm-lifecycle/documents")).data });
  const { data: resignations = [] } = useQuery({ queryKey: ["lc-resig"], queryFn: async () => (await apiClient.get<Array<{ id: string; exitType: string; requestedLastWorkingDay: string; status: string; employee: { user: { fullName: string } }; clearanceItems: Array<{ id: string; department: string; itemLabel: string; status: string }>; fnfSettlement?: { settlementNo: string; netSettlementAmount: number | string } | null }>>("/api/hrm-lifecycle/resignations")).data });
  const { data: reimbs = [] } = useQuery({ queryKey: ["lc-reimbs"], queryFn: async () => (await apiClient.get<Array<{ id: string; claimNo: string; title: string; amount: number | string; status: string; employee: { user: { fullName: string } }; category: { name: string } }>>("/api/hrm-lifecycle/reimbursements")).data });
  const { data: policies = [] } = useQuery({ queryKey: ["lc-policies"], queryFn: async () => (await apiClient.get<Array<{ id: string; policyCode: string; title: string; category: string; version: string }>>("/api/hrm-lifecycle/policies")).data });
  const { data: jobs = [] } = useQuery({ queryKey: ["lc-jobs"], queryFn: async () => (await apiClient.get<Array<{ id: string; jobCode: string; title: string; status: string; _count: { candidates: number } }>>("/api/hrm-lifecycle/jobs")).data });
  const { data: rules = [] } = useQuery({ queryKey: ["lc-stat-rules"], queryFn: async () => (await apiClient.get<Array<{ id: string; financialYear: string; ruleType: string; isActive: boolean }>>("/api/hrm-lifecycle/statutory/rules")).data });

  const [assetOpen, setAssetOpen] = React.useState(false);
  const [aName, setAName] = React.useState("");
  const [aCat, setACat] = React.useState("LAPTOP");
  const [allocAssetId, setAllocAssetId] = React.useState<string | null>(null);
  const [allocEmpId, setAllocEmpId] = React.useState("");

  const [resigOpen, setResigOpen] = React.useState(false);
  const [rEmpId, setREmpId] = React.useState("");
  const [rLwd, setRLwd] = React.useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [kycOpen, setKycOpen] = React.useState(false);
  const [kEmpId, setKEmpId] = React.useState("");
  const [kType, setKType] = React.useState("PAN");
  const [kTitle, setKTitle] = React.useState("PAN Card");
  const [kFile, setKFile] = React.useState<File | null>(null);
  const [jobOpen, setJobOpen] = React.useState(false);
  const [jTitle, setJTitle] = React.useState("");
  const [polOpen, setPolOpen] = React.useState(false);
  const [polCode, setPolCode] = React.useState("POL-2026-01");
  const [polTitle, setPolTitle] = React.useState("");
  const uploadKycMut = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      if (kFile) fd.append("file", kFile);
      fd.append("employeeId", kEmpId);
      fd.append("docType", kType);
      fd.append("title", kTitle);
      return apiClient.post("/api/hrm-lifecycle/documents", fd);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-docs"] }); setKycOpen(false); setKFile(null); toast.success("KYC document uploaded"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Upload failed"),
  });
  const addJobMut = useMutation({
    mutationFn: async () => apiClient.post("/api/hrm-lifecycle/jobs", { branchId: activeBranchId || branches[0]?.id, title: jTitle, status: "OPEN" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-jobs"] }); setJobOpen(false); setJTitle(""); toast.success("Job opening published"); },
  });
  const addPolMut = useMutation({
    mutationFn: async () => apiClient.post("/api/hrm-lifecycle/policies", { policyCode: polCode, title: polTitle, category: "GENERAL", contentHtml: `<p>${polTitle}</p>`, effectiveFrom: new Date().toISOString().slice(0, 10) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-policies"] }); setPolOpen(false); setPolTitle(""); toast.success("HR policy published"); },
  });

  const empOptions = employees.map((e) => ({ value: e.id, label: e.user.fullName, badge: e.employeeCode }));

  const addAssetMut = useMutation({
    mutationFn: async () => apiClient.post("/api/hrm-lifecycle/assets", { branchId: activeBranchId || branches[0]?.id, category: aCat, name: aName }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-assets"] }); setAssetOpen(false); setAName(""); toast.success("Asset registered"); },
  });
  const allocMut = useMutation({
    mutationFn: async () => apiClient.post(`/api/hrm-lifecycle/assets/${allocAssetId}/allocate`, { employeeId: allocEmpId }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-assets"] }); setAllocAssetId(null); toast.success("Asset allocated"); },
  });
  const verifyDocMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "VERIFIED" | "REJECTED" }) => apiClient.patch(`/api/hrm-lifecycle/documents/${id}/verify`, { verificationStatus: status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-docs"] }); toast.success("KYC updated"); },
  });
  const resigMut = useMutation({
    mutationFn: async () => apiClient.post("/api/hrm-lifecycle/resignations", { employeeId: rEmpId, exitType: "VOLUNTARY_RESIGNATION", requestedLastWorkingDay: rLwd }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-resig"] }); setResigOpen(false); toast.success("Resignation submitted & clearance checklist auto-generated"); },
  });
  const fnfMut = useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/hrm-lifecycle/resignations/${id}/fnf`, { unpaidSalaryAmount: 0, leaveEncashmentAmount: 0 }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-resig"] }); toast.success("FnF finalized & Employee ID card auto-revoked!"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Super Admin required"),
  });
  const reviewReimbMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "APPROVED" | "REJECTED" }) => apiClient.patch(`/api/hrm-lifecycle/reimbursements/${id}/review`, { status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["lc-reimbs"] }); toast.success("Reimbursement reviewed"); },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Briefcase size={18} className="text-primary" /> Hire-to-Retire HRM Lifecycle</h1>
          <p className="text-xs text-muted-foreground">KYC vault, IT assets, resignation &amp; FnF (auto-revokes ID card QR), reimbursements, policies, ATS &amp; statutory rules.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => setKycOpen(true)}><Upload size={13} /> KYC Doc</Button>
          <Button variant="secondary" size="sm" onClick={() => setPolOpen(true)}><Plus size={13} /> Policy</Button>
          <Button variant="secondary" size="sm" onClick={() => setJobOpen(true)}><Plus size={13} /> ATS Job</Button>
          <Button variant="secondary" size="sm" onClick={() => setResigOpen(true)}><ShieldAlert size={13} /> Exit</Button>
          <Button size="sm" onClick={() => setAssetOpen(true)}><Plus size={13} /> Asset</Button>
        </div>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "assets", label: `Assets (${assets.length})` },
          { id: "kyc", label: `KYC Docs (${docs.length})` },
          { id: "exit", label: `Exit & FnF (${resignations.length})` },
          { id: "reimbs", label: `Reimbursements (${reimbs.length})` },
          { id: "policies", label: `Policies (${policies.length})` },
          { id: "ats", label: `ATS Jobs (${jobs.length})` },
          { id: "statutory", label: `Statutory (${rules.length})` },
        ]}
      />

      {tab === "assets" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {assets.map((a) => (
            <div key={a.id} className="card-3d p-4 space-y-2 text-xs">
              <div className="flex justify-between items-start"><div><p className="font-bold text-sm">{a.name}</p><p className="font-mono text-muted-foreground">{a.assetCode} • {a.category}</p></div><StatusBadge status={a.status} /></div>
              <div className="flex justify-between items-center pt-2 border-t border-border">
                <span className="text-muted-foreground">{a.allocations[0]?.employee.user.fullName || "Unallocated"}</span>
                {a.status === "AVAILABLE" && <Button size="sm" variant="secondary" onClick={() => setAllocAssetId(a.id)}>Allocate</Button>}
              </div>
            </div>
          ))}
        </div>
      )}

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
                  <td className="p-2.5 text-right">
                    {d.verificationStatus === "PENDING" && <Button size="sm" variant="success" onClick={() => verifyDocMut.mutate({ id: d.id, status: "VERIFIED" })}><Check size={12} /> Verify</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "exit" && (
        <div className="space-y-3">
          {resignations.map((r) => (
            <div key={r.id} className="card-3d p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div><p className="text-sm font-extrabold">{r.employee.user.fullName}</p><p className="text-muted-foreground">{r.exitType} • LWD: {String(r.requestedLastWorkingDay).slice(0, 10)}</p></div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={r.status} />
                  {!r.fnfSettlement && <Button size="sm" variant="danger" onClick={() => fnfMut.mutate(r.id)}>Finalize FnF &amp; Revoke ID</Button>}
                  {r.fnfSettlement && <Badge tone="emerald">FnF {r.fnfSettlement.settlementNo} (₹{Number(r.fnfSettlement.netSettlementAmount).toLocaleString("en-IN")})</Badge>}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {r.clearanceItems.map((ci) => <Badge key={ci.id} tone={ci.status === "CLEARED" ? "emerald" : "amber"}>{ci.department}: {ci.itemLabel} ({ci.status})</Badge>)}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "reimbs" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Claim</th><th className="p-2.5 text-left">Employee</th><th className="p-2.5 text-right">Amount</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {reimbs.map((r) => (
                <tr key={r.id}>
                  <td className="p-2.5"><p className="font-bold">{r.title}</p><p className="text-[11px] text-muted-foreground">{r.claimNo} • {r.category.name}</p></td>
                  <td className="p-2.5">{r.employee.user.fullName}</td>
                  <td className="p-2.5 text-right font-bold">₹{Number(r.amount).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={r.status} /></td>
                  <td className="p-2.5 text-right">{r.status === "SUBMITTED" && <Button size="sm" variant="success" onClick={() => reviewReimbMut.mutate({ id: r.id, status: "APPROVED" })}>Approve</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "policies" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {policies.map((p) => (
            <div key={p.id} className="card-3d p-4 flex justify-between items-center text-xs">
              <div><p className="font-bold text-sm">{p.title}</p><p className="text-muted-foreground">{p.policyCode} • {p.category} • v{p.version}</p></div>
              <Button size="sm" variant="secondary" onClick={async () => { try { await apiClient.post(`/api/hrm-lifecycle/policies/${p.id}/acknowledge`); toast.success("Acknowledged"); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>Acknowledge</Button>
            </div>
          ))}
        </div>
      )}

      {tab === "ats" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {jobs.map((j) => (
            <div key={j.id} className="card-3d p-4 space-y-1 text-xs">
              <div className="flex justify-between"><span className="font-mono font-bold text-primary">{j.jobCode}</span><StatusBadge status={j.status} /></div>
              <p className="text-sm font-extrabold">{j.title}</p>
              <p className="text-muted-foreground">{j._count.candidates} candidates</p>
            </div>
          ))}
        </div>
      )}

      {tab === "statutory" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {rules.map((r) => (
            <div key={r.id} className="card-3d p-4 space-y-1 text-xs">
              <Badge tone="blue">FY {r.financialYear}</Badge>
              <p className="text-sm font-extrabold pt-1">{r.ruleType.replaceAll("_", " ")}</p>
              <StatusBadge status={r.isActive ? "ACTIVE" : "INACTIVE"} />
            </div>
          ))}
        </div>
      )}

      <AppPopup visible={assetOpen} onClose={() => setAssetOpen(false)} title="Register Company Asset" size="sm" footer={<><Button onClick={() => addAssetMut.mutate()}>Save Asset</Button><Button variant="secondary" onClick={() => setAssetOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label>Category</Label><SearchableSelect isClearable={false} value={aCat} onChange={setACat} options={[{ value: "LAPTOP", label: "Laptop" }, { value: "PHONE", label: "Phone" }, { value: "SIM_CARD", label: "SIM Card" }, { value: "ID_ACCESS_CARD", label: "Access Card" }, { value: "OTHER", label: "Other" }]} /></div>
          <div><Label required>Asset Name / Model</Label><Input value={aName} onChange={(e) => setAName(e.target.value)} placeholder="Lenovo ThinkPad E14" /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(allocAssetId)} onClose={() => setAllocAssetId(null)} title="Allocate Asset to Employee" size="sm" footer={<><Button onClick={() => allocMut.mutate()}>Allocate</Button><Button variant="secondary" onClick={() => setAllocAssetId(null)}>Cancel</Button></>}>
        <div><Label required>Employee</Label><SearchableSelect options={empOptions} value={allocEmpId} onChange={setAllocEmpId} placeholder="Search employee..." /></div>
      </AppPopup>

      <AppPopup visible={resigOpen} onClose={() => setResigOpen(false)} title="Initiate Resignation & Auto-Clearance" size="sm" footer={<><Button variant="danger" onClick={() => resigMut.mutate()}>Submit Exit</Button><Button variant="secondary" onClick={() => setResigOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Employee</Label><SearchableSelect options={empOptions} value={rEmpId} onChange={setREmpId} placeholder="Search employee..." /></div>
          <div><Label required>Last Working Day</Label><Input type="date" value={rLwd} onChange={(e) => setRLwd(e.target.value)} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={kycOpen} onClose={() => setKycOpen(false)} title="Upload Employee KYC Document" size="sm" footer={<><Button onClick={() => uploadKycMut.mutate()} isLoading={uploadKycMut.isPending}>Upload</Button><Button variant="secondary" onClick={() => setKycOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Employee</Label><SearchableSelect options={empOptions} value={kEmpId} onChange={setKEmpId} placeholder="Search employee..." /></div>
          <div><Label>Document Type</Label><SearchableSelect isClearable={false} value={kType} onChange={setKType} options={["PAN", "AADHAAR", "PASSPORT", "GRADUATION_DEGREE", "CANCELLED_CHEQUE", "SIGNED_OFFER_LETTER", "OTHER"].map((d) => ({ value: d, label: d.replaceAll("_", " ") }))} /></div>
          <div><Label required>Title</Label><Input value={kTitle} onChange={(e) => setKTitle(e.target.value)} /></div>
          <label className="flex items-center justify-center gap-2 h-10 border border-dashed border-border rounded-sm bg-muted/40 cursor-pointer text-xs font-semibold">
            <Upload size={13} /> {kFile ? kFile.name : "Choose PDF / Image"}
            <input type="file" accept=".pdf,image/*" className="hidden" onChange={(e) => setKFile(e.target.files?.[0] || null)} />
          </label>
        </div>
      </AppPopup>

      <AppPopup visible={polOpen} onClose={() => setPolOpen(false)} title="Publish HR Policy" size="sm" footer={<><Button onClick={() => addPolMut.mutate()} isLoading={addPolMut.isPending}>Publish</Button><Button variant="secondary" onClick={() => setPolOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Policy Code</Label><Input value={polCode} onChange={(e) => setPolCode(e.target.value)} /></div>
          <div><Label required>Policy Title</Label><Input value={polTitle} onChange={(e) => setPolTitle(e.target.value)} placeholder="5m Office Attendance & Leave Policy" /></div>
        </div>
      </AppPopup>

      <AppPopup visible={jobOpen} onClose={() => setJobOpen(false)} title="Create ATS Job Opening" size="sm" footer={<><Button onClick={() => addJobMut.mutate()} isLoading={addJobMut.isPending}>Open Role</Button><Button variant="secondary" onClick={() => setJobOpen(false)}>Cancel</Button></>}>
        <div><Label required>Job Title</Label><Input value={jTitle} onChange={(e) => setJTitle(e.target.value)} placeholder="Full-Stack Next.js Developer" /></div>
      </AppPopup>
    </div>
  );
}
