"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Plus, ShieldCheck, Target } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { DataTable } from "@/common/components/DataTable";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { RowActions } from "@/common/components/RowActions";
import { AppPopup } from "@/common/components/AppPopup";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";
import { useConfirm } from "@/common/hooks/useConfirm";

interface ClientOwnLeadRow {
  id: string; leadName: string; companyName: string | null; phone: string; email: string | null;
  source: string | null; stage: string; estimatedBudget: number | string | null;
  followUpDate: string | null; notes: string | null; createdAt: string;
}

const STAGES = ["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL", "WON", "LOST"];

export function ClientPrivateLeadsIndex() {
  const qc = useQueryClient();
  const confirm = useConfirm();

  const { data: access } = useQuery({
    queryKey: ["client-private-leads-access"],
    queryFn: async () => (await apiClient.get<{ isClientPortal: boolean; eligible: boolean; minDmMonths: number; maxDmMonthsPurchased: number }>("/api/client-leads/access-status")).data,
  });

  const tbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "createdAt" });
  const { data: leadsRes, isLoading, isFetching } = usePaginatedApi<ClientOwnLeadRow>(["client-private-leads"], "/api/client-leads", tbl.queryParams, { enabled: Boolean(access?.eligible) });
  const leads = leadsRes?.items ?? [];

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [leadName, setLeadName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [source, setSource] = useState("Social Media");
  const [stage, setStage] = useState("NEW");
  const [budget, setBudget] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [notes, setNotes] = useState("");

  const openNew = () => {
    setEditId(null); setLeadName(""); setCompanyName(""); setPhone(""); setEmail("");
    setSource("Social Media"); setStage("NEW"); setBudget(""); setFollowUpDate(""); setNotes("");
    setOpen(true);
  };
  const openEdit = (row: ClientOwnLeadRow) => {
    setEditId(row.id); setLeadName(row.leadName); setCompanyName(row.companyName || ""); setPhone(row.phone);
    setEmail(row.email || ""); setSource(row.source || "Social Media"); setStage(row.stage);
    setBudget(row.estimatedBudget ? String(row.estimatedBudget) : "");
    setFollowUpDate(row.followUpDate ? String(row.followUpDate).slice(0, 10) : "");
    setNotes(row.notes || "");
    setOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload = {
        leadName, companyName: companyName || null, phone, email: email || null,
        source: source || null, stage, estimatedBudget: budget ? Number(budget) : null,
        followUpDate: followUpDate || null, notes: notes || null,
      };
      return editId ? apiClient.patch(`/api/client-leads/${editId}`, payload) : apiClient.post("/api/client-leads", payload);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["client-private-leads"] }); toast.success(editId ? "Private lead updated" : "Private lead saved"); setOpen(false); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/client-leads/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["client-private-leads"] }); toast.success("Lead deleted"); },
  });

  const columns = useMemo<ColumnDef<ClientOwnLeadRow>[]>(
    () => [
      { accessorKey: "leadName", header: "Customer / Lead", cell: ({ row }) => <div><p className="font-bold">{row.original.leadName}</p><p className="text-[11px] text-muted-foreground">{row.original.companyName || row.original.email || "—"}</p></div> },
      { accessorKey: "phone", header: "Phone", cell: ({ row }) => <span className="font-mono font-semibold">{row.original.phone}</span> },
      { accessorKey: "source", header: "Source", cell: ({ row }) => <Badge tone="blue">{row.original.source || "Direct"}</Badge> },
      { accessorKey: "stage", header: "Stage", cell: ({ row }) => <StatusBadge status={row.original.stage} /> },
      { accessorKey: "estimatedBudget", header: "Budget", cell: ({ row }) => row.original.estimatedBudget ? <span className="font-mono font-bold">₹{Number(row.original.estimatedBudget).toLocaleString("en-IN")}</span> : "—" },
      { accessorKey: "followUpDate", header: "Follow-Up", cell: ({ row }) => <span className="font-mono">{row.original.followUpDate ? String(row.original.followUpDate).slice(0, 10) : "—"}</span> },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <RowActions
            onEdit={() => openEdit(row.original)}
            onDelete={async () => {
              const ok = await confirm({ title: `Delete '${row.original.leadName}'?`, message: "This permanently removes your private lead.", confirmLabel: "Delete" });
              if (ok) deleteMut.mutate(row.original.id);
            }}
          />
        ),
      },
    ],
    [confirm, deleteMut]
  );

  if (access && !access.isClientPortal) {
    return (
      <div className="card-3d max-w-lg mx-auto my-12 p-6 text-center space-y-3">
        <Lock size={34} className="text-purple-600 mx-auto" />
        <h1 className="text-base font-extrabold">Client-Exclusive Private Leads Vault</h1>
        <p className="text-xs text-muted-foreground">This module is strictly private to Client Portal accounts. Company staff and admins cannot view or access client-owned leads.</p>
      </div>
    );
  }

  if (access && !access.eligible) {
    return (
      <div className="card-3d max-w-lg mx-auto my-12 p-6 text-center space-y-3">
        <Lock size={34} className="text-amber-600 mx-auto" />
        <h1 className="text-base font-extrabold">Private Leads CRM Locked</h1>
        <p className="text-xs text-muted-foreground">
          Unlock your private Leads CRM by subscribing to a Digital Marketing package of at least <strong>{access.minDmMonths} months</strong> (current term: {access.maxDmMonthsPurchased} mo) or contacting your account manager.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Target size={18} className="text-purple-600" /> My Private Leads CRM</h1>
          <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5"><ShieldCheck size={13} className="text-emerald-600" /> 100% private to your account — agency staff and admins cannot inspect or access your customer leads.</p>
        </div>
        <Button size="sm" onClick={openNew}><Plus size={14} /> Add Private Lead</Button>
      </div>

      <DataTable columns={columns} data={leads} isLoading={isLoading} serverPagination={tbl.bindServerPagination(leadsRes?.meta, isFetching)} exportFilename="my-private-leads.csv" quickFilters={[{ id: "stage", label: "Stages", options: STAGES.map((s) => ({ value: s, label: s })) }]} searchPlaceholder="Search lead name, phone, company..." />

      <AppPopup visible={open} onClose={() => setOpen(false)} title={editId ? "Edit Private Lead" : "Add Private Lead"} size="md" footer={<><Button size="sm" onClick={() => saveMut.mutate()} isLoading={saveMut.isPending} disabled={!leadName || phone.length < 6}>Save Lead</Button><Button size="sm" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label required>Lead Name</Label><Input value={leadName} onChange={(e) => setLeadName(e.target.value)} /></div>
          <div><Label>Company</Label><Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} /></div>
          <div><Label required>Phone</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <div><Label>Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div><Label>Source</Label><select value={source} onChange={(e) => setSource(e.target.value)} className="inputField">{["Social Media", "Meta Ads", "Google Ads", "Website", "WhatsApp", "Referral", "Walk-in"].map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
          <div><Label>Stage</Label><select value={stage} onChange={(e) => setStage(e.target.value)} className="inputField">{STAGES.map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
          <div><Label>Estimated Budget (₹)</Label><Input type="number" min={0} value={budget} onChange={(e) => setBudget(e.target.value)} /></div>
          <div><Label>Follow-Up Date</Label><Input type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} /></div>
          <div className="sm:col-span-2"><Label>Notes</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
      </AppPopup>
    </div>
  );
}
