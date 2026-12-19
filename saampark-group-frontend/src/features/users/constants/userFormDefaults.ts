import type { UserFormValues } from "../schemas/user.schema";

export const userFormDefaults: UserFormValues = {
  fullName: "",
  email: "",
  phone: "",
  password: "",
  isSuperAdmin: false,
  isActive: true,
  companyId: "",
  roleId: "",
};
