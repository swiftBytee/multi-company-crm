"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import { normalizePaginationMeta, type PaginatedResult } from "@/common/constants/types";
import type {
  BranchFormValues,
  BranchRecord,
  SubBranchFormValues,
  SubBranchRecord,
} from "../schemas/branch.schema";

export const BRANCHES_KEY = ["erp-branches"] as const;
export const SUB_BRANCHES_KEY = ["erp-sub-branches"] as const;

export function useBranches() {
  return useQuery({
    queryKey: [...BRANCHES_KEY, "all"],
    queryFn: async () => (await apiClient.get<BranchRecord[]>("/api/org/branches", { all: "true" })).data,
  });
}

export function usePaginatedBranches(params: Record<string, unknown>) {
  return useQuery({
    queryKey: [...BRANCHES_KEY, "paginated", params],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<PaginatedResult<BranchRecord>> => {
      const res = await apiClient.get<BranchRecord[]>("/api/org/branches", params);
      const items = res.data ?? [];
      return { items, meta: normalizePaginationMeta(res.meta, items.length, Number(params.page || 1), Number(params.limit || 15)) };
    },
  });
}

export function useSubBranches(branchId?: string) {
  return useQuery({
    queryKey: [...SUB_BRANCHES_KEY, "all", branchId ?? "ALL"],
    queryFn: async () =>
      (await apiClient.get<SubBranchRecord[]>("/api/org/sub-branches", { all: "true", branchId: branchId || undefined })).data,
  });
}

export function usePaginatedSubBranches(params: Record<string, unknown>) {
  return useQuery({
    queryKey: [...SUB_BRANCHES_KEY, "paginated", params],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<PaginatedResult<SubBranchRecord>> => {
      const res = await apiClient.get<SubBranchRecord[]>("/api/org/sub-branches", params);
      const items = res.data ?? [];
      return { items, meta: normalizePaginationMeta(res.meta, items.length, Number(params.page || 1), Number(params.limit || 15)) };
    },
  });
}

function cleanBranch(v: BranchFormValues) {
  return {
    ...v,
    email: v.email || undefined,
    latitude: typeof v.latitude === "number" && !Number.isNaN(v.latitude) ? v.latitude : undefined,
    longitude: typeof v.longitude === "number" && !Number.isNaN(v.longitude) ? v.longitude : undefined,
  };
}

function cleanSubBranch(v: SubBranchFormValues) {
  return {
    ...v,
    email: v.email || undefined,
    latitude: !v.useParentGeofence && typeof v.latitude === "number" && !Number.isNaN(v.latitude) ? v.latitude : undefined,
    longitude: !v.useParentGeofence && typeof v.longitude === "number" && !Number.isNaN(v.longitude) ? v.longitude : undefined,
  };
}

export function useCreateBranch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: BranchFormValues) => (await apiClient.post<BranchRecord>("/api/org/branches", cleanBranch(v))).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: BRANCHES_KEY });
      qc.invalidateQueries({ queryKey: ["topbar-branches"] });
    },
  });
}

export function useUpdateBranch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id: string; values: BranchFormValues }) =>
      (await apiClient.patch<BranchRecord>(`/api/org/branches/${id}`, cleanBranch(values))).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: BRANCHES_KEY });
      qc.invalidateQueries({ queryKey: ["topbar-branches"] });
    },
  });
}

export function useCreateSubBranch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: SubBranchFormValues) =>
      (await apiClient.post<SubBranchRecord>("/api/org/sub-branches", cleanSubBranch(v))).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: BRANCHES_KEY });
      qc.invalidateQueries({ queryKey: SUB_BRANCHES_KEY });
      qc.invalidateQueries({ queryKey: ["topbar-branches"] });
    },
  });
}

export function useUpdateSubBranch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id: string; values: SubBranchFormValues }) => {
      const payload = cleanSubBranch(values);
      // PATCH endpoint does not change branchId or subBranchCode
      const { branchId: _b, subBranchCode: _c, ...rest } = payload;
      void _b;
      void _c;
      return (await apiClient.patch<SubBranchRecord>(`/api/org/sub-branches/${id}`, rest)).data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: BRANCHES_KEY });
      qc.invalidateQueries({ queryKey: SUB_BRANCHES_KEY });
      qc.invalidateQueries({ queryKey: ["topbar-branches"] });
    },
  });
}
