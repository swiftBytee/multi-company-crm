import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { AppError } from "../../shared/errors";
import { generateNumericOtp, sha256Hex } from "../../shared/crypto";
import { logGroupAudit } from "../audit/audit.service";
import { sendGroupEmail } from "../smtp/smtp.service";

async function nextGlobalUserCode(): Promise<string> {
  const count = await prisma.user.count();
  return `GRP-USR-${String(count + 1).padStart(4, "0")}`;
}

function getTechApiUrl(): string {
  return (process.env.TECH_API_URL || "http://127.0.0.1:5002").replace(/\/+$/, "");
}

async function notifyTenantUserSync(input: {
  tenantDomain?: string;
  masterUserId: string;
  fullName: string;
  email: string;
  phone?: string | null;
  dateOfBirth?: string | null;
  password?: string;
  isSuperAdmin: boolean;
  isActive?: boolean;
  roleNames?: string[];
}) {
  const techApiUrl = getTechApiUrl();
  const secret = env.INTERNAL_SSO_SECRET || "";
  const domain = (input.tenantDomain || "crm.saamparktechnology.com")
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .toLowerCase();

  await fetch(`${techApiUrl}/api/whatsapp/internal/user-created`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-internal-sso-secret": secret,
      "x-tenant-domain": domain,
    },
    body: JSON.stringify({
      masterUserId: input.masterUserId,
      fullName: input.fullName,
      email: input.email,
      phone: input.phone ?? null,
      dateOfBirth: input.dateOfBirth ?? null,
      password: input.password,
      isSuperAdmin: input.isSuperAdmin,
      isActive: input.isActive ?? true,
      roleNames: input.roleNames ?? [],
    }),
  }).catch((err) => console.warn("[UserSync] Tenant push failed:", err));
}

export async function listUsers(params: { search?: string; companyId?: string; page: number; limit: number }) {
  const where: Prisma.UserWhereInput = {
    ...(params.search
      ? {
          OR: [
            { fullName: { contains: params.search } },
            { email: { contains: params.search } },
            { globalUserCode: { contains: params.search } },
            { phone: { contains: params.search } },
          ],
        }
      : {}),
    ...(params.companyId ? { companyRoles: { some: { companyId: params.companyId } } } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        globalUserCode: true,
        fullName: true,
        email: true,
        phone: true,
        dateOfBirth: true,
        avatarUrl: true,
        isSuperAdmin: true,
        canAccessGroupPanel: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        companyRoles: {
          include: {
            company: { select: { id: true, code: true, name: true, primaryDomain: true } },
            role: { select: { id: true, name: true, slug: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
    }),
    prisma.user.count({ where }),
  ]);
  return { items, total, page: params.page, limit: params.limit };
}

export async function listUsersByRoleSlugsInternal(companyId: string, roleSlugs: string[]) {
  const normalized = roleSlugs.map((s) => s.trim().toLowerCase()).filter(Boolean);
  const rows = await prisma.user.findMany({
    where: {
      isActive: true,
      OR: [
        { isSuperAdmin: true },
        {
          companyRoles: {
            some: {
              companyId,
              role: { isActive: true, slug: { in: normalized } },
            },
          },
        },
      ],
    },
    select: { id: true, fullName: true, email: true, phone: true, isSuperAdmin: true },
  });
  return rows;
}

export async function listUsersByCompanyInternal(companyId: string) {
  const rows = await prisma.user.findMany({
    where: {
      OR: [
        { isSuperAdmin: true },
        { companyRoles: { some: { companyId } } },
      ],
    },
    select: {
      id: true,
      globalUserCode: true,
      fullName: true,
      email: true,
      phone: true,
      dateOfBirth: true,
      avatarUrl: true,
      isSuperAdmin: true,
      isActive: true,
      companyRoles: {
        where: { companyId },
        include: { role: { select: { id: true, name: true, slug: true } } },
      },
    },
    orderBy: { fullName: "asc" },
  });
  return rows.map((u) => ({
    ...u,
    dateOfBirth: u.dateOfBirth ? u.dateOfBirth.toISOString().slice(0, 10) : null,
  }));
}

export async function createCompanyUserInternal(input: {
  companyId: string;
  masterRoleId: string;
  roleSlug?: string;
  fullName: string;
  email: string;
  phone?: string | null;
  dateOfBirth?: string | null;
  password: string;
  canAccessGroupPanel?: boolean;
}) {
  const company = await prisma.company.findUnique({ where: { id: input.companyId } });
  if (!company) throw new AppError(404, "Company not found");

  const role = await prisma.role.findFirst({
    where: {
      id: input.masterRoleId,
      isActive: true,
      OR: [{ scope: "GLOBAL" }, { companyId: input.companyId }],
    },
  });
  if (!role) throw new AppError(400, "Invalid or inactive role for this company");

  const email = input.email.toLowerCase().trim();
  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    const passwordHash = await bcrypt.hash(input.password, 12);
    const globalUserCode = await nextGlobalUserCode();
    user = await prisma.user.create({
      data: {
        globalUserCode,
        fullName: input.fullName.trim(),
        email,
        phone: input.phone ? input.phone.trim() : null,
        dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
        passwordHash,
        isSuperAdmin: role.slug === "super-admin",
        canAccessGroupPanel: Boolean(input.canAccessGroupPanel ?? false),
        isActive: true,
      },
    });
  } else if (input.dateOfBirth && !user.dateOfBirth) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { dateOfBirth: new Date(input.dateOfBirth) },
    });
  }

  await prisma.userCompanyRole.upsert({
    where: {
      userId_companyId_roleId: {
        userId: user.id,
        companyId: input.companyId,
        roleId: role.id,
      },
    },
    update: { isDefault: true },
    create: {
      userId: user.id,
      companyId: input.companyId,
      roleId: role.id,
      isDefault: true,
    },
  });

  await logGroupAudit({
    userId: user.id,
    action: "COMPANY_USER_PROVISIONED",
    entityType: "User",
    entityId: user.id,
    description: `Provisioned company-scoped user ${user.email} for ${company.code} as ${role.name} (GroupPanel=${Boolean(input.canAccessGroupPanel)})`,
  });

  return {
    user: {
      id: user.id,
      globalUserCode: user.globalUserCode,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : null,
      isSuperAdmin: user.isSuperAdmin,
    },
    role: { id: role.id, name: role.name, slug: role.slug },
  };
}

