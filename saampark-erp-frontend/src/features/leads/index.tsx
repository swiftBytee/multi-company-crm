"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Filter, Kanban, List, Lock, Plus, RefreshCw, Search, X } from "lucide-react";
import { Tabs } from "@/common/components/Tabs";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { Button } from "@/common/components/ui/button";
import { Badge } from "@/common/components/ui/badge";
import { Input } from "@/common/components/ui/input";
import { PaginationBar } from "@/common/components/PaginationBar";
import { useConfirm } from "@/common/hooks/useConfirm";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import type { OperationMode } from "@/common/constants/types";
import { useModulePermission, useTenantStore } from "@/store/useTenantStore";
import { LEAD_SOURCE_OPTIONS, LEAD_STAGE_OPTIONS } from "./constants/leadFormDefaults";
import { useDeleteLead, usePaginatedLeads } from "./hooks/useLeads";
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

  const [viewMode, setViewMode] = useState<"list" | "kanban">("kanban");
  const [customerTab, setCustomerTab] = useState<"ALL" | "NEW" | "EXISTING">("ALL");
  const [lockFilter, setLockFilter] = useState("");
  const [memberFilter, setMemberFilter] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [reminderFilter, setReminderFilter] = useState("");
  const tbl = useServerTableState({ defaultLimit: 25, defaultSortBy: "createdAt" });

  const { data: res, isLoading, isFetching } = usePaginatedLeads({
    ...tbl.queryParams,
    customerType: customerTab !== "ALL" ? customerTab : undefined,
    branchId: activeBranchId || undefined,
    financialYear: activeFinancialYear && activeFinancialYear !== "ALL" ? activeFinancialYear : undefined,
    lockFilter: lockFilter || undefined,
    memberId: memberFilter || undefined,
    status: stageFilter || undefined,
    source: sourceFilter || undefined,
    reminderFilter: reminderFilter || undefined,
  });
  const leads = res?.items ?? [];
  const summary = res?.meta.summary;
  const totalAll = summary?.totalAll ?? res?.meta.total ?? leads.length;
  const statusTotal = summary?.statusTotal ?? totalAll;
  const openCount = summary?.openCount ?? Math.max(0, statusTotal - (summary?.lockedCount ?? 0));
  const lockedCount = summary?.lockedCount ?? 0;
  const memberTotal = summary?.memberTotal ?? totalAll;
  const stageTotal = summary?.stageTotal ?? totalAll;
  const sourceTotal = summary?.sourceTotal ?? totalAll;
  const reminderTotal = summary?.reminderTotal ?? ((summary?.byReminder?.OVERDUE ?? 0) + (summary?.byReminder?.TODAY ?? 0) + (summary?.byReminder?.UPCOMING ?? 0));
  const newCustomerCount = summary?.newCustomerCount ?? 0;
  const existingCustomerCount = summary?.existingCustomerCount ?? 0;
  const byStage = summary?.byStage ?? {};
  const byKanbanStage = summary?.byKanbanStage ?? byStage;
  const bySource = summary?.bySource ?? {};
  const byMember = summary?.byMember ?? {};
  const byReminder = summary?.byReminder ?? { OVERDUE: 0, TODAY: 0, UPCOMING: 0 };

  const { data: users = [] } = useQuery({
    queryKey: ["rbac-users", "all"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string }>>("/api/rbac/users", { all: "true" })).data,
  });
  const deleteMut = useDeleteLead();

  const [formState, setFormState] = useState<{ visible: boolean; mode: OperationMode; record: LeadRecord | null }>({
    visible: false,
    mode: "Add",
    record: null,
  });
  const [stageLeadId, setStageLeadId] = useState<string | null>(null);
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
          {perm.canCreate && <Button size="sm" onClick={() => setFormState({ visible: true, mode: "Add", record: null })}><Plus size={14} /> Add Lead</Button>}
        </div>
      </div>

      <Tabs activeTab={customerTab} onChange={(v) => { setCustomerTab(v as "ALL" | "NEW" | "EXISTING"); tbl.setPage(1); }} tabs={[
        { id: "ALL", label: `All Leads (${newCustomerCount + existingCustomerCount || totalAll})` },
        { id: "NEW", label: `New Prospects (${newCustomerCount})` },
        { id: "EXISTING", label: `Existing Customer Leads (${existingCustomerCount})` },
      ]} />

      <div className="surface-card p-2.5 flex flex-wrap items-center gap-2 text-xs">
        <Button variant="secondary" size="icon" className="h-8 w-8 shrink-0" title="Refresh leads" onClick={() => qc.invalidateQueries({ queryKey: ["erp-leads"] })}><RefreshCw size={13} /></Button>
        <div className="relative inline-flex items-center shrink-0">
          <Filter size={11} className="absolute left-2.5 text-muted-foreground pointer-events-none" />
          <select value={lockFilter} onChange={(e) => { setLockFilter(e.target.value); tbl.setPage(1); }} className="inputField w-auto h-8 pl-7 pr-6 text-xs font-semibold">
            <option value="">All Status ({statusTotal})</option>
            <option value="OPEN">Unlocked ({openCount})</option>
            <option value="LOCKED">Locked Overdue ({lockedCount})</option>
          </select>
        </div>
        <select value={memberFilter} onChange={(e) => { setMemberFilter(e.target.value); tbl.setPage(1); }} className="inputField w-auto h-8 px-2.5 text-xs font-semibold shrink-0">
          <option value="">All Team ({memberTotal})</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.fullName} ({byMember[u.id] ?? 0})</option>)}
        </select>
        <select value={stageFilter} onChange={(e) => { setStageFilter(e.target.value); tbl.setPage(1); }} className="inputField w-auto h-8 px-2.5 text-xs font-semibold shrink-0">
          <option value="">All Stages ({stageTotal})</option>
          {LEAD_STAGE_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label} ({byStage[s.value] ?? 0})</option>)}
        </select>
        <select value={sourceFilter} onChange={(e) => { setSourceFilter(e.target.value); tbl.setPage(1); }} className="inputField w-auto h-8 px-2.5 text-xs font-semibold shrink-0">
          <option value="">All Sources ({sourceTotal})</option>
          {LEAD_SOURCE_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label} ({bySource[s.value] ?? 0})</option>)}
        </select>
        <select value={reminderFilter} onChange={(e) => { setReminderFilter(e.target.value); tbl.setPage(1); }} className="inputField w-auto h-8 px-2.5 text-xs font-semibold shrink-0">
          <option value="">All Reminders ({reminderTotal})</option>
          <option value="OVERDUE">Overdue ({byReminder.OVERDUE})</option>
          <option value="TODAY">Due Today ({byReminder.TODAY})</option>
          <option value="UPCOMING">Upcoming ({byReminder.UPCOMING})</option>
        </select>

        {viewMode === "kanban" && (
          <Input
            value={tbl.search}
            onChange={(e) => tbl.setSearch(e.target.value)}
            placeholder="Search lead no, phone, name, GSTIN..."
            leftIcon={<Search size={13} />}
            className="h-8 w-52 ml-auto"
          />
        )}

        {activeFilters > 0 && (
          <Button variant="ghost" size="sm" className="h-8 text-rose-600 shrink-0" onClick={() => { setLockFilter(""); setMemberFilter(""); setStageFilter(""); setSourceFilter(""); setReminderFilter(""); tbl.setSearch(""); tbl.setPage(1); }}>
            <X size={12} /> Clear ({activeFilters})
          </Button>
        )}
      </div>

      {viewMode === "list" ? (
        <LeadTable data={leads} isLoading={isLoading} serverPagination={tbl.bindServerPagination(res?.meta, isFetching)} onStage={(l) => setStageLeadId(l.id)} onEdit={(record) => setFormState({ visible: true, mode: "Edit", record })} onDelete={handleDelete} />
      ) : (
        <div className="space-y-3">
          <LeadKanbanBoard leads={leads} stageCounts={byKanbanStage} onOpenStage={(l) => setStageLeadId(l.id)} onEdit={(record) => setFormState({ visible: true, mode: "Edit", record })} onDelete={handleDelete} />
          <PaginationBar page={tbl.page} limit={tbl.limit} total={res?.meta.total ?? leads.length} totalPages={res?.meta.totalPages} isFetching={isFetching} onPageChange={tbl.setPage} onLimitChange={tbl.setLimit} pageSizeOptions={[15, 25, 50, 100]} />
        </div>
      )}

      <LeadForm visible={formState.visible} mode={formState.mode} record={formState.record} onClose={() => setFormState({ visible: false, mode: "Add", record: null })} />
      <LeadStageModal leadId={stageLeadId} onClose={() => setStageLeadId(null)} />
    </div>
  );
}
