import { CompanyStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../shared/errors";
import { decryptSecret, encryptSecret, slugify } from "../../shared/crypto";
import { logGroupAudit } from "../audit/audit.service";
import { provisionIsolatedTenantDatabase, testTenantDbConnection } from "./provisioner.service";

function normalizeHost(domain: string): string {
  return domain.replace(/^https?:\/\//i, "").replace(/\/.*$/, "").trim().toLowerCase();
}

function sanitizeCompany<T extends { dbPasswordEncrypted?: string }>(c: T) {
  const { dbPasswordEncrypted: _hidden, ...rest } = c;
  return rest;
}

export async function listCompanies() {
  const rows = await prisma.company.findMany({
    include: {
      _count: { select: { userAssignments: true, scopedRoles: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(sanitizeCompany);
}

export async function getCompanyById(id: string) {
  const company = await prisma.company.findUnique({
    where: { id },
    include: {
      _count: { select: { userAssignments: true, scopedRoles: true } },
    },
  });
  if (!company) throw new AppError(404, "Company not found");
  return sanitizeCompany(company);
}

export async function createCompany(
  input: {
    code: string;
    name: string;
    legalName: string;
    slug?: string;
    primaryDomain: string;
    allowedDomains?: string[];
    logoUrl?: string | null;
    accentColorHex: string;
    themePaletteJson?: Record<string, unknown>;
    dbHost: string;
    dbPort: number;
    dbName: string;
    dbUser: string;
    dbPassword: string;
    enabledModules: string[];
    autoProvisionDb: boolean;
  },
  actorUserId: string
) {
  const primaryDomain = normalizeHost(input.primaryDomain);
  const allowedDomains = Array.from(new Set([primaryDomain, ...(input.allowedDomains ?? []).map(normalizeHost)]));

  const company = await prisma.company.create({
    data: {
      code: input.code,
      name: input.name,
      legalName: input.legalName,
      slug: input.slug ? slugify(input.slug) : slugify(input.name),
      primaryDomain,
      allowedDomainsJson: allowedDomains,
      logoUrl: input.logoUrl ?? null,
      accentColorHex: input.accentColorHex,
      themePaletteJson: (input.themePaletteJson ?? { primaryHex: input.accentColorHex }) as Prisma.InputJsonValue,
      dbHost: input.dbHost,
      dbPort: input.dbPort,
      dbName: input.dbName,
      dbUser: input.dbUser,
      dbPasswordEncrypted: encryptSecret(input.dbPassword),
      enabledModulesJson: input.enabledModules,
      status: input.autoProvisionDb ? CompanyStatus.PROVISIONING : CompanyStatus.ACTIVE,
    },
  });

  if (input.autoProvisionDb) {
    await provisionIsolatedTenantDatabase({
      dbHost: input.dbHost,
      dbPort: input.dbPort,
      dbName: input.dbName,
      dbUser: input.dbUser,
      dbPassword: input.dbPassword,
    });
    await prisma.company.update({ where: { id: company.id }, data: { status: CompanyStatus.ACTIVE } });
  }

  await logGroupAudit({
    userId: actorUserId,
    action: input.autoProvisionDb ? "COMPANY_CREATE_AND_PROVISION" : "COMPANY_CREATE",
    entityType: "Company",
    entityId: company.id,
    description: `Registered company ${company.name} (${company.dbName})`,
  });

  return sanitizeCompany(company);
}

export async function updateCompany(id: string, input: Record<string, unknown>, actorUserId: string) {
  const data: Prisma.CompanyUpdateInput = {};
  if (typeof input.name === "string") data.name = input.name;
  if (typeof input.legalName === "string") data.legalName = input.legalName;
  if (typeof input.primaryDomain === "string") data.primaryDomain = normalizeHost(input.primaryDomain);
  if (Array.isArray(input.allowedDomains)) data.allowedDomainsJson = input.allowedDomains.map((d) => normalizeHost(String(d)));
  if ("logoUrl" in input) data.logoUrl = (input.logoUrl as string | null) ?? null;
  if (typeof input.accentColorHex === "string") data.accentColorHex = input.accentColorHex;
  if (input.themePaletteJson !== undefined) data.themePaletteJson = input.themePaletteJson as Prisma.InputJsonValue;
  if (Array.isArray(input.enabledModules)) data.enabledModulesJson = input.enabledModules;
  if (typeof input.status === "string") data.status = input.status as CompanyStatus;

  const updated = await prisma.company.update({ where: { id }, data });
  await logGroupAudit({
    userId: actorUserId,
    action: "COMPANY_UPDATE",
    entityType: "Company",
    entityId: id,
    description: `Updated company ${updated.code}`,
  });
  return sanitizeCompany(updated);
}

export async function provisionExistingCompany(id: string, actorUserId: string) {
  const company = await prisma.company.findUnique({ where: { id } });
  if (!company) throw new AppError(404, "Company not found");
  const result = await provisionIsolatedTenantDatabase({
    dbHost: company.dbHost,
    dbPort: company.dbPort,
    dbName: company.dbName,
    dbUser: company.dbUser,
    dbPassword: decryptSecret(company.dbPasswordEncrypted),
  });
  await prisma.company.update({ where: { id }, data: { status: CompanyStatus.ACTIVE } });
  await logGroupAudit({
    userId: actorUserId,
    action: "DB_PROVISION",
    entityType: "Company",
    entityId: id,
    description: `Provisioned tenant DB ${company.dbName}`,
  });
  return result;
}

export async function checkCompanyDb(id: string) {
  const company = await prisma.company.findUnique({ where: { id } });
  if (!company) throw new AppError(404, "Company not found");
  return testTenantDbConnection({
    dbHost: company.dbHost,
    dbPort: company.dbPort,
    dbName: company.dbName,
    dbUser: company.dbUser,
    dbPassword: decryptSecret(company.dbPasswordEncrypted),
  });
}

// Server-to-server tenant lookup used by saampark-erp-backend dynamic connection pool
export async function listActiveTenantsInternal() {
  const companies = await prisma.company.findMany({
    where: { status: CompanyStatus.ACTIVE },
    orderBy: { createdAt: "asc" },
  });
  return companies.map((c) => ({
    company: {
      id: c.id,
      code: c.code,
      name: c.name,
      legalName: c.legalName,
      slug: c.slug,
      primaryDomain: c.primaryDomain,
      logoUrl: c.logoUrl,
      accentColorHex: c.accentColorHex,
      themePaletteJson: c.themePaletteJson,
      enabledModules: c.enabledModulesJson,
    },
    tenantDb: {
      host: c.dbHost,
      port: c.dbPort,
      name: c.dbName,
      user: c.dbUser,
      password: decryptSecret(c.dbPasswordEncrypted),
    },
  }));
}

export async function resolveTenantByDomain(domain: string) {
  const host = normalizeHost(domain);
  const companies = await prisma.company.findMany({
    where: { status: CompanyStatus.ACTIVE },
  });

  const matched = companies.find((c) => {
    if (normalizeHost(c.primaryDomain) === host) return true;
    const aliases = Array.isArray(c.allowedDomainsJson) ? (c.allowedDomainsJson as string[]) : [];
    return aliases.some((a) => normalizeHost(a) === host);
  });

  if (!matched) {
    throw new AppError(404, `No active company registered for domain '${host}'`, "TENANT_NOT_FOUND");
  }

  return {
    company: {
      id: matched.id,
      code: matched.code,
      name: matched.name,
      legalName: matched.legalName,
      slug: matched.slug,
      primaryDomain: matched.primaryDomain,
      logoUrl: matched.logoUrl,
      accentColorHex: matched.accentColorHex,
      themePaletteJson: matched.themePaletteJson,
      enabledModules: matched.enabledModulesJson,
    },
    tenantDb: {
      host: matched.dbHost,
      port: matched.dbPort,
      name: matched.dbName,
      user: matched.dbUser,
      password: decryptSecret(matched.dbPasswordEncrypted),
    },
  };
}
