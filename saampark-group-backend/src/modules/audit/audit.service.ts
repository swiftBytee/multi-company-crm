import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";

export async function logGroupAudit(input: {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  description: string;
  metaJson?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}) {
  await prisma.groupAuditLog.create({
    data: {
      userId: input.userId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      description: input.description,
      metaJson: input.metaJson,
      ipAddress: input.ipAddress ?? null,
    },
  });
}

export async function listGroupAuditLogs(params: { action?: string; entityType?: string; page: number; limit: number }) {
  const where: Prisma.GroupAuditLogWhereInput = {
    ...(params.action ? { action: params.action } : {}),
    ...(params.entityType ? { entityType: params.entityType } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.groupAuditLog.findMany({
      where,
      include: { user: { select: { id: true, fullName: true, email: true } } },
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
    }),
    prisma.groupAuditLog.count({ where }),
  ]);
  return { items, total, page: params.page, limit: params.limit };
}