export async function createUser(
  input: {
    fullName: string;
    email: string;
    phone?: string | null;
    dateOfBirth?: string | null;
    password: string;
    isSuperAdmin: boolean;
    canAccessGroupPanel?: boolean;
    assignments?: Array<{ companyId: string; roleId: string; isDefault?: boolean }>;
  },
  actorUserId: string
) {
  const passwordHash = await bcrypt.hash(input.password, 12);
  const globalUserCode = await nextGlobalUserCode();

  const user = await prisma.user.create({
    data: {
      globalUserCode,
      fullName: input.fullName,
      email: input.email,
      phone: input.phone ?? null,
      dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
      passwordHash,
      isSuperAdmin: input.isSuperAdmin,
      canAccessGroupPanel: input.isSuperAdmin ? true : Boolean(input.canAccessGroupPanel ?? false),
      companyRoles: input.assignments?.length
        ? {
            create: input.assignments.map((a) => ({
              companyId: a.companyId,
              roleId: a.roleId,
              isDefault: Boolean(a.isDefault),
              assignedById: actorUserId,
            })),
          }
        : undefined,
    },
    select: {
      id: true,
      globalUserCode: true,
      fullName: true,
      email: true,
      phone: true,
      dateOfBirth: true,
      isSuperAdmin: true,
      canAccessGroupPanel: true,
      isActive: true,
      companyRoles: {
        include: {
          company: { select: { id: true, name: true, primaryDomain: true } },
          role: { select: { id: true, name: true } },
        },
      },
    },
  });

  await logGroupAudit({
    userId: actorUserId,
    action: "USER_CREATE",
    entityType: "User",
    entityId: user.id,
    description: `Created user ${user.email} (${user.globalUserCode})`,
  });

  const firstDomain = user.companyRoles[0]?.company?.primaryDomain || "crm.saamparktechnology.com";
  const protocol = firstDomain.startsWith("localhost") || firstDomain.startsWith("127.0.0.1") ? "http" : "https";
  const portalUrl = `${protocol}://${firstDomain}/login`;

  void sendGroupEmail({
    to: user.email,
    subject: `Welcome to Saampark CRM — Your Account Credentials`,
    html: `<div style="font-family:sans-serif;padding:16px;border:1px solid #e2e8f0;border-radius:8px;max-width:540px;">
      <h2 style="color:#0f2347;">Welcome to Saampark CRM, ${user.fullName}!</h2>
      <p>Your account has been created. You can log in directly using the credentials below:</p>
      <ul>
        <li><b>Login URL:</b> <a href="${portalUrl}">${portalUrl}</a></li>
        <li><b>Email:</b> ${user.email}</li>
        <li><b>Password:</b> ${input.password}</li>
      </ul>
      <p>Please keep these credentials safe and update your password after logging in.</p>
    </div>`,
    text: `Welcome to Saampark CRM, ${user.fullName}! Login URL: ${portalUrl} | Email: ${user.email} | Password: ${input.password}`,
  });

  // Immediately push to assigned company ERPs so TenantUserRef is created before first login AND WhatsApp welcome fires
  const domainsToNotify = Array.from(
    new Set(
      user.companyRoles.length > 0
        ? user.companyRoles.map((cr) => cr.company.primaryDomain).filter(Boolean)
        : ["crm.saamparktechnology.com"]
    )
  );
  const roleNames = user.companyRoles.map((cr) => cr.role?.name).filter((n): n is string => Boolean(n));
  for (const dom of domainsToNotify) {
    void notifyTenantUserSync({
      tenantDomain: dom,
      masterUserId: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : null,
      password: input.password,
      isSuperAdmin: user.isSuperAdmin,
      isActive: user.isActive,
      roleNames,
    });
  }

  return user;
}

