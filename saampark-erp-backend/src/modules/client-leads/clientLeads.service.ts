import { PrismaClient } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { AppError } from "../../shared/errors";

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

export async function assertExclusiveClientOwner(req: Parameters<Parameters<typeof asyncHandler>[0]>[0]) {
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
