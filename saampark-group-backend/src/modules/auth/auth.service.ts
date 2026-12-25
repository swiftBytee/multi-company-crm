import bcrypt from "bcryptjs";
import { CompanyStatus } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../shared/errors";
import { signGroupToken, verifyGroupToken } from "../../shared/jwt";
import { decryptSecret, generateRandomCode, sha256Hex } from "../../shared/crypto";
import { logGroupAudit } from "../audit/audit.service";

const SSO_CODE_TTL_MS = 30 * 1000; // 30 seconds single-use handoff

function normalizeHost(domain: string): string {
  return domain.replace(/^https?:\/\//i, "").replace(/\/.*$/, "").trim().toLowerCase();
}

export async function getUserCompanyChoices(userId: string) {
  const assignments = await prisma.userCompanyRole.findMany({
    where: {
      userId,
      company: { status: CompanyStatus.ACTIVE },
      role: { isActive: true },
    },
    include: {
      company: {
        select: {
          id: true,
          code: true,
          name: true,
          slug: true,
          primaryDomain: true,
          logoUrl: true,
          accentColorHex: true,
          themePaletteJson: true,
          enabledModulesJson: true,
        },
      },
      role: {
        select: {
          id: true,
          name: true,
          slug: true,
          scope: true,
        },
      },
    },
    orderBy: [{ isDefault: "desc" }, { assignedAt: "asc" }],
  });

  const grouped = new Map<
    string,
    {
      company: (typeof assignments)[number]["company"];
      roles: Array<{ id: string; name: string; slug: string; scope: string; isDefault: boolean }>;
    }
  >();

  for (const row of assignments) {
    if (!grouped.has(row.companyId)) {
      grouped.set(row.companyId, { company: row.company, roles: [] });
    }
    grouped.get(row.companyId)!.roles.push({
      ...row.role,
      isDefault: row.isDefault,
    });
  }

  return Array.from(grouped.values()).map((entry) => ({
    company: entry.company,
    roleCount: entry.roles.length,
    requiresRolePicker: entry.roles.length > 1,
    roles: entry.roles,
  }));
}

export async function login(email: string, password: string, ipAddress?: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) {
    throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
  }

  if (!user.isSuperAdmin && !user.canAccessGroupPanel) {
    throw new AppError(
      403,
      "Group Control Plane access is disabled for this account. Please sign in directly on your company ERP domain.",
      "GROUP_PANEL_DISABLED"
    );
  }

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

  const companies = await getUserCompanyChoices(user.id);
  const purpose = user.isSuperAdmin ? "CONTROL_PLANE" : "TENANT_SELECTOR";
  const token = signGroupToken({
    sub: user.id,
    email: user.email,
    fullName: user.fullName,
    isSuperAdmin: user.isSuperAdmin,
    purpose,
  });

  await logGroupAudit({
    userId: user.id,
    action: "LOGIN",
    entityType: "User",
    entityId: user.id,
    description: `${user.email} logged into Saampark Group portal`,
    ipAddress,
  });

  if (!user.isSuperAdmin && companies.length === 0) {
    throw new AppError(403, "No active company access assigned to your account. Contact Super Admin.", "NO_COMPANY_ACCESS");
  }

  return {
    token,
    user: {
      id: user.id,
      globalUserCode: user.globalUserCode,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      isSuperAdmin: user.isSuperAdmin,
    },
    flow: user.isSuperAdmin ? "SUPER_ADMIN_DASHBOARD" : "COMPANY_PICKER_POPUP",
    requiresCompanyPicker: !user.isSuperAdmin || companies.length > 0,
    companies,
  };
}

