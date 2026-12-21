import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { MODULE_CODES } from "../../config/constants";
import { env } from "../../config/env";
import { AppError } from "../../shared/errors";
import { getPresetCatalog, getPresetMatrixForRole } from "./rolePresets";

const router = Router();
router.use(requireAuth);

// Live active roles for this company (GLOBAL + COMPANY_SPECIFIC) from Group Control Plane
router.get("/roles", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const companyId = req.tenantInfo?.id;
  if (!companyId || companyId === "dev-local-tech") {
    return sendSuccess(res, [], "Group API not connected in offline fallback");
  }
  const resp = await fetch(`${env.GROUP_API_URL}/api/roles/internal/by-company/${encodeURIComponent(companyId)}`, {
    headers: { "x-internal-sso-secret": env.INTERNAL_SSO_SECRET },
  });
  const json = (await resp.json().catch(() => null)) as { success?: boolean; data?: unknown; message?: string } | null;
  if (!resp.ok || !json?.success) {
    throw new AppError(resp.status || 502, json?.message || "Failed to fetch roles from Group Control Plane", "ROLE_SYNC_FAILED");
  }
  return sendSuccess(res, json.data, "Active company roles fetched");
}));

router.get("/modules", asyncHandler(async (_req, res) => sendSuccess(res, MODULE_CODES)));

router.get("/presets", requireAdminOrSuperAdmin, asyncHandler(async (_req, res) => {
  return sendSuccess(res, getPresetCatalog(), "Role permission presets fetched");
}));

router.post("/permissions/:masterRoleId/apply-preset", requireAdminOrSuperAdmin, validateBody(z.object({
  roleSlug: z.string().min(2),
})), asyncHandler(async (req, res) => {
  const masterRoleId = req.params.masterRoleId;
  const presetMatrix = getPresetMatrixForRole(req.body.roleSlug);
  const saved = await req.tenantDb.$transaction(
    presetMatrix.map((p) =>
      req.tenantDb.tenantRolePermission.upsert({
        where: { masterRoleId_moduleCode: { masterRoleId, moduleCode: p.moduleCode } },
        update: {
          canView: p.canView,
          canCreate: p.canCreate,
          canEdit: p.canEdit,
          canDelete: p.canDelete,
          canApprove: p.canApprove,
        },
        create: { masterRoleId, ...p },
      })
    )
  );
  return sendSuccess(res, saved, `Applied '${req.body.roleSlug}' preset across ${saved.length} modules`);
}));

router.get("/permissions/:masterRoleId", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.tenantRolePermission.findMany({ where: { masterRoleId: req.params.masterRoleId } }));
}));

router.put("/permissions/:masterRoleId", requireAdminOrSuperAdmin, validateBody(z.object({
  permissions: z.array(z.object({
    moduleCode: z.string().min(2),
    canView: z.boolean(),
    canCreate: z.boolean(),
    canEdit: z.boolean(),
    canDelete: z.boolean(),
    canApprove: z.boolean(),
  })),
})), asyncHandler(async (req, res) => {
  const masterRoleId = req.params.masterRoleId;
  const saved = await req.tenantDb.$transaction(
    req.body.permissions.map((p: { moduleCode: string; canView: boolean; canCreate: boolean; canEdit: boolean; canDelete: boolean; canApprove: boolean }) =>
      req.tenantDb.tenantRolePermission.upsert({
        where: { masterRoleId_moduleCode: { masterRoleId, moduleCode: p.moduleCode } },
        update: p,
        create: { masterRoleId, ...p },
      })
    )
  );
  return sendSuccess(res, saved, "Role permissions updated");
}));

router.get("/users", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.tenantUserRef.findMany({
    include: {
      branchAccess: {
        include: {
          branch: { select: { id: true, branchCode: true, name: true } },
          subBranch: { select: { id: true, subBranchCode: true, name: true } },
        },
        orderBy: [{ isDefault: "desc" }],
      },
      employeeProfile: { select: { id: true, employeeCode: true, employeeCategory: true, workMode: true, branchId: true, subBranchId: true } },
      partnerProfile: { select: { id: true, partnerCode: true } },
      _count: { select: { permissionOverrides: true } },
    },
    orderBy: { fullName: "asc" },
  }));
}));

router.get("/users/:userId/branch-access", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.userBranchAccess.findMany({
    where: { userId: req.params.userId },
    include: {
      branch: { select: { id: true, branchCode: true, name: true } },
      subBranch: { select: { id: true, subBranchCode: true, name: true } },
    },
    orderBy: [{ isDefault: "desc" }],
  });
  return sendSuccess(res, rows, "User branch access fetched");
}));

