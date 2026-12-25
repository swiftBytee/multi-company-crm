"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import { normalizePaginationMeta, type PaginatedResult } from "@/common/constants/types";
import type { DomainServerMeta } from "@/features/projects/hooks/useProjects";

export interface DeliverableProofFile {
  url: string;
  fileName: string;
  mimeType: string;
  mediaType: "image" | "audio" | "video" | "file";
  sizeBytes?: number;
}

export interface DeliverableLogItem {
  id: string;
  quantityAdded: number;
  proofUrl: string | null;
  proofAttachmentsJson?: DeliverableProofFile[] | null;
  timeSpentMinutes: number | null;
  remarks: string | null;
  loggedAt: string;
  completedByUserId?: string;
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
  taskMaster?: { id: string; code: string; name: string } | null;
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

export interface DeliverableConfigItem {
  id: string;
  taskMasterId: string | null;
  title: string;
  targetCount: number;
  unitLabel: string;
  frequency: string;
  instructions: string | null;
  taskMaster?: { id: string; code: string; name: string; defaultUnitLabel: string } | null;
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
  domainOrServerMeta?: DomainServerMeta | null;
  client: { id: string; clientCode?: string; companyName: string; primaryContact?: string; phone?: string; email?: string | null };
  branch?: { id: string; branchCode: string; name: string };
  service: { id: string; code?: string; name: string; category?: { id: string; name: string; slug: string } | null };
  plan?: {
    id: string;
    name: string;
    billingCycle?: string;
    defaultDurationCount?: number;
    basePrice?: number | string;
    deliverableTemplates?: Array<{
      id: string;
      targetCount: number;
      unitLabel: string;
      customTitle: string | null;
      taskMaster: { id: string; code: string; name: string; defaultUnitLabel: string };
    }>;
  } | null;
  deliverableConfigs?: DeliverableConfigItem[];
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
  earnings?: Array<{
    id: string;
    roleLabel: string;
    grandTotalBasisAmount: number | string;
    rateApplied: number | string;
    earnedAmount: number | string;
    status: string;
    remarks: string | null;
    createdAt: string;
    user: { id: string; fullName: string; email?: string };
  }>;
  tasks?: Array<{ id: string; title: string; description?: string | null; priority: string; status: string; dueDate: string | null; assignedTo?: { id?: string; fullName: string; avatarUrl?: string | null } | null }>;
  expenses?: Array<{ id: string; expenseCode: string; title: string; amount: number | string; expenseDate: string; paymentMode: string; approvalStatus: string; category?: { name: string } | null }>;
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

export interface EngagementsSummaryMeta {
  allCount: number;
  dmCount: number;
  retainerCount: number;
}

export function useEngagements(financialYear?: string) {
  return useQuery({
    queryKey: ["erp-engagements", "all", financialYear],
    queryFn: async () => (await apiClient.get<EngagementRecord[]>("/api/engagements", { all: "true", financialYear: financialYear && financialYear !== "ALL" ? financialYear : undefined })).data,
  });
}

export function usePaginatedEngagements(params: Record<string, unknown>) {
  return useQuery({
    queryKey: ["erp-engagements", "paginated", params],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<PaginatedResult<EngagementRecord, EngagementsSummaryMeta>> => {
      const res = await apiClient.get<EngagementRecord[]>("/api/engagements", params);
      const items = res.data ?? [];
      const meta = normalizePaginationMeta(res.meta, items.length, Number(params.page || 1), Number(params.limit || 15));
      return { items, meta: meta as PaginatedResult<EngagementRecord, EngagementsSummaryMeta>["meta"] };
    },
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
    queryKey: ["erp-my-deliverables", "all"],
    queryFn: async () => (await apiClient.get<MyDeliverableRecord[]>("/api/engagements/my-deliverables", { all: "true" })).data,
  });
}

export function usePaginatedMyDeliverables(params: Record<string, unknown>) {
  return useQuery({
    queryKey: ["erp-my-deliverables", "paginated", params],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<PaginatedResult<MyDeliverableRecord>> => {
      const res = await apiClient.get<MyDeliverableRecord[]>("/api/engagements/my-deliverables", params);
      const items = res.data ?? [];
      return { items, meta: normalizePaginationMeta(res.meta, items.length, Number(params.page || 1), Number(params.limit || 15)) };
    },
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
      proofFiles,
    }: {
      id: string;
      quantityAdded: number;
      proofUrl?: string;
      timeSpentMinutes?: number;
      remarks?: string;
      proofFiles?: File[];
    }) => {
      const fd = new FormData();
      fd.append("quantityAdded", String(quantityAdded));
      if (proofUrl) fd.append("proofUrl", proofUrl);
      if (timeSpentMinutes && timeSpentMinutes > 0) fd.append("timeSpentMinutes", String(timeSpentMinutes));
      if (remarks) fd.append("remarks", remarks);
      for (const f of proofFiles ?? []) fd.append("proofFiles", f);
      return apiClient.post(`/api/engagements/deliverables/${id}/log`, fd);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-engagement-detail"] });
      qc.invalidateQueries({ queryKey: ["erp-my-deliverables"] });
    },
  });
}

