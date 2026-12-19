import { Router } from "express";
import { z } from "zod";
import { FieldSessionStatus, LeadStatus, VisitOutcome, VisitPurpose, VisitStatus } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { calculateRouteDistanceKm, haversineDistanceMeters } from "../../shared/geo";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { getFinancialYear, startOfDayUtc } from "../../shared/date";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { createUploader, toPublicUploadUrl } from "../../shared/middleware/upload";

const router = Router();
const visitUploader = createUploader("visits");
router.use(requireAuth);

router.get("/sessions", asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  return sendSuccess(res, await req.tenantDb.fieldShiftSession.findMany({
    where: isAdmin ? {} : { employeeId: emp?.id ?? "none" },
    include: { employee: { include: { user: { select: { fullName: true } } } }, _count: { select: { routePings: true, visits: true } } },
    orderBy: { startedAt: "desc" },
    take: 100,
  }));
}));

router.get("/visits", asyncHandler(async (req, res) => {
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  return sendSuccess(res, await req.tenantDb.clientVisit.findMany({
    where: isAdmin ? {} : { employeeId: emp?.id ?? "none" },
    include: { employee: { include: { user: { select: { fullName: true } } } }, lead: { select: { businessName: true } }, client: { select: { companyName: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  }));
}));

router.post("/sessions/start", visitUploader.single("selfie"), asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub }, include: { branch: true } });
  if (!emp) throw new AppError(404, "Employee profile required");
  if (!emp.enableRouteTracking && emp.employeeCategory !== "SALES_FIELD") {
    throw new AppError(403, "Route tracking is only enabled for field sales employees");
  }
  const lat = Number(req.body.latitude);
  const lng = Number(req.body.longitude);
  if (isNaN(lat) || isNaN(lng)) throw new AppError(400, "Valid GPS coordinates required");

  const session = await req.tenantDb.fieldShiftSession.create({
    data: {
      employeeId: emp.id,
      branchId: emp.branchId,
      shiftDate: startOfDayUtc(),
      status: FieldSessionStatus.ACTIVE,
      startLat: lat,
      startLng: lng,
      startAccuracyM: req.body.accuracyMeters ? Number(req.body.accuracyMeters) : null,
      startSelfieUrl: req.file ? toPublicUploadUrl("visits", req.file.filename) : null,
      startSource: String(req.body.startSource || "DIRECT_FIELD"),
    },
  });
  return sendSuccess(res, session, "Field shift started", 201);
}));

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
})), asyncHandler(async (req, res) => {
  const session = await req.tenantDb.fieldShiftSession.findUnique({ where: { id: req.body.sessionId } });
  if (!session) throw new AppError(404, "Field session not found");
  const setting = await req.tenantDb.companyGeneralSetting.findFirst({ select: { routePingRetentionDays: true } });
  const retentionDays = setting?.routePingRetentionDays ?? 90;
  const expiresAt = new Date(Date.now() + retentionDays * 86400000);

  await req.tenantDb.salesRoutePing.createMany({
    data: req.body.pings.map((p: {
      latitude: number; longitude: number; accuracyMeters?: number | null; speedMps?: number | null;
      headingDeg?: number | null; batteryPercent?: number | null; isMockLocation: boolean; recordedAt: string;
    }) => ({
      sessionId: session.id,
      employeeId: session.employeeId,
      latitude: p.latitude,
      longitude: p.longitude,
      accuracyMeters: p.accuracyMeters ?? null,
      speedMps: p.speedMps ?? null,
      headingDeg: p.headingDeg ?? null,
      batteryPercent: p.batteryPercent ?? null,
      isMockLocation: p.isMockLocation,
      recordedAt: new Date(p.recordedAt),
      expiresAt,
    })),
  });
  return sendSuccess(res, { savedCount: req.body.pings.length }, "Route pings ingested", 201);
}));

router.post("/sessions/:id/end", visitUploader.single("selfie"), asyncHandler(async (req, res) => {
  const session = await req.tenantDb.fieldShiftSession.findUnique({
    where: { id: req.params.id },
    include: { employee: true, visits: true },
  });
  if (!session) throw new AppError(404, "Field session not found");
  const pings = await req.tenantDb.salesRoutePing.findMany({ where: { sessionId: session.id }, orderBy: { recordedAt: "asc" } });
  const totalDistanceKm = calculateRouteDistanceKm(pings.map((p) => ({
    latitude: Number(p.latitude),
    longitude: Number(p.longitude),
    accuracyMeters: p.accuracyMeters ? Number(p.accuracyMeters) : null,
    isMockLocation: p.isMockLocation,
  })));
  const setting = await req.tenantDb.companyGeneralSetting.findFirst({ select: { defaultFuelRatePerKm: true } });
  const rate = Number(session.employee.fuelAllowancePerKm ?? setting?.defaultFuelRatePerKm ?? 0);
  const estimatedAllowance = round2(totalDistanceKm * rate);

  const updated = await req.tenantDb.fieldShiftSession.update({
    where: { id: session.id },
    data: {
      status: FieldSessionStatus.COMPLETED,
      endedAt: new Date(),
      endLat: req.body.latitude ? Number(req.body.latitude) : null,
      endLng: req.body.longitude ? Number(req.body.longitude) : null,
      endSelfieUrl: req.file ? toPublicUploadUrl("visits", req.file.filename) : null,
      totalDistanceKm,
      estimatedAllowance,
      totalVisitsCount: session.visits.length,
    },
  });
  return sendSuccess(res, updated, "Field shift closed");
}));

