import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { env } from "../../config/env";
import { AppError } from "../../shared/errors";
import { signTenantToken } from "../../shared/jwt";
import { verifyPassword } from "../../shared/crypto";
import { requireAuth } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { getOrCreateTenantPool, TenantInfo } from "../tenant-manager/poolManager";
import { resolveEffectivePermissions } from "../rbac/rolePresets";

const router = Router();

router.post(
  "/callback",
  validateBody(z.object({ code: z.string().min(16), domain: z.string().optional() })),
  asyncHandler(async (req, res) => {
    const domain = (req.body.domain || req.tenantDomain).replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase();

    const resp = await fetch(`${env.GROUP_API_URL}/api/auth/sso/exchange`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-sso-secret": env.INTERNAL_SSO_SECRET,
      },
      body: JSON.stringify({ code: req.body.code, domain }),
    });

    const json = (await resp.json()) as {
      success: boolean;
      message?: string;
      data?: TenantInfo & {
        user: { id: string; fullName: string; email: string; phone?: string | null; avatarUrl?: string | null; isSuperAdmin: boolean };
        role: { id: string; name: string; slug: string };
      };
    };

    if (!resp.ok || !json.success || !json.data) {
      throw new AppError(401, json.message || "SSO verification failed", "SSO_EXCHANGE_FAILED");
    }

    const { user, role, company, tenantDb } = json.data;
    const pool = getOrCreateTenantPool({ company, tenantDb });

    // Upsert local TenantUserRef (since MySQL cannot cross-DB FK)
    const tenantUser = await pool.prisma.tenantUserRef.upsert({
      where: { masterUserId: user.id },
      update: {
        fullName: user.fullName,
        email: user.email,
        phone: user.phone ?? null,
        avatarUrl: user.avatarUrl ?? null,
        isSuperAdmin: user.isSuperAdmin,
        isActive: true,
      },
      create: {
        masterUserId: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone ?? null,
        avatarUrl: user.avatarUrl ?? null,
        isSuperAdmin: user.isSuperAdmin,
        isActive: true,
      },
    });

    // If logging in with Clients portal role, auto-link matching Client by email if unlinked
    let linkedClientId = tenantUser.linkedClientId;
    if (role.slug === "clients" && !linkedClientId) {
      const client = await pool.prisma.client.findFirst({ where: { email: user.email, deletedAt: null } });
      if (client) {
        await pool.prisma.tenantUserRef.update({ where: { id: tenantUser.id }, data: { linkedClientId: client.id } });
        linkedClientId = client.id;
      }
    }

    const token = signTenantToken({
      sub: tenantUser.id,
      masterUserId: user.id,
      email: user.email,
      fullName: user.fullName,
      isSuperAdmin: user.isSuperAdmin,
      linkedClientId,
      companyId: company.id,
      companyCode: company.code,
      domain,
      activeRoleId: role.id,
      activeRoleName: role.name,
      activeRoleSlug: role.slug,
      enabledModules: company.enabledModules,
    });

    res.cookie("saampark_tenant_token", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
      maxAge: 12 * 60 * 60 * 1000,
    });

    const [permissions, branchAccess] = await Promise.all([
      resolveEffectivePermissions(pool.prisma, {
        userId: tenantUser.id,
        activeRoleId: role.id,
        activeRoleSlug: role.slug,
        isSuperAdmin: user.isSuperAdmin,
      }),
      pool.prisma.userBranchAccess.findMany({
        where: { userId: tenantUser.id },
        include: {
          branch: { select: { id: true, branchCode: true, name: true } },
          subBranch: { select: { id: true, subBranchCode: true, name: true } },
        },
        orderBy: [{ isDefault: "desc" }],
      }),
    ]);

    return sendSuccess(res, {
      token,
      user: { ...tenantUser, linkedClientId, branchAccess },
      activeRole: role,
      company,
      permissions,
    }, "Tenant session established");
  })
);

router.get("/me", requireAuth, asyncHandler(async (req, res) => {
  const user = await req.tenantDb.tenantUserRef.findUnique({
    where: { id: req.user!.sub },
    include: {
      branchAccess: {
        include: {
          branch: { select: { id: true, branchCode: true, name: true } },
          subBranch: { select: { id: true, subBranchCode: true, name: true } },
        },
        orderBy: [{ isDefault: "desc" }],
      },
      employeeProfile: true,
      partnerProfile: true,
    },
  });
  const permissions = await resolveEffectivePermissions(req.tenantDb, {
    userId: req.user!.sub,
    activeRoleId: req.user!.activeRoleId,
    activeRoleSlug: req.user!.activeRoleSlug,
    isSuperAdmin: req.user!.isSuperAdmin,
  });
  return sendSuccess(res, { session: req.user, user, permissions, company: req.tenantInfo });
}));

router.post(
  "/client-login",
  validateBody(z.object({ email: z.string().email(), password: z.string().min(4) })),
  asyncHandler(async (req, res) => {
    const email = String(req.body.email).trim().toLowerCase();
    const client = await req.tenantDb.client.findFirst({
      where: { email, deletedAt: null, portalEnabled: true },
    });
    if (!client || !verifyPassword(req.body.password, client.portalPasswordHash)) {
      throw new AppError(401, "Invalid client portal email or password", "CLIENT_LOGIN_FAILED");
    }

    const masterKey = `client:${client.id}`;
    const tenantUser = await req.tenantDb.tenantUserRef.upsert({
      where: { masterUserId: masterKey },
      update: {
        fullName: client.primaryContact || client.companyName,
        email,
        phone: client.phone,
        linkedClientId: client.id,
        isActive: true,
      },
      create: {
        masterUserId: masterKey,
        fullName: client.primaryContact || client.companyName,
        email,
        phone: client.phone,
        linkedClientId: client.id,
        isSuperAdmin: false,
        isActive: true,
      },
    });

    const role = { id: "client-portal-role", name: "Client Portal", slug: "clients" };
    const company = req.tenantInfo;
    const token = signTenantToken({
      sub: tenantUser.id,
      masterUserId: masterKey,
      email,
      fullName: tenantUser.fullName,
      isSuperAdmin: false,
      linkedClientId: client.id,
      companyId: company.id,
      companyCode: company.code,
      domain: req.tenantDomain,
      activeRoleId: role.id,
      activeRoleName: role.name,
      activeRoleSlug: role.slug,
      enabledModules: company.enabledModules,
    });

    res.cookie("saampark_tenant_token", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
      maxAge: 12 * 60 * 60 * 1000,
    });

    const permissions = await resolveEffectivePermissions(req.tenantDb, {
      userId: tenantUser.id,
      activeRoleId: role.id,
      activeRoleSlug: role.slug,
      isSuperAdmin: false,
    });

    return sendSuccess(res, {
      token,
      user: { ...tenantUser, linkedClientId: client.id, branchAccess: [] },
      activeRole: role,
      company,
      permissions,
    }, "Client portal session established");
  })
);

router.post("/logout", asyncHandler(async (_req, res) => {
  res.clearCookie("saampark_tenant_token");
  return sendSuccess(res, { loggedOut: true });
}));

export default router;
