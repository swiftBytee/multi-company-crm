import { Request, Response, NextFunction } from "express";
import { PrismaClient } from "@prisma/client";
import { env } from "../../config/env";
import { resolveTenantPoolByDomain, TenantInfo } from "../../core/tenant-manager/poolManager";

declare global {
  namespace Express {
    interface Request {
      tenantDb: PrismaClient;
      tenantInfo: TenantInfo["company"];
      tenantDomain: string;
    }
  }
}

export async function tenantResolver(req: Request, _res: Response, next: NextFunction) {
  try {
    const headerDomain = req.headers["x-tenant-domain"];
    const originHeader = req.headers.origin;
    const rawDomain =
      (typeof headerDomain === "string" && headerDomain.trim()) ||
      (typeof originHeader === "string" && originHeader.trim()) ||
      req.headers.host ||
      env.DEFAULT_TENANT_DOMAIN;

    const pool = await resolveTenantPoolByDomain(rawDomain);
    req.tenantDb = pool.prisma;
    req.tenantInfo = pool.info;
    req.tenantDomain = rawDomain.replace(/^https?:\/\//i, "").replace(/\/.*$/, "").trim().toLowerCase();
    return next();
  } catch (err) {
    return next(err);
  }
}
