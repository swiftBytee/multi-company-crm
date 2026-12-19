import { z } from "zod";

export const companySchema = z.object({
  code: z.string().min(2, "Min 2 chars").max(20, "Max 20 chars"),
  name: z.string().min(2, "Company name is required").max(160),
  legalName: z.string().min(2, "Legal name is required").max(200),
  primaryDomain: z.string().min(3, "Primary domain is required").max(160),
  allowedDomainsText: z.string().optional(),
  logoUrl: z.string().optional().nullable(),
  accentColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Valid 6-digit hex e.g. #2563eb"),
  dbHost: z.string().min(1),
  dbPort: z.number().int().positive(),
  dbName: z.string().regex(/^[a-zA-Z0-9_]{3,60}$/, "Alphanumeric & underscore only"),
  dbUser: z.string().min(1),
  dbPassword: z.string().optional(),
  enabledModules: z.array(z.string()).min(1, "Select at least 1 module"),
  status: z.enum(["PROVISIONING", "ACTIVE", "SUSPENDED", "ARCHIVED"]),
  autoProvisionDb: z.boolean(),
});

export type CompanyFormValues = z.infer<typeof companySchema>;

export interface CompanyRecord {
  id: string;
  code: string;
  name: string;
  legalName: string;
  slug: string;
  primaryDomain: string;
  allowedDomainsJson: string[] | null;
  logoUrl: string | null;
  accentColorHex: string;
  themePaletteJson: Record<string, unknown> | null;
  dbHost: string;
  dbPort: number;
  dbName: string;
  dbUser: string;
  enabledModulesJson: string[];
  status: "PROVISIONING" | "ACTIVE" | "SUSPENDED" | "ARCHIVED";
  createdAt: string;
  _count?: { userAssignments: number; scopedRoles: number };
}
