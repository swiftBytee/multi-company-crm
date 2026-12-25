"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, CalendarClock, CheckCircle2, Edit3, FileText,
  Plus, Receipt, RefreshCw, Scale, Trash2, Upload,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { DataTable } from "@/common/components/DataTable";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { KpiCard } from "@/common/components/KpiCard";
import { RowActions } from "@/common/components/RowActions";
import { Tabs } from "@/common/components/Tabs";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useConfirm } from "@/common/hooks/useConfirm";
import { useModulePermission, useTenantStore } from "@/store/useTenantStore";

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
}

function daysTo(dateStr: string): number {
  const target = new Date(String(dateStr).slice(0, 10) + "T00:00:00");
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export function LegalServicesIndex() {
  const qc = useQueryClient();
  const router = useRouter();
  const confirm = useConfirm();
  const perm = useModulePermission("LEGAL_SERVICES");
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const activeSubBranchId = useTenantStore((s) => s.activeSubBranchId);
  const [filterTab, setFilterTab] = useState("ALL");

  const activeFinancialYear = useTenantStore((s) => s.activeFinancialYear);
  const tbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "dueOrExpiryDate", defaultSortOrder: "asc" });
  const { data: legalRes, isLoading, isFetching } = usePaginatedApi<LegalRecord, { totalAll: number; overdueCount: number; dueSoonCount: number; completedCount: number }>(
    ["erp-legal", activeFinancialYear, filterTab],
    "/api/legal-services/records",
    { ...tbl.queryParams, filterTab: filterTab !== "ALL" ? filterTab : undefined, financialYear: activeFinancialYear !== "ALL" ? activeFinancialYear : undefined }
  );
  const records = legalRes?.items ?? [];
  const legalSummary = legalRes?.meta.summary;
  const { data: categories = [] } = useQuery({ queryKey: ["erp-legal-cats", "all"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; code: string }>>("/api/legal-services/categories", { all: "true" })).data });
  const { data: clients = [] } = useQuery({ queryKey: ["erp-clients", "all"], queryFn: async () => (await apiClient.get<Array<{ id: string; companyName: string; clientCode: string }>>("/api/crm/clients", { all: "true" })).data });
  const { data: branches = [] } = useQuery({
    queryKey: ["topbar-branches", "all"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string; subBranches?: Array<{ id: string; name: string; subBranchCode: string }> }>>("/api/org/branches", { all: "true" })).data,
  });
  const { data: users = [] } = useQuery({ queryKey: ["rbac-users", "all"], queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string }>>("/api/rbac/users", { all: "true" })).data });

  const [createOpen, setCreateOpen] = useState(false);
  const [clientId, setClientId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [subBranchId, setSubBranchId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [title, setTitle] = useState("");
  const [regNo, setRegNo] = useState("");
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [freq, setFreq] = useState("YEARLY");
  const [assignedTo, setAssignedTo] = useState("");

  const [renewTarget, setRenewTarget] = useState<LegalRecord | null>(null);
  const [ackNo, setAckNo] = useState("");
  const [govtFee, setGovtFee] = useState(0);
  const [serviceFee, setServiceFee] = useState(2500);
  const [newExpiry, setNewExpiry] = useState("");
  const [renewFile, setRenewFile] = useState<File | null>(null);
  const [editLegal, setEditLegal] = useState<{ id: string; title: string; registrationOrFileNo: string; dueOrExpiryDate: string; assignedToUserId: string } | null>(null);

  const createMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/legal-services/records", {
        clientId,
        branchId: branchId || activeBranchId || branches[0]?.id,
        subBranchId: subBranchId || null,
        categoryId,
        title,
        registrationOrFileNo: regNo || undefined,
        dueOrExpiryDate: dueDate,
        renewalFrequency: freq,
        assignedToUserId: assignedTo || null,
        reminderEnabled: true,
        notifyClient: true,
        notifyAssignedStaff: true,
        clientPortalVisible: true,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-legal"] });
      toast.success("Client legal service created & dual reminder synced");
      setCreateOpen(false);
      setTitle("");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const updateLegalMut = useMutation({
    mutationFn: async () => {
      if (!editLegal) return;
      return apiClient.patch(`/api/legal-services/records/${editLegal.id}`, {
        title: editLegal.title,
        registrationOrFileNo: editLegal.registrationOrFileNo || null,
        dueOrExpiryDate: editLegal.dueOrExpiryDate,
        assignedToUserId: editLegal.assignedToUserId || null,
      });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["erp-legal"] }); toast.success("Legal filing updated & reminder synced"); setEditLegal(null); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Update failed"),
  });

  const deleteLegalMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/legal-services/records/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["erp-legal"] }); toast.success("Legal filing moved to Recycle Bin"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Delete failed"),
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

  const enriched = useMemo(() => records.map((r) => {
    const days = daysTo(r.dueOrExpiryDate);
    const closed = r.status === "FILED_COMPLETED" || r.status === "CANCELLED";
    return { ...r, days, isOverdue: !closed && days < 0, isDueSoon: !closed && days >= 0 && days <= 30 };
  }), [records]);

  const totalAll = legalSummary?.totalAll ?? legalRes?.meta.total ?? enriched.length;
  const overdueCount = legalSummary?.overdueCount ?? enriched.filter((r) => r.isOverdue).length;
  const dueSoonCount = legalSummary?.dueSoonCount ?? enriched.filter((r) => r.isDueSoon).length;
  const completedCount = legalSummary?.completedCount ?? enriched.filter((r) => r.status === "RENEWED" || r.status === "FILED_COMPLETED").length;

  const filtered = useMemo(() => {
    if (filterTab === "OVERDUE") return enriched.filter((r) => r.isOverdue);
    if (filterTab === "DUE_SOON") return enriched.filter((r) => r.isDueSoon);
    if (filterTab === "DONE") return enriched.filter((r) => r.status === "RENEWED" || r.status === "FILED_COMPLETED");
    return enriched;
  }, [enriched, filterTab]);

  const columns = useMemo<ColumnDef<(typeof enriched)[number]>[]>(
    () => [
      {
        accessorKey: "title",
        header: "Compliance Service",
        cell: ({ row }) => (
          <div>
            <p className="font-bold text-foreground">{row.original.title}</p>
            <p className="text-[11px] text-muted-foreground"><span className="font-mono">{row.original.recordCode}</span> • {row.original.category.name} • {row.original.renewalFrequency}</p>
          </div>
        ),
      },
      { accessorKey: "client.companyName", header: "Client", cell: ({ row }) => <span className="font-semibold">{row.original.client.companyName}</span> },
      { accessorKey: "registrationOrFileNo", header: "Reg / File No", cell: ({ row }) => <span className="font-mono">{row.original.registrationOrFileNo || "—"}</span> },
      {
        accessorKey: "dueOrExpiryDate",
        header: "Due / Expiry",
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <p className="font-mono font-bold">{String(row.original.dueOrExpiryDate).slice(0, 10)}</p>
            {row.original.isOverdue && <Badge tone="rose">Overdue {Math.abs(row.original.days)}d</Badge>}
            {row.original.isDueSoon && <Badge tone="amber">Due in {row.original.days}d</Badge>}
          </div>
        ),
      },
      { id: "owner", header: "Specialist", cell: ({ row }) => row.original.assignedTo?.fullName || <span className="text-muted-foreground">Unassigned</span> },
      { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <RowActions
              extraActions={[
                ...(r.currentFileUrl ? [{ label: "PDF", icon: <FileText size={13} className="text-blue-600" />, onClick: () => window.open(resolveUploadUrl(r.currentFileUrl!), "_blank", "noopener,noreferrer") }] : []),
                { label: "Bill", icon: <Receipt size={13} className="text-indigo-600" />, onClick: () => router.push(`/invoices?new=1&sourceType=LEGAL_SERVICE&clientId=${r.client.id}&legalRecordId=${r.id}`) },
                { label: "File / Renew", icon: <RefreshCw size={13} className="text-emerald-600" />, onClick: () => { setRenewTarget(r); setAckNo(""); setNewExpiry(""); } },
                ...(perm.canEdit ? [{ label: "Edit", icon: <Edit3 size={13} className="text-amber-600" />, onClick: () => setEditLegal({ id: r.id, title: r.title, registrationOrFileNo: r.registrationOrFileNo || "", dueOrExpiryDate: String(r.dueOrExpiryDate).slice(0, 10), assignedToUserId: "" }) }] : []),
                ...(perm.canDelete ? [{ label: "Delete", icon: <Trash2 size={13} className="text-danger" />, onClick: async () => { const ok = await confirm({ title: `Move '${r.title}' to Recycle Bin?`, message: "Active expiry reminders for this filing will be cancelled.", confirmLabel: "Move to Bin" }); if (ok) deleteLegalMut.mutate(r.id); } }] : []),
              ]}
            />
          );
        },
      },
    ],
    [router]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Scale size={18} className="text-primary" /> Client Legal &amp; Compliance Services</h1>
          <p className="text-xs text-muted-foreground">Billable ITR, GST, Trade License, Trademark &amp; ROC filings with dual client + staff expiry reminders.</p>
        </div>
        {perm.canCreate && (
          <Button size="sm" onClick={() => { setBranchId(activeBranchId || branches[0]?.id || ""); setSubBranchId(activeSubBranchId || ""); setCreateOpen(true); }}>
            <Plus size={14} /> Add Client Service
          </Button>
        )}
      </div>

      {overdueCount > 0 && (
        <div className="p-3 rounded-sm border border-rose-200 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900 dark:text-rose-200">
          <span className="inline-flex items-center gap-2 font-bold">
            <AlertTriangle size={15} className="text-rose-600 shrink-0" />
            {overdueCount} Overdue Legal Filing{overdueCount === 1 ? "" : "s"} Requiring Immediate Renewal!
          </span>
          <Button size="sm" variant="danger" onClick={() => setFilterTab("OVERDUE")}>View Overdue</Button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard icon={Scale} colorClass="bg-gradient-to-br from-blue-500 to-indigo-600" value={records.length} label="Total Filings Tracked" badgeText="Client Compliance" badgeTone="blue" />
        <KpiCard icon={AlertTriangle} colorClass={overdueCount > 0 ? "bg-gradient-to-br from-rose-500 to-pink-600" : "bg-gradient-to-br from-emerald-500 to-teal-600"} value={overdueCount} label="Overdue Filings" badgeText={overdueCount > 0 ? "Urgent" : "All Clear"} badgeTone={overdueCount > 0 ? "rose" : "emerald"} />
        <KpiCard icon={CalendarClock} colorClass="bg-gradient-to-br from-amber-500 to-orange-600" value={dueSoonCount} label="Expiring Within 30d" badgeText="Auto-Reminded" badgeTone="amber" />
        <KpiCard icon={CheckCircle2} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={completedCount} label="Renewed / Filed" badgeText="Up to Date" badgeTone="emerald" />
      </div>

      <Tabs
        activeTab={filterTab}
        onChange={(v) => { setFilterTab(v); tbl.setPage(1); }}
        tabs={[
          { id: "ALL", label: `All (${totalAll})` },
          { id: "OVERDUE", label: `Overdue (${overdueCount})` },
          { id: "DUE_SOON", label: `Due in 30 Days (${dueSoonCount})` },
          { id: "DONE", label: `Renewed / Filed (${completedCount})` },
        ]}
      />

      <DataTable columns={columns} data={enriched} isLoading={isLoading} serverPagination={tbl.bindServerPagination(legalRes?.meta, isFetching)} searchPlaceholder="Search record code, title, client, registration no..." />

      <AppPopup visible={createOpen} onClose={() => setCreateOpen(false)} title="Add Client Legal & Compliance Service" size="lg" footer={<><Button onClick={() => createMut.mutate()} isLoading={createMut.isPending} disabled={!clientId || !categoryId || !title}>Save &amp; Schedule Reminders</Button><Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label required>Client</Label><SearchableSelect options={clients.map((c) => ({ value: c.id, label: c.companyName, badge: c.clientCode }))} value={clientId} onChange={setClientId} placeholder="Search client..." /></div>
          <div><Label required>Legal Category</Label><SearchableSelect options={categories.map((c) => ({ value: c.id, label: c.name, badge: c.code }))} value={categoryId} onChange={setCategoryId} placeholder="ITR / GST / Trade License..." /></div>
          <div><Label required>Branch</Label><SearchableSelect options={branches.map((b) => ({ value: b.id, label: b.name, badge: b.branchCode }))} value={branchId} onChange={(v) => { setBranchId(v); setSubBranchId(""); }} /></div>
          <div><Label>Sub-Branch (Optional)</Label><SearchableSelect options={(branches.find((b) => b.id === branchId)?.subBranches ?? []).map((sb) => ({ value: sb.id, label: sb.name, badge: sb.subBranchCode }))} value={subBranchId} onChange={setSubBranchId} placeholder="Entire branch..." /></div>
          <div className="sm:col-span-2"><Label required>Filing / License Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Trade License FY 2026-27" /></div>
          <div><Label>Registration / File No</Label><Input value={regNo} onChange={(e) => setRegNo(e.target.value)} className="font-mono" /></div>
          <div><Label required>Due / Expiry Date</Label><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></div>
          <div><Label>Renewal Frequency</Label><SearchableSelect isClearable={false} value={freq} onChange={setFreq} options={[{ value: "MONTHLY", label: "Monthly" }, { value: "QUARTERLY", label: "Quarterly" }, { value: "YEARLY", label: "Yearly" }, { value: "ONE_TIME", label: "One-Time" }]} /></div>
          <div><Label>Assigned Compliance Specialist</Label><SearchableSelect options={users.map((u) => ({ value: u.id, label: u.fullName }))} value={assignedTo} onChange={setAssignedTo} placeholder="Search staff..." /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(editLegal)} onClose={() => setEditLegal(null)} title="Edit Legal & Compliance Filing" size="md" footer={<><Button onClick={() => updateLegalMut.mutate()} isLoading={updateLegalMut.isPending}>Save Changes</Button><Button variant="secondary" onClick={() => setEditLegal(null)}>Cancel</Button></>}>
        {editLegal && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2"><Label required>Filing / License Title</Label><Input value={editLegal.title} onChange={(e) => setEditLegal({ ...editLegal, title: e.target.value })} /></div>
            <div><Label>Registration / File No</Label><Input value={editLegal.registrationOrFileNo} onChange={(e) => setEditLegal({ ...editLegal, registrationOrFileNo: e.target.value })} className="font-mono" /></div>
            <div><Label required>Due / Expiry Date</Label><Input type="date" value={editLegal.dueOrExpiryDate} onChange={(e) => setEditLegal({ ...editLegal, dueOrExpiryDate: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label>Reassign Specialist (Optional)</Label><SearchableSelect options={users.map((u) => ({ value: u.id, label: u.fullName }))} value={editLegal.assignedToUserId} onChange={(val) => setEditLegal({ ...editLegal, assignedToUserId: val })} placeholder="Keep existing or pick new..." /></div>
          </div>
        )}
      </AppPopup>

      <AppPopup visible={Boolean(renewTarget)} onClose={() => setRenewTarget(null)} title={`Renew / File — ${renewTarget?.title || ""}`} size="md" footer={<><Button onClick={() => renewMut.mutate()} isLoading={renewMut.isPending}>Log Filing &amp; Roll Expiry</Button><Button variant="secondary" onClick={() => setRenewTarget(null)}>Cancel</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label>ARN / Challan / Receipt No</Label><Input value={ackNo} onChange={(e) => setAckNo(e.target.value)} /></div>
          <div><Label>Next Expiry Date (Optional auto-roll)</Label><Input type="date" value={newExpiry} onChange={(e) => setNewExpiry(e.target.value)} /></div>
          <div><Label>Govt Fee / Challan Paid (₹)</Label><Input type="number" value={govtFee} onChange={(e) => setGovtFee(Number(e.target.value))} /></div>
          <div><Label>Service Fee Charged (₹)</Label><Input type="number" value={serviceFee} onChange={(e) => setServiceFee(Number(e.target.value))} /></div>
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
