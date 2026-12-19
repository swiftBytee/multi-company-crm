import { Router } from "express";
import { requireGroupAuth, requireSuperAdmin, requireInternalSsoSecret } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import * as ctrl from "./company.controller";
import { createCompanySchema, updateCompanySchema, resolveTenantSchema } from "./company.validator";

const router = Router();

// Internal tenant resolver for saampark-erp-backend
router.post("/internal/resolve-tenant", requireInternalSsoSecret, validateBody(resolveTenantSchema), ctrl.resolveTenant);
router.get("/internal/active-tenants", requireInternalSsoSecret, ctrl.listActiveTenantsInternal);

router.use(requireGroupAuth, requireSuperAdmin);
router.get("/", ctrl.list);
router.get("/:id", ctrl.getOne);
router.post("/", validateBody(createCompanySchema), ctrl.create);
router.patch("/:id", validateBody(updateCompanySchema), ctrl.update);
router.post("/:id/provision-db", ctrl.provision);
router.post("/:id/test-db", ctrl.testConnection);

export default router;
