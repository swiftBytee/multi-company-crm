"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import { normalizePaginationMeta, type PaginatedResult } from "@/common/constants/types";
import type { InvoiceFormValues, InvoiceRecord, ReceiptFormValues } from "../schemas/invoice.schema";

export interface InvoicesSummaryMeta {
  allCount: number;
  gstCount: number;
  nonGstCount: number;
  referredCount: number;
  emiCount: number;
  overdueCount: number;
  totalInvoiced: number;
  totalCollected: number;
  totalReceivable: number;
  overdueDueNowTotal: number;
  futureEmiTotal: number;
}

export const INVOICES_KEY = ["erp-invoices"] as const;

export interface BillableSourcesData {
  projects: Array<{
    id: string;
    projectCode: string;
    title: string;
    status: string;
    engagementId: string | null;
    milestones: Array<{ id: string; title: string; isCompleted: boolean }>;
    engagement?: { id: string; totalContractValue: number | string; unitCyclePrice: number | string; billingType: "GST" | "NON_GST"; gstRate: number | string } | null;
  }>;
  engagements: Array<{
    id: string;
    engagementCode: string;
    billingType: "GST" | "NON_GST";
    unitCyclePrice: number | string;
    gstRate: number | string;
    service: { id: string; name: string; hsnSacCode: string | null; gstRate: number | string };
    plan?: { id: string; name: string } | null;
    installments: Array<{ id: string; installmentNo: number; label: string; dueDate: string; baseAmount: number | string; totalAmount: number | string; paidAmount: number | string; status: string; invoiceId: string | null }>;
    serviceCycles: Array<{
      id: string;
      cycleNumber: number;
      cycleLabel: string;
      deliverables: Array<{ id: string; taskMasterId: string | null; title: string; targetCount: number; completedCount: number; unitLabel: string }>;
    }>;
  }>;
  quotations: Array<{
    id: string;
    quotationNo: string;
    docType: string;
    billingType: "GST" | "NON_GST";
    status: string;
    discountType: "FLAT" | "PERCENTAGE";
    discountValue: number | string;
    grandTotal: number | string;
    items: Array<{ id: string; serviceId: string; description: string; durationCycles: number; unitPrice: number | string; setupFee: number | string; discountAmount: number | string; gstRate: number | string; service?: { hsnSacCode: string | null } | null }>;
  }>;
  legalRecords: Array<{
    id: string;
    recordCode: string;
    title: string;
    status: string;
    category: { id: string; name: string; code: string };
    service?: { id: string; name: string; hsnSacCode: string | null; gstRate: number | string } | null;
    renewalHistory: Array<{ id: string; acknowledgmentNo: string | null; govtFeePaid: number | string; serviceFeeCharged: number | string; linkedInvoiceId: string | null }>;
  }>;
  services: Array<{ id: string; name: string; code: string; serviceType?: string; hsnSacCode: string | null; gstRate: number | string; category?: { id?: string; name: string; slug?: string } }>;
  deliverableTasks: Array<{ id: string; code: string; name: string; defaultUnitLabel: string }>;
}

export function useBillableSources(clientId?: string | null) {
  return useQuery({
    queryKey: ["erp-billable-sources", clientId],
    enabled: Boolean(clientId),
    queryFn: async () => (await apiClient.get<BillableSourcesData>(`/api/billing/billable-sources/${clientId}`)).data,
  });
}

export function useInvoices(filters?: { billingType?: string; isReferred?: boolean; financialYear?: string }) {
  return useQuery({
    queryKey: [...INVOICES_KEY, "all", filters],
    queryFn: async () =>
      (
        await apiClient.get<InvoiceRecord[]>("/api/billing/invoices", {
          all: "true",
          billingType: filters?.billingType || undefined,
          isReferred: filters?.isReferred ? "true" : undefined,
          financialYear: filters?.financialYear && filters.financialYear !== "ALL" ? filters.financialYear : undefined,
        })
      ).data,
  });
}

export function usePaginatedInvoices(params: Record<string, unknown>) {
  return useQuery({
    queryKey: [...INVOICES_KEY, "paginated", params],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<PaginatedResult<InvoiceRecord, InvoicesSummaryMeta>> => {
      const res = await apiClient.get<InvoiceRecord[]>("/api/billing/invoices", params);
      const items = res.data ?? [];
      const meta = normalizePaginationMeta(res.meta, items.length, Number(params.page || 1), Number(params.limit || 15));
      return { items, meta: meta as PaginatedResult<InvoiceRecord, InvoicesSummaryMeta>["meta"] };
    },
  });
}

export function useInvoiceById(id: string | null) {
  return useQuery({
    queryKey: ["erp-invoice-detail", id],
    enabled: Boolean(id),
    queryFn: async () => (await apiClient.get<InvoiceRecord>(`/api/billing/invoices/${id}`)).data,
  });
}

