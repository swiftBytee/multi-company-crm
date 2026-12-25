"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import { normalizePaginationMeta, type PaginatedResult } from "@/common/constants/types";
import type { QuotationFormValues, QuotationRecord } from "../schemas/quotation.schema";

export const QUOTATIONS_KEY = ["erp-quotations"] as const;

export function useQuotations(docType?: string, financialYear?: string) {
  return useQuery({
    queryKey: [...QUOTATIONS_KEY, "all", docType, financialYear],
    queryFn: async () =>
      (await apiClient.get<QuotationRecord[]>("/api/sales/quotations", { all: "true", docType: docType || undefined, financialYear: financialYear && financialYear !== "ALL" ? financialYear : undefined })).data,
  });
}

export function usePaginatedQuotations(params: Record<string, unknown>) {
  return useQuery({
    queryKey: [...QUOTATIONS_KEY, "paginated", params],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<PaginatedResult<QuotationRecord>> => {
      const res = await apiClient.get<QuotationRecord[]>("/api/sales/quotations", params);
      const items = res.data ?? [];
      return { items, meta: normalizePaginationMeta(res.meta, items.length, Number(params.page || 1), Number(params.limit || 15)) };
    },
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
          subBranchId: v.subBranchId || null,
          billingProfileId: v.billingProfileId || null,
          clientId: v.clientId || null,
          leadId: v.leadId || null,
          invoiceId: v.invoiceId || null,
          items: v.items.map((it) => ({ ...it, planId: it.planId || null })),
        })
      ).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QUOTATIONS_KEY });
      qc.invalidateQueries({ queryKey: ["erp-invoices"] });
      qc.invalidateQueries({ queryKey: ["erp-invoice-detail"] });
    },
  });
}

export function useUpdateQuotation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id: string; values: QuotationFormValues }) =>
      (
        await apiClient.patch<QuotationRecord>(`/api/sales/quotations/${id}`, {
          billingType: values.billingType,
          validUntil: values.validUntil,
          discountType: values.discountType,
          discountValue: values.discountValue,
          termsNotes: values.termsNotes || null,
          items: values.items.map((it) => ({ ...it, planId: it.planId || null })),
        })
      ).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QUOTATIONS_KEY });
      qc.invalidateQueries({ queryKey: ["erp-quotation-detail"] });
    },
  });
}

export function useDeleteQuotation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/sales/quotations/${id}`),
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
