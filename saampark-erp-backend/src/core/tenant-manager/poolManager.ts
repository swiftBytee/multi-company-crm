import { PrismaClient } from "@prisma/client";
import { env } from "../../config/env";
import { AppError } from "../../shared/errors";

export interface TenantInfo {
  company: {
    id: string;
    code: string;
    name: string;
    legalName: string;
    slug: string;
    primaryDomain: string;
    logoUrl: string | null;
    accentColorHex: string;
    themePaletteJson: unknown;
    enabledModules: string[];
  };
  tenantDb: {
    host: string;
    port: number;
    name: string;
    user: string;
    password: string;
  };
}

interface PoolEntry {
  prisma: PrismaClient;
  info: TenantInfo["company"];
  dbUrl: string;
  lastUsedAt: number;
}

const domainCache = new Map<string, { entry: PoolEntry; cachedAt: number }>();
const poolByCompanyId = new Map<string, PoolEntry>();
const DOMAIN_CACHE_TTL_MS = 5 * 60 * 1000;

function normalizeDomain(raw: string): string {
  return raw.replace(/^https?:\/\//i, "").replace(/\/.*$/, "").trim().toLowerCase();
}

function buildMysqlUrl(db: TenantInfo["tenantDb"]): string {
  return `mysql://${encodeURIComponent(db.user)}:${encodeURIComponent(db.password)}@${db.host}:${db.port}/${db.name}?connection_limit=5`;
}

async function evictIfNeeded() {
  const now = Date.now();
  for (const [cid, entry] of poolByCompanyId.entries()) {
    if (now - entry.lastUsedAt > env.TENANT_POOL_IDLE_TTL_MS) {
      poolByCompanyId.delete(cid);
      await entry.prisma.$disconnect().catch(() => undefined);
    }
  }
  while (poolByCompanyId.size >= env.MAX_TENANT_POOLS) {
    let oldestId: string | null = null;
    let oldestTs = Infinity;
    for (const [cid, entry] of poolByCompanyId.entries()) {
      if (entry.lastUsedAt < oldestTs) {
        oldestTs = entry.lastUsedAt;
        oldestId = cid;
      }
    }
    if (!oldestId) break;
    const evicted = poolByCompanyId.get(oldestId);
    poolByCompanyId.delete(oldestId);
    if (evicted) await evicted.prisma.$disconnect().catch(() => undefined);
  }
}

export function getOrCreateTenantPool(tenant: TenantInfo): PoolEntry {
  const existing = poolByCompanyId.get(tenant.company.id);
  const url = buildMysqlUrl(tenant.tenantDb);
  if (existing && existing.dbUrl === url) {
    existing.lastUsedAt = Date.now();
    existing.info = tenant.company;
    return existing;
  }
  const prisma = new PrismaClient({
    datasources: { db: { url } },
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
  const entry: PoolEntry = { prisma, info: tenant.company, dbUrl: url, lastUsedAt: Date.now() };
  poolByCompanyId.set(tenant.company.id, entry);
  return entry;
}

export async function resolveTenantPoolByDomain(rawDomain: string): Promise<PoolEntry> {
  const domain = normalizeDomain(rawDomain);
  const cached = domainCache.get(domain);
  if (cached && Date.now() - cached.cachedAt < DOMAIN_CACHE_TTL_MS) {
    cached.entry.lastUsedAt = Date.now();
    return cached.entry;
  }

  // Query Control Plane server-to-server for tenant DB metadata
  let resp: Response;
  try {
    resp = await fetch(`${env.GROUP_API_URL}/api/companies/internal/resolve-tenant`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-sso-secret": env.INTERNAL_SSO_SECRET,
      },
      body: JSON.stringify({ domain }),
    });
  } catch {
    // Allow local fallback ONLY in development if Group API is offline
    if (env.NODE_ENV === "development" && domain === normalizeDomain(env.DEFAULT_TENANT_DOMAIN)) {
      const fallbackInfo: TenantInfo["company"] = {
        id: "dev-local-tech",
        code: "TECH",
        name: "Saampark Technology & Research PVT LTD",
        legalName: "Saampark Technology & Research Private Limited",
        slug: "saampark-tech",
        primaryDomain: domain,
        logoUrl: null,
        accentColorHex: "#2563eb",
        themePaletteJson: null,
        enabledModules: ["ALL"],
      };
      const existing = poolByCompanyId.get(fallbackInfo.id);
      if (existing) return existing;
      const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
      const entry: PoolEntry = { prisma, info: fallbackInfo, dbUrl: env.DATABASE_URL, lastUsedAt: Date.now() };
      poolByCompanyId.set(fallbackInfo.id, entry);
      domainCache.set(domain, { entry, cachedAt: Date.now() });
      return entry;
    }
    throw new AppError(502, `Cannot reach Group API at ${env.GROUP_API_URL}`, "GROUP_API_UNREACHABLE");
  }

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => null)) as { code?: string; message?: string } | null;
    throw new AppError(
      resp.status,
      errBody?.message || `Tenant lookup failed for '${domain}' (HTTP ${resp.status})`,
      errBody?.code || "TENANT_RESOLVE_FAILED"
    );
  }

  const json = (await resp.json()) as { success: boolean; data: TenantInfo };
  if (json.success && json.data) {
    await evictIfNeeded();
    const entry = getOrCreateTenantPool(json.data);
    domainCache.set(domain, { entry, cachedAt: Date.now() });
    return entry;
  }

  throw new AppError(404, `No active company configured for domain '${domain}'`, "TENANT_NOT_FOUND");
}

export async function warmupActiveTenantPools(): Promise<number> {
  try {
    const resp = await fetch(`${env.GROUP_API_URL}/api/companies/internal/active-tenants`, {
      headers: { "x-internal-sso-secret": env.INTERNAL_SSO_SECRET },
    });
    if (!resp.ok) return getAllActivePools().length;
    const json = (await resp.json()) as { success?: boolean; data?: TenantInfo[] };
    if (!json.success || !Array.isArray(json.data)) return getAllActivePools().length;
    for (const tenant of json.data) {
      await evictIfNeeded();
      const entry = getOrCreateTenantPool(tenant);
      const norm = normalizeDomain(tenant.company.primaryDomain);
      domainCache.set(norm, { entry, cachedAt: Date.now() });
    }
    return json.data.length;
  } catch {
    return getAllActivePools().length;
  }
}

export function getAllActivePools(): PoolEntry[] {
  return Array.from(poolByCompanyId.values());
}

export async function disconnectAllTenantPools() {
  for (const entry of poolByCompanyId.values()) {
    await entry.prisma.$disconnect().catch(() => undefined);
  }
  poolByCompanyId.clear();
  domainCache.clear();
}
