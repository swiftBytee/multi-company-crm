import { Request, Response, NextFunction } from "express";
import { AppError } from "../errors";

export type PermissionAction = "canView" | "canCreate" | "canEdit" | "canDelete" | "canApprove";

export function requirePermission(
  moduleCode: string,
  action: PermissionAction,
  options?: { allowClientPortal?: boolean }
) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.user) return next(new AppError(401, "Authentication required", "UNAUTHORIZED"));
      // Super Admin always holds full tenant permissions
      if (req.user.isSuperAdmin || req.user.activeRoleSlug === "super-admin") return next();
      // Branch/Company Admin holds CRUD permissions by default (canApprove remains explicit/SuperAdmin)
      if (req.user.activeRoleSlug === "admin" && action !== "canApprove") return next();
      // Client Portal users are explicitly row-scoped to linkedClientId on client-safe endpoints
      if (options?.allowClientPortal && req.user.linkedClientId) return next();

      const perm = await req.tenantDb.tenantRolePermission.findUnique({
        where: {
          masterRoleId_moduleCode: {
            masterRoleId: req.user.activeRoleId,
            moduleCode,
          },
        },
      });
      if (!perm || !perm[action]) {
        return next(new AppError(403, `Missing '${action}' permission for module '${moduleCode}'`, "PERMISSION_DENIED"));
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
