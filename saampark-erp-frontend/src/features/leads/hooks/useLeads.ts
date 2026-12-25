"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import { normalizePaginationMeta, type PaginatedResult } from "@/common/constants/types";
import type { LeadFormValues, LeadRecord } from "../schemas/lead.schema";

export const LEADS_KEY = ["erp-leads"] as const;

export interface LeadsSummaryMeta {
  totalAll: number;
  filteredTotal?: number;
  statusTotal?: number;
  openCount?: number;
  lockedCount: number;
  memberTotal?: number;
  stageTotal?: number;
  sourceTotal?: number;
  reminderTotal?: number;
  newCustomerCount?: number;
  existingCustomerCount?: number;
  byStage?: Record<string, number>;
  byKanbanStage?: Record<string, number>;
  bySource?: Record<string, number>;
  byMember?: Record<string, number>;
  byReminder?: { OVERDUE: number; TODAY: number; UPCOMING: number };
}

export function useLeads(filters?: { branchId?: string | null; status?: string; financialYear?: string }) {
  return useQuery({
    queryKey: [...LEADS_KEY, "all", filters],
    queryFn: async () =>
      (
        await apiClient.get<LeadRecord[]>("/api/crm/leads", {
          all: "true",
          branchId: filters?.branchId || undefined,
          status: filters?.status || undefined,
          financialYear: filters?.financialYear && filters.financialYear !== "ALL" ? filters.financialYear : undefined,
        })
      ).data,
  });
}

export function usePaginatedLeads(params: Record<string, unknown>) {
  return useQuery({
    queryKey: [...LEADS_KEY, "paginated", params],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<PaginatedResult<LeadRecord, LeadsSummaryMeta>> => {
      const res = await apiClient.get<LeadRecord[]>("/api/crm/leads", params);
      const items = res.data ?? [];
      const meta = normalizePaginationMeta(res.meta, items.length, Number(params.page || 1), Number(params.limit || 15));
      return { items, meta: meta as PaginatedResult<LeadRecord, LeadsSummaryMeta>["meta"] };
    },
  });
}

export function useLeadById(id: string | null) {
  return useQuery({
    queryKey: ["erp-lead-detail", id],
    enabled: Boolean(id),
    queryFn: async () => (await apiClient.get<LeadRecord>(`/api/crm/leads/${id}`)).data,
  });
}

function cleanLead(v: LeadFormValues) {
  return {
    ...v,
    subBranchId: v.subBranchId || null,
    email: v.email || null,
    interestedCatId: v.interestedCatId || null,
    telecallerId: v.telecallerId || null,
    ownerId: v.ownerId || null,
    assignedToId: v.assignedToId || null,
    referredByUserId: v.isReferred && v.referredByUserId ? v.referredByUserId : null,
    estimatedBudget:
      typeof v.estimatedBudget === "number" && !Number.isNaN(v.estimatedBudget)
        ? v.estimatedBudget
        : undefined,
    reminderDate: v.reminderDate || null,
    isExistingCustomer: Boolean(v.isExistingCustomer),
    existingClientId: v.isExistingCustomer && v.existingClientId ? v.existingClientId : null,
  };
}

export function useCreateLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: LeadFormValues) => (await apiClient.post<LeadRecord>("/api/crm/leads", cleanLead(v))).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: LEADS_KEY }),
  });
}

export function useUpdateLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id: string; values: LeadFormValues }) =>
      (await apiClient.patch<LeadRecord>(`/api/crm/leads/${id}`, cleanLead(values))).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: LEADS_KEY }),
  });
}

export function useDeleteLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/crm/leads/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: LEADS_KEY }),
  });
}

export function useRequestWonOtp() {
  return useMutation({
    mutationFn: async (id: string) =>
      (await apiClient.post<{ sentToEmail: string; expiresAt: string }>(`/api/crm/leads/${id}/request-won-otp`)).data,
  });
}

export function useUpdateLeadStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, toStatus, remarks, clientOtp }: { id: string; toStatus: string; remarks?: string; clientOtp?: string }) =>
      apiClient.post(`/api/crm/leads/${id}/stage`, {
        toStatus,
        remarks: remarks || undefined,
        clientOtp: clientOtp || undefined,
      }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: LEADS_KEY });
      qc.invalidateQueries({ queryKey: ["erp-lead-detail", vars.id] });
    },
  });
}

export function useRequestUnlockLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) =>
      apiClient.post(`/api/crm/leads/${id}/request-unlock`, { reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: LEADS_KEY });
      qc.invalidateQueries({ queryKey: ["erp-approval-reqs"] });
    },
  });
}

export function useLockLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason?: string }) =>
      apiClient.post(`/api/crm/leads/${id}/lock`, { reason }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: LEADS_KEY });
      qc.invalidateQueries({ queryKey: ["erp-lead-detail", vars.id] });
    },
  });
}

export function useUnlockLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason, nextReminderDate }: { id: string; reason: string; nextReminderDate?: string | null }) =>
      apiClient.post(`/api/crm/leads/${id}/unlock`, { reason, nextReminderDate: nextReminderDate || undefined }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: LEADS_KEY });
      qc.invalidateQueries({ queryKey: ["erp-lead-detail", vars.id] });
    },
  });
}

export function useConvertLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await apiClient.post<{ id: string; clientCode: string }>(`/api/crm/leads/${id}/convert`)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: LEADS_KEY });
      qc.invalidateQueries({ queryKey: ["erp-clients"] });
    },
  });
}

export function useBulkAdvanceLeadStages() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { leadIds: string[]; stages: string[]; remarks?: string; reminderDate?: string | null; reminderTime?: string | null; clientOtp?: string }) =>
      (await apiClient.post<{ count: number }>("/api/crm/leads/bulk-stage", body)).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: LEADS_KEY }); qc.invalidateQueries({ queryKey: ["erp-lead-detail"] }); },
  });
}
