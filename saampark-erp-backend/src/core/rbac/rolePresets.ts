import type { PrismaClient } from "@prisma/client";
import { MODULE_CODES } from "../../config/constants";

export interface ModulePermissionFlags {
  moduleCode: string;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canApprove: boolean;
}

export interface RolePresetMeta {
  slug: string;
  label: string;
  description: string;
  permissions: ModulePermissionFlags[];
}

type ActionSpec = Partial<Omit<ModulePermissionFlags, "moduleCode">>;

const FULL: ActionSpec = { canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true };
const CRUD: ActionSpec = { canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: false };
const EDIT: ActionSpec = { canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: false };
const CREATE: ActionSpec = { canView: true, canCreate: true, canEdit: false, canDelete: false, canApprove: false };
const VIEW: ActionSpec = { canView: true, canCreate: false, canEdit: false, canDelete: false, canApprove: false };

function buildMatrix(rules: Record<string, ActionSpec> | "ALL_FULL" | "ALL_CRUD"): ModulePermissionFlags[] {
  return MODULE_CODES.map((moduleCode) => {
    if (rules === "ALL_FULL") {
      return { moduleCode, canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true };
    }
    if (rules === "ALL_CRUD") {
      return { moduleCode, canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: false };
    }
    const spec = rules[moduleCode] ?? {};
    return {
      moduleCode,
      canView: Boolean(spec.canView),
      canCreate: Boolean(spec.canCreate),
      canEdit: Boolean(spec.canEdit),
      canDelete: Boolean(spec.canDelete),
      canApprove: Boolean(spec.canApprove),
    };
  });
}

