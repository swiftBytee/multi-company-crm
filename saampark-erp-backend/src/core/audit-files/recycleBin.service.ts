import { Prisma, PrismaClient } from "@prisma/client";
import { AppError } from "../../shared/errors";

export async function softDeleteEntity(
  db: PrismaClient,
  input: {
    moduleCode: string;
    entityType: "Lead" | "Client" | "Quotation" | "ServiceEngagement" | "Project" | "Invoice" | "Expense" | "LegalComplianceRecord";
    entityId: string;
    displayTitle: string;
    deletedById: string;
    snapshotJson?: Prisma.InputJsonValue;
  }
) {
  const now = new Date();
  await db.$transaction(async (tx) => {
    switch (input.entityType) {
      case "Lead": await tx.lead.update({ where: { id: input.entityId }, data: { deletedAt: now, deletedById: input.deletedById } }); break;
      case "Client": await tx.client.update({ where: { id: input.entityId }, data: { deletedAt: now, deletedById: input.deletedById } }); break;
      case "Quotation": await tx.quotation.update({ where: { id: input.entityId }, data: { deletedAt: now, deletedById: input.deletedById } }); break;
      case "ServiceEngagement": await tx.serviceEngagement.update({ where: { id: input.entityId }, data: { deletedAt: now, deletedById: input.deletedById } }); break;
      case "Project": await tx.project.update({ where: { id: input.entityId }, data: { deletedAt: now, deletedById: input.deletedById } }); break;
      case "Invoice": await tx.invoice.update({ where: { id: input.entityId }, data: { deletedAt: now, deletedById: input.deletedById } }); break;
      case "Expense": await tx.expense.update({ where: { id: input.entityId }, data: { deletedAt: now, deletedById: input.deletedById } }); break;
      case "LegalComplianceRecord": await tx.legalComplianceRecord.update({ where: { id: input.entityId }, data: { deletedAt: now, deletedById: input.deletedById } }); break;
    }
    await tx.recycleBinEntry.upsert({
      where: { entityId: input.entityId },
      update: { deletedAt: now, deletedById: input.deletedById, restoredAt: null, snapshotJson: input.snapshotJson },
      create: {
        moduleCode: input.moduleCode,
        entityType: input.entityType,
        entityId: input.entityId,
        displayTitle: input.displayTitle,
        deletedById: input.deletedById,
        snapshotJson: input.snapshotJson,
      },
    });
  });
  return { deleted: true, entityId: input.entityId };
}

export async function restoreEntity(db: PrismaClient, entryId: string) {
  const entry = await db.recycleBinEntry.findUnique({ where: { id: entryId } });
  if (!entry) throw new AppError(404, "Recycle bin entry not found");

  await db.$transaction(async (tx) => {
    switch (entry.entityType) {
      case "Lead": await tx.lead.update({ where: { id: entry.entityId }, data: { deletedAt: null, deletedById: null } }); break;
      case "Client": await tx.client.update({ where: { id: entry.entityId }, data: { deletedAt: null, deletedById: null } }); break;
      case "Quotation": await tx.quotation.update({ where: { id: entry.entityId }, data: { deletedAt: null, deletedById: null } }); break;
      case "ServiceEngagement": await tx.serviceEngagement.update({ where: { id: entry.entityId }, data: { deletedAt: null, deletedById: null } }); break;
      case "Project": await tx.project.update({ where: { id: entry.entityId }, data: { deletedAt: null, deletedById: null } }); break;
      case "Invoice": await tx.invoice.update({ where: { id: entry.entityId }, data: { deletedAt: null, deletedById: null } }); break;
      case "Expense": await tx.expense.update({ where: { id: entry.entityId }, data: { deletedAt: null, deletedById: null } }); break;
      case "LegalComplianceRecord": await tx.legalComplianceRecord.update({ where: { id: entry.entityId }, data: { deletedAt: null, deletedById: null } }); break;
    }
    await tx.recycleBinEntry.update({ where: { id: entryId }, data: { restoredAt: new Date() } });
  });
  return { restored: true, entityId: entry.entityId, entityType: entry.entityType };
}