router.put("/users/:userId/branch-access", requireAdminOrSuperAdmin, validateBody(z.object({
  access: z.array(z.object({
    branchId: z.string().uuid(),
    subBranchId: z.string().uuid().optional().nullable(),
    isDefault: z.boolean().default(false),
  })),
})), asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const user = await req.tenantDb.tenantUserRef.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, "Tenant user not found");

  const dedupedMap = new Map<string, { branchId: string; subBranchId: string | null; isDefault: boolean }>();
  for (const raw of req.body.access as Array<{ branchId: string; subBranchId?: string | null; isDefault?: boolean }>) {
    const subId = raw.subBranchId || null;
    if (subId) {
      const sb = await req.tenantDb.subBranch.findUnique({ where: { id: subId }, select: { branchId: true } });
      if (!sb || sb.branchId !== raw.branchId) {
        throw new AppError(400, "Selected sub-branch does not belong to the chosen branch", "INVALID_SUB_BRANCH_SCOPE");
      }
    }
    const key = `${raw.branchId}:${subId ?? "ALL"}`;
    dedupedMap.set(key, { branchId: raw.branchId, subBranchId: subId, isDefault: Boolean(raw.isDefault) });
  }

  const normalized = Array.from(dedupedMap.values());
  if (normalized.length > 0) {
    let defaultSeen = false;
    for (const item of normalized) {
      if (item.isDefault && !defaultSeen) {
        defaultSeen = true;
      } else {
        item.isDefault = false;
      }
    }
    if (!defaultSeen) normalized[0].isDefault = true;
  }

  const saved = await req.tenantDb.$transaction(async (tx) => {
    await tx.userBranchAccess.deleteMany({ where: { userId } });
    for (const a of normalized) {
      await tx.userBranchAccess.create({
        data: {
          userId,
          branchId: a.branchId,
          subBranchId: a.subBranchId,
          scopeKey: `${a.branchId}:${a.subBranchId ?? "ALL"}`,
          isDefault: a.isDefault,
        },
      });
    }
    return tx.userBranchAccess.findMany({
      where: { userId },
      include: {
        branch: { select: { id: true, branchCode: true, name: true } },
        subBranch: { select: { id: true, subBranchCode: true, name: true } },
      },
      orderBy: [{ isDefault: "desc" }],
    });
  });
  return sendSuccess(res, saved, normalized.length === 0 ? "Cleared branch restrictions (Company-Wide access)" : `Saved ${normalized.length} branch access scope(s)`);
}));

// Per-User Custom Permission Overrides (Tri-State: null = Inherit from Role, true = Grant, false = Revoke)
router.get("/users/:userId/permission-overrides", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.tenantUserPermissionOverride.findMany({
    where: { userId: req.params.userId },
    orderBy: { moduleCode: "asc" },
  });
  return sendSuccess(res, rows, "User custom permission overrides fetched");
}));

router.put("/users/:userId/permission-overrides", requireAdminOrSuperAdmin, validateBody(z.object({
  overrides: z.array(z.object({
    moduleCode: z.string().min(2),
    canView: z.boolean().nullable().optional(),
    canCreate: z.boolean().nullable().optional(),
    canEdit: z.boolean().nullable().optional(),
    canDelete: z.boolean().nullable().optional(),
    canApprove: z.boolean().nullable().optional(),
  })),
})), asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  const user = await req.tenantDb.tenantUserRef.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, "Tenant user not found");

  const activeOverrides = (req.body.overrides as Array<{
    moduleCode: string;
    canView?: boolean | null;
    canCreate?: boolean | null;
    canEdit?: boolean | null;
    canDelete?: boolean | null;
    canApprove?: boolean | null;
  }>).filter(
    (o) =>
      o.canView !== null && o.canView !== undefined ||
      o.canCreate !== null && o.canCreate !== undefined ||
      o.canEdit !== null && o.canEdit !== undefined ||
      o.canDelete !== null && o.canDelete !== undefined ||
      o.canApprove !== null && o.canApprove !== undefined
  );

  const saved = await req.tenantDb.$transaction(async (tx) => {
    await tx.tenantUserPermissionOverride.deleteMany({ where: { userId } });
    for (const o of activeOverrides) {
      await tx.tenantUserPermissionOverride.create({
        data: {
          userId,
          moduleCode: o.moduleCode,
          canView: o.canView ?? null,
          canCreate: o.canCreate ?? null,
          canEdit: o.canEdit ?? null,
          canDelete: o.canDelete ?? null,
          canApprove: o.canApprove ?? null,
        },
      });
    }
    return tx.tenantUserPermissionOverride.findMany({
      where: { userId },
      orderBy: { moduleCode: "asc" },
    });
  });

  return sendSuccess(
    res,
    saved,
    saved.length === 0 ? "Cleared custom overrides (User inherits role preset)" : `Saved ${saved.length} custom module override(s)`
  );
}));

router.get("/teams", asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.team.findMany({
    include: { members: { include: { user: { select: { id: true, fullName: true, email: true } } } } },
    orderBy: { name: "asc" },
  }));
}));

router.post("/teams", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid().optional().nullable(),
  name: z.string().min(2),
  description: z.string().optional(),
  memberIds: z.array(z.string().uuid()).optional(),
  leadUserId: z.string().uuid().optional(),
})), asyncHandler(async (req, res) => {
  const team = await req.tenantDb.team.create({
    data: {
      branchId: req.body.branchId ?? null,
      name: req.body.name,
      description: req.body.description,
      members: req.body.memberIds?.length
        ? {
            create: req.body.memberIds.map((uid: string) => ({
              userId: uid,
              isLead: uid === req.body.leadUserId,
            })),
          }
        : undefined,
    },
    include: { members: true },
  });
  return sendSuccess(res, team, "Team created", 201);
}));

export default router;
