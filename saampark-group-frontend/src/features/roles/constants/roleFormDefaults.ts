import type { RoleFormValues } from "../schemas/role.schema";

export const roleFormDefaults: RoleFormValues = {
  name: "",
  slug: "",
  scope: "GLOBAL",
  companyId: "",
  description: "",
  isActive: true,
};

export const ROLE_SCOPE_OPTIONS = [
  { label: "Global (All Companies)", value: "GLOBAL" },
  { label: "Company-Specific", value: "COMPANY_SPECIFIC" },
];
