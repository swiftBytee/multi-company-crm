import { Router } from "express";
import { requireGroupAuth, requireSuperAdmin, requireInternalSsoSecret } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import * as ctrl from "./role.controller";
import { createRoleSchema, updateRoleSchema } from "./role.validator";

const router = Router();

// Server-to-server role list for tenant ERP searchable RBAC dropdown
router.get("/internal/by-company/:companyId", requireInternalSsoSecret, ctrl.listForCompanyInternal);

router.use(requireGroupAuth, requireSuperAdmin);

router.get("/", ctrl.list);
router.post("/", validateBody(createRoleSchema), ctrl.create);
router.patch("/:id", validateBody(updateRoleSchema), ctrl.update);
router.delete("/:id", ctrl.remove);

export default router;
