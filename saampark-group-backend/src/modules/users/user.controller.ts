import { Request, Response } from "express";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import * as service from "./user.service";

export const listByRoleSlugsInternal = asyncHandler(async (req: Request, res: Response) => {
  const users = await service.listUsersByRoleSlugsInternal(req.body.companyId, req.body.roleSlugs);
  return sendSuccess(res, users, "Matching role users fetched");
});

export const listByCompanyInternal = asyncHandler(async (req: Request, res: Response) => {
  const users = await service.listUsersByCompanyInternal(req.params.companyId);
  return sendSuccess(res, users, "Company users fetched");
});

export const createCompanyUserInternal = asyncHandler(async (req: Request, res: Response) => {
  const result = await service.createCompanyUserInternal(req.body);
  return sendSuccess(res, result, "Company user provisioned", 201);
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
  const result = await service.listUsers({
    search: typeof req.query.search === "string" ? req.query.search : undefined,
    companyId: typeof req.query.companyId === "string" ? req.query.companyId : undefined,
    page,
    limit,
  });
  return sendSuccess(res, result.items, "Users fetched", 200, { total: result.total, page, limit });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.createUser(req.body, req.groupUser!.sub), "User created", 201);
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.updateUser(req.params.id, req.body, req.groupUser!.sub), "User updated");
});

export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.resetUserPassword(req.params.id, req.body.newPassword, req.groupUser!.sub), "Password reset");
});

export const sendContactChangeOtp = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.sendUserContactChangeOtp(req.params.id, req.body.channel, req.body.newValue, req.groupUser!.sub);
  return sendSuccess(res, data, "Verification OTP sent");
});

export const verifyContactChangeOtp = asyncHandler(async (req: Request, res: Response) => {
  const data = await service.verifyUserContactChangeOtp(req.params.id, req.body.channel, req.body.newValue, req.body.otp, req.groupUser!.sub);
  return sendSuccess(res, data, "Contact updated after OTP verification");
});

export const assignRole = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.assignCompanyRole(req.params.id, req.body, req.groupUser!.sub), "Role assigned", 201);
});

export const removeRole = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.removeCompanyRole(req.params.assignmentId, req.groupUser!.sub), "Role removed");
});