export async function updateUser(
  id: string,
  input: {
    fullName?: string;
    email?: string;
    phone?: string | null;
    dateOfBirth?: string | null;
    isSuperAdmin?: boolean;
    canAccessGroupPanel?: boolean;
    isActive?: boolean;
  },
  actorUserId: string
) {
  const { dateOfBirth, email, phone, ...rest } = input;
  const normEmail = email ? email.toLowerCase().trim() : undefined;
  const normPhone = phone !== undefined ? (phone && phone.trim() ? phone.trim() : null) : undefined;

  if (normEmail) {
    const takenEmail = await prisma.user.findFirst({ where: { email: normEmail, id: { not: id } } });
    if (takenEmail) throw new AppError(409, `Email ${normEmail} is already registered to another user`);
  }
  if (normPhone) {
    const takenPhone = await prisma.user.findFirst({ where: { phone: normPhone, id: { not: id } } });
    if (takenPhone) throw new AppError(409, `Mobile number ${normPhone} is already registered to another user`);
  }

  const user = await prisma.user.update({
    where: { id },
    data: {
      ...rest,
      ...(normEmail !== undefined ? { email: normEmail } : {}),
      ...(normPhone !== undefined ? { phone: normPhone } : {}),
      ...(dateOfBirth !== undefined ? { dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null } : {}),
    },
    select: {
      id: true,
      globalUserCode: true,
      fullName: true,
      email: true,
      phone: true,
      dateOfBirth: true,
      isSuperAdmin: true,
      canAccessGroupPanel: true,
      isActive: true,
      companyRoles: {
        include: {
          company: { select: { primaryDomain: true } },
          role: { select: { name: true } },
        },
      },
    },
  });

  await logGroupAudit({
    userId: actorUserId,
    action: "USER_UPDATE",
    entityType: "User",
    entityId: id,
    description: `Updated global user ${user.email}`,
  });

  // Sync updated profile (DOB, active state, name) to assigned tenants
  const domains = Array.from(new Set(user.companyRoles.map((c) => c.company.primaryDomain).filter(Boolean)));
  const roleNames = user.companyRoles.map((c) => c.role.name);
  for (const dom of domains) {
    void notifyTenantUserSync({
      tenantDomain: dom,
      masterUserId: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : null,
      isSuperAdmin: user.isSuperAdmin,
      isActive: user.isActive,
      roleNames,
    });
  }

  return user;
}

export async function resetUserPassword(id: string, newPassword: string, actorUserId: string) {
  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({ where: { id }, data: { passwordHash } });
  await logGroupAudit({
    userId: actorUserId,
    action: "USER_PASSWORD_RESET",
    entityType: "User",
    entityId: id,
    description: `Admin reset password for user ${id}`,
  });
  return { reset: true };
}

