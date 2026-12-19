import { Request, Response } from "express";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import * as service from "./company.service";

export const list = asyncHandler(async (_req: Request, res: Response) => {
  return sendSuccess(res, await service.listCompanies(), "Companies fetched");
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.getCompanyById(req.params.id));
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.createCompany(req.body, req.groupUser!.sub);
  return sendSuccess(res, data, "Company created", 201);
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.updateCompany(req.params.id, req.body, req.groupUser!.sub);
  return sendSuccess(res, data, "Company updated");
});

export const provision = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.provisionExistingCompany(req.params.id, req.groupUser!.sub);
  return sendSuccess(res, data, "Tenant database provisioned");
});

export const testConnection = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.checkCompanyDb(req.params.id), "DB connection healthy");
});

export const listActiveTenantsInternal = asyncHandler(async (_req: Request, res: Response) => {
  return sendSuccess(res, await service.listActiveTenantsInternal(), "Active tenants fetched");
});

export const resolveTenant = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.resolveTenantByDomain(req.body.domain));
});
