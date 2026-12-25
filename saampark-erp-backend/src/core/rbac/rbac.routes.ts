import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { createUploader } from "../../shared/middleware/upload";
import { validateBody } from "../../shared/middleware/validate";
import * as rbacController from "./rbac.controller";

const router = Router();
const kycUploader = createUploader("hr-docs");

router.use(requireAuth);

router.get("/roles", requirePermission("USERS", "canView"), rbacController.listRoles);

router.get("/modules", rbacController.listModules);

router.get("/presets", requireAdminOrSuperAdmin, rbacController.listPresets);

router.post("/permissions/:masterRoleId/apply-preset", requireAdminOrSuperAdmin, validateBody(z.object({
  roleSlug: z.string().min(2),
})), rbacController.createPermissionsApplyPreset);

router.get("/permissions/:masterRoleId", requireAdminOrSuperAdmin, rbacController.getPermissionsById);

router.put("/permissions/:masterRoleId", requireAdminOrSuperAdmin, validateBody(z.object({
  permissions: z.array(z.object({
    moduleCode: z.string().min(2),
    canView: z.boolean(),
    canCreate: z.boolean(),
    canEdit: z.boolean(),
    canDelete: z.boolean(),
    canApprove: z.boolean(),
  })),
})), rbacController.upsertPermissions);

router.get("/users", rbacController.listUsers);
router.post("/users/sync", requireAdminOrSuperAdmin, rbacController.syncUsersFromGroup);
router.post("/users", requirePermission("USERS", "canCreate"), kycUploader.fields([{ name: "panDoc", maxCount: 1 }, { name: "aadhaarDoc", maxCount: 1 }, { name: "bankProofDoc", maxCount: 1 }, { name: "photoDoc", maxCount: 1 }]), rbacController.createUserWithKyc);
router.post("/users/:userId/resubmit", requirePermission("USERS", "canCreate"), kycUploader.fields([{ name: "panDoc", maxCount: 1 }, { name: "aadhaarDoc", maxCount: 1 }, { name: "bankProofDoc", maxCount: 1 }, { name: "photoDoc", maxCount: 1 }]), rbacController.resubmitUserWithKyc);

router.get("/users/:userId/branch-access", requireAdminOrSuperAdmin, rbacController.getUsersBranchAccess);

router.put("/users/:userId/branch-access", requireAdminOrSuperAdmin, validateBody(z.object({
  access: z.array(z.object({
    branchId: z.string().uuid(),
    subBranchId: z.string().uuid().optional().nullable(),
    isDefault: z.boolean().default(false),
  })),
})), rbacController.upsertUsersBranchAccess);

// Per-User Custom Permission Overrides (Tri-State: null = Inherit from Role, true = Grant, false = Revoke)
router.get("/users/:userId/permission-overrides", requireAdminOrSuperAdmin, rbacController.getUsersPermissionOverrides);

router.put("/users/:userId/permission-overrides", requireAdminOrSuperAdmin, validateBody(z.object({
  overrides: z.array(z.object({
    moduleCode: z.string().min(2),
    canView: z.boolean().nullable().optional(),
    canCreate: z.boolean().nullable().optional(),
    canEdit: z.boolean().nullable().optional(),
    canDelete: z.boolean().nullable().optional(),
    canApprove: z.boolean().nullable().optional(),
  })),
})), rbacController.upsertUsersPermissionOverrides);

router.get("/teams", rbacController.listTeams);

router.post("/teams", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid().optional().nullable(),
  name: z.string().min(2),
  description: z.string().optional(),
  memberIds: z.array(z.string().uuid()).optional(),
  leadUserId: z.string().uuid().optional(),
})), rbacController.createTeams);

export default router;
