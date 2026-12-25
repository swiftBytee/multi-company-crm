import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { env } from "../../config/env";
import { AppError } from "../../shared/errors";
import { signTenantToken } from "../../shared/jwt";
import { verifyPassword } from "../../shared/crypto";
import { getOrCreateTenantPool, TenantInfo } from "../tenant-manager/poolManager";
import { resolveEffectivePermissions } from "../rbac/rolePresets";
import { syncWhatsappContactWithTags, type TagSpec } from "../whatsapp/whatsappPanelSync.service";

export const getCompanyBranding = asyncHandler(async (req, res) => {
  const [settings, theme] = await Promise.all([
    req.tenantDb.companyGeneralSetting.findFirst({
      select: { companyName: true, legalName: true, tagline: true, logoUrl: true, primaryEmail: true, primaryPhone: true },
    }),
    req.tenantDb.themePaletteConfig.findFirst({
      where: { scopeKey: "COMPANY" },
      select: { primaryHex: true, accentHex: true, sidebarBgHex: true },
    }),
  ]);
  return sendSuccess(res, {
    companyId: req.tenantInfo?.id,
    companyCode: req.tenantInfo?.code,
    companyName: settings?.companyName || req.tenantInfo?.name || "Saampark ERP",
    legalName: settings?.legalName || req.tenantInfo?.name || "Saampark ERP",
    tagline: settings?.tagline || "Enterprise CRM, Projects, Billing & HRMS",
    logoUrl: settings?.logoUrl || null,
    domain: req.tenantDomain,
    primaryColor: theme?.primaryHex || "#2563eb",
  });
});

