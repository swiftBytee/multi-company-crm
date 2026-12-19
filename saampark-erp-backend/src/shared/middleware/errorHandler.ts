import { Request, Response, NextFunction } from "express";
import { Prisma } from "@prisma/client";
import { AppError } from "../errors";
import { sendError } from "../response";

export function notFoundHandler(req: Request, res: Response) {
  return sendError(res, 404, `Route not found: ${req.method} ${req.originalUrl}`, "NOT_FOUND");
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.message, err.code, err.details);
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return sendError(res, 409, "Duplicate unique record exists", "UNIQUE_CONFLICT", err.meta);
    }
    if (err.code === "P2025") {
      return sendError(res, 404, "Record not found", "NOT_FOUND");
    }
    if (err.code === "P2003") {
      return sendError(res, 400, "Invalid relational reference ID", "FK_CONSTRAINT", err.meta);
    }
  }
  console.error("[ERP ERROR]", err);
  return sendError(res, 500, "Internal server error", "INTERNAL_ERROR");
}
