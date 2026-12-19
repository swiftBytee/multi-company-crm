import { Request, Response, NextFunction } from "express";
import { Prisma } from "@prisma/client";
import { AppError } from "../errors";
import { sendError } from "../response";
import { logger } from "../logger";

export function notFoundHandler(req: Request, res: Response) {
  return sendError(res, 404, `Route not found: ${req.method} ${req.originalUrl}`, "NOT_FOUND");
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.message, err.code, err.details);
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return sendError(res, 409, "A record with this unique value already exists", "UNIQUE_CONFLICT", err.meta);
    }
    if (err.code === "P2025") {
      return sendError(res, 404, "Requested record was not found", "NOT_FOUND");
    }
  }
  logger.error("Unhandled Group Backend error:", err);
  return sendError(res, 500, "Internal server error", "INTERNAL_ERROR");
}