export async function selectContextAndIssueSsoCode(input: {
  userId: string;
  isSuperAdmin: boolean;
  companyId: string;
  roleId?: string;
  targetDomain?: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const company = await prisma.company.findUnique({ where: { id: input.companyId } });
  if (!company || company.status !== CompanyStatus.ACTIVE) {
    throw new AppError(404, "Selected company is not active", "COMPANY_INACTIVE");
  }

  const assignedRoles = await prisma.userCompanyRole.findMany({
    where: { userId: input.userId, companyId: input.companyId, role: { isActive: true } },
    include: { role: true },
  });

  let chosenRole: { id: string; name: string; slug: string } | null = null;

  if (input.roleId) {
    const match = assignedRoles.find((r) => r.roleId === input.roleId);
    if (match) {
      chosenRole = { id: match.role.id, name: match.role.name, slug: match.role.slug };
    } else if (input.isSuperAdmin) {
      const r = await prisma.role.findUnique({ where: { id: input.roleId } });
      if (!r || !r.isActive) throw new AppError(404, "Role not found", "ROLE_NOT_FOUND");
      chosenRole = { id: r.id, name: r.name, slug: r.slug };
    } else {
      throw new AppError(403, "You do not have access to this role in the selected company", "ROLE_FORBIDDEN");
    }
  } else {
    if (assignedRoles.length === 1) {
      // Single role assigned: skip second popup automatically
      chosenRole = {
        id: assignedRoles[0].role.id,
        name: assignedRoles[0].role.name,
        slug: assignedRoles[0].role.slug,
      };
    } else if (assignedRoles.length > 1) {
      return {
        requiresRolePicker: true,
        company: { id: company.id, name: company.name, primaryDomain: company.primaryDomain },
        roles: assignedRoles.map((r) => ({
          id: r.role.id,
          name: r.role.name,
          slug: r.role.slug,
          isDefault: r.isDefault,
        })),
      };
    } else if (input.isSuperAdmin) {
      const saRole = await prisma.role.findUnique({
        where: { scopeKey_slug: { scopeKey: "GLOBAL", slug: "super-admin" } },
      });
      if (!saRole) throw new AppError(500, "System super-admin role missing");
      chosenRole = { id: saRole.id, name: saRole.name, slug: saRole.slug };
    } else {
      throw new AppError(403, "No role assigned for this company", "NO_ROLE_ACCESS");
    }
  }

  const allowedHosts = new Set<string>([
    normalizeHost(company.primaryDomain),
    ...((Array.isArray(company.allowedDomainsJson) ? company.allowedDomainsJson : []) as string[]).map(normalizeHost),
  ]);

  const targetHost = input.targetDomain ? normalizeHost(input.targetDomain) : normalizeHost(company.primaryDomain);
  if (!allowedHosts.has(targetHost)) {
    throw new AppError(400, `Domain '${targetHost}' is not registered for ${company.name}`, "DOMAIN_NOT_ALLOWED");
  }

  const rawCode = generateRandomCode(32);
  const codeHash = sha256Hex(rawCode);
  const expiresAt = new Date(Date.now() + SSO_CODE_TTL_MS);

  await prisma.ssoAuthCode.create({
    data: {
      codeHash,
      userId: input.userId,
      companyId: company.id,
      roleId: chosenRole.id,
      targetDomain: targetHost,
      expiresAt,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    },
  });

  const protocol = targetHost.startsWith("localhost") || targetHost.startsWith("127.0.0.1") ? "http" : "https";
  const redirectUrl = `${protocol}://${targetHost}/auth/callback?code=${encodeURIComponent(rawCode)}`;

  await logGroupAudit({
    userId: input.userId,
    action: "SSO_CODE_ISSUED",
    entityType: "Company",
    entityId: company.id,
    description: `Issued 30s SSO code for ${company.code} as ${chosenRole.name}`,
    ipAddress: input.ipAddress,
  });

  return {
    requiresRolePicker: false,
    code: rawCode,
    expiresAt: expiresAt.toISOString(),
    targetDomain: targetHost,
    redirectUrl,
    selectedRole: chosenRole,
    company: {
      id: company.id,
      code: company.code,
      name: company.name,
      primaryDomain: company.primaryDomain,
      themePaletteJson: company.themePaletteJson,
    },
  };
}

export async function exchangeSsoCode(rawCode: string, domain: string) {
  const codeHash = sha256Hex(rawCode);
  const host = normalizeHost(domain);

  const ssoRecord = await prisma.ssoAuthCode.findUnique({
    where: { codeHash },
    include: {
      user: true,
      company: true,
      role: true,
    },
  });

  if (!ssoRecord) {
    throw new AppError(401, "Invalid SSO authorization code", "SSO_CODE_INVALID");
  }
  if (ssoRecord.usedAt) {
    throw new AppError(401, "SSO authorization code has already been used", "SSO_CODE_USED");
  }
  if (ssoRecord.expiresAt.getTime() < Date.now()) {
    throw new AppError(401, "SSO authorization code has expired", "SSO_CODE_EXPIRED");
  }
  if (normalizeHost(ssoRecord.targetDomain) !== host) {
    throw new AppError(403, "SSO code domain mismatch", "SSO_DOMAIN_MISMATCH");
  }
  if (!ssoRecord.user.isActive || ssoRecord.company.status !== CompanyStatus.ACTIVE) {
    throw new AppError(403, "User or company is no longer active", "ACCOUNT_INACTIVE");
  }

  // Atomic single-use invalidation
  const updated = await prisma.ssoAuthCode.updateMany({
    where: { id: ssoRecord.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (updated.count !== 1) {
    throw new AppError(401, "SSO code already consumed", "SSO_CODE_USED");
  }

  await logGroupAudit({
    userId: ssoRecord.userId,
    action: "SSO_EXCHANGE",
    entityType: "Company",
    entityId: ssoRecord.companyId,
    description: `SSO code exchanged for ${ssoRecord.user.email} on ${host} as ${ssoRecord.role.name}`,
  });

  const dbPassword = decryptSecret(ssoRecord.company.dbPasswordEncrypted);

  return {
    user: {
      id: ssoRecord.user.id,
      globalUserCode: ssoRecord.user.globalUserCode,
      fullName: ssoRecord.user.fullName,
      email: ssoRecord.user.email,
      phone: ssoRecord.user.phone,
      dateOfBirth: ssoRecord.user.dateOfBirth ? ssoRecord.user.dateOfBirth.toISOString().slice(0, 10) : null,
      avatarUrl: ssoRecord.user.avatarUrl,
      isSuperAdmin: ssoRecord.user.isSuperAdmin,
    },
    role: {
      id: ssoRecord.role.id,
      name: ssoRecord.role.name,
      slug: ssoRecord.role.slug,
      scope: ssoRecord.role.scope,
    },
    company: {
      id: ssoRecord.company.id,
      code: ssoRecord.company.code,
      name: ssoRecord.company.name,
      legalName: ssoRecord.company.legalName,
      slug: ssoRecord.company.slug,
      primaryDomain: ssoRecord.company.primaryDomain,
      logoUrl: ssoRecord.company.logoUrl,
      accentColorHex: ssoRecord.company.accentColorHex,
      themePaletteJson: ssoRecord.company.themePaletteJson,
      enabledModules: ssoRecord.company.enabledModulesJson,
    },
    tenantDb: {
      host: ssoRecord.company.dbHost,
      port: ssoRecord.company.dbPort,
      name: ssoRecord.company.dbName,
      user: ssoRecord.company.dbUser,
      password: dbPassword,
    },
  };
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, "User not found");
  const ok = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!ok) throw new AppError(400, "Current password is incorrect", "WRONG_PASSWORD");
  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
  return { updated: true };
}

export async function companyLoginInternal(email: string, password: string, domain: string, ipAddress?: string) {
  const host = normalizeHost(domain);
  const activeCompanies = await prisma.company.findMany({ where: { status: CompanyStatus.ACTIVE } });
  const company = activeCompanies.find((c) => {
    const allowed = [
      normalizeHost(c.primaryDomain),
      ...((Array.isArray(c.allowedDomainsJson) ? c.allowedDomainsJson : []) as string[]).map(normalizeHost),
    ];
    return allowed.includes(host);
  });
  if (!company) {
    throw new AppError(404, `No active company registered for domain '${host}'`, "COMPANY_NOT_FOUND");
  }

  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
  if (!user || !user.isActive) {
    throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
  }

  let chosenRole: { id: string; name: string; slug: string; scope: string } | null = null;
  if (user.isSuperAdmin) {
    const saRole = await prisma.role.findFirst({ where: { slug: "super-admin", isActive: true } });
    chosenRole = saRole
      ? { id: saRole.id, name: saRole.name, slug: saRole.slug, scope: saRole.scope }
      : { id: "super-admin", name: "Super Admin", slug: "super-admin", scope: "GLOBAL" };
  } else {
    const assignment = await prisma.userCompanyRole.findFirst({
      where: { userId: user.id, companyId: company.id, role: { isActive: true } },
      include: { role: true },
      orderBy: [{ isDefault: "desc" }, { assignedAt: "asc" }],
    });
    if (!assignment?.role) {
      throw new AppError(403, `Your account is not assigned to ${company.name}`, "NO_COMPANY_ACCESS");
    }
    chosenRole = {
      id: assignment.role.id,
      name: assignment.role.name,
      slug: assignment.role.slug,
      scope: assignment.role.scope,
    };
  }

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await logGroupAudit({
    userId: user.id,
    action: "DIRECT_COMPANY_LOGIN",
    entityType: "Company",
    entityId: company.id,
    description: `${user.email} signed in directly to ${company.code} (${host}) as ${chosenRole.name}`,
    ipAddress,
  });

  const dbPassword = decryptSecret(company.dbPasswordEncrypted);
  return {
    user: {
      id: user.id,
      globalUserCode: user.globalUserCode,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : null,
      avatarUrl: user.avatarUrl,
      isSuperAdmin: user.isSuperAdmin,
    },
    role: chosenRole,
    company: {
      id: company.id,
      code: company.code,
      name: company.name,
      legalName: company.legalName,
      slug: company.slug,
      primaryDomain: company.primaryDomain,
      logoUrl: company.logoUrl,
      accentColorHex: company.accentColorHex,
      themePaletteJson: company.themePaletteJson,
      enabledModules: company.enabledModulesJson,
    },
    tenantDb: {
      host: company.dbHost,
      port: company.dbPort,
      name: company.dbName,
      user: company.dbUser,
      password: dbPassword,
    },
  };
}

export async function verifySecondLogin(email: string, password: string, actorUserId: string, ipAddress?: string) {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
  if (!user || !user.isActive || !user.isSuperAdmin) {
    throw new AppError(401, "Invalid Super Admin credentials", "REAUTH_FAILED");
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    throw new AppError(401, "Invalid Super Admin credentials", "REAUTH_FAILED");
  }
  await logGroupAudit({
    userId: actorUserId,
    action: "SMTP_SECOND_LOGIN",
    entityType: "User",
    entityId: user.id,
    description: `Verified second login for SMTP access (${user.email})`,
    ipAddress,
  });
  return { verified: true, verifiedAt: new Date().toISOString(), email: user.email };
}

export async function issueGroupHandoffToken(masterUserId: string) {
  const user = await prisma.user.findUnique({ where: { id: masterUserId } });
  if (!user || !user.isActive) {
    throw new AppError(401, "User not found or inactive", "USER_INACTIVE");
  }
  if (!user.isSuperAdmin && !user.canAccessGroupPanel) {
    throw new AppError(403, "User does not have Group Control Plane access", "GROUP_PANEL_DISABLED");
  }
  const handoffToken = signGroupToken(
    {
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      isSuperAdmin: user.isSuperAdmin,
      purpose: "GROUP_HANDOFF",
    },
    "60s"
  );
  return { handoffToken };
}

export async function exchangeGroupHandoffToken(handoffToken: string, ipAddress?: string) {
  let payload: ReturnType<typeof verifyGroupToken>;
  try {
    payload = verifyGroupToken(handoffToken);
  } catch {
    throw new AppError(401, "Group handoff token is invalid or expired", "HANDOFF_INVALID");
  }
  if (payload.purpose !== "GROUP_HANDOFF") {
    throw new AppError(401, "Invalid token purpose", "HANDOFF_INVALID");
  }
  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user || !user.isActive) {
    throw new AppError(401, "User is inactive", "USER_INACTIVE");
  }
  if (!user.isSuperAdmin && !user.canAccessGroupPanel) {
    throw new AppError(403, "Group Control Plane access disabled", "GROUP_PANEL_DISABLED");
  }
  const companies = await getUserCompanyChoices(user.id);
  const token = signGroupToken({
    sub: user.id,
    email: user.email,
    fullName: user.fullName,
    isSuperAdmin: user.isSuperAdmin,
    purpose: user.isSuperAdmin ? "CONTROL_PLANE" : "TENANT_SELECTOR",
  });
  await logGroupAudit({
    userId: user.id,
    action: "GROUP_HANDOFF_LOGIN",
    entityType: "User",
    entityId: user.id,
    description: `Returned to Group Control Plane from tenant workspace (${user.email})`,
    ipAddress,
  });
  return {
    token,
    user: {
      id: user.id,
      globalUserCode: user.globalUserCode,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      isSuperAdmin: user.isSuperAdmin,
    },
    companies,
  };
}
