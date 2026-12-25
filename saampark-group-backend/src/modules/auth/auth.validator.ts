import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
  password: z.string().min(6),
});

export const selectContextSchema = z.object({
  companyId: z.string().uuid(),
  roleId: z.string().uuid().optional(),
  targetDomain: z.string().min(3).optional(),
});

export const ssoExchangeSchema = z.object({
  code: z.string().min(16),
  domain: z.string().min(3),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(6),
  newPassword: z.string().min(8),
});

export const companyLoginInternalSchema = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
  password: z.string().min(4),
  domain: z.string().min(3),
});

export const reauthSchema = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
  password: z.string().min(4),
});

export const groupHandoffInternalSchema = z.object({
  masterUserId: z.string().uuid(),
});

export const handoffExchangeSchema = z.object({
  token: z.string().min(20),
});
