import { Router } from "express";
import { requireGroupAuth, requireSuperAdmin } from "../../shared/middleware/auth";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { listGroupAuditLogs } from "./audit.service";

const router = Router();

router.use(requireGroupAuth, requireSuperAdmin);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const result = await listGroupAuditLogs({
      action: typeof req.query.action === "string" ? req.query.action : undefined,
      entityType: typeof req.query.entityType === "string" ? req.query.entityType : undefined,
      page,
      limit,
    });
    return sendSuccess(res, result.items, "Audit logs fetched", 200, {
      total: result.total,
      page: result.page,
      limit: result.limit,
    });
  })
);

export default router;