export const ROLE_PRESET_DEFINITIONS: Record<string, { label: string; description: string; matrix: ModulePermissionFlags[] }> = {
  "super-admin": {
    label: "Super Admin",
    description: "Unrestricted company-wide control including approvals, payroll disbursement, and settings.",
    matrix: buildMatrix("ALL_FULL"),
  },
  admin: {
    label: "Admin / Branch Manager",
    description: "Full operational CRUD across company/branch modules (Super Admin approvals remain governed).",
    matrix: buildMatrix("ALL_CRUD"),
  },
  developer: {
    label: "Developer / Engineer",
    description: "Projects, milestones, tasks, support tickets, attendance, reminders & collaboration.",
    matrix: buildMatrix({
      DASHBOARD: VIEW,
      PROJECTS: EDIT,
      TASKS: EDIT,
      SUPPORT: EDIT,
      ATTENDANCE: CREATE,
      REMINDERS: EDIT,
      COLLABORATION: EDIT,
      PROFILES: VIEW,
      RECURRING_EXPENSES: EDIT,
    }),
  },
  "project-monitor": {
    label: "Project Monitor / Delivery Lead",
    description: "Manages projects, subscriptions, tasks, tickets, clients view & delivery progress.",
    matrix: buildMatrix({
      DASHBOARD: VIEW,
      CLIENTS: VIEW,
      PROJECTS: CRUD,
      TASKS: CRUD,
      SUBSCRIPTIONS: EDIT,
      DIGITAL_MARKETING: EDIT,
      SUPPORT: CRUD,
      ATTENDANCE: CREATE,
      REMINDERS: EDIT,
      COLLABORATION: EDIT,
      PROFILES: VIEW,
      REPORTS: VIEW,
    }),
  },
  "digital-marketer": {
    label: "Digital Marketer / Retainer Exec",
    description: "Subscriptions, Digital Marketing deliverables & proof logs, tasks, attendance & collaboration.",
    matrix: buildMatrix({
      DASHBOARD: VIEW,
      CLIENTS: VIEW,
      SUBSCRIPTIONS: EDIT,
      DIGITAL_MARKETING: EDIT,
      TASKS: EDIT,
      SUPPORT: EDIT,
      ATTENDANCE: CREATE,
      REMINDERS: EDIT,
      COLLABORATION: EDIT,
      PROFILES: VIEW,
      RECURRING_EXPENSES: EDIT,
    }),
  },
  "sales-executive": {
    label: "Sales Executive / Field Sales",
    description: "Leads pipeline, clients, quotations, field route tracking, WhatsApp inbox & attendance.",
    matrix: buildMatrix({
      DASHBOARD: VIEW,
      LEADS: EDIT,
      CLIENTS: EDIT,
      QUOTATIONS: EDIT,
      ESTIMATES: EDIT,
      SERVICES: VIEW,
      FIELD_TRACKING: EDIT,
      WHATSAPP: EDIT,
      ATTENDANCE: CREATE,
      REMINDERS: EDIT,
      COLLABORATION: EDIT,
      PROFILES: VIEW,
      RECURRING_EXPENSES: EDIT,
    }),
  },
  telecaller: {
    label: "Telecaller / Inside Sales",
    description: "Lead creation, follow-ups, WhatsApp inbox, reminders & attendance.",
    matrix: buildMatrix({
      DASHBOARD: VIEW,
      LEADS: EDIT,
      CLIENTS: VIEW,
      SERVICES: VIEW,
      WHATSAPP: EDIT,
      ATTENDANCE: CREATE,
      REMINDERS: EDIT,
      COLLABORATION: EDIT,
    }),
  },
  "hr-manager": {
    label: "HR Manager",
    description: "Employees, attendance, field tracking, payroll drafting, Hire-to-Retire HRM, ID cards & reports.",
    matrix: buildMatrix({
      DASHBOARD: VIEW,
      USERS: EDIT,
      HR: CRUD,
      ATTENDANCE: CRUD,
      FIELD_TRACKING: VIEW,
      PAYROLL: EDIT,
      HRM_LIFECYCLE: CRUD,
      ID_CARDS: CRUD,
      CERTIFICATES: EDIT,
      QR_VERIFICATION: VIEW,
      REMINDERS: EDIT,
      COLLABORATION: EDIT,
      PROFILES: VIEW,
      REPORTS: VIEW,
    }),
  },
  accountant: {
    label: "Accountant / Billing Executive",
    description: "Invoices, payments, accounts, expenses, recurring bills, legal billing, commissions & GST reports.",
    matrix: buildMatrix({
      DASHBOARD: VIEW,
      CLIENTS: VIEW,
      QUOTATIONS: VIEW,
      ESTIMATES: VIEW,
      INVOICES: CRUD,
      PAYMENTS: CRUD,
      ACCOUNTS: CRUD,
      EXPENSES: CRUD,
      RECURRING_EXPENSES: CRUD,
      SERVICES: VIEW,
      SUBSCRIPTIONS: VIEW,
      PROJECTS: VIEW,
      LEGAL_SERVICES: EDIT,
      COMMISSIONS: VIEW,
      PARTNERS: VIEW,
      CERTIFICATES: EDIT,
      REPORTS: VIEW,
      ATTENDANCE: CREATE,
      REMINDERS: EDIT,
    }),
  },
  partner: {
    label: "Channel Partner / Referrer",
    description: "Referral dashboard, lead submission & own referral commission visibility.",
    matrix: buildMatrix({
      DASHBOARD: VIEW,
      LEADS: CREATE,
      PARTNERS: VIEW,
      COMMISSIONS: VIEW,
      PROFILES: VIEW,
    }),
  },
  clients: {
    label: "Client Portal",
    description: "Row-scoped client access to own quotes, invoices, projects, subscriptions, legal filings & tickets.",
    matrix: buildMatrix({
      DASHBOARD: VIEW,
      CLIENTS: VIEW,
      QUOTATIONS: VIEW,
      INVOICES: VIEW,
      PROJECTS: VIEW,
      SUBSCRIPTIONS: VIEW,
      LEGAL_SERVICES: VIEW,
      SUPPORT: CREATE,
      CERTIFICATES: VIEW,
    }),
  },
};

