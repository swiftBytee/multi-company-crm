"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import type { RoleFormValues, RoleRecord } from "../schemas/role.schema";

export const ROLES_KEY = ["group-roles"] as const;

export function useRoles(filters?: { search?: string; scope?: string; companyId?: string }) {
  return useQuery({
    queryKey: [...ROLES_KEY, filters],
    queryFn: async () =>
      (await apiClient.get<RoleRecord[]>("/api/roles", { limit: 200, ...filters })).data,
  });
}

export function useCreateRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: RoleFormValues) =>
      (
        await apiClient.post<RoleRecord>("/api/roles", {
          name: v.name,
          slug: v.slug || undefined,
          scope: v.scope,
          companyId: v.scope === "COMPANY_SPECIFIC" ? v.companyId : null,
          description: v.description || undefined,
        })
      ).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ROLES_KEY }),
  });
}

export function useUpdateRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id: string; values: RoleFormValues }) =>
      (
        await apiClient.patch<RoleRecord>(`/api/roles/${id}`, {
          name: values.name,
          description: values.description || null,
          isActive: values.isActive,
        })
      ).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ROLES_KEY }),
  });
}

export function useDeleteRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/roles/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ROLES_KEY }),
  });
}
