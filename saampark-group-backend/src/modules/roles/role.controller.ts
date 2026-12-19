import { Request, Response } from "express";
import { RoleScope } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import * as service from "./role.service";

export const listForCompanyInternal = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.listRolesForCompanyInternal(req.params.companyId), "Company roles fetched");
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(500, Math.max(1, Number(req.query.limit || 50)));
  const result = await service.listRoles({
    search: typeof req.query.search === "string" ? req.query.search : undefined,
    scope: typeof req.query.scope === "string" ? (req.query.scope as RoleScope) : undefined,
    companyId: typeof req.query.companyId === "string" ? req.query.companyId : undefined,
    page,
    limit,
  });
  return sendSuccess(res, result.items, "Roles fetched", 200, { total: result.total, page, limit });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.createRole(req.body, req.groupUser!.sub), "Role created", 201);
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.updateRole(req.params.id, req.body, req.groupUser!.sub), "Role updated");
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.deleteRole(req.params.id, req.groupUser!.sub), "Role deleted");
});
