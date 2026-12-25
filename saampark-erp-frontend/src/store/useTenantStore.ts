"use client";

import { useMemo } from "react";
import { create } from "zustand";
import {
  ACTIVE_BRANCH_STORAGE_KEY,
  ACTIVE_SUB_BRANCH_STORAGE_KEY,
  TENANT_TOKEN_KEY,
} from "@/common/utility/apiClient";
import { storageService } from "@/common/utility/storageService";

export interface UserBranchAccessItem {
  id: string;
  branchId: string;
  subBranchId: string | null;
  scopeKey: string;
  isDefault: boolean;
  branch?: { id: string; branchCode: string; name: string } | null;
  subBranch?: { id: string; subBranchCode: string; name: string } | null;
}

export interface TenantUser {
  id: string; // TenantUserRef.id
  masterUserId: string;
  linkedClientId: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  dateOfBirth?: string | null;
  profileStatus?: string;
  avatarUrl: string | null;
  isSuperAdmin: boolean;
  branchAccess?: UserBranchAccessItem[];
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
  activeFinancialYear: string;
  hydrated: boolean;
  hydrate: () => void;
  setSession: (payload: {
    token: string;
    user: TenantUser;
    activeRole: TenantRole;
    company: TenantCompany;
    permissions: RolePermissionItem[];
  }) => void;
  syncLiveProfile: (payload: {
    user?: Partial<TenantUser> | null;
    permissions?: RolePermissionItem[];
  }) => void;
  setBranchContext: (branchId: string | null, subBranchId: string | null) => void;
  setFinancialYear: (fy: string) => void;
  isBranchRestricted: () => boolean;
  hasFullAccessToBranch: (branchId: string) => boolean;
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

export function getCurrentFinancialYear(date = new Date()): string {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const start = m >= 4 ? y : y - 1;
  return `${start}/${String((start + 1) % 100).padStart(2, "0")}`;
}

export const FINANCIAL_YEAR_OPTIONS = [
  { value: "ALL", label: "All FY" },
  { value: "2027/28", label: "FY 2027/28" },
  { value: "2026/27", label: "FY 2026/27" },
  { value: "2025/26", label: "FY 2025/26" },
  { value: "2024/25", label: "FY 2024/25" },
];

const KEYS = {
  user: "saampark_tenant_user",
  fy: "saampark_active_fy",
  role: "saampark_tenant_role",
  company: "saampark_tenant_company",
  perms: "saampark_tenant_perms",
  branch: ACTIVE_BRANCH_STORAGE_KEY,
  subBranch: ACTIVE_SUB_BRANCH_STORAGE_KEY,
};

export const useTenantStore = create<TenantState>((set, get) => ({
  token: null,
  user: null,
  activeRole: null,
  company: null,
  permissions: [],
  activeBranchId: null,
  activeSubBranchId: null,
  activeFinancialYear: getCurrentFinancialYear(),
  hydrated: false,

  hydrate: () => {
    set({
      token: storageService.getRaw(TENANT_TOKEN_KEY),
      user: storageService.get<TenantUser | null>(KEYS.user, null),
      activeRole: storageService.get<TenantRole | null>(KEYS.role, null),
      company: storageService.get<TenantCompany | null>(KEYS.company, null),
      permissions: storageService.get<RolePermissionItem[]>(KEYS.perms, []),
      activeBranchId: storageService.get<string | null>(KEYS.branch, null),
      activeSubBranchId: storageService.get<string | null>(KEYS.subBranch, null),
      activeFinancialYear: storageService.get<string | null>(KEYS.fy, null) || getCurrentFinancialYear(),
      hydrated: true,
    });
  },

  setSession: ({ token, user, activeRole, company, permissions }) => {
    storageService.setRaw(TENANT_TOKEN_KEY, token);
    storageService.set(KEYS.user, user);
    storageService.set(KEYS.role, activeRole);
    storageService.set(KEYS.company, company);
    storageService.set(KEYS.perms, permissions);

    // Auto-select default branch/sub-branch for scoped users on SSO callback
    const restricted =
      !user.isSuperAdmin &&
      activeRole.slug !== "super-admin" &&
      !user.linkedClientId &&
      Array.isArray(user.branchAccess) &&
      user.branchAccess.length > 0;

    let nextBranch: string | null = null;
    let nextSubBranch: string | null = null;
    if (restricted && user.branchAccess) {
      const def = user.branchAccess.find((a) => a.isDefault) ?? user.branchAccess[0];
      nextBranch = def.branchId;
      nextSubBranch = def.subBranchId ?? null;
    }

    storageService.set(KEYS.branch, nextBranch);
    storageService.set(KEYS.subBranch, nextSubBranch);

    set({
      token,
      user,
      activeRole,
      company,
      permissions,
      activeBranchId: nextBranch,
      activeSubBranchId: nextSubBranch,
      hydrated: true,
    });
  },

  syncLiveProfile: ({ user: liveUser, permissions: livePerms }) => {
    const curUser = get().user;
    const nextUser = curUser && liveUser ? { ...curUser, ...liveUser } : curUser;
    const nextPerms = Array.isArray(livePerms) ? livePerms : get().permissions;
    if (nextUser) storageService.set(KEYS.user, nextUser);
    storageService.set(KEYS.perms, nextPerms);
    set({ user: nextUser, permissions: nextPerms });
  },

  setFinancialYear: (fy) => {
    const clean = fy || "ALL";
    storageService.set(KEYS.fy, clean);
    set({ activeFinancialYear: clean });
  },

  setBranchContext: (branchId, subBranchId) => {
    storageService.set(KEYS.branch, branchId);
    storageService.set(KEYS.subBranch, subBranchId);
    set({ activeBranchId: branchId, activeSubBranchId: subBranchId });
  },

  isBranchRestricted: () => {
    const { user, activeRole } = get();
    if (!user || user.isSuperAdmin || activeRole?.slug === "super-admin" || user.linkedClientId) {
      return false;
    }
    return Array.isArray(user.branchAccess) && user.branchAccess.length > 0;
  },

  hasFullAccessToBranch: (branchId) => {
    const { user, activeRole } = get();
    if (!user || user.isSuperAdmin || activeRole?.slug === "super-admin" || user.linkedClientId) {
      return true;
    }
    const list = user.branchAccess ?? [];
    if (list.length === 0) return true;
    return list.some((a) => a.branchId === branchId && !a.subBranchId);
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
    });
  },

  canViewModule: (moduleCode) => {
    const { user, activeRole, company, permissions } = get();
    if (!user || !company) return false;
    if (user.isSuperAdmin || activeRole?.slug === "super-admin") return true;
    const mods = company.enabledModules ?? [];
    const moduleEnabled =
      mods.includes("ALL") ||
      mods.includes(moduleCode) ||
      (moduleCode === "ECOMMERCE" && mods.includes("SERVICES"));
    if (!moduleEnabled) return false;
    const perm = permissions.find((p) => p.moduleCode === moduleCode);
    if (perm) return Boolean(perm.canView);
    if (activeRole?.slug === "admin") return true;
    if (user.linkedClientId) {
      return ["DASHBOARD", "CLIENTS", "QUOTATIONS", "INVOICES", "PROJECTS", "SUBSCRIPTIONS", "SUPPORT", "LEGAL_SERVICES"].includes(moduleCode);
    }
    return false;
  },

  getModulePermissions: (moduleCode) => {
    const { user, activeRole, company, permissions } = get();
    const denied = { canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false };
    if (!user || !company) return denied;
    if (user.isSuperAdmin || activeRole?.slug === "super-admin") {
      return { canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true };
    }
    const mods = company.enabledModules ?? [];
    const moduleEnabled =
      mods.includes("ALL") ||
      mods.includes(moduleCode) ||
      (moduleCode === "ECOMMERCE" && mods.includes("SERVICES"));
    if (!moduleEnabled) return denied;
    const perm = permissions.find((p) => p.moduleCode === moduleCode);
    if (perm) {
      return { canView: perm.canView, canCreate: perm.canCreate, canEdit: perm.canEdit, canDelete: perm.canDelete, canApprove: perm.canApprove };
    }
    if (activeRole?.slug === "admin") {
      return { canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: false };
    }
    return denied;
  },
}));

export function useModulePermission(moduleCode: string) {
  const user = useTenantStore((s) => s.user);
  const activeRole = useTenantStore((s) => s.activeRole);
  const company = useTenantStore((s) => s.company);
  const permissions = useTenantStore((s) => s.permissions);

  return useMemo(() => {
    const denied = { canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false };
    if (!user || !company) return denied;
    if (user.isSuperAdmin || activeRole?.slug === "super-admin") {
      return { canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true };
    }
    const mods = company.enabledModules ?? [];
    const moduleEnabled =
      mods.includes("ALL") ||
      mods.includes(moduleCode) ||
      (moduleCode === "ECOMMERCE" && mods.includes("SERVICES"));
    if (!moduleEnabled) return denied;
    const perm = permissions.find((p) => p.moduleCode === moduleCode);
    if (perm) {
      return {
        canView: perm.canView,
        canCreate: perm.canCreate,
        canEdit: perm.canEdit,
        canDelete: perm.canDelete,
        canApprove: perm.canApprove,
      };
    }
    if (activeRole?.slug === "admin") {
      return { canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: false };
    }
    return denied;
  }, [user, activeRole, company, permissions, moduleCode]);
}
