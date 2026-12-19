import { z } from "zod";

export const createUserSchema = z.object({
  fullName: z.string().min(2).max(150),
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
  phone: z.string().min(6).max(20).optional().nullable(),
  password: z.string().min(8),
  isSuperAdmin: z.boolean().default(false),
  assignments: z
    .array(
      z.object({
        companyId: z.string().uuid(),
        roleId: z.string().uuid(),
        isDefault: z.boolean().optional(),
      })
    )
    .optional(),
});

export const updateUserSchema = z.object({
  fullName: z.string().min(2).max(150).optional(),
  phone: z.string().min(6).max(20).optional().nullable(),
  isSuperAdmin: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const resetPasswordSchema = z.object({
  newPassword: z.string().min(8),
});

export const usersByRoleSlugsSchema = z.object({
  companyId: z.string().uuid(),
  roleSlugs: z.array(z.string().min(1)).min(1),
});

export const assignRoleSchema = z.object({
  companyId: z.string().uuid(),
  roleId: z.string().uuid(),
  isDefault: z.boolean().default(false),
});
