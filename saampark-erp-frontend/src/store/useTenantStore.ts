"use client";

import { create } from "zustand";
import { TENANT_TOKEN_KEY } from "@/common/utility/apiClient";
import { storageService } from "@/common/utility/storageService";

export interface TenantUser {
  id: string; // TenantUserRef.id
  masterUserId: string;
  linkedClientId: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  isSuperAdmin: boolean;
}

export interface TenantRole {
  id: string;
  name: string;
  slug: string;
}

export interface TenantCompany {
  id: string;
  code: string;
  name: string;
  legalName: string;
  slug: string;
  primaryDomain: string;
  logoUrl: string | null;
  accentColorHex: string;
  enabledModules: string[];
}

export interface RolePermissionItem {
  moduleCode: string;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canApprove: boolean;
}

interface TenantState {
  token: string | null;
  user: TenantUser | null;
  activeRole: TenantRole | null;
  company: TenantCompany | null;
  permissions: RolePermissionItem[];
  activeBranchId: string | null;
  activeSubBranchId: string | null;
  hydrated: boolean;
  hydrate: () => void;
  setSession: (payload: {
    token: string;
    user: TenantUser;
    activeRole: TenantRole;
    company: TenantCompany;
    permissions: RolePermissionItem[];
  }) => void;
  setBranchContext: (branchId: string | null, subBranchId: string | null) => void;
  clearSession: () => void;
  canViewModule: (moduleCode: string) => boolean;
  getModulePermissions: (moduleCode: string) => {
    canView: boolean;
    canCreate: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canApprove: boolean;
  };
}

const KEYS = {
  user: "saampark_tenant_user",
  role: "saampark_tenant_role",
  company: "saampark_tenant_company",
  perms: "saampark_tenant_perms",
  branch: "saampark_active_branch",
  subBranch: "saampark_active_sub_branch",
};

export const useTenantStore = create<TenantState>((set, get) => ({
  token: null,
  user: null,
  activeRole: null,
  company: null,
  permissions: [],
  activeBranchId: null,
  activeSubBranchId: null,
  hydrated: false,

  hydrate: () => {
    set({
      token: storageService.getRaw(TENANT_TOKEN_KEY),
      user: storageService.get<TenantUser>(KEYS.user),
      activeRole: storageService.get<TenantRole>(KEYS.role),
      company: storageService.get<TenantCompany>(KEYS.company),
      permissions: storageService.get<RolePermissionItem[]>(KEYS.perms) ?? [],
      activeBranchId: storageService.getRaw(KEYS.branch),
      activeSubBranchId: storageService.getRaw(KEYS.subBranch),
      hydrated: true,
    });
  },

  setSession: ({ token, user, activeRole, company, permissions }) => {
    storageService.set(TENANT_TOKEN_KEY, token);
    storageService.set(KEYS.user, user);
    storageService.set(KEYS.role, activeRole);
    storageService.set(KEYS.company, company);
    storageService.set(KEYS.perms, permissions);
    set({ token, user, activeRole, company, permissions, hydrated: true });
  },

  setBranchContext: (branchId, subBranchId) => {
    if (branchId) storageService.set(KEYS.branch, branchId);
    else storageService.remove(KEYS.branch);
    if (subBranchId) storageService.set(KEYS.subBranch, subBranchId);
    else storageService.remove(KEYS.subBranch);
    set({ activeBranchId: branchId, activeSubBranchId: subBranchId });
  },

  clearSession: () => {
    storageService.remove(TENANT_TOKEN_KEY);
    Object.values(KEYS).forEach((k) => storageService.remove(k));
    set({
      token: null,
      user: null,
      activeRole: null,
      company: null,
      permissions: [],
      activeBranchId: null,
      activeSubBranchId: null,
      hydrated: true,
    });
  },

  canViewModule: (moduleCode) => {
    const { user, activeRole, company, permissions } = get();
    if (!user || !company) return false;
    const mods = company.enabledModules ?? [];
    const enabled = mods.includes("ALL") || mods.includes(moduleCode);
    if (!enabled) return false;
    if (user.isSuperAdmin || activeRole?.slug === "super-admin" || activeRole?.slug === "admin") {
      return true;
    }
    const perm = permissions.find((p) => p.moduleCode === moduleCode);
    return Boolean(perm?.canView);
  },

  getModulePermissions: (moduleCode) => {
    const { user, activeRole, company, permissions } = get();
    const denied = { canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false };
    if (!user || !company) return denied;
    const mods = company.enabledModules ?? [];
    if (!mods.includes("ALL") && !mods.includes(moduleCode)) return denied;
    if (user.isSuperAdmin || activeRole?.slug === "super-admin") {
      return { canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true };
    }
    if (activeRole?.slug === "admin") {
      const perm = permissions.find((p) => p.moduleCode === moduleCode);
      return { canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: Boolean(perm?.canApprove) };
    }
    const perm = permissions.find((p) => p.moduleCode === moduleCode);
    return perm
      ? {
          canView: perm.canView,
          canCreate: perm.canCreate,
          canEdit: perm.canEdit,
          canDelete: perm.canDelete,
          canApprove: perm.canApprove,
        }
      : denied;
  },
}));

export function useModulePermission(moduleCode: string) {
  return useTenantStore((s) => s.getModulePermissions(moduleCode));
}
