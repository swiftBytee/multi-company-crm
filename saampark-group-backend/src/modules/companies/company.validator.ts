import { z } from "zod";
import { CompanyStatus } from "@prisma/client";

export const createCompanySchema = z.object({
  code: z.string().min(2).max(20).transform((v) => v.toUpperCase().trim()),
  name: z.string().min(2).max(160),
  legalName: z.string().min(2).max(200),
  slug: z.string().min(2).max(80).optional(),
  primaryDomain: z.string().min(3).max(160),
  allowedDomains: z.array(z.string().min(3)).optional(),
  logoUrl: z.string().url().optional().or(z.string().startsWith("/uploads/")).nullable(),
  accentColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#2563eb"),
  themePaletteJson: z.record(z.unknown()).optional(),
  dbHost: z.string().default("127.0.0.1"),
  dbPort: z.coerce.number().int().positive().default(3306),
  dbName: z.string().regex(/^[a-zA-Z0-9_]{3,60}$/, "DB name must be alphanumeric/underscore only"),
  dbUser: z.string().min(1),
  dbPassword: z.string().default(""),
  enabledModules: z.array(z.string().min(2)).min(1),
  autoProvisionDb: z.boolean().default(false),
});

export const updateCompanySchema = z.object({
  name: z.string().min(2).max(160).optional(),
  legalName: z.string().min(2).max(200).optional(),
  primaryDomain: z.string().min(3).max(160).optional(),
  allowedDomains: z.array(z.string().min(3)).optional(),
  logoUrl: z.string().nullable().optional(),
  accentColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  themePaletteJson: z.record(z.unknown()).optional(),
  enabledModules: z.array(z.string()).optional(),
  status: z.nativeEnum(CompanyStatus).optional(),
});

export const resolveTenantSchema = z.object({
  domain: z.string().min(3),
});
