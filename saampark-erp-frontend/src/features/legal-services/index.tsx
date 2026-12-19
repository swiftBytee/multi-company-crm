"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Plus, Receipt, RefreshCw, Scale, Upload } from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";

interface LegalRecord {
  id: string;
  recordCode: string;
  title: string;
  authorityName: string | null;
  registrationOrFileNo: string | null;
  dueOrExpiryDate: string;
  renewalFrequency: string;
  status: string;
  currentFileUrl: string | null;
  client: { id: string; companyName: string };
  category: { id: string; name: string };
  assignedTo?: { fullName: string } | null;
  renewalHistory?: Array<{ id: string; acknowledgmentNo: string | null; govtFeePaid: number | string; serviceFeeCharged: number | string; renewedOrFiledDate: string }>;
}

export function LegalServicesIndex() {
  const qc = useQueryClient();
  const activeBranchId = useTenantStore((s) => s.activeBranchId);

  const { data: records = [], isLoading } = useQuery({ queryKey: ["erp-legal"], queryFn: async () => (await apiClient.get<LegalRecord[]>("/api/legal-services/records")).data });
  const { data: categories = [] } = useQuery({ queryKey: ["erp-legal-cats"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; code: string }>>("/api/legal-services/categories")).data });
  const { data: clients = [] } = useQuery({ queryKey: ["erp-clients", null], queryFn: async () => (await apiClient.get<Array<{ id: string; companyName: string; clientCode: string }>>("/api/crm/clients")).data });
  const { data: branches = [] } = useQuery({ queryKey: ["topbar-branches"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string }>>("/api/org/branches")).data });
  const { data: users = [] } = useQuery({ queryKey: ["rbac-users"], queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string }>>("/api/rbac/users")).data });

  const [createOpen, setCreateOpen] = React.useState(false);
  const [clientId, setClientId] = React.useState("");
  const [branchId, setBranchId] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [regNo, setRegNo] = React.useState("");
  const [dueDate, setDueDate] = React.useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [freq, setFreq] = React.useState("YEARLY");
  const [assignedTo, setAssignedTo] = React.useState("");

  const [renewTarget, setRenewTarget] = React.useState<LegalRecord | null>(null);
  const [ackNo, setAckNo] = React.useState("");
  const [govtFee, setGovtFee] = React.useState(0);
  const [serviceFee, setServiceFee] = React.useState(2500);
  const [newExpiry, setNewExpiry] = React.useState("");
  const [renewFile, setRenewFile] = React.useState<File | null>(null);

  const createMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/legal-services/records", {
        clientId, branchId: branchId || activeBranchId || branches[0]?.id, categoryId, title,
        registrationOrFileNo: regNo || undefined, dueOrExpiryDate: dueDate, renewalFrequency: freq,
        assignedToUserId: assignedTo || null, reminderEnabled: true, notifyClient: true, notifyAssignedStaff: true, clientPortalVisible: true,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-legal"] });
      toast.success("Client legal service created & dual reminder synced");
      setCreateOpen(false);
      setTitle("");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const renewMut = useMutation({
    mutationFn: async () => {
      if (!renewTarget) return;
      const fd = new FormData();
      if (renewFile) fd.append("file", renewFile);
      if (ackNo) fd.append("acknowledgmentNo", ackNo);
      fd.append("govtFeePaid", String(govtFee));
      fd.append("serviceFeeCharged", String(serviceFee));
      if (newExpiry) fd.append("newExpiryDate", newExpiry);
      return apiClient.post(`/api/legal-services/records/${renewTarget.id}/renew`, fd);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-legal"] });
      toast.success("Filing/renewal logged & expiry rolled forward");
      setRenewTarget(null);
      setRenewFile(null);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Renew failed"),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Scale size={18} className="text-primary" /> Client Legal &amp; Compliance Services</h1>
          <p className="text-xs text-muted-foreground">Billable ITR, GST, Trade License, Trademark &amp; ROC services with dual client + staff expiry reminders.</p>
        </div>
        <Button size="sm" onClick={() => { setBranchId(activeBranchId || branches[0]?.id || ""); setCreateOpen(true); }}><Plus size={14} /> Add Client Service</Button>
      </div>

      <div className="card-3d overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted border-b border-border">
            <tr><th className="p-2.5 text-left">Record / Service</th><th className="p-2.5 text-left">Client</th><th className="p-2.5 text-left">Reg / File No</th><th className="p-2.5 text-left">Due / Expiry</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Actions</th></tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {isLoading ? <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">Loading...</td></tr> : records.map((r) => (
              <tr key={r.id} className="hover:bg-primary/[0.03]">
                <td className="p-2.5"><p className="font-bold">{r.title}</p><p className="text-[11px] text-muted-foreground">{r.recordCode} • {r.category.name} • {r.renewalFrequency}</p></td>
                <td className="p-2.5 font-semibold">{r.client.companyName}</td>
                <td className="p-2.5 font-mono">{r.registrationOrFileNo || "—"}</td>
                <td className="p-2.5 font-semibold text-rose-600">{String(r.dueOrExpiryDate).slice(0, 10)}</td>
                <td className="p-2.5 text-center"><StatusBadge status={r.status} /></td>
                <td className="p-2.5 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    {r.currentFileUrl && <a href={resolveUploadUrl(r.currentFileUrl)} target="_blank" rel="noreferrer" className="text-blue-600 underline text-[11px]">PDF</a>}
                    <Link href={`/invoices?new=1&sourceType=LEGAL_SERVICE&clientId=${r.client.id}&legalRecordId=${r.id}`}>
                      <Button size="sm" variant="secondary"><Receipt size={12} /> Bill</Button>
                    </Link>
                    <Button size="sm" variant="secondary" onClick={() => { setRenewTarget(r); setAckNo(""); setNewExpiry(""); }}><RefreshCw size={12} /> File / Renew</Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AppPopup visible={createOpen} onClose={() => setCreateOpen(false)} title="Add Client Legal & Compliance Service" size="lg" footer={<><Button onClick={() => createMut.mutate()} isLoading={createMut.isPending}>Save &amp; Schedule Reminders</Button><Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label required>Client (Required)</Label><SearchableSelect options={clients.map((c) => ({ value: c.id, label: c.companyName, badge: c.clientCode }))} value={clientId} onChange={setClientId} placeholder="Search client..." /></div>
          <div><Label required>Legal Category</Label><SearchableSelect options={categories.map((c) => ({ value: c.id, label: c.name, badge: c.code }))} value={categoryId} onChange={setCategoryId} placeholder="ITR / GST / Trade License / Trademark..." /></div>
          <div className="sm:col-span-2"><Label required>Filing / License Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Trade License FY 2026-27" /></div>
          <div><Label>Registration / File No</Label><Input value={regNo} onChange={(e) => setRegNo(e.target.value)} className="font-mono" /></div>
          <div><Label required>Due / Expiry Date</Label><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></div>
          <div><Label>Renewal Frequency</Label><SearchableSelect isClearable={false} value={freq} onChange={setFreq} options={[{ value: "MONTHLY", label: "Monthly" }, { value: "QUARTERLY", label: "Quarterly" }, { value: "YEARLY", label: "Yearly" }, { value: "ONE_TIME", label: "One-Time" }]} /></div>
          <div><Label>Assigned Compliance Specialist</Label><SearchableSelect options={users.map((u) => ({ value: u.id, label: u.fullName }))} value={assignedTo} onChange={setAssignedTo} placeholder="Search staff..." /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(renewTarget)} onClose={() => setRenewTarget(null)} title={`Renew / File — ${renewTarget?.title || ""}`} size="md" footer={<><Button onClick={() => renewMut.mutate()} isLoading={renewMut.isPending}>Log Filing &amp; Roll Expiry</Button><Button variant="secondary" onClick={() => setRenewTarget(null)}>Cancel</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label>ARN / Challan / Receipt No</Label><Input value={ackNo} onChange={(e) => setAckNo(e.target.value)} /></div>
          <div><Label>Next Expiry Date (Optional auto-roll)</Label><Input type="date" value={newExpiry} onChange={(e) => setNewExpiry(e.target.value)} /></div>
          <div><Label>Govt Fee / Challan Paid (₹)</Label><Input type="number" value={govtFee} onChange={(e) => setGovtFee(Number(e.target.value))} /></div>
          <div><Label>Saampark Service Fee Charged (₹)</Label><Input type="number" value={serviceFee} onChange={(e) => setServiceFee(Number(e.target.value))} /></div>
          <div className="sm:col-span-2">
            <Label>Upload Filed Return / Renewed Certificate (PDF/Image)</Label>
            <label className="flex items-center justify-center gap-2 h-10 border border-dashed border-border rounded-sm bg-muted/40 cursor-pointer text-xs font-semibold">
              <Upload size={14} /> {renewFile ? renewFile.name : "Choose PDF / Image"}
              <input type="file" accept=".pdf,image/*" className="hidden" onChange={(e) => setRenewFile(e.target.files?.[0] || null)} />
            </label>
          </div>
        </div>
      </AppPopup>
    </div>
  );
}
