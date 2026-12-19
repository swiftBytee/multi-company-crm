import { z } from "zod";

export const roleSchema = z
  .object({
    name: z.string().min(2, "Min 2 characters").max(100),
    slug: z.string().max(100).optional(),
    scope: z.enum(["GLOBAL", "COMPANY_SPECIFIC"]),
    companyId: z.string().optional().nullable(),
    description: z.string().max(500).optional().nullable(),
    isActive: z.boolean(),
  })
  .refine((v) => v.scope !== "COMPANY_SPECIFIC" || Boolean(v.companyId), {
    message: "Company is required for COMPANY_SPECIFIC roles",
    path: ["companyId"],
  });

export type RoleFormValues = z.infer<typeof roleSchema>;

export interface RoleRecord {
  id: string;
  name: string;
  slug: string;
  scope: "GLOBAL" | "COMPANY_SPECIFIC";
  scopeKey: string;
  companyId: string | null;
  description: string | null;
  isSystem: boolean;
  isActive: boolean;
  company?: { id: string; code: string; name: string } | null;
  _count?: { userAssignments: number };
}
