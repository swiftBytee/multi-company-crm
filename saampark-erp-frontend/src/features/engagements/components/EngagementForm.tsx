"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { SectionHeading } from "@/common/components/SectionHeading";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";
import { useDeliverableTasks, useServicesList } from "@/features/services/hooks/useServices";
import { useCreateEngagement } from "../hooks/useEngagements";

interface CommitmentDraft {
  key: string;
  taskMasterId: string;
  title: string;
  targetCount: number;
  unitLabel: string;
  assignedToUserId: string;
  instructions: string;
}

export function EngagementForm({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const createMut = useCreateEngagement();
  const { data: services = [] } = useServicesList();
  const { data: taskMasters = [] } = useDeliverableTasks();

  const { data: branches = [] } = useQuery({
    queryKey: ["topbar-branches"], enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string }>>("/api/org/branches")).data,
  });
  const { data: clients = [] } = useQuery({
    queryKey: ["erp-clients", null], enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; companyName: string; clientCode: string }>>("/api/crm/clients")).data,
  });
  const { data: users = [] } = useQuery({
    queryKey: ["rbac-users"], enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users")).data,
  });
  const { data: teams = [] } = useQuery({
    queryKey: ["rbac-teams"], enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>("/api/rbac/teams")).data,
  });

  const [branchId, setBranchId] = React.useState("");
  const [clientId, setClientId] = React.useState("");
  const [serviceId, setServiceId] = React.useState("");
  const [planId, setPlanId] = React.useState("");
  const [billingType, setBillingType] = React.useState("GST");
  const [scheduleMode, setScheduleMode] = React.useState("SUBSCRIPTION_ADVANCE");
  const [totalCycles, setTotalCycles] = React.useState(12);
  const [advanceCycles, setAdvanceCycles] = React.useState(2);
  const [unitPrice, setUnitPrice] = React.useState(2999);
  const [downPaymentNow, setDownPaymentNow] = React.useState(0);
  const [emiCount, setEmiCount] = React.useState(4);
  const [startDate, setStartDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [assignedUserId, setAssignedUserId] = React.useState("");
  const [assignedTeamId, setAssignedTeamId] = React.useState("");
  const [commUserId, setCommUserId] = React.useState("");
  const [commRate, setCommRate] = React.useState(5);
  const [commitments, setCommitments] = React.useState<CommitmentDraft[]>([]);

  React.useEffect(() => {
    if (visible && !branchId) setBranchId(activeBranchId || branches[0]?.id || "");
  }, [visible, activeBranchId, branches, branchId]);

  const selectedService = services.find((s) => s.id === serviceId);
  const planOptions = (selectedService?.plans ?? []).map((p) => ({
    value: p.id,
    label: p.name,
    badge: `₹${Number(p.basePrice).toLocaleString("en-IN")}`,
    subtitle: `${p.billingCycle} × ${p.defaultDurationCount} • ${p.deliverableTemplates?.length ?? 0} deliverables`,
  }));

  const taskOptions = taskMasters.map((t) => ({
    value: t.id,
    label: t.name,
    badge: t.code,
    subtitle: `Unit: ${t.defaultUnitLabel}`,
  }));

  const userOptions = users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }));

  const handlePlanChange = (val: string) => {
    setPlanId(val);
    const pl = selectedService?.plans.find((p) => p.id === val);
    if (!pl) return;
    setUnitPrice(Number(pl.basePrice));
    setTotalCycles(pl.defaultDurationCount || 12);
    // Immediately populate the plan's deliverable commitments so admin can review, customize counts & assign!
    if (pl.deliverableTemplates && pl.deliverableTemplates.length > 0) {
      setCommitments(
        pl.deliverableTemplates.map((d, idx) => ({
          key: `tpl-${d.id}-${idx}`,
          taskMasterId: "",
          title: d.customTitle || d.taskMaster.name,
          targetCount: d.targetCount,
          unitLabel: d.unitLabel || "Nos",
          assignedToUserId: "",
          instructions: "",
        }))
      );
    }
  };

  const addCommitmentRow = () => {
    setCommitments((prev) => [
      ...prev,
      {
        key: `c-${Date.now()}-${Math.random()}`,
        taskMasterId: "",
        title: "",
        targetCount: 3,
        unitLabel: "Nos",
        assignedToUserId: "",
        instructions: "",
      },
    ]);
  };

  const handleSave = async () => {
    if (!branchId || !clientId || !serviceId) return toast.error("Select branch, client, and service");
    const validCommitments = commitments
      .filter((c) => c.title.trim().length >= 2 && c.targetCount > 0)
      .map((c) => ({
        taskMasterId: c.taskMasterId || null,
        title: c.title.trim(),
        targetCount: c.targetCount,
        unitLabel: c.unitLabel.trim() || "Nos",
        frequency: "PER_CYCLE",
        instructions: c.instructions.trim() || null,
        assignedToUserId: c.assignedToUserId || null,
      }));

    try {
      await createMut.mutateAsync({
        branchId,
        clientId,
        serviceId,
        planId: planId || null,
        billingType,
        billingCycle: scheduleMode === "SUBSCRIPTION_ADVANCE" ? "MONTHLY" : "ONE_TIME",
        scheduleMode,
        totalServiceCycles: scheduleMode === "SUBSCRIPTION_ADVANCE" ? totalCycles : 1,
        advanceCyclesPaid: scheduleMode === "SUBSCRIPTION_ADVANCE" ? advanceCycles : 0,
        unitCyclePrice: unitPrice,
        gstRate: billingType === "GST" ? 18 : 0,
        serviceStartDate: startDate,
        downPaymentNow: scheduleMode === "EQUAL_EMI" ? downPaymentNow : 0,
        emiCount: scheduleMode === "EQUAL_EMI" ? emiCount : undefined,
        defaultAssignedUserId: assignedUserId || null,
        defaultAssignedTeamId: assignedTeamId || null,
        ...(validCommitments.length > 0 ? { deliverablesOverride: validCommitments } : {}),
        commissions: commUserId
          ? [{ userId: commUserId, roleLabel: "Marketing Monitor", payoutType: "PERCENTAGE", rateValue: commRate }]
          : undefined,
      });
      toast.success("Subscription & monthly deliverable commitments created!");
      setCommitments([]);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create subscription");
    }
  };

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title="New Subscription / Digital Marketing Package"
      subtitle="Select a Plan to auto-load deliverable commitments (e.g., 3 Reels, 2 YouTube Shorts), customize targets & assign team members."
      size="xl"
      footer={
        <>
          <Button onClick={handleSave} isLoading={createMut.isPending}>Create Subscription</Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <SectionHeading title="1. Client, Service & Plan" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div><Label required>Branch</Label><SearchableSelect options={branches.map((b) => ({ value: b.id, label: b.name, badge: b.branchCode }))} value={branchId} onChange={setBranchId} /></div>
          <div><Label required>Client</Label><SearchableSelect options={clients.map((c) => ({ value: c.id, label: c.companyName, badge: c.clientCode }))} value={clientId} onChange={setClientId} placeholder="Search client..." /></div>
          <div>
            <Label required>Service</Label>
            <SearchableSelect
              options={services.map((s) => ({ value: s.id, label: s.name, badge: s.code }))}
              value={serviceId}
              onChange={(val) => { setServiceId(val); setPlanId(""); setCommitments([]); }}
              placeholder="Search service..."
            />
          </div>
          <div>
            <Label>Plan (Auto-loads Deliverables)</Label>
            <SearchableSelect
              options={planOptions}
              value={planId}
              onChange={handlePlanChange}
              placeholder="Select plan..."
            />
          </div>
        </div>

        {/* Step 2: Plan Deliverable Commitments Blueprint */}
        <SectionHeading
          title={`2. Monthly Deliverable Commitments Per Cycle (${commitments.length})`}
          right={
            <Button size="sm" variant="secondary" onClick={addCommitmentRow}>
              <Plus size={12} /> Add Deliverable Commitment
            </Button>
          }
        />
        <div className="p-3 rounded-sm border border-border bg-muted/25 space-y-2.5">
          {commitments.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-2">
              Pick a Plan above to load its default commitments, or click <strong>+ Add Deliverable Commitment</strong> (e.g. 3 Instagram Reels, 2 YouTube Shorts, 8 Static Posts).
            </p>
          ) : (
            <div className="space-y-2">
              {commitments.map((c, idx) => (
                <div key={c.key} className="grid grid-cols-1 lg:grid-cols-[190px_1fr_80px_85px_185px_34px] gap-2 items-center bg-surface p-2 rounded-sm border border-border">
                  <SearchableSelect
                    options={taskOptions}
                    value={c.taskMasterId}
                    placeholder="Pick task catalog..."
                    onChange={(val) => {
                      const t = taskMasters.find((x) => x.id === val);
                      setCommitments((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? { ...row, taskMasterId: val, title: t ? t.name : row.title, unitLabel: t ? t.defaultUnitLabel : row.unitLabel }
                            : row
                        )
                      );
                    }}
                  />
                  <Input
                    value={c.title}
                    onChange={(e) => setCommitments((p) => p.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r)))}
                    placeholder="Deliverable title (e.g. Instagram Reels)"
                  />
                  <Input
                    type="number"
                    min={1}
                    value={c.targetCount}
                    onChange={(e) => setCommitments((p) => p.map((r, i) => (i === idx ? { ...r, targetCount: Math.max(1, Number(e.target.value) || 1) } : r)))}
                    title="Target count per cycle"
                  />
                  <Input
                    value={c.unitLabel}
                    onChange={(e) => setCommitments((p) => p.map((r, i) => (i === idx ? { ...r, unitLabel: e.target.value } : r)))}
                    placeholder="Reels / Nos"
                  />
                  <SearchableSelect
                    options={userOptions}
                    value={c.assignedToUserId}
                    onChange={(val) => setCommitments((p) => p.map((r, i) => (i === idx ? { ...r, assignedToUserId: val } : r)))}
                    placeholder="Default assignee..."
                  />
                  <Button variant="ghost" size="icon" className="text-danger h-8 w-8" onClick={() => setCommitments((p) => p.filter((_, i) => i !== idx))}>
                    <Trash2 size={13} />
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/70">
            <div>
              <Label>Default Assigned Staff (Applied to Unassigned Deliverables Above)</Label>
              <SearchableSelect options={userOptions} value={assignedUserId} onChange={setAssignedUserId} placeholder="Select default assignee..." />
            </div>
            <div>
              <Label>Or Default Team Pod</Label>
              <SearchableSelect options={teams.map((t) => ({ value: t.id, label: t.name }))} value={assignedTeamId} onChange={setAssignedTeamId} placeholder="Optional team pod..." />
            </div>
          </div>
        </div>

        <SectionHeading title="3. Decoupled Billing & Delivery Schedule" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Label>Schedule Mode</Label>
            <SearchableSelect
              isClearable={false}
              value={scheduleMode}
              onChange={setScheduleMode}
              options={[
                { value: "SUBSCRIPTION_ADVANCE", label: "Subscription + Advance" },
                { value: "EQUAL_EMI", label: "Equal Monthly EMIs" },
              ]}
            />
          </div>
          <div>
            <Label>Tax Mode</Label>
            <SearchableSelect isClearable={false} value={billingType} onChange={setBillingType} options={[{ value: "GST", label: "GST (18%)" }, { value: "NON_GST", label: "Non-GST (0%)" }]} />
          </div>
          <div><Label required>Service Start Date</Label><Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
          <div><Label required>Unit / Monthly Price (₹)</Label><Input type="number" value={unitPrice} onChange={(e) => setUnitPrice(Number(e.target.value))} /></div>
          {scheduleMode === "SUBSCRIPTION_ADVANCE" ? (
            <>
              <div><Label>Total Service Months</Label><Input type="number" value={totalCycles} onChange={(e) => setTotalCycles(Number(e.target.value))} /></div>
              <div><Label>Advance Months Paid Day 1</Label><Input type="number" value={advanceCycles} onChange={(e) => setAdvanceCycles(Number(e.target.value))} /></div>
            </>
          ) : (
            <>
              <div><Label>Down Payment Paid Now (₹)</Label><Input type="number" value={downPaymentNow} onChange={(e) => setDownPaymentNow(Number(e.target.value))} /></div>
              <div><Label>Remaining EMI Count</Label><Input type="number" value={emiCount} onChange={(e) => setEmiCount(Number(e.target.value))} /></div>
            </>
          )}
        </div>

        <SectionHeading title="4. Optional Recurring Cycle Commission" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label>Digital Marketing / Account Executive</Label><SearchableSelect options={userOptions} value={commUserId} onChange={setCommUserId} placeholder="Optional earner..." /></div>
          <div><Label>Commission % (Grand Total)</Label><Input type="number" step="0.5" value={commRate} onChange={(e) => setCommRate(Number(e.target.value))} /></div>
        </div>
      </div>
    </AppPopup>
  );
}
