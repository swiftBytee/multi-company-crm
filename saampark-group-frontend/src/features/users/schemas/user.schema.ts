import { z } from "zod";

export const createUserSchema = z.object({
  fullName: z.string().min(2, "Full name is required"),
  email: z.string().email("Valid email required"),
  phone: z.string().optional().nullable(),
  password: z.string().min(8, "Min 8 characters").optional(),
  isSuperAdmin: z.boolean(),
  isActive: z.boolean(),
  companyId: z.string().optional(),
  roleId: z.string().optional(),
});

export type UserFormValues = z.infer<typeof createUserSchema>;

export const resetPasswordSchema = z.object({
  newPassword: z.string().min(8, "Password must be at least 8 characters"),
});
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

export interface UserAssignment {
  id: string;
  companyId: string;
  roleId: string;
  isDefault: boolean;
  company: { id: string; code: string; name: string };
  role: { id: string; name: string; slug: string };
}

export interface GlobalUserRecord {
  id: string;
  globalUserCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  isSuperAdmin: boolean;
  isActive: boolean;
  lastLoginAt: string | null;
  companyRoles: UserAssignment[];
}
