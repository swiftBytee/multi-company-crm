import { Prisma, PrismaClient } from "@prisma/client";

export async function logActivity(
  db: PrismaClient | Prisma.TransactionClient,
  input: {
    userId?: string | null;
    moduleCode: string;
    action: string;
    entityType: string;
    entityId: string;
    description: string;
    oldDataJson?: Prisma.InputJsonValue;
    newDataJson?: Prisma.InputJsonValue;
    ipAddress?: string | null;
  }
) {
  await db.activityLog.create({
    data: {
      userId: input.userId ?? null,
      moduleCode: input.moduleCode,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      description: input.description,
      oldDataJson: input.oldDataJson,
      newDataJson: input.newDataJson,
      ipAddress: input.ipAddress ?? null,
    },
  });
}
