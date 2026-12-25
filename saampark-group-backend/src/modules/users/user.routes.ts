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
  companyCreateUserInternalSchema,
  sendContactChangeOtpSchema,
  verifyContactChangeOtpSchema,
} from "./user.validator";

const router = Router();

// Server-to-server internal endpoints called strictly by Tenant ERP backends
router.post("/internal/by-role-slugs", requireInternalSsoSecret, validateBody(usersByRoleSlugsSchema), ctrl.listByRoleSlugsInternal);
router.get("/internal/by-company/:companyId", requireInternalSsoSecret, ctrl.listByCompanyInternal);
router.post("/internal/company-create", requireInternalSsoSecret, validateBody(companyCreateUserInternalSchema), ctrl.createCompanyUserInternal);

router.use(requireGroupAuth, requireSuperAdmin);

router.get("/", ctrl.list);
router.post("/", validateBody(createUserSchema), ctrl.create);
router.patch("/:id", validateBody(updateUserSchema), ctrl.update);
router.post("/:id/reset-password", validateBody(resetPasswordSchema), ctrl.resetPassword);
router.post("/:id/contact-change/send-otp", validateBody(sendContactChangeOtpSchema), ctrl.sendContactChangeOtp);
router.post("/:id/contact-change/verify", validateBody(verifyContactChangeOtpSchema), ctrl.verifyContactChangeOtp);
router.post("/:id/assignments", validateBody(assignRoleSchema), ctrl.assignRole);
router.delete("/assignments/:assignmentId", ctrl.removeRole);

export default router;
