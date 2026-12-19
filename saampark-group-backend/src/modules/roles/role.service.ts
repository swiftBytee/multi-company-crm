import { Prisma, RoleScope } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../shared/errors";
import { slugify } from "../../shared/crypto";
import { logGroupAudit } from "../audit/audit.service";

export async function listRolesForCompanyInternal(companyId: string) {
  return prisma.role.findMany({
    where: {
      isActive: true,
      OR: [{ scope: RoleScope.GLOBAL }, { companyId }],
    },
    select: {
      id: true,
      name: true,
      slug: true,
      scope: true,
      companyId: true,
      description: true,
      isSystem: true,
    },
    orderBy: [{ isSystem: "desc" }, { name: "asc" }],
  });
}

export async function listRoles(params: { search?: string; scope?: RoleScope; companyId?: string; page: number; limit: number }) {
  const where: Prisma.RoleWhereInput = {
    ...(params.scope ? { scope: params.scope } : {}),
    ...(params.companyId ? { OR: [{ companyId: params.companyId }, { scope: RoleScope.GLOBAL }] } : {}),
    ...(params.search
      ? {
          OR: [
            { name: { contains: params.search } },
            { slug: { contains: params.search } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.role.findMany({
      where,
      include: {
        company: { select: { id: true, code: true, name: true } },
        _count: { select: { userAssignments: true } },
      },
      orderBy: [{ isSystem: "desc" }, { name: "asc" }],
      skip: (params.page - 1) * params.limit,
      take: params.limit,
    }),
    prisma.role.count({ where }),
  ]);
  return { items, total, page: params.page, limit: params.limit };
}

export async function createRole(
  input: { name: string; slug?: string; scope: RoleScope; companyId?: string | null; description?: string },
  actorUserId: string
) {
  if (input.scope === RoleScope.COMPANY_SPECIFIC && !input.companyId) {
    throw new AppError(400, "companyId is required for COMPANY_SPECIFIC roles");
  }
  const companyId = input.scope === RoleScope.GLOBAL ? null : input.companyId!;
  const scopeKey = companyId ?? "GLOBAL";
  const slug = input.slug ? slugify(input.slug) : slugify(input.name);

  const role = await prisma.role.create({
    data: {
      name: input.name.trim(),
      slug,
      scope: input.scope,
      scopeKey,
      companyId,
      description: input.description,
    },
  });

  await logGroupAudit({
    userId: actorUserId,
    action: "ROLE_CREATE",
    entityType: "Role",
    entityId: role.id,
    description: `Created ${role.scope} role '${role.name}'`,
  });
  return role;
}

export async function updateRole(id: string, input: { name?: string; description?: string | null; isActive?: boolean }, actorUserId: string) {
  const existing = await prisma.role.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, "Role not found");
  if (existing.isSystem && input.isActive === false) {
    throw new AppError(400, "System roles cannot be disabled");
  }

  const role = await prisma.role.update({
    where: { id },
    data: {
      ...(input.name ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });

  await logGroupAudit({
    userId: actorUserId,
    action: "ROLE_UPDATE",
    entityType: "Role",
    entityId: role.id,
    description: `Updated role '${role.name}'`,
  });
  return role;
}

export async function deleteRole(id: string, actorUserId: string) {
  const existing = await prisma.role.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, "Role not found");
  if (existing.isSystem) throw new AppError(400, "System roles cannot be deleted");
  await prisma.role.delete({ where: { id } });
  await logGroupAudit({
    userId: actorUserId,
    action: "ROLE_DELETE",
    entityType: "Role",
    entityId: id,
    description: `Deleted role '${existing.name}'`,
  });
  return { deleted: true };
}
