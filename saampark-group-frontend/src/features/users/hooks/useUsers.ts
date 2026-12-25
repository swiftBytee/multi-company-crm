"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import type { GlobalUserRecord, UserFormValues } from "../schemas/user.schema";

export const USERS_KEY = ["group-users"] as const;

export function useGlobalUsers(search?: string) {
  return useQuery({
    queryKey: [...USERS_KEY, search],
    queryFn: async () =>
      (await apiClient.get<GlobalUserRecord[]>("/api/users", { limit: 100, search })).data,
  });
}

export function useCreateGlobalUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: UserFormValues) =>
      (
        await apiClient.post<GlobalUserRecord>("/api/users", {
          fullName: v.fullName,
          email: v.email,
          phone: v.phone || null,
          dateOfBirth: v.dateOfBirth || null,
          password: v.password,
          isSuperAdmin: v.isSuperAdmin,
          canAccessGroupPanel: v.isSuperAdmin ? true : Boolean(v.canAccessGroupPanel),
          assignments:
            v.companyId && v.roleId
              ? [{ companyId: v.companyId, roleId: v.roleId, isDefault: true }]
              : undefined,
        })
      ).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: USERS_KEY }),
  });
}

export function useUpdateGlobalUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id: string; values: UserFormValues }) =>
      (
        await apiClient.patch<GlobalUserRecord>(`/api/users/${id}`, {
          fullName: values.fullName.trim(),
          email: values.email.trim().toLowerCase(),
          phone: values.phone && values.phone.trim() ? values.phone.trim() : null,
          dateOfBirth: values.dateOfBirth || null,
          isSuperAdmin: values.isSuperAdmin,
          canAccessGroupPanel: values.isSuperAdmin ? true : Boolean(values.canAccessGroupPanel),
          isActive: values.isActive,
        })
      ).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: USERS_KEY }),
  });
}

export function useResetUserPassword() {
  return useMutation({
    mutationFn: async ({ id, newPassword }: { id: string; newPassword: string }) =>
      apiClient.post(`/api/users/${id}/reset-password`, { newPassword }),
  });
}

export function useSendContactChangeOtp() {
  return useMutation({
    mutationFn: async ({ id, channel, newValue }: { id: string; channel: "EMAIL" | "PHONE"; newValue: string }) =>
      (await apiClient.post<{ channel: string; newValue: string; dispatchedVia: string; expiresAt: string }>(
        `/api/users/${id}/contact-change/send-otp`,
        { channel, newValue }
      )).data,
  });
}

export function useVerifyContactChangeOtp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, channel, newValue, otp }: { id: string; channel: "EMAIL" | "PHONE"; newValue: string; otp: string }) =>
      (await apiClient.post<GlobalUserRecord>(`/api/users/${id}/contact-change/verify`, { channel, newValue, otp })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: USERS_KEY }),
  });
}

export function useAssignUserRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { userId: string; companyId: string; roleId: string; isDefault: boolean }) =>
      apiClient.post(`/api/users/${payload.userId}/assignments`, {
        companyId: payload.companyId,
        roleId: payload.roleId,
        isDefault: payload.isDefault,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: USERS_KEY }),
  });
}

export function useRemoveUserRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (assignmentId: string) => apiClient.delete(`/api/users/assignments/${assignmentId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: USERS_KEY }),
  });
}
