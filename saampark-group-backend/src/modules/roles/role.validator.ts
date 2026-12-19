import { z } from "zod";
import { RoleScope } from "@prisma/client";

export const createRoleSchema = z.object({
  name: z.string().min(2).max(100),
  slug: z.string().min(2).max(100).optional(),
  scope: z.nativeEnum(RoleScope).default(RoleScope.GLOBAL),
  companyId: z.string().uuid().optional().nullable(),
  description: z.string().max(500).optional(),
});

export const updateRoleSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  description: z.string().max(500).optional().nullable(),
  isActive: z.boolean().optional(),
});
