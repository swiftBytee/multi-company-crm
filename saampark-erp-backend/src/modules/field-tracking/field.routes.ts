import { Router } from "express";
import { z } from "zod";
import { VisitOutcome } from "@prisma/client";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { createUploader } from "../../shared/middleware/upload";
import * as fieldController from "./field.controller";

const router = Router();

const visitUploader = createUploader("visits");

router.use(requireAuth);

router.get("/sessions", fieldController.listSessions);

router.get("/visits", fieldController.listVisits);

router.post("/sessions/start", visitUploader.single("selfie"), fieldController.startSessions);

// Batched offline-resilient GPS breadcrumb upload
router.post("/pings", validateBody(z.object({
  sessionId: z.string().uuid(),
  pings: z.array(z.object({
    latitude: z.coerce.number().min(-90).max(90),
    longitude: z.coerce.number().min(-180).max(180),
    accuracyMeters: z.coerce.number().optional().nullable(),
    speedMps: z.coerce.number().optional().nullable(),
    headingDeg: z.coerce.number().optional().nullable(),
    batteryPercent: z.coerce.number().int().min(0).max(100).optional().nullable(),
    isMockLocation: z.boolean().default(false),
    recordedAt: z.string(),
  })).min(1).max(200),
})), fieldController.createPings);

router.post("/sessions/:id/end", visitUploader.single("selfie"), fieldController.endSessions);

router.get("/sessions/:id/route", requireAdminOrSuperAdmin, fieldController.getSessionsRoute);

router.post("/visits/check-in", visitUploader.single("selfie"), fieldController.createVisitsCheckIn);

router.post("/visits/:id/check-out", validateBody(z.object({
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional(),
  outcome: z.nativeEnum(VisitOutcome),
  remarks: z.string().optional(),
  nextFollowUpDate: z.string().optional().nullable(),
})), fieldController.createVisitsCheckOut);

export default router;
