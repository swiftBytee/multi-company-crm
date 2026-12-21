"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Filter, Kanban, List, Lock, Plus, RefreshCw, Search, X } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { Button } from "@/common/components/ui/button";
import { Badge } from "@/common/components/ui/badge";
import { Input } from "@/common/components/ui/input";
import { useConfirm } from "@/common/hooks/useConfirm";
import type { OperationMode } from "@/common/constants/types";
import { useModulePermission, useTenantStore } from "@/store/useTenantStore";
import { LEAD_SOURCE_OPTIONS, LEAD_STAGE_OPTIONS } from "./constants/leadFormDefaults";
import { useDeleteLead, useLeads } from "./hooks/useLeads";
import type { LeadRecord } from "./schemas/lead.schema";
import { LeadTable } from "./components/LeadTable";
import { LeadKanbanBoard } from "./components/LeadKanbanBoard";
import { LeadForm } from "./components/LeadForm";
import { LeadStageModal } from "./components/LeadStageModal";

export function LeadsIndex() {
  const qc = useQueryClient();
  const perm = useModulePermission("LEADS");
  const confirm = useConfirm();
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const activeFinancialYear = useTenantStore((s) => s.activeFinancialYear);

  const [viewMode, setViewMode] = React.useState<"list" | "kanban">("kanban");
  const [lockFilter, setLockFilter] = React.useState("");
  const [memberFilter, setMemberFilter] = React.useState("");
  const [stageFilter, setStageFilter] = React.useState("");
  const [sourceFilter, setSourceFilter] = React.useState("");
  const [reminderFilter, setReminderFilter] = React.useState("");
  const [kanbanSearch, setKanbanSearch] = React.useState("");

  const { data = [], isLoading } = useLeads({
    branchId: activeBranchId,
    financialYear: activeFinancialYear,
  });
  const { data: users = [] } = useQuery({
    queryKey: ["rbac-users"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string }>>("/api/rbac/users")).data,
  });
  const deleteMut = useDeleteLead();

  const [formState, setFormState] = React.useState<{ visible: boolean; mode: OperationMode; record: LeadRecord | null }>({
    visible: false,
    mode: "Add",
    record: null,
  });
  const [stageLeadId, setStageLeadId] = React.useState<string | null>(null);

  const filteredLeads = React.useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const q = kanbanSearch.trim().toLowerCase();
    return data.filter((l) => {
      if (lockFilter === "LOCKED" && !l.isLocked) return false;
      if (lockFilter === "OPEN" && l.isLocked) return false;
      if (memberFilter && l.ownerId !== memberFilter && l.assignedToId !== memberFilter && l.telecallerId !== memberFilter) return false;
      if (stageFilter && l.status !== stageFilter) return false;
      if (sourceFilter && l.source !== sourceFilter) return false;
      if (reminderFilter === "OVERDUE" && (!l.reminderDate || String(l.reminderDate).slice(0, 10) >= todayStr)) return false;
      if (reminderFilter === "TODAY" && String(l.reminderDate || "").slice(0, 10) !== todayStr) return false;
      if (reminderFilter === "UPCOMING" && (!l.reminderDate || String(l.reminderDate).slice(0, 10) <= todayStr)) return false;
      if (q) {
        const hay = `${l.leadCode} ${l.businessName} ${l.primaryContact} ${l.phone} ${l.secondaryPhone || ""} ${l.whatsappPhone || ""} ${l.email || ""} ${l.gstin || ""} ${l.source || ""} ${l.city || ""} ${l.district || ""} ${l.interestedCat?.name || ""} ${l.assignedTo?.fullName || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, lockFilter, memberFilter, stageFilter, sourceFilter, reminderFilter, kanbanSearch]);

  const lockedCount = data.filter((l) => l.isLocked).length;
  const activeFilters = [lockFilter, memberFilter, stageFilter, sourceFilter, reminderFilter].filter(Boolean).length;

  const handleDelete = async (lead: LeadRecord) => {
    const ok = await confirm({
      title: `Move '${lead.businessName}' to Recycle Bin?`,
      message: "You can restore this lead later from Collaboration & Recycle Bin.",
      confirmLabel: "Move to Bin",
    });
    if (!ok) return;
    try {
      await deleteMut.mutateAsync(lead.id);
      toast.success("Lead moved to Recycle Bin");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight">Leads Pipeline &amp; Kanban</h1>
          <p className="text-xs text-muted-foreground">
            CRM2 full-stage Kanban &amp; List, overdue auto-lock with Admin unlock approval, icon stage-flow history &amp; Client Email OTP for WON.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lockedCount > 0 && <Badge tone="rose"><Lock size={11} /> {lockedCount} Locked Overdue</Badge>}
          <div className="inline-flex rounded-sm border border-border bg-surface p-0.5">
            <button type="button" onClick={() => setViewMode("list")} className={`px-3 py-1 rounded-sm text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${viewMode === "list" ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground"}`}>
              <List size={13} /> List
            </button>
            <button type="button" onClick={() => setViewMode("kanban")} className={`px-3 py-1 rounded-sm text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${viewMode === "kanban" ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground"}`}>
              <Kanban size={13} /> Kanban
            </button>
          </div>
          {perm.canCreate && (
            <Button size="sm" onClick={() => setFormState({ visible: true, mode: "Add", record: null })}>
              <Plus size={14} /> Add Lead
            </Button>
          )}
        </div>
      </div>

      {/* Single-Row Compact Filter Bar */}
      <div className="surface-card p-2.5 flex flex-wrap items-center gap-2 text-xs">
        <Button variant="secondary" size="icon" className="h-8 w-8 shrink-0" title="Refresh leads" onClick={() => qc.invalidateQueries({ queryKey: ["erp-leads"] })}>
          <RefreshCw size={13} />
        </Button>

        <div className="relative inline-flex items-center shrink-0">
          <Filter size={11} className="absolute left-2.5 text-muted-foreground pointer-events-none" />
          <select value={lockFilter} onChange={(e) => setLockFilter(e.target.value)} className="inputField w-auto h-8 pl-7 pr-6 text-xs font-semibold">
            <option value="">All Leads ({data.length})</option>
            <option value="OPEN">Unlocked</option>
            <option value="LOCKED">Locked (Overdue)</option>
          </select>
        </div>

        <select value={memberFilter} onChange={(e) => setMemberFilter(e.target.value)} className="inputField w-auto h-8 px-2.5 text-xs font-semibold shrink-0">
          <option value="">All Team Members</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
        </select>

        <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className="inputField w-auto h-8 px-2.5 text-xs font-semibold shrink-0">
          <option value="">All Stages</option>
          {LEAD_STAGE_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>

        <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="inputField w-auto h-8 px-2.5 text-xs font-semibold shrink-0">
          <option value="">All Sources</option>
          {LEAD_SOURCE_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>

        <select value={reminderFilter} onChange={(e) => setReminderFilter(e.target.value)} className="inputField w-auto h-8 px-2.5 text-xs font-semibold shrink-0">
          <option value="">All Reminders</option>
          <option value="OVERDUE">Overdue</option>
          <option value="TODAY">Due Today</option>
          <option value="UPCOMING">Upcoming</option>
        </select>

        {viewMode === "kanban" && (
          <Input
            value={kanbanSearch}
            onChange={(e) => setKanbanSearch(e.target.value)}
            placeholder="Search lead no, phone, name, GSTIN..."
            leftIcon={<Search size={13} />}
            className="h-8 w-52 ml-auto"
          />
        )}

        {activeFilters > 0 && (
          <Button variant="ghost" size="sm" className="h-8 text-rose-600 shrink-0" onClick={() => { setLockFilter(""); setMemberFilter(""); setStageFilter(""); setSourceFilter(""); setReminderFilter(""); setKanbanSearch(""); }}>
            <X size={12} /> Clear ({activeFilters})
          </Button>
        )}
      </div>

      {viewMode === "list" ? (
        <LeadTable data={filteredLeads} isLoading={isLoading} onStage={(l) => setStageLeadId(l.id)} onEdit={(record) => setFormState({ visible: true, mode: "Edit", record })} onDelete={handleDelete} />
      ) : (
        <LeadKanbanBoard leads={filteredLeads} onOpenStage={(l) => setStageLeadId(l.id)} onEdit={(record) => setFormState({ visible: true, mode: "Edit", record })} onDelete={handleDelete} />
      )}

      <LeadForm visible={formState.visible} mode={formState.mode} record={formState.record} onClose={() => setFormState({ visible: false, mode: "Add", record: null })} />
      <LeadStageModal leadId={stageLeadId} onClose={() => setStageLeadId(null)} />
    </div>
  );
}