export const loginDirect = asyncHandler(async (req, res) => {
  const email = String(req.body.email).trim().toLowerCase();
  const password = String(req.body.password);
  const domain = (req.body.domain || req.tenantDomain)
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .toLowerCase();

  const localDraft = await req.tenantDb.tenantUserRef.findFirst({
    where: { email },
    select: { id: true, masterUserId: true, isActive: true, profileStatus: true },
  });
  if (localDraft && localDraft.masterUserId.startsWith("pending:")) {
    throw new AppError(403, "Your account is pending Super Admin KYC approval. You will receive an email once activated.", "ACCOUNT_PENDING_APPROVAL");
  }
  if (localDraft && (!localDraft.isActive || localDraft.profileStatus === "SUSPENDED")) {
    throw new AppError(403, "Your account is inactive or suspended in this company. Contact your administrator.", "ACCOUNT_INACTIVE");
  }

  let resp: Response;
  try {
    resp = await fetch(`${env.GROUP_API_URL}/api/auth/internal/company-login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-sso-secret": env.INTERNAL_SSO_SECRET,
      },
      body: JSON.stringify({ email, password, domain }),
    });
  } catch (err) {
    throw new AppError(502, `Authentication service unreachable (${err instanceof Error ? err.message : "network error"})`, "GROUP_AUTH_UNREACHABLE");
  }

  const json = (await resp.json().catch(() => null)) as {
    success?: boolean;
    message?: string;
    data?: TenantInfo & {
      user: { id: string; fullName: string; email: string; phone?: string | null; dateOfBirth?: string | null; avatarUrl?: string | null; isSuperAdmin: boolean };
      role: { id: string; name: string; slug: string };
    };
  } | null;

  if (!resp.ok || !json?.success || !json.data) {
    throw new AppError(resp.status === 403 ? 403 : 401, json?.message || "Invalid email or password", "DIRECT_LOGIN_FAILED");
  }

  const { user, role, company, tenantDb } = json.data;
  const pool = getOrCreateTenantPool({ company, tenantDb });

  const tenantUser = await pool.prisma.tenantUserRef.upsert({
    where: { masterUserId: user.id },
    update: {
      fullName: user.fullName,
      email: user.email,
      phone: user.phone ?? null,
      ...(user.dateOfBirth ? { dateOfBirth: new Date(user.dateOfBirth) } : {}),
      avatarUrl: user.avatarUrl ?? undefined,
      isSuperAdmin: user.isSuperAdmin,
      isActive: true,
    },
    create: {
      masterUserId: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone ?? null,
      dateOfBirth: user.dateOfBirth ? new Date(user.dateOfBirth) : null,
      avatarUrl: user.avatarUrl ?? null,
      isSuperAdmin: user.isSuperAdmin,
      isActive: true,
    },
  });

  let linkedClientId = tenantUser.linkedClientId;
  if (role.slug === "clients" && !linkedClientId) {
    const client = await pool.prisma.client.findFirst({ where: { email: user.email, deletedAt: null } });
    if (client) {
      await pool.prisma.tenantUserRef.update({ where: { id: tenantUser.id }, data: { linkedClientId: client.id } });
      linkedClientId = client.id;
    }
  }

  const waUserTags: TagSpec[] = [{ name: "Team Member", color: "#6366f1" }];
  if (user.isSuperAdmin) waUserTags.push({ name: "Super Admin", color: "#ec4899" });
  if (role?.name) {
    if (role.name.toLowerCase().includes("admin") && !user.isSuperAdmin) {
      waUserTags.push({ name: "Admin", color: "#8b5cf6" });
    }
    waUserTags.push({ name: `Role: ${role.name}`, color: "#0ea5e9" });
  }
  if (user.phone) {
    void syncWhatsappContactWithTags({
      phone: user.phone,
      name: user.fullName,
      email: user.email,
      company: company.name || "Saampark Team",
      addTags: waUserTags,
    });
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

  return sendSuccess(
    res,
    { token, user: { ...tenantUser, linkedClientId, branchAccess }, activeRole: role, company, permissions },
    "Direct company login successful"
  );
});

export const callback = asyncHandler(async (req, res) => {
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

    const waUserTags: TagSpec[] = [{ name: "Team Member", color: "#6366f1" }];
    if (user.isSuperAdmin) waUserTags.push({ name: "Super Admin", color: "#ec4899" });
    if (role?.name) {
      if (role.name.toLowerCase().includes("admin") && !user.isSuperAdmin) {
        waUserTags.push({ name: "Admin", color: "#8b5cf6" });
      }
      waUserTags.push({ name: `Role: ${role.name}`, color: "#0ea5e9" });
    }
    if (user.phone) {
      void syncWhatsappContactWithTags({
        phone: user.phone,
        name: user.fullName,
        email: user.email,
        company: company.name || "Saampark Team",
        addTags: waUserTags,
      });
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
  });

export const listMe = asyncHandler(async (req, res) => {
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
});

export const loginClient = asyncHandler(async (req, res) => {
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
  });

export const logout = asyncHandler(async (_req, res) => {
  res.clearCookie("saampark_tenant_token");
  return sendSuccess(res, { loggedOut: true });
});

export const issueGroupHandoff = asyncHandler(async (req, res) => {
  if (!req.user?.masterUserId || req.user.masterUserId.startsWith("client:") || req.user.masterUserId.startsWith("pending:")) {
    throw new AppError(403, "Group Control Plane handoff is only available for Group-linked staff accounts");
  }
  let resp: Response;
  try {
    resp = await fetch(`${env.GROUP_API_URL}/api/auth/internal/group-handoff`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-sso-secret": env.INTERNAL_SSO_SECRET,
      },
      body: JSON.stringify({ masterUserId: req.user.masterUserId }),
    });
  } catch (err) {
    throw new AppError(502, `Group Control Plane unreachable (${err instanceof Error ? err.message : "network error"})`, "GROUP_API_UNREACHABLE");
  }

  const json = (await resp.json().catch(() => null)) as { success?: boolean; message?: string; data?: { handoffToken: string } } | null;
  if (!resp.ok || !json?.success || !json.data?.handoffToken) {
    throw new AppError(resp.status === 403 ? 403 : 502, json?.message || "Unable to issue Group Portal session handoff", "GROUP_HANDOFF_FAILED");
  }
  return sendSuccess(res, { handoffToken: json.data.handoffToken }, "Group handoff ready");
});
