"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/common/components/ui/button";
import { Tabs } from "@/common/components/Tabs";
import { useConfirm } from "@/common/hooks/useConfirm";
import type { OperationMode } from "@/common/constants/types";
import { useTenantStore } from "@/store/useTenantStore";
import { useDeleteLead, useLeads } from "./hooks/useLeads";
import type { LeadRecord } from "./schemas/lead.schema";
import { LeadTable } from "./components/LeadTable";
import { LeadForm } from "./components/LeadForm";
import { LeadStageModal } from "./components/LeadStageModal";

const STAGE_TABS = [
  { id: "", label: "All" },
  { id: "NEW", label: "New" },
  { id: "CONTACTED", label: "Contacted" },
  { id: "QUALIFIED", label: "Qualified" },
  { id: "PROPOSAL_SENT", label: "Proposal Sent" },
  { id: "NEGOTIATION", label: "Negotiation" },
  { id: "WON", label: "Won" },
  { id: "LOST", label: "Lost" },
];

export function LeadsIndex() {
  const confirm = useConfirm();
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const [statusTab, setStatusTab] = React.useState("");
  const { data = [], isLoading } = useLeads({ branchId: activeBranchId, status: statusTab });
  const deleteMut = useDeleteLead();

  const [formState, setFormState] = React.useState<{
    visible: boolean;
    mode: OperationMode;
    record: LeadRecord | null;
  }>({ visible: false, mode: "Add", record: null });
  const [stageLeadId, setStageLeadId] = React.useState<string | null>(null);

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight">Leads Pipeline</h1>
          <p className="text-xs text-muted-foreground">3-tier ownership, full stage loop-back history, auto-lock &amp; Client Email OTP for WON.</p>
        </div>
        <Button size="sm" onClick={() => setFormState({ visible: true, mode: "Add", record: null })}>
          <Plus size={14} /> Add Lead
        </Button>
      </div>

      <Tabs tabs={STAGE_TABS} activeTab={statusTab} onChange={setStatusTab} />

      <LeadTable
        data={data}
        isLoading={isLoading}
        onStage={(l) => setStageLeadId(l.id)}
        onEdit={(record) => setFormState({ visible: true, mode: "Edit", record })}
        onDelete={handleDelete}
      />

      <LeadForm
        visible={formState.visible}
        mode={formState.mode}
        record={formState.record}
        onClose={() => setFormState({ visible: false, mode: "Add", record: null })}
      />

      <LeadStageModal leadId={stageLeadId} onClose={() => setStageLeadId(null)} />
    </div>
  );
}