export function normalizeRoleSlug(slug?: string | null): string {
  const s = (slug || "").trim().toLowerCase();
  if (ROLE_PRESET_DEFINITIONS[s]) return s;
  if (s.includes("super")) return "super-admin";
  if (s.includes("admin") || s.includes("manager")) return "admin";
  if (s.includes("dev") || s.includes("eng")) return "developer";
  if (s.includes("market") || s.includes("seo") || s.includes("social")) return "digital-marketer";
  if (s.includes("tele")) return "telecaller";
  if (s.includes("sales") || s.includes("bdm")) return "sales-executive";
  if (s.includes("hr")) return "hr-manager";
  if (s.includes("account") || s.includes("fin") || s.includes("bill")) return "accountant";
  if (s.includes("partner") || s.includes("ref")) return "partner";
  if (s.includes("client") || s.includes("customer")) return "clients";
  return "";
}

export function getPresetMatrixForRole(roleSlug?: string | null): ModulePermissionFlags[] {
  const key = normalizeRoleSlug(roleSlug);
  if (key && ROLE_PRESET_DEFINITIONS[key]) {
    return ROLE_PRESET_DEFINITIONS[key].matrix.map((m) => ({ ...m }));
  }
  // Minimal safe fallback for unknown custom roles
  return buildMatrix({
    DASHBOARD: VIEW,
    ATTENDANCE: CREATE,
    REMINDERS: VIEW,
    COLLABORATION: EDIT,
  });
}

export function getPresetCatalog(): Array<{ slug: string; label: string; description: string; activeModuleCount: number }> {
  return Object.entries(ROLE_PRESET_DEFINITIONS).map(([slug, def]) => ({
    slug,
    label: def.label,
    description: def.description,
    activeModuleCount: def.matrix.filter((m) => m.canView).length,
  }));
}

export async function resolveEffectivePermissions(
  db: PrismaClient,
  opts: {
    userId: string;
    activeRoleId: string;
    activeRoleSlug: string;
    isSuperAdmin: boolean;
  }
): Promise<ModulePermissionFlags[]> {
  if (opts.isSuperAdmin || opts.activeRoleSlug === "super-admin") {
    return buildMatrix("ALL_FULL");
  }

  const [roleRows, overrideRows] = await Promise.all([
    db.tenantRolePermission.findMany({ where: { masterRoleId: opts.activeRoleId } }),
    db.tenantUserPermissionOverride.findMany({ where: { userId: opts.userId } }),
  ]);

  const roleMap = new Map(roleRows.map((r) => [r.moduleCode, r]));
  const overrideMap = new Map(overrideRows.map((o) => [o.moduleCode, o]));
  const presetList = getPresetMatrixForRole(opts.activeRoleSlug);
  const presetMap = new Map(presetList.map((p) => [p.moduleCode, p]));

  return MODULE_CODES.map((moduleCode) => {
    const dbRole = roleMap.get(moduleCode);
    const preset = presetMap.get(moduleCode);
    const ov = overrideMap.get(moduleCode);

    const base: ModulePermissionFlags = dbRole
      ? {
          moduleCode,
          canView: dbRole.canView,
          canCreate: dbRole.canCreate,
          canEdit: dbRole.canEdit,
          canDelete: dbRole.canDelete,
          canApprove: dbRole.canApprove,
        }
      : preset ?? {
          moduleCode,
          canView: false,
          canCreate: false,
          canEdit: false,
          canDelete: false,
          canApprove: false,
        };

    if (!ov) return base;

    return {
      moduleCode,
      canView: ov.canView !== null && ov.canView !== undefined ? ov.canView : base.canView,
      canCreate: ov.canCreate !== null && ov.canCreate !== undefined ? ov.canCreate : base.canCreate,
      canEdit: ov.canEdit !== null && ov.canEdit !== undefined ? ov.canEdit : base.canEdit,
      canDelete: ov.canDelete !== null && ov.canDelete !== undefined ? ov.canDelete : base.canDelete,
      canApprove: ov.canApprove !== null && ov.canApprove !== undefined ? ov.canApprove : base.canApprove,
    };
  });
}