export async function sendUserContactChangeOtp(
  userId: string,
  channel: "EMAIL" | "PHONE",
  rawNewValue: string,
  actorUserId: string
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, "User not found");

  const newValue = channel === "EMAIL" ? rawNewValue.trim().toLowerCase() : rawNewValue.trim();
  if (channel === "EMAIL" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newValue)) {
    throw new AppError(400, "Enter a valid new email address");
  }
  if (channel === "PHONE" && newValue.replace(/\D/g, "").length < 8) {
    throw new AppError(400, "Enter a valid new mobile number");
  }

  // Check uniqueness across other users
  if (channel === "EMAIL") {
    const taken = await prisma.user.findFirst({ where: { email: newValue, id: { not: userId } } });
    if (taken) throw new AppError(409, `Email ${newValue} is already registered to another user`);
  } else {
    const taken = await prisma.user.findFirst({ where: { phone: newValue, id: { not: userId } } });
    if (taken) throw new AppError(409, `Phone ${newValue} is already registered to another user`);
  }

  const otp = generateNumericOtp(6);
  const otpHash = sha256Hex(otp);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await prisma.userContactChangeOtp.create({
    data: {
      userId,
      channel,
      newValue,
      otpHash,
      expiresAt,
      requestedById: actorUserId,
    },
  });

  let dispatchedVia = "LOGGED";
  if (channel === "EMAIL") {
    await sendGroupEmail({
      to: newValue,
      purpose: "OTP_AUTH",
      subject: `Saampark OTP Verification — Confirm Email Change (${otp})`,
      html: `<div style="font-family:sans-serif;padding:16px;border:1px solid #e2e8f0;border-radius:8px;max-width:480px;">
        <h3 style="color:#0f2347;margin-top:0;">Email Change Verification OTP</h3>
        <p>Super Admin initiated an email update for <strong>${user.fullName}</strong> (${user.globalUserCode}) to <strong>${newValue}</strong>.</p>
        <p style="font-size:22px;font-weight:800;letter-spacing:4px;color:#2563eb;margin:14px 0;">${otp}</p>
        <p style="font-size:12px;color:#64748b;">Valid for 10 minutes.</p>
      </div>`,
      text: `Saampark OTP to verify email change to ${newValue}: ${otp} (valid 10 minutes).`,
    });
    dispatchedVia = "EMAIL";
  } else {
    // Send OTP via Super Admin's email AND tenant WhatsApp bridge if reachable
    const actor = await prisma.user.findUnique({ where: { id: actorUserId }, select: { email: true } });
    const techApiUrl = getTechApiUrl();
    const sentWa = await fetch(`${techApiUrl}/api/whatsapp/internal/send-otp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-sso-secret": env.INTERNAL_SSO_SECRET || "",
        "x-tenant-domain": "crm.saamparktechnology.com",
      },
      body: JSON.stringify({
        phone: newValue,
        name: user.fullName,
        otp,
        purpose: "Mobile Number Change Verification",
      }),
    })
      .then((r) => r.ok)
      .catch(() => false);

    if (actor?.email) {
      void sendGroupEmail({
        to: actor.email,
        purpose: "OTP_AUTH",
        subject: `Mobile Change Verification OTP for ${user.fullName} (${otp})`,
        html: `<p>OTP to confirm changing <strong>${user.fullName}</strong>'s mobile number to <strong>${newValue}</strong> is: <strong style="font-size:18px;letter-spacing:3px;">${otp}</strong> (valid 10 minutes).</p>`,
        text: `OTP to change ${user.fullName}'s mobile number to ${newValue}: ${otp}`,
      });
    }
    dispatchedVia = sentWa ? "WHATSAPP_AND_EMAIL" : "SUPERADMIN_EMAIL";
  }

  await logGroupAudit({
    userId: actorUserId,
    action: "USER_CONTACT_OTP_SENT",
    entityType: "User",
    entityId: userId,
    description: `Sent ${channel} change OTP for ${user.email} -> ${newValue}`,
  });

  return {
    channel,
    newValue,
    dispatchedVia,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function verifyUserContactChangeOtp(
  userId: string,
  channel: "EMAIL" | "PHONE",
  rawNewValue: string,
  otp: string,
  actorUserId: string
) {
  const newValue = channel === "EMAIL" ? rawNewValue.trim().toLowerCase() : rawNewValue.trim();
  const otpHash = sha256Hex(otp.trim());

  const record = await prisma.userContactChangeOtp.findFirst({
    where: {
      userId,
      channel,
      newValue,
      otpHash,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!record) {
    throw new AppError(400, "Invalid or expired 6-digit OTP", "INVALID_OTP");
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.userContactChangeOtp.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    });
    return tx.user.update({
      where: { id: userId },
      data: channel === "EMAIL" ? { email: newValue } : { phone: newValue },
      select: {
        id: true,
        globalUserCode: true,
        fullName: true,
        email: true,
        phone: true,
        dateOfBirth: true,
        isSuperAdmin: true,
        isActive: true,
        companyRoles: {
          include: {
            company: { select: { primaryDomain: true } },
            role: { select: { name: true } },
          },
        },
      },
    });
  });

  await logGroupAudit({
    userId: actorUserId,
    action: channel === "EMAIL" ? "USER_EMAIL_CHANGED_OTP" : "USER_PHONE_CHANGED_OTP",
    entityType: "User",
    entityId: userId,
    description: `Verified OTP & updated ${channel.toLowerCase()} for ${updated.globalUserCode} to ${newValue}`,
  });

  // Sync updated email/phone to all assigned tenants immediately
  const domains = Array.from(new Set(updated.companyRoles.map((c) => c.company.primaryDomain).filter(Boolean)));
  const roleNames = updated.companyRoles.map((c) => c.role.name);
  for (const dom of domains) {
    void notifyTenantUserSync({
      tenantDomain: dom,
      masterUserId: updated.id,
      fullName: updated.fullName,
      email: updated.email,
      phone: updated.phone,
      dateOfBirth: updated.dateOfBirth ? updated.dateOfBirth.toISOString().slice(0, 10) : null,
      isSuperAdmin: updated.isSuperAdmin,
      isActive: updated.isActive,
      roleNames,
    });
  }

  return updated;
}

