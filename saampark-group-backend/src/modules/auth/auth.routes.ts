import { Router } from "express";
import { validateBody } from "../../shared/middleware/validate";
import { requireGroupAuth, requireInternalSsoSecret } from "../../shared/middleware/auth";
import { authRateLimiter } from "../../shared/middleware/rateLimiter";
import * as ctrl from "./auth.controller";
import { loginSchema, selectContextSchema, ssoExchangeSchema, changePasswordSchema } from "./auth.validator";

const router = Router();

router.post("/login", authRateLimiter, validateBody(loginSchema), ctrl.login);
router.post("/logout", ctrl.logout);
router.get("/me", requireGroupAuth, ctrl.me);
router.post("/select-context", requireGroupAuth, validateBody(selectContextSchema), ctrl.selectContext);
router.post("/change-password", requireGroupAuth, validateBody(changePasswordSchema), ctrl.changePassword);

// Server-to-server SSO exchange called strictly by saampark-erp-backend
router.post("/sso/exchange", requireInternalSsoSecret, validateBody(ssoExchangeSchema), ctrl.ssoExchange);

export default router;
