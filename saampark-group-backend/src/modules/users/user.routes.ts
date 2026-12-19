import { Router } from "express";
import { requireGroupAuth, requireSuperAdmin, requireInternalSsoSecret } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import * as ctrl from "./user.controller";
import {
  createUserSchema,
  updateUserSchema,
  resetPasswordSchema,
  assignRoleSchema,
  usersByRoleSlugsSchema,
} from "./user.validator";

const router = Router();

// Server-to-server lookup for role-targeted alerts (e.g., unassigned project ticket broadcast)
router.post("/internal/by-role-slugs", requireInternalSsoSecret, validateBody(usersByRoleSlugsSchema), ctrl.listByRoleSlugsInternal);

router.use(requireGroupAuth, requireSuperAdmin);

router.get("/", ctrl.list);
router.post("/", validateBody(createUserSchema), ctrl.create);
router.patch("/:id", validateBody(updateUserSchema), ctrl.update);
router.post("/:id/reset-password", validateBody(resetPasswordSchema), ctrl.resetPassword);
router.post("/:id/assignments", validateBody(assignRoleSchema), ctrl.assignRole);
router.delete("/assignments/:assignmentId", ctrl.removeRole);

export default router;
