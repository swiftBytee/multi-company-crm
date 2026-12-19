import { Request, Response } from "express";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import * as service from "./smtp.service";

export const list = asyncHandler(async (_req: Request, res: Response) => {
  return sendSuccess(res, await service.listConfigs());
});

export const upsert = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.upsertConfig(req.body), "Group SMTP saved");
});

export const test = asyncHandler(async (req: Request, res: Response) => {
  return sendSuccess(res, await service.sendTestEmail(req.body.purpose, req.body.toEmail), "Test email sent");
});
