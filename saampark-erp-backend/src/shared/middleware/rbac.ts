import { Request, Response, NextFunction } from "express";
import { AppError } from "../errors";
import { getPresetMatrixForRole } from "../../core/rbac/rolePresets";

export type PermissionAction = "canView" | "canCreate" | "canEdit" | "canDelete" | "canApprove";

export function requirePermission(
  moduleCode: string,
  action: PermissionAction,
  options?: { allowClientPortal?: boolean }
) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.user) return next(new AppError(401, "Authentication required", "UNAUTHORIZED"));

      // Super Admin always holds unrestricted tenant permissions
      if (req.user.isSuperAdmin || req.user.activeRoleSlug === "super-admin") return next();

      // Client Portal users are explicitly row-scoped to linkedClientId on client-safe endpoints
      if (options?.allowClientPortal && req.user.linkedClientId) return next();

      // 1. Check per-user explicit override FIRST (supports Force Grant & Force Revoke!)
      const userOverride = await req.tenantDb.tenantUserPermissionOverride.findUnique({
        where: {
          userId_moduleCode: {
            userId: req.user.sub,
            moduleCode,
          },
        },
      });
      if (userOverride && userOverride[action] !== null && userOverride[action] !== undefined) {
        if (userOverride[action]) return next();
        return next(
          new AppError(403, `Custom access policy restricts '${action}' on '${moduleCode}'`, "PERMISSION_DENIED")
        );
      }

      // 2. Check TenantRolePermission saved in DB
      const rolePerm = await req.tenantDb.tenantRolePermission.findUnique({
        where: {
          masterRoleId_moduleCode: {
            masterRoleId: req.user.activeRoleId,
            moduleCode,
          },
        },
      });
      if (rolePerm) {
        if (rolePerm[action]) return next();
        return next(
          new AppError(403, `Missing '${action}' permission for module '${moduleCode}'`, "PERMISSION_DENIED")
        );
      }

      // 3. Fallback to built-in fixed Role Preset for this roleSlug (e.g. admin, developer, digital-marketer)
      const preset = getPresetMatrixForRole(req.user.activeRoleSlug).find((m) => m.moduleCode === moduleCode);
      if (preset && preset[action]) return next();

      return next(
        new AppError(403, `Missing '${action}' permission for module '${moduleCode}'`, "PERMISSION_DENIED")
      );
    } catch (err) {
      return next(err);
    }
  };
}
