"use client";

import { create } from "zustand";
import { GROUP_TOKEN_KEY } from "@/common/utility/apiClient";
import { storageService } from "@/common/utility/storageService";

export interface GroupRoleChoice {
  id: string;
  name: string;
  slug: string;
  scope: string;
  isDefault: boolean;
}

export interface GroupCompanyChoice {
  company: {
    id: string;
    code: string;
    name: string;
    slug: string;
    primaryDomain: string;
    logoUrl: string | null;
    accentColorHex: string;
    themePaletteJson: Record<string, unknown> | null;
    enabledModulesJson: string[];
  };
  roleCount: number;
  requiresRolePicker: boolean;
  roles: GroupRoleChoice[];
}

export interface GroupUser {
  id: string;
  globalUserCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  isSuperAdmin: boolean;
}

interface AuthState {
  token: string | null;
  user: GroupUser | null;
  companies: GroupCompanyChoice[];
  hydrated: boolean;
  hydrate: () => void;
  setSession: (token: string, user: GroupUser, companies: GroupCompanyChoice[]) => void;
  clearSession: () => void;
}

const USER_KEY = "saampark_group_user";
const COMPANIES_KEY = "saampark_group_companies";

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  user: null,
  companies: [],
  hydrated: false,

  hydrate: () => {
    const token = storageService.getRaw(GROUP_TOKEN_KEY);
    const user = storageService.get<GroupUser>(USER_KEY);
    const companies = storageService.get<GroupCompanyChoice[]>(COMPANIES_KEY) ?? [];
    set({ token, user, companies, hydrated: true });
  },

  setSession: (token, user, companies) => {
    storageService.set(GROUP_TOKEN_KEY, token);
    storageService.set(USER_KEY, user);
    storageService.set(COMPANIES_KEY, companies);
    set({ token, user, companies, hydrated: true });
  },

  clearSession: () => {
    storageService.remove(GROUP_TOKEN_KEY);
    storageService.remove(USER_KEY);
    storageService.remove(COMPANIES_KEY);
    set({ token: null, user: null, companies: [], hydrated: true });
  },
}));
