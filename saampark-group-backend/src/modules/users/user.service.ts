import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../shared/errors";
import { logGroupAudit } from "../audit/audit.service";

async function nextGlobalUserCode(): Promise<string> {
  const count = await prisma.user.count();
  return `GRP-USR-${String(count + 1).padStart(4, "0")}`;
}

export async function listUsers(params: { search?: string; companyId?: string; page: number; limit: number }) {
  const where: Prisma.UserWhereInput = {
    ...(params.search
      ? {
          OR: [
            { fullName: { contains: params.search } },
            { email: { contains: params.search } },
            { globalUserCode: { contains: params.search } },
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
        avatarUrl: true,
        isSuperAdmin: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        companyRoles: {
          include: {
            company: { select: { id: true, code: true, name: true } },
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

export async function createUser(
  input: {
    fullName: string;
    email: string;
    phone?: string | null;
    password: string;
    isSuperAdmin: boolean;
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
      passwordHash,
      isSuperAdmin: input.isSuperAdmin,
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
      isSuperAdmin: true,
      isActive: true,
      companyRoles: { include: { company: { select: { id: true, name: true } }, role: { select: { id: true, name: true } } } },
    },
  });

  await logGroupAudit({
    userId: actorUserId,
    action: "USER_CREATE",
    entityType: "User",
    entityId: user.id,
    description: `Created global user ${user.email} (${user.globalUserCode})`,
  });
  return user;
}

export async function updateUser(id: string, input: { fullName?: string; phone?: string | null; isSuperAdmin?: boolean; isActive?: boolean }, actorUserId: string) {
  const user = await prisma.user.update({
    where: { id },
    data: input,
    select: { id: true, globalUserCode: true, fullName: true, email: true, phone: true, isSuperAdmin: true, isActive: true },
  });
  await logGroupAudit({
    userId: actorUserId,
    action: "USER_UPDATE",
    entityType: "User",
    entityId: id,
    description: `Updated global user ${user.email}`,
  });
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
    include: { company: { select: { id: true, name: true } }, role: { select: { id: true, name: true } } },
  });

  await logGroupAudit({
    userId: actorUserId,
    action: "ROLE_ASSIGN",
    entityType: "UserCompanyRole",
    entityId: assignment.id,
    description: `Assigned ${assignment.role.name} in ${assignment.company.name} to user ${userId}`,
  });
  return assignment;
}

export async function listUsersByRoleSlugsInternal(companyId: string, roleSlugs: string[]) {
  const slugs = Array.from(new Set(roleSlugs.map((s) => s.trim().toLowerCase()).filter(Boolean)));
  const users = await prisma.user.findMany({
    where: {
      isActive: true,
      OR: [
        { isSuperAdmin: true },
        {
          companyRoles: {
            some: {
              companyId,
              role: {
                isActive: true,
                slug: { in: slugs },
              },
            },
          },
        },
      ],
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      isSuperAdmin: true,
    },
  });
  return users;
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
