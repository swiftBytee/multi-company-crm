import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { MODULE_CODES } from "../../config/constants";
import { env } from "../../config/env";
import { AppError } from "../../shared/errors";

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
    include: { branchAccess: true, employeeProfile: { select: { id: true, employeeCode: true, employeeCategory: true, workMode: true } }, partnerProfile: { select: { id: true, partnerCode: true } } },
    orderBy: { fullName: "asc" },
  }));
}));

router.put("/users/:userId/branch-access", requireAdminOrSuperAdmin, validateBody(z.object({
  access: z.array(z.object({
    branchId: z.string().uuid(),
    subBranchId: z.string().uuid().optional().nullable(),
    isDefault: z.boolean().default(false),
  })),
})), asyncHandler(async (req, res) => {
  const userId = req.params.userId;
  await req.tenantDb.$transaction(async (tx) => {
    await tx.userBranchAccess.deleteMany({ where: { userId } });
    for (const a of req.body.access) {
      await tx.userBranchAccess.create({
        data: {
          userId,
          branchId: a.branchId,
          subBranchId: a.subBranchId ?? null,
          scopeKey: `${a.branchId}:${a.subBranchId ?? "ALL"}`,
          isDefault: a.isDefault,
        },
      });
    }
  });
  return sendSuccess(res, { updated: true }, "Branch access updated");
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
