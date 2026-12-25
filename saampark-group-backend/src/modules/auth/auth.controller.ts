import { Request, Response } from "express";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { env } from "../../config/env";
import * as authService from "./auth.service";
import { prisma } from "../../config/prisma";

export const login = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.login(req.body.email, req.body.password, req.ip);
  res.cookie("saampark_group_token", result.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    maxAge: 12 * 60 * 60 * 1000,
  });
  return sendSuccess(res, result, "Login successful");
});

export const logout = asyncHandler(async (_req: Request, res: Response) => {
  res.clearCookie("saampark_group_token");
  return sendSuccess(res, { loggedOut: true }, "Logged out");
});

export const me = asyncHandler(async (req: Request, res: Response) => {
  const user = await prisma.user.findUnique({
    where: { id: req.groupUser!.sub },
    select: {
      id: true,
      globalUserCode: true,
      fullName: true,
      email: true,
      phone: true,
      avatarUrl: true,
      isSuperAdmin: true,
      isActive: true,
      lastLoginAt: true,
    },
  });
  const companies = await authService.getUserCompanyChoices(req.groupUser!.sub);
  return sendSuccess(res, { user, companies });
});

export const selectContext = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.selectContextAndIssueSsoCode({
    userId: req.groupUser!.sub,
    isSuperAdmin: req.groupUser!.isSuperAdmin,
    companyId: req.body.companyId,
    roleId: req.body.roleId,
    targetDomain: req.body.targetDomain,
    ipAddress: req.ip,
    userAgent: req.headers["user-agent"],
  });
  return sendSuccess(res, result, result.requiresRolePicker ? "Select a role to continue" : "SSO handoff ready");
});

export const ssoExchange = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.exchangeSsoCode(req.body.code, req.body.domain);
  return sendSuccess(res, data, "SSO code exchanged");
});

export const companyLoginInternal = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.companyLoginInternal(req.body.email, req.body.password, req.body.domain, req.ip);
  return sendSuccess(res, data, "Direct company login verified");
});

export const changePassword = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.changePassword(req.groupUser!.sub, req.body.currentPassword, req.body.newPassword);
  return sendSuccess(res, data, "Password updated");
});

export const reauthSuperAdmin = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.verifySecondLogin(req.body.email, req.body.password, req.groupUser!.sub, req.ip);
  return sendSuccess(res, data, "Second login verified");
});

export const issueGroupHandoffInternal = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.issueGroupHandoffToken(req.body.masterUserId);
  return sendSuccess(res, data, "Group handoff token issued");
});

export const handoffExchange = asyncHandler(async (req: Request, res: Response) => {
  const result = await authService.exchangeGroupHandoffToken(req.body.token, req.ip);
  res.cookie("saampark_group_token", result.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    maxAge: 12 * 60 * 60 * 1000,
  });
  return sendSuccess(res, result, "Group session restored");
});
