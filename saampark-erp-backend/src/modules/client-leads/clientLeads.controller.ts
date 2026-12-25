import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { buildDateRangeFilter, parsePagination, pickOrderBy, sendPaginated } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { evaluateClientPrivateLeadsAccess, assertExclusiveClientOwner } from "./clientLeads.service";

export const listAccessStatus = asyncHandler(async (req, res) => {
  if (!req.user?.linkedClientId) {
    return sendSuccess(res, { isClientPortal: false, eligible: false, minDmMonths: 3, maxDmMonthsPurchased: 0 });
  }
  const status = await evaluateClientPrivateLeadsAccess(req.tenantDb, req.user.linkedClientId);
  return sendSuccess(res, { isClientPortal: true, ...status });
});

export const listAll = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "createdAt" });
  const clientId = await assertExclusiveClientOwner(req);
  const dateRange = buildDateRangeFilter(p);
  const where = {
    clientId,
    ...(req.query.stage ? { stage: String(req.query.stage) } : {}),
    ...(dateRange ? { createdAt: dateRange } : {}),
    ...(p.search
      ? {
          OR: [
            { leadName: { contains: p.search } },
            { companyName: { contains: p.search } },
            { phone: { contains: p.search } },
            { email: { contains: p.search } },
            { source: { contains: p.search } },
          ],
        }
      : {}),
  };
  const orderBy = pickOrderBy(p, ["createdAt", "leadName", "stage", "followUpDate", "estimatedBudget"], { createdAt: "desc" });
  const [rows, total] = await Promise.all([
    req.tenantDb.clientOwnLead.findMany({ where, orderBy, skip: p.skip, take: p.take }),
    req.tenantDb.clientOwnLead.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const create = asyncHandler(async (req, res) => {
  const clientId = await assertExclusiveClientOwner(req);
  const { email, followUpDate, ...rest } = req.body;
  const created = await req.tenantDb.clientOwnLead.create({
    data: { ...rest, clientId, email: email || null, followUpDate: followUpDate ? new Date(followUpDate) : null },
  });
  return sendSuccess(res, created, "Private lead added", 201);
});

export const updateById = asyncHandler(async (req, res) => {
  const clientId = await assertExclusiveClientOwner(req);
  const existing = await req.tenantDb.clientOwnLead.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.clientId !== clientId) throw new AppError(404, "Lead not found");
  const { email, followUpDate, ...rest } = req.body;
  const updated = await req.tenantDb.clientOwnLead.update({
    where: { id: existing.id },
    data: { ...rest, ...(email !== undefined ? { email: email || null } : {}), ...(followUpDate !== undefined ? { followUpDate: followUpDate ? new Date(followUpDate) : null } : {}) },
  });
  return sendSuccess(res, updated, "Private lead updated");
});

export const deleteById = asyncHandler(async (req, res) => {
  const clientId = await assertExclusiveClientOwner(req);
  const existing = await req.tenantDb.clientOwnLead.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.clientId !== clientId) throw new AppError(404, "Lead not found");
  await req.tenantDb.clientOwnLead.delete({ where: { id: existing.id } });
  return sendSuccess(res, { deleted: true }, "Private lead deleted");
});
