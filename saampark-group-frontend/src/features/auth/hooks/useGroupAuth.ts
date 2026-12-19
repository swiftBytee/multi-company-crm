"use client";

import { useMutation } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import type { GroupCompanyChoice, GroupRoleChoice, GroupUser } from "@/store/useAuthStore";
import type { LoginFormValues } from "../schemas/login.schema";

export interface LoginResponseData {
  token: string;
  user: GroupUser;
  flow: "SUPER_ADMIN_DASHBOARD" | "COMPANY_PICKER_POPUP";
  requiresCompanyPicker: boolean;
  companies: GroupCompanyChoice[];
}

export interface SelectContextResponseData {
  requiresRolePicker: boolean;
  code?: string;
  expiresAt?: string;
  targetDomain?: string;
  redirectUrl?: string;
  roles?: GroupRoleChoice[];
  selectedRole?: { id: string; name: string; slug: string };
  company: { id: string; code?: string; name: string; primaryDomain: string };
}

export function useGroupLogin() {
  return useMutation({
    mutationFn: async (values: LoginFormValues) => {
      const res = await apiClient.post<LoginResponseData>("/api/auth/login", values);
      return res.data;
    },
  });
}

export function useSelectContext() {
  return useMutation({
    mutationFn: async (payload: { companyId: string; roleId?: string; targetDomain?: string }) => {
      const res = await apiClient.post<SelectContextResponseData>("/api/auth/select-context", payload);
      return res.data;
    },
  });
}