export function useDeleteDeliverableLog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (logId: string) => apiClient.delete(`/api/engagements/deliverable-logs/${logId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-engagement-detail"] });
      qc.invalidateQueries({ queryKey: ["erp-my-deliverables"] });
    },
  });
}

export function useAddDeliverable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      engagementId,
      body,
    }: {
      engagementId: string;
      body: {
        cycleId?: string | null;
        applyToScope: "SINGLE_CYCLE" | "ALL_UNVERIFIED_CYCLES";
        taskMasterId?: string | null;
        title: string;
        targetCount: number;
        unitLabel: string;
        assignedToUserId?: string | null;
        assignedTeamId?: string | null;
        dueDate?: string | null;
        instructions?: string | null;
      };
    }) => apiClient.post(`/api/engagements/${engagementId}/deliverables`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-engagement-detail"] });
      qc.invalidateQueries({ queryKey: ["erp-my-deliverables"] });
    },
  });
}

export function useUpdateDeliverable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      body,
    }: {
      id: string;
      body: {
        title?: string;
        targetCount?: number;
        unitLabel?: string;
        status?: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "SKIPPED";
        dueDate?: string | null;
        instructions?: string | null;
        assignedToUserId?: string | null;
        assignedTeamId?: string | null;
      };
    }) => apiClient.patch(`/api/engagements/deliverables/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-engagement-detail"] });
      qc.invalidateQueries({ queryKey: ["erp-my-deliverables"] });
    },
  });
}

export function useDeleteDeliverable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/engagements/deliverables/${id}`),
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

export function useRescheduleEngagementStart() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, serviceStartDate, activateNow }: { id: string; serviceStartDate: string; activateNow?: boolean }) =>
      apiClient.patch(`/api/engagements/${id}/start-date`, { serviceStartDate, activateNow }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["erp-engagements"] }); qc.invalidateQueries({ queryKey: ["erp-engagement-detail"] }); qc.invalidateQueries({ queryKey: ["erp-reminders"] }); },
  });
}

export function useUpdateEngagementStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "PENDING_START" | "ACTIVE" | "PAUSED" | "COMPLETED" | "CANCELLED" }) =>
      apiClient.patch(`/api/engagements/${id}/status`, { status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["erp-engagements"] }); qc.invalidateQueries({ queryKey: ["erp-engagement-detail"] }); },
  });
}

export function useUpdateDomainServerMeta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: Partial<DomainServerMeta> }) =>
      (await apiClient.patch<EngagementRecord>(`/api/engagements/${id}/domain-server-meta`, body)).data,
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-engagement-detail", vars.id] });
      qc.invalidateQueries({ queryKey: ["erp-reminders"] });
      qc.invalidateQueries({ queryKey: ["erp-project-detail"] });
    },
  });
}

export function useRenewEngagement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      body,
    }: {
      id: string;
      body: {
        serviceStartDate?: string;
        totalServiceCycles?: number;
        unitCyclePrice?: number;
        billingCycle?: "MONTHLY" | "QUARTERLY" | "HALF_YEARLY" | "YEARLY";
        billingType?: "GST" | "NON_GST";
      };
    }) => (await apiClient.post<EngagementRecord>(`/api/engagements/${id}/renew`, body)).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["erp-engagements"] }); qc.invalidateQueries({ queryKey: ["erp-reminders"] }); },
  });
}

export function useCarryForwardDeliverable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason?: string }) =>
      apiClient.post(`/api/engagements/deliverables/${id}/carry-forward`, { reason }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["erp-engagements"] }); qc.invalidateQueries({ queryKey: ["erp-engagement-detail"] }); qc.invalidateQueries({ queryKey: ["erp-my-deliverables"] }); },
  });
}

export function useUnverifyCycleCommission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ cycleId, reason }: { cycleId: string; reason?: string }) =>
      apiClient.post(`/api/engagements/cycles/${cycleId}/unverify-commission`, { reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-engagement-detail"] });
      qc.invalidateQueries({ queryKey: ["erp-my-earnings"] });
    },
  });
}
