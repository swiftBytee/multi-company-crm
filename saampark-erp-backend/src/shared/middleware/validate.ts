import { Request, Response, NextFunction } from "express";
import { ZodTypeAny } from "zod";
import { AppError } from "../errors";

export function validateBody(schema: ZodTypeAny) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return next(new AppError(400, "Validation failed", "VALIDATION_ERROR", parsed.error.flatten().fieldErrors));
    }
    req.body = parsed.data;
    return next();
  };
}
