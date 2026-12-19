"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { SectionHeading } from "@/common/components/SectionHeading";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";
import { useServicesList } from "@/features/services/hooks/useServices";
import { useCreateEngagement } from "../hooks/useEngagements";

export function EngagementForm({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const createMut = useCreateEngagement();
  const { data: services = [] } = useServicesList();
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

  React.useEffect(() => {
    if (visible && !branchId) setBranchId(activeBranchId || branches[0]?.id || "");
  }, [visible, activeBranchId, branches, branchId]);

  const selectedService = services.find((s) => s.id === serviceId);
  const planOptions = (selectedService?.plans ?? []).map((p) => ({ value: p.id, label: p.name, badge: `₹${Number(p.basePrice)}` }));

  const handleSave = async () => {
    if (!branchId || !clientId || !serviceId) return toast.error("Select branch, client, and service");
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
        commissions: commUserId ? [{ userId: commUserId, roleLabel: "Marketing Monitor", payoutType: "PERCENTAGE", rateValue: commRate }] : undefined,
      });
      toast.success("Service engagement & decoupled schedule created");
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create engagement");
    }
  };

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title="New Service Engagement / Subscription"
      subtitle="Decoupled payment clearing (e.g., 12-mo with 2-mo advance) + direct task assignment to your team."
      size="lg"
      footer={
        <>
          <Button onClick={handleSave} isLoading={createMut.isPending}>Create Engagement</Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <SectionHeading title="Client & Plan Selection" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label required>Branch</Label><SearchableSelect options={branches.map((b) => ({ value: b.id, label: b.name, badge: b.branchCode }))} value={branchId} onChange={setBranchId} /></div>
          <div><Label required>Client</Label><SearchableSelect options={clients.map((c) => ({ value: c.id, label: c.companyName, badge: c.clientCode }))} value={clientId} onChange={setClientId} placeholder="Search client..." /></div>
          <div>
            <Label required>Service</Label>
            <SearchableSelect
              options={services.map((s) => ({ value: s.id, label: s.name, badge: s.code }))}
              value={serviceId}
              onChange={(val) => { setServiceId(val); setPlanId(""); }}
              placeholder="Search service..."
            />
          </div>
          <div>
            <Label>Plan (Auto-loads Deliverables)</Label>
            <SearchableSelect
              options={planOptions}
              value={planId}
              onChange={(val) => {
                setPlanId(val);
                const pl = selectedService?.plans.find((p) => p.id === val);
                if (pl) {
                  setUnitPrice(Number(pl.basePrice));
                  setTotalCycles(pl.defaultDurationCount || 12);
                }
              }}
              placeholder="Select plan..."
            />
          </div>
        </div>

        <SectionHeading title="Assign Deliverables To (Appears Immediately on Their Screen)" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label>Assigned Staff Member</Label>
            <SearchableSelect
              options={users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))}
              value={assignedUserId}
              onChange={setAssignedUserId}
              placeholder="Select staff responsible for tasks..."
            />
          </div>
          <div>
            <Label>Or Assigned Team Pod</Label>
            <SearchableSelect
              options={teams.map((t) => ({ value: t.id, label: t.name }))}
              value={assignedTeamId}
              onChange={setAssignedTeamId}
              placeholder="Optional team pod..."
            />
          </div>
        </div>

        <SectionHeading title="Decoupled Billing & Delivery Schedule" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Label>Schedule Mode</Label>
            <SearchableSelect
              isClearable={false}
              value={scheduleMode}
              onChange={setScheduleMode}
              options={[
                { value: "SUBSCRIPTION_ADVANCE", label: "Subscription + Advance (12m/2m)" },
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

        <SectionHeading title="Optional Recurring Cycle Commission" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label>Digital Marketing / Account Executive</Label><SearchableSelect options={users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))} value={commUserId} onChange={setCommUserId} placeholder="Optional earner..." /></div>
          <div><Label>Commission % (Grand Total)</Label><Input type="number" step="0.5" value={commRate} onChange={(e) => setCommRate(Number(e.target.value))} /></div>
        </div>
      </div>
    </AppPopup>
  );
}
