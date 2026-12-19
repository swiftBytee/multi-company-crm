"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";

export interface ServiceCat { id: string; name: string; slug: string; sortOrder: number; _count?: { services: number } }
export interface DeliverableTask { id: string; code: string; name: string; defaultUnitLabel: string; requiresProofUrl: boolean; defaultEstimatedMinutes: number | null; categoryId: string | null }
export interface ServicePlanItem {
  id: string; name: string; billingCycle: string; defaultDurationCount: number; basePrice: number | string; setupFee: number | string;
  deliverableTemplates?: Array<{ id: string; targetCount: number; unitLabel: string; customTitle: string | null; taskMaster: { name: string } }>;
  discountRules?: Array<{ id: string; minCycles: number; maxCycles: number | null; discountType: string; discountValue: number | string; label: string | null }>;
}
export interface ServiceItem {
  id: string; name: string; code: string; serviceType: string; hsnSacCode: string | null; gstRate: number | string;
  category: { id: string; name: string };
  plans: ServicePlanItem[];
}

export function useServiceCategories() {
  return useQuery({ queryKey: ["srv-cats"], queryFn: async () => (await apiClient.get<ServiceCat[]>("/api/services/categories")).data });
}
export function useDeliverableTasks() {
  return useQuery({ queryKey: ["srv-tasks"], queryFn: async () => (await apiClient.get<DeliverableTask[]>("/api/services/deliverable-tasks")).data });
}
export function useServicesList() {
  return useQuery({ queryKey: ["erp-services"], queryFn: async () => (await apiClient.get<ServiceItem[]>("/api/services")).data });
}

export function useCreateServiceCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { name: string; sortOrder?: number }) => apiClient.post("/api/services/categories", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["srv-cats"] }),
  });
}
export function useCreateDeliverableTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { categoryId?: string | null; code: string; name: string; defaultUnitLabel: string; requiresProofUrl: boolean }) =>
      apiClient.post("/api/services/deliverable-tasks", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["srv-tasks"] }),
  });
}
export function useCreateService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { categoryId: string; name: string; code: string; serviceType: string; hsnSacCode?: string; gstRate: number }) =>
      apiClient.post("/api/services", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["erp-services"] }),
  });
}
export function useCreatePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ serviceId, body }: { serviceId: string; body: Record<string, unknown> }) =>
      apiClient.post(`/api/services/${serviceId}/plans`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["erp-services"] }),
  });
}
export function useCreateDiscountSlab() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { planId?: string | null; minCycles: number; maxCycles?: number | null; discountType: string; discountValue: number; label?: string }) =>
      apiClient.post("/api/services/discounts", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["erp-services"] }),
  });
}
