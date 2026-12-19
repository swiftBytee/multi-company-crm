import { Router } from "express";
import { requireGroupAuth, requireSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import * as ctrl from "./smtp.controller";
import { upsertGroupSmtpSchema, testGroupSmtpSchema } from "./smtp.validator";

const router = Router();
router.use(requireGroupAuth, requireSuperAdmin);

router.get("/", ctrl.list);
router.put("/", validateBody(upsertGroupSmtpSchema), ctrl.upsert);
router.post("/test", validateBody(testGroupSmtpSchema), ctrl.test);

export default router;
