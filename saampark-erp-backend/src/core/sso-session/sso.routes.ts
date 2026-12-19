import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { env } from "../../config/env";
import { AppError } from "../../shared/errors";
import { signTenantToken } from "../../shared/jwt";
import { requireAuth } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { getOrCreateTenantPool, TenantInfo } from "../tenant-manager/poolManager";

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

    const permissions = await pool.prisma.tenantRolePermission.findMany({
      where: { masterRoleId: role.id },
    });

    return sendSuccess(res, {
      token,
      user: { ...tenantUser, linkedClientId },
      activeRole: role,
      company,
      permissions,
    }, "Tenant session established");
  })
);

router.get("/me", requireAuth, asyncHandler(async (req, res) => {
  const user = await req.tenantDb.tenantUserRef.findUnique({
    where: { id: req.user!.sub },
    include: { branchAccess: true, employeeProfile: true, partnerProfile: true },
  });
  const permissions = await req.tenantDb.tenantRolePermission.findMany({
    where: { masterRoleId: req.user!.activeRoleId },
  });
  return sendSuccess(res, { session: req.user, user, permissions, company: req.tenantInfo });
}));

router.post("/logout", asyncHandler(async (_req, res) => {
  res.clearCookie("saampark_tenant_token");
  return sendSuccess(res, { loggedOut: true });
}));

export default router;