export async function assignCompanyRole(userId: string, input: { companyId: string; roleId: string; isDefault: boolean }, actorUserId: string) {
  const role = await prisma.role.findUnique({ where: { id: input.roleId } });
  if (!role || !role.isActive) throw new AppError(404, "Role not found or inactive");
  if (role.companyId && role.companyId !== input.companyId) {
    throw new AppError(400, "This company-specific role belongs to a different company");
  }

  const assignment = await prisma.userCompanyRole.upsert({
    where: { userId_companyId_roleId: { userId, companyId: input.companyId, roleId: input.roleId } },
    update: { isDefault: input.isDefault },
    create: {
      userId,
      companyId: input.companyId,
      roleId: input.roleId,
      isDefault: input.isDefault,
      assignedById: actorUserId,
    },
    include: {
      user: { select: { id: true, fullName: true, email: true, phone: true, dateOfBirth: true, isSuperAdmin: true, isActive: true } },
      company: { select: { id: true, name: true, primaryDomain: true } },
      role: { select: { id: true, name: true } },
    },
  });

  await logGroupAudit({
    userId: actorUserId,
    action: "ROLE_ASSIGN",
    entityType: "UserCompanyRole",
    entityId: assignment.id,
    description: `Assigned ${assignment.role.name} in ${assignment.company.name} to user ${userId}`,
  });

  // Immediately push TenantUserRef to that company ERP
  void notifyTenantUserSync({
    tenantDomain: assignment.company.primaryDomain,
    masterUserId: assignment.user.id,
    fullName: assignment.user.fullName,
    email: assignment.user.email,
    phone: assignment.user.phone,
    dateOfBirth: assignment.user.dateOfBirth ? assignment.user.dateOfBirth.toISOString().slice(0, 10) : null,
    isSuperAdmin: assignment.user.isSuperAdmin,
    isActive: assignment.user.isActive,
    roleNames: [assignment.role.name],
  });

  return assignment;
}

export async function removeCompanyRole(assignmentId: string, actorUserId: string) {
  const row = await prisma.userCompanyRole.delete({ where: { id: assignmentId } });
  await logGroupAudit({
    userId: actorUserId,
    action: "ROLE_REVOKE",
    entityType: "UserCompanyRole",
    entityId: assignmentId,
    description: `Revoked assignment ${assignmentId} for user ${row.userId}`,
  });
  return { removed: true };
}
