"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import type { QuotationFormValues, QuotationRecord } from "../schemas/quotation.schema";

export const QUOTATIONS_KEY = ["erp-quotations"] as const;

export function useQuotations(docType?: string) {
  return useQuery({
    queryKey: [...QUOTATIONS_KEY, docType],
    queryFn: async () =>
      (await apiClient.get<QuotationRecord[]>("/api/sales/quotations", { docType: docType || undefined })).data,
  });
}

export function useQuotationById(id: string | null) {
  return useQuery({
    queryKey: ["erp-quotation-detail", id],
    enabled: Boolean(id),
    queryFn: async () => (await apiClient.get<QuotationRecord>(`/api/sales/quotations/${id}`)).data,
  });
}

export function useCreateQuotation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: QuotationFormValues) =>
      (
        await apiClient.post<QuotationRecord>("/api/sales/quotations", {
          ...v,
          billingProfileId: v.billingProfileId || null,
          clientId: v.clientId || null,
          leadId: v.leadId || null,
          items: v.items.map((it) => ({ ...it, planId: it.planId || null })),
        })
      ).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: QUOTATIONS_KEY }),
  });
}

export function useSendQuotationEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      (await apiClient.post<{ proposalLink: string }>(`/api/sales/quotations/${id}/send`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: QUOTATIONS_KEY }),
  });
}
