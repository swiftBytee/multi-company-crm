import { Router } from "express";
import { z } from "zod";
import { PrismaClient } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { requireAuth } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";

const router = Router();
router.use(requireAuth);

export async function evaluateClientPrivateLeadsAccess(db: PrismaClient, clientId: string) {
  const [client, settings, dmEngagements] = await Promise.all([
    db.client.findUnique({ where: { id: clientId }, select: { hasPrivateLeadsAccess: true } }),
    db.companyGeneralSetting.findFirst({ select: { clientLeadsMinDmMonths: true } }),
    db.serviceEngagement.findMany({
      where: { clientId, deletedAt: null, status: { in: ["ACTIVE", "PENDING_START", "COMPLETED"] } },
      include: { service: { include: { category: { select: { slug: true, name: true } } } } },
    }),
  ]);

  const minDmMonths = settings?.clientLeadsMinDmMonths ?? 3;
  const maxDmMonthsPurchased = dmEngagements.reduce((max, eng) => {
    const slug = (eng.service.category?.slug || "").toLowerCase();
    const cat = (eng.service.category?.name || "").toLowerCase();
    const srv = (eng.service.name || "").toLowerCase();
    const isDm = slug === "digital-marketing" || cat.includes("digital marketing") || /digital\s*marketing|seo|smm|meta\s*ads|social\s*media/.test(srv);
    return isDm ? Math.max(max, Number(eng.totalServiceCycles || 0)) : max;
  }, 0);

  const manualGranted = Boolean(client?.hasPrivateLeadsAccess);
  const eligible = manualGranted || maxDmMonthsPurchased >= minDmMonths;
  return { eligible, manualGranted, maxDmMonthsPurchased, minDmMonths };
}

router.get("/access-status", asyncHandler(async (req, res) => {
  if (!req.user?.linkedClientId) {
    return sendSuccess(res, { isClientPortal: false, eligible: false, minDmMonths: 3, maxDmMonthsPurchased: 0 });
  }
  const status = await evaluateClientPrivateLeadsAccess(req.tenantDb, req.user.linkedClientId);
  return sendSuccess(res, { isClientPortal: true, ...status });
}));

async function assertExclusiveClientOwner(req: Parameters<Parameters<typeof asyncHandler>[0]>[0]) {
  const clientId = req.user?.linkedClientId;
  if (!clientId) {
    throw new AppError(
      403,
      "Client Private Leads are strictly exclusive to the client account. Company staff and admins cannot access this table.",
      "CLIENT_PRIVATE_ONLY"
    );
  }
  const access = await evaluateClientPrivateLeadsAccess(req.tenantDb, clientId);
  if (!access.eligible) {
    throw new AppError(
      403,
      `Private Leads CRM requires a Digital Marketing package of at least ${access.minDmMonths} months (or exclusive unlock).`,
      "PRIVATE_LEADS_NOT_UNLOCKED"
    );
  }
  return clientId;
}

router.get("/", asyncHandler(async (req, res) => {
  const clientId = await assertExclusiveClientOwner(req);
  return sendSuccess(res, await req.tenantDb.clientOwnLead.findMany({
    where: { clientId, ...(req.query.stage ? { stage: String(req.query.stage) } : {}) },
    orderBy: { createdAt: "desc" },
  }));
}));

router.post("/", validateBody(z.object({
  leadName: z.string().min(2),
  companyName: z.string().optional().nullable(),
  phone: z.string().min(6),
  email: z.string().email().optional().nullable().or(z.literal("")),
  source: z.string().optional().nullable(),
  stage: z.string().default("NEW"),
  estimatedBudget: z.coerce.number().min(0).optional().nullable(),
  followUpDate: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const clientId = await assertExclusiveClientOwner(req);
  const { email, followUpDate, ...rest } = req.body;
  const created = await req.tenantDb.clientOwnLead.create({
    data: { ...rest, clientId, email: email || null, followUpDate: followUpDate ? new Date(followUpDate) : null },
  });
  return sendSuccess(res, created, "Private lead added", 201);
}));

router.patch("/:id", validateBody(z.object({
  leadName: z.string().min(2).optional(),
  companyName: z.string().optional().nullable(),
  phone: z.string().min(6).optional(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  source: z.string().optional().nullable(),
  stage: z.string().optional(),
  estimatedBudget: z.coerce.number().min(0).optional().nullable(),
  followUpDate: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const clientId = await assertExclusiveClientOwner(req);
  const existing = await req.tenantDb.clientOwnLead.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.clientId !== clientId) throw new AppError(404, "Lead not found");
  const { email, followUpDate, ...rest } = req.body;
  const updated = await req.tenantDb.clientOwnLead.update({
    where: { id: existing.id },
    data: { ...rest, ...(email !== undefined ? { email: email || null } : {}), ...(followUpDate !== undefined ? { followUpDate: followUpDate ? new Date(followUpDate) : null } : {}) },
  });
  return sendSuccess(res, updated, "Private lead updated");
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  const clientId = await assertExclusiveClientOwner(req);
  const existing = await req.tenantDb.clientOwnLead.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.clientId !== clientId) throw new AppError(404, "Lead not found");
  await req.tenantDb.clientOwnLead.delete({ where: { id: existing.id } });
  return sendSuccess(res, { deleted: true }, "Private lead deleted");
}));

export default router;
