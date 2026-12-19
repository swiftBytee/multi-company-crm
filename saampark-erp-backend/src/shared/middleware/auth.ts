import { Request, Response, NextFunction } from "express";
import { verifyTenantToken, TenantSessionPayload } from "../jwt";
import { AppError } from "../errors";

declare global {
  namespace Express {
    interface Request {
      user?: TenantSessionPayload;
    }
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const cookieToken = req.cookies?.saampark_tenant_token as string | undefined;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : cookieToken;

  if (!token) {
    return next(new AppError(401, "Authentication required", "UNAUTHORIZED"));
  }
  try {
    const decoded = verifyTenantToken(token);
    if (req.tenantInfo && req.tenantInfo.id !== "dev-local-tech" && decoded.companyId !== req.tenantInfo.id) {
      return next(new AppError(403, "Session token does not belong to this company domain", "TENANT_MISMATCH"));
    }
    req.user = decoded;
    return next();
  } catch {
    return next(new AppError(401, "Invalid or expired tenant session", "TOKEN_INVALID"));
  }
}

export function requireSuperAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new AppError(401, "Authentication required", "UNAUTHORIZED"));
  if (!req.user.isSuperAdmin && req.user.activeRoleSlug !== "super-admin") {
    return next(new AppError(403, "Super Admin approval/access required", "SUPER_ADMIN_ONLY"));
  }
  return next();
}

export function requireAdminOrSuperAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new AppError(401, "Authentication required", "UNAUTHORIZED"));
  const allowed = req.user.isSuperAdmin || ["super-admin", "admin"].includes(req.user.activeRoleSlug);
  if (!allowed) {
    return next(new AppError(403, "Admin or Super Admin access required", "ADMIN_ONLY"));
  }
  return next();
}
