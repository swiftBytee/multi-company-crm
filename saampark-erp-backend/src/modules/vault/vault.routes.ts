import { Router } from "express";
import { requireAuth, requireSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import * as vaultController from "./vault.controller";
import { vaultSchema } from "./vault.service";

const router = Router();

router.use(requireAuth, requireSuperAdmin);

router.get("/", vaultController.listAll);

router.post("/", validateBody(vaultSchema), vaultController.create);

router.patch("/:id", validateBody(vaultSchema.partial()), vaultController.updateById);

router.delete("/:id", vaultController.deleteById);

export default router;
