"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";

export interface DeliverableLogItem {
  id: string;
  quantityAdded: number;
  proofUrl: string | null;
  timeSpentMinutes: number | null;
  remarks: string | null;
  loggedAt: string;
  completedBy?: { id: string; fullName: string; email?: string } | null;
}

export interface CycleDeliverableItem {
  id: string;
  title: string;
  targetCount: number;
  completedCount: number;
  unitLabel: string;
  status: string;
  dueDate: string | null;
  instructions: string | null;
  assignedToUserId: string | null;
  assignedTeamId: string | null;
  assignedToUser?: { id: string; fullName: string; email?: string } | null;
  assignedTeam?: { id: string; name: string } | null;
  logs?: DeliverableLogItem[];
}

export interface ServiceCycleItem {
  id: string;
  cycleNumber: number;
  cycleLabel: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  commissionVerification?: {
    isVerified: boolean;
    verifiedAt: string | null;
    remarks?: string | null;
    verifiedBy?: { id: string; fullName: string } | null;
  } | null;
  deliverables: CycleDeliverableItem[];
}

export interface EngagementRecord {
  id: string;
  engagementCode: string;
  billingType: string;
  billingCycle: string;
  scheduleMode: string;
  totalServiceCycles: number;
  advanceCyclesPaid: number;
  unitCyclePrice: number | string;
  totalContractValue: number | string;
  serviceStartDate: string;
  serviceEndDate: string;
  paymentClearTargetDate: string | null;
  status: string;
  client: { id: string; clientCode?: string; companyName: string; primaryContact?: string; phone?: string; email?: string | null };
  branch?: { id: string; branchCode: string; name: string };
  service: { id: string; code?: string; name: string };
  plan?: { id: string; name: string } | null;
  installments: Array<{
    id: string;
    installmentNo: number;
    label: string;
    dueDate: string;
    totalAmount: number | string;
    paidAmount: number | string;
    status: string;
    notes: string | null;
    invoice?: { id: string; invoiceNo: string; status: string } | null;
  }>;
  invoices?: Array<{
    id: string;
    invoiceNo: string;
    billingType: string;
    grandTotal: number | string;
    amountPaid: number | string;
    balanceDue: number | string;
    status: string;
    invoiceDate: string;
  }>;
  commissionAllocations?: Array<{
    id: string;
    roleLabel: string;
    payoutType: string;
    rateValue: number | string;
    user: { id: string; fullName: string; email?: string };
  }>;
  serviceCycles: ServiceCycleItem[];
}

export interface MyDeliverableRecord extends CycleDeliverableItem {
  cycle: {
    id: string;
    cycleNumber: number;
    cycleLabel: string;
    commissionVerification?: { isVerified: boolean } | null;
    engagement: {
      id: string;
      engagementCode: string;
      client: { id: string; clientCode: string; companyName: string };
      service: { id: string; name: string };
      plan?: { id: string; name: string } | null;
    };
  };
}

export function useEngagements() {
  return useQuery({
    queryKey: ["erp-engagements"],
    queryFn: async () => (await apiClient.get<EngagementRecord[]>("/api/engagements")).data,
  });
}

export function useEngagementById(id: string | null) {
  return useQuery({
    queryKey: ["erp-engagement-detail", id],
    enabled: Boolean(id),
    queryFn: async () => (await apiClient.get<EngagementRecord>(`/api/engagements/${id}`)).data,
  });
}

export function useMyDeliverables() {
  return useQuery({
    queryKey: ["erp-my-deliverables"],
    queryFn: async () => (await apiClient.get<MyDeliverableRecord[]>("/api/engagements/my-deliverables")).data,
  });
}

export function useCreateEngagement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiClient.post("/api/engagements", body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-my-deliverables"] });
    },
  });
}

export function useRecordInstallmentPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, amountPaid, rollShortfallToNext }: { id: string; amountPaid: number; rollShortfallToNext: boolean }) =>
      apiClient.post(`/api/engagements/installments/${id}/record-payment`, { amountPaid, rollShortfallToNext }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-engagement-detail"] });
    },
  });
}

export function useLogDeliverableProgress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      quantityAdded,
      proofUrl,
      timeSpentMinutes,
      remarks,
    }: {
      id: string;
      quantityAdded: number;
      proofUrl?: string;
      timeSpentMinutes?: number;
      remarks?: string;
    }) =>
      apiClient.post(`/api/engagements/deliverables/${id}/log`, {
        quantityAdded,
        proofUrl: proofUrl || undefined,
        timeSpentMinutes: timeSpentMinutes && timeSpentMinutes > 0 ? timeSpentMinutes : undefined,
        remarks: remarks || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-engagement-detail"] });
      qc.invalidateQueries({ queryKey: ["erp-my-deliverables"] });
    },
  });
}

export function useAssignDeliverable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      assignedToUserId,
      assignedTeamId,
    }: {
      id: string;
      assignedToUserId?: string | null;
      assignedTeamId?: string | null;
    }) =>
      apiClient.patch(`/api/engagements/deliverables/${id}/assign`, {
        assignedToUserId: assignedToUserId || null,
        assignedTeamId: assignedTeamId || null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-engagement-detail"] });
      qc.invalidateQueries({ queryKey: ["erp-my-deliverables"] });
    },
  });
}

export function useBulkAssignEngagement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      engagementId,
      cycleId,
      assignedToUserId,
      assignedTeamId,
    }: {
      engagementId: string;
      cycleId?: string | null;
      assignedToUserId?: string | null;
      assignedTeamId?: string | null;
    }) =>
      apiClient.patch(`/api/engagements/${engagementId}/assign`, {
        cycleId: cycleId || null,
        assignedToUserId: assignedToUserId || null,
        assignedTeamId: assignedTeamId || null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-engagement-detail"] });
      qc.invalidateQueries({ queryKey: ["erp-my-deliverables"] });
    },
  });
}

export function useVerifyCycleCommission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ cycleId, remarks }: { cycleId: string; remarks?: string }) =>
      apiClient.post(`/api/engagements/cycles/${cycleId}/verify-commission`, { remarks }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-engagement-detail"] });
      qc.invalidateQueries({ queryKey: ["erp-my-earnings"] });
    },
  });
}
