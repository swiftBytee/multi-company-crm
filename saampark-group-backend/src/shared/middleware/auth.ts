import { Request, Response, NextFunction } from "express";
import { verifyGroupToken, GroupTokenPayload } from "../jwt";
import { AppError } from "../errors";
import { env } from "../../config/env";
import { timingSafeMatch } from "../crypto";

declare global {
  namespace Express {
    interface Request {
      groupUser?: GroupTokenPayload;
    }
  }
}

export function requireGroupAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const cookieToken = req.cookies?.saampark_group_token as string | undefined;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : cookieToken;

  if (!token) {
    return next(new AppError(401, "Authentication required", "UNAUTHORIZED"));
  }

  try {
    req.groupUser = verifyGroupToken(token);
    return next();
  } catch {
    return next(new AppError(401, "Invalid or expired session token", "TOKEN_INVALID"));
  }
}

export function requireSuperAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.groupUser) {
    return next(new AppError(401, "Authentication required", "UNAUTHORIZED"));
  }
  if (!req.groupUser.isSuperAdmin) {
    return next(new AppError(403, "Super Admin access required", "FORBIDDEN"));
  }
  return next();
}

export function requireInternalSsoSecret(req: Request, _res: Response, next: NextFunction) {
  const provided = req.headers["x-internal-sso-secret"];
  if (typeof provided !== "string" || !timingSafeMatch(provided, env.INTERNAL_SSO_SECRET)) {
    return next(new AppError(403, "Invalid internal service secret", "INTERNAL_AUTH_FAILED"));
  }
  return next();
}
