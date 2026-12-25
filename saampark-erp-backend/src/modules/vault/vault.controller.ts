import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { buildDateRangeFilter, parsePagination, pickOrderBy, sendPaginated } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { encryptSecret } from "../../shared/crypto";
import { safeDecrypt } from "./vault.service";

export const listAll = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "updatedAt" });
  const dateRange = buildDateRangeFilter(p);
  const where = {
    ...(req.query.category ? { category: String(req.query.category) } : {}),
    ...(req.query.projectId ? { projectId: String(req.query.projectId) } : {}),
    ...(req.query.clientId ? { clientId: String(req.query.clientId) } : {}),
    ...(dateRange ? { updatedAt: dateRange } : {}),
    ...(p.search
      ? {
          OR: [
            { title: { contains: p.search } },
            { platform: { contains: p.search } },
            { usernameOrEmail: { contains: p.search } },
            { tags: { contains: p.search } },
            { project: { projectCode: { contains: p.search } } },
            { project: { title: { contains: p.search } } },
            { client: { companyName: { contains: p.search } } },
          ],
        }
      : {}),
  };
  const orderBy = pickOrderBy(p, ["updatedAt", "title", "category", "usernameOrEmail"], { updatedAt: "desc" });
  const [rows, total] = await Promise.all([
    req.tenantDb.secretVaultRecord.findMany({
      where,
      include: {
        project: { select: { id: true, projectCode: true, title: true } },
        client: { select: { id: true, clientCode: true, companyName: true } },
        createdBy: { select: { id: true, fullName: true } },
        updatedBy: { select: { id: true, fullName: true } },
      },
      orderBy,
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.secretVaultRecord.count({ where }),
  ]);

  const formatted = rows.map((r) => ({
    id: r.id,
    title: r.title,
    category: r.category,
    platform: r.platform,
    projectId: r.projectId,
    clientId: r.clientId,
    url: r.url,
    usernameOrEmail: r.usernameOrEmail,
    secretValue: safeDecrypt(r.secretValueEncrypted),
    secondarySecret: safeDecrypt(r.secondarySecretEncrypted),
    tags: r.tags,
    notes: r.notes,
    project: r.project,
    client: r.client,
    createdBy: r.createdBy,
    updatedBy: r.updatedBy,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));

  return sendPaginated(res, formatted, total, p);
});

export const create = asyncHandler(async (req, res) => {
  const b = req.body;
  const created = await req.tenantDb.secretVaultRecord.create({
    data: {
      title: b.title,
      category: b.category,
      platform: b.platform || null,
      projectId: b.projectId || null,
      clientId: b.clientId || null,
      url: b.url || null,
      usernameOrEmail: b.usernameOrEmail || null,
      secretValueEncrypted: b.secretValue ? encryptSecret(b.secretValue) : null,
      secondarySecretEncrypted: b.secondarySecret ? encryptSecret(b.secondarySecret) : null,
      tags: b.tags || null,
      notes: b.notes || null,
      createdById: req.user!.sub,
      updatedById: req.user!.sub,
    },
  });
  return sendSuccess(res, created, "Secret record encrypted & saved", 201);
});

export const updateById = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.secretVaultRecord.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new AppError(404, "Vault record not found");
  const b = req.body;
  const updated = await req.tenantDb.secretVaultRecord.update({
    where: { id: existing.id },
    data: {
      ...(b.title !== undefined ? { title: b.title } : {}),
      ...(b.category !== undefined ? { category: b.category } : {}),
      ...(b.platform !== undefined ? { platform: b.platform || null } : {}),
      ...(b.projectId !== undefined ? { projectId: b.projectId || null } : {}),
      ...(b.clientId !== undefined ? { clientId: b.clientId || null } : {}),
      ...(b.url !== undefined ? { url: b.url || null } : {}),
      ...(b.usernameOrEmail !== undefined ? { usernameOrEmail: b.usernameOrEmail || null } : {}),
      ...(b.secretValue !== undefined ? { secretValueEncrypted: b.secretValue ? encryptSecret(b.secretValue) : null } : {}),
      ...(b.secondarySecret !== undefined ? { secondarySecretEncrypted: b.secondarySecret ? encryptSecret(b.secondarySecret) : null } : {}),
      ...(b.tags !== undefined ? { tags: b.tags || null } : {}),
      ...(b.notes !== undefined ? { notes: b.notes || null } : {}),
      updatedById: req.user!.sub,
    },
  });
  return sendSuccess(res, updated, "Secret record updated");
});

export const deleteById = asyncHandler(async (req, res) => {
  await req.tenantDb.secretVaultRecord.delete({ where: { id: req.params.id } });
  return sendSuccess(res, { deleted: true }, "Secret record permanently deleted");
});
