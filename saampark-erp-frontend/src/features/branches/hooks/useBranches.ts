"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import type { BranchFormValues, BranchRecord } from "../schemas/branch.schema";

export const BRANCHES_KEY = ["erp-branches"] as const;

export function useBranches() {
  return useQuery({
    queryKey: BRANCHES_KEY,
    queryFn: async () => (await apiClient.get<BranchRecord[]>("/api/org/branches")).data,
  });
}

function clean(v: BranchFormValues) {
  return {
    ...v,
    email: v.email || undefined,
    latitude: typeof v.latitude === "number" && !Number.isNaN(v.latitude) ? v.latitude : undefined,
    longitude: typeof v.longitude === "number" && !Number.isNaN(v.longitude) ? v.longitude : undefined,
  };
}

export function useCreateBranch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: BranchFormValues) => (await apiClient.post<BranchRecord>("/api/org/branches", clean(v))).data,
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
      (await apiClient.patch<BranchRecord>(`/api/org/branches/${id}`, clean(values))).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: BRANCHES_KEY });
      qc.invalidateQueries({ queryKey: ["topbar-branches"] });
    },
  });
}
