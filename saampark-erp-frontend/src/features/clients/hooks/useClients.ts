"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import type { ClientFormValues, ClientRecord } from "../schemas/client.schema";

export const CLIENTS_KEY = ["erp-clients"] as const;

export function useClients(branchId?: string | null) {
  return useQuery({
    queryKey: [...CLIENTS_KEY, branchId],
    queryFn: async () =>
      (await apiClient.get<ClientRecord[]>("/api/crm/clients", { branchId: branchId ?? undefined })).data,
  });
}

function toPayload(v: ClientFormValues) {
  return {
    ...v,
    subBranchId: v.subBranchId || null,
    email: v.email || null,
    designation: v.designation || null,
    proprietorName: v.proprietorName || null,
    dateOfBirth: v.dateOfBirth || null,
    hasPrivateLeadsAccess: Boolean(v.hasPrivateLeadsAccess),
    referredByUserId: v.isReferred && v.referredByUserId ? v.referredByUserId : null,
    externalReferrerName: v.isReferred && !v.referredByUserId ? v.externalReferrerName || undefined : undefined,
    externalReferrerPhone: v.isReferred && !v.referredByUserId ? v.externalReferrerPhone || undefined : undefined,
  };
}

export function useCreateClient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: ClientFormValues) => (await apiClient.post<ClientRecord>("/api/crm/clients", toPayload(v))).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: CLIENTS_KEY }),
  });
}

export function useUpdateClient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id: string; values: ClientFormValues }) =>
      (await apiClient.patch<ClientRecord>(`/api/crm/clients/${id}`, toPayload(values))).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: CLIENTS_KEY }),
  });
}

export function useDeleteClient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/crm/clients/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: CLIENTS_KEY }),
  });
}