router.get("/sessions/:id/route", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const session = await req.tenantDb.fieldShiftSession.findUnique({
    where: { id: req.params.id },
    include: {
      employee: { include: { user: { select: { fullName: true } } } },
      routePings: { orderBy: { recordedAt: "asc" } },
      visits: { include: { lead: { select: { businessName: true } }, client: { select: { companyName: true } } }, orderBy: { checkInAt: "asc" } },
    },
  });
  if (!session) throw new AppError(404, "Session not found");
  return sendSuccess(res, session);
}));

router.post("/visits/check-in", visitUploader.single("selfie"), asyncHandler(async (req, res) => {
  const emp = await req.tenantDb.employeeProfile.findUnique({ where: { userId: req.user!.sub } });
  if (!emp) throw new AppError(404, "Employee profile not found");
  const visitCode = await nextDocumentNumber(req.tenantDb, { docType: "VISIT", prefix: "VST", financialYear: getFinancialYear(), branchId: emp.branchId });

  const lat = req.body.latitude ? Number(req.body.latitude) : null;
  const lng = req.body.longitude ? Number(req.body.longitude) : null;
  let distanceFromPinM: number | null = null;
  if (lat !== null && lng !== null && req.body.leadId) {
    const l = await req.tenantDb.lead.findUnique({ where: { id: String(req.body.leadId) } });
    if (l?.latitude && l?.longitude) {
      distanceFromPinM = haversineDistanceMeters(lat, lng, Number(l.latitude), Number(l.longitude));
    }
  }

  const visit = await req.tenantDb.clientVisit.create({
    data: {
      visitCode,
      sessionId: req.body.sessionId || null,
      employeeId: emp.id,
      branchId: emp.branchId,
      subBranchId: emp.subBranchId,
      leadId: req.body.leadId || null,
      clientId: req.body.clientId || null,
      prospectName: req.body.prospectName || null,
      prospectPhone: req.body.prospectPhone || null,
      visitPurpose: (req.body.visitPurpose as VisitPurpose) || VisitPurpose.NEW_PITCH,
      status: VisitStatus.CHECKED_IN,
      checkInAt: new Date(),
      checkInLat: lat,
      checkInLng: lng,
      checkInAccuracyM: req.body.accuracyMeters ? Number(req.body.accuracyMeters) : null,
      checkInSelfieUrl: req.file ? toPublicUploadUrl("visits", req.file.filename) : null,
      distanceFromPinM,
    },
  });
  return sendSuccess(res, visit, "Visit checked in", 201);
}));

router.post("/visits/:id/check-out", validateBody(z.object({
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional(),
  outcome: z.nativeEnum(VisitOutcome),
  remarks: z.string().optional(),
  nextFollowUpDate: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const visit = await req.tenantDb.clientVisit.findUnique({ where: { id: req.params.id } });
  if (!visit) throw new AppError(404, "Visit not found");
  const durationMinutes = visit.checkInAt ? Math.max(1, Math.round((Date.now() - visit.checkInAt.getTime()) / 60000)) : null;

  const updated = await req.tenantDb.$transaction(async (tx) => {
    const v = await tx.clientVisit.update({
      where: { id: visit.id },
      data: {
        status: VisitStatus.COMPLETED,
        checkOutAt: new Date(),
        checkOutLat: req.body.latitude ?? null,
        checkOutLng: req.body.longitude ?? null,
        durationMinutes,
        outcome: req.body.outcome,
        remarks: req.body.remarks,
        nextFollowUpDate: req.body.nextFollowUpDate ? new Date(req.body.nextFollowUpDate) : null,
      },
    });
    if (visit.leadId) {
      const lead = await tx.lead.findUnique({ where: { id: visit.leadId } });
      if (lead && lead.status !== LeadStatus.WON) {
        await tx.lead.update({
          where: { id: lead.id },
          data: {
            status: LeadStatus.STORE_VISIT,
            ...(req.body.nextFollowUpDate ? { reminderDate: new Date(req.body.nextFollowUpDate) } : {}),
          },
        });
        await tx.leadStageHistory.create({
          data: { leadId: lead.id, fromStatus: lead.status, toStatus: LeadStatus.STORE_VISIT, changedById: req.user!.sub, remarks: `Field visit ${visit.visitCode}: ${req.body.outcome}` },
        });
      }
    }
    return v;
  });
  return sendSuccess(res, updated, "Visit checked out");
}));

export default router;