export function useCreateInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: InvoiceFormValues & { instantClient?: Record<string, unknown> | null; projectAddonId?: string | null }) =>
      (
        await apiClient.post<InvoiceRecord & { instantCreatedClient?: { clientCode: string; companyName: string; portalPassword: string | null } | null; dispatched?: boolean }>("/api/billing/invoices", {
          ...v,
          clientId: v.clientId || null,
          instantClient: v.instantClient || undefined,
          projectAddonId: v.projectAddonId || null,
          subBranchId: v.subBranchId || null,
          projectId: v.projectId || null,
          engagementId: v.engagementId || null,
          quotationId: v.quotationId || null,
          legalRecordId: v.legalRecordId || null,
          legalRenewalId: v.legalRenewalId || null,
          primaryCategoryId: v.primaryCategoryId || null,
          serviceStartDate: v.serviceStartDate || null,
          deliveryAssigneeUserId: v.deliveryAssigneeUserId || null,
          deliveryAssigneeTeamId: v.deliveryAssigneeTeamId || null,
          installmentIds: v.installmentIds?.length ? v.installmentIds : undefined,
          paymentSplits: v.paymentSplits?.length ? v.paymentSplits : undefined,
          referredByUserId: v.isReferred && v.referredByUserId ? v.referredByUserId : null,
          externalReferrerName: v.isReferred && !v.referredByUserId ? v.externalReferrerName || null : null,
          externalReferrerPhone: v.isReferred && !v.referredByUserId ? v.externalReferrerPhone || null : null,
          referralCommissionType: v.isReferred ? v.referralCommissionType : null,
          referralCommissionRate: v.isReferred ? v.referralCommissionRate : null,
          items: v.items.map((it) => ({
            ...it,
            hsnSacCode: v.billingType === "NON_GST" ? null : (it.hsnSacCode || null),
            unitLabel: it.unitLabel || "Nos",
            serviceId: it.serviceId || null,
            deliverableTaskId: it.deliverableTaskId || null,
          })),
        })
      ).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: INVOICES_KEY });
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-legal"] });
      qc.invalidateQueries({ queryKey: ["erp-my-deliverables"] });
      qc.invalidateQueries({ queryKey: ["erp-dashboard-summary"] });
      qc.invalidateQueries({ queryKey: ["erp-clients"] });
    },
  });
}

export function useRecordReceipt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ invoiceId, values }: { invoiceId: string; values: ReceiptFormValues }) =>
      apiClient.post("/api/billing/receipts", {
        invoiceId,
        splits: values.splits.map((s) => ({
          ...s,
          financialAccountId: s.financialAccountId || null,
        })),
      }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: INVOICES_KEY });
      qc.invalidateQueries({ queryKey: ["erp-invoice-detail", vars.invoiceId] });
      qc.invalidateQueries({ queryKey: ["erp-accounts"] });
      qc.invalidateQueries({ queryKey: ["erp-receipts"] });
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-my-earnings"] });
      qc.invalidateQueries({ queryKey: ["erp-dashboard-summary"] });
    },
  });
}

export function useUpdateInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      (await apiClient.patch<InvoiceRecord>(`/api/billing/invoices/${id}`, body)).data,
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: INVOICES_KEY });
      qc.invalidateQueries({ queryKey: ["erp-invoice-detail", vars.id] });
    },
  });
}

export function useSendInvoiceEmail() {
  return useMutation({
    mutationFn: async ({ id, toEmail, customMessage }: { id: string; toEmail?: string; customMessage?: string }) =>
      apiClient.post(`/api/billing/invoices/${id}/send`, { toEmail: toEmail || undefined, customMessage: customMessage || undefined }),
  });
}

export function useReverseReceipt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ receiptId, reason }: { receiptId: string; reason: string }) =>
      apiClient.post(`/api/billing/receipts/${receiptId}/reverse`, { reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: INVOICES_KEY });
      qc.invalidateQueries({ queryKey: ["erp-invoice-detail"] });
      qc.invalidateQueries({ queryKey: ["erp-accounts"] });
      qc.invalidateQueries({ queryKey: ["erp-receipts"] });
    },
  });
}

export function useSettleInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      action,
      settlementDiscountAmount,
      newDueDate,
      notes,
    }: {
      id: string;
      action: "SETTLE_DISCOUNT" | "EXTEND_DUE_DATE" | "SEND_REMINDER";
      settlementDiscountAmount?: number;
      newDueDate?: string;
      notes?: string;
    }) => apiClient.post(`/api/billing/invoices/${id}/settle`, { action, settlementDiscountAmount, newDueDate, notes }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: INVOICES_KEY });
      qc.invalidateQueries({ queryKey: ["erp-invoice-detail", vars.id] });
      qc.invalidateQueries({ queryKey: ["erp-dashboard-summary"] });
    },
  });
}

export function useCancelInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) =>
      apiClient.post(`/api/billing/invoices/${id}/cancel`, { reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: INVOICES_KEY }),
  });
}
