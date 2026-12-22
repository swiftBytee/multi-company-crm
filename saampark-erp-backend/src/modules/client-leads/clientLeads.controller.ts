import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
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
  const clientId = await assertExclusiveClientOwner(req);
  return sendSuccess(res, await req.tenantDb.clientOwnLead.findMany({
    where: { clientId, ...(req.query.stage ? { stage: String(req.query.stage) } : {}) },
    orderBy: { createdAt: "desc" },
  }));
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
