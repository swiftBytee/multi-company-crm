import type { UserFormValues } from "../schemas/user.schema";

export const userFormDefaults: UserFormValues = {
  fullName: "",
  email: "",
  phone: "",
  dateOfBirth: "",
  password: "",
  isSuperAdmin: false,
  canAccessGroupPanel: false,
  isActive: true,
  companyId: "",
  roleId: "",
};
