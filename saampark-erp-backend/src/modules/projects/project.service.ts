import { z } from "zod";
import { BillingCycleUnit, BillingTaxType, EarningSourceType, EarningStatus, EngagementStatus, InstallmentScheduleMode, InvoiceIssuanceMode, Prisma, PrismaClient, ProjectStatus, ServiceType } from "@prisma/client";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { addCycles, getFinancialYear } from "../../shared/date";
import { recordAutoExpense } from "../../shared/autoExpense";
import { syncEngagementReminders } from "../../core/reminders/reminder.service";
import { classifyMediaType, toPublicUploadUrl } from "../../shared/middleware/upload";

export function serializeTicketUploads(files: Express.Multer.File[] | undefined) {
  if (!Array.isArray(files) || files.length === 0) return [];
  return files.map((f) => ({
    url: toPublicUploadUrl("tickets", f.filename),
    fileName: f.originalname,
    mimeType: f.mimetype,
    mediaType: classifyMediaType(f.mimetype),
    sizeBytes: f.size,
  }));
}

// Helper: Check if all non-cancelled project invoices are 100% paid
export async function syncProjectCommissionEligibility(db: import("@prisma/client").PrismaClient, projectId: string) {
  const project = await db.project.findUnique({ where: { id: projectId } });
  if (!project || project.status !== ProjectStatus.COMPLETED) return;

  let invoices = await db.invoice.findMany({
    where: {
      status: { not: "CANCELLED" },
      deletedAt: null,
      OR: [
        { projectId: project.id },
        ...(project.engagementId ? [{ engagementId: project.engagementId }] : []),
      ],
    },
  });
  // Fallback to client-level invoices only if no direct project/engagement invoice exists yet
  if (invoices.length === 0) {
    invoices = await db.invoice.findMany({
      where: { clientId: project.clientId, status: { not: "CANCELLED" }, deletedAt: null },
    });
  }

  const allPaid = invoices.length > 0 && invoices.every((inv) => Number(inv.balanceDue) <= 0);
  const nextStatus = allPaid ? EarningStatus.ELIGIBLE : EarningStatus.AWAITING_CLIENT_PAYMENT;

  await db.userEarningLedger.updateMany({
    where: {
      projectId,
      sourceType: EarningSourceType.PROJECT,
      status: { in: [EarningStatus.PENDING_COMPLETION, EarningStatus.AWAITING_CLIENT_PAYMENT] },
    },
    data: {
      status: nextStatus,
      projectCompletedAt: project.completedAt ?? new Date(),
      ...(allPaid ? { clientFullPaidAt: new Date() } : {}),
    },
  });
}

// Helper: Recalculate project progressPercent cleanly from milestones
export async function recalcProjectProgressFromMilestones(db: import("@prisma/client").PrismaClient, projectId: string) {
  const milestones = await db.projectMilestone.findMany({ where: { projectId } });
  if (milestones.length === 0) return null;
  const doneCount = milestones.filter((m) => m.isCompleted).length;
  const pct = Math.round((doneCount / milestones.length) * 100);
  const current = await db.project.findUnique({ where: { id: projectId }, select: { status: true } });
  await db.project.update({
    where: { id: projectId },
    data: {
      progressPercent: pct,
      ...(current?.status === ProjectStatus.NOT_STARTED && doneCount > 0 ? { status: ProjectStatus.IN_PROGRESS } : {}),
    },
  });
  return pct;
}

export const complimentaryOfferInputSchema = z.object({
  offerType: z.enum(["DOMAIN", "SERVER", "DOMAIN_AND_SERVER", "SSL", "EMAIL_HOSTING", "AMC_MAINTENANCE", "OTHER"]).default("DOMAIN_AND_SERVER"),
  title: z.string().min(2),
  startDate: z.string().optional(),
  durationMonths: z.coerce.number().int().min(1).max(60).default(12),
  domainName: z.string().optional().nullable(),
  registrar: z.string().optional().nullable(),
  serverProvider: z.string().optional().nullable(),
  serverIpOrPanel: z.string().optional().nullable(),
  sslStatus: z.string().optional().nullable(),
  postFreeRenewalPrice: z.coerce.number().min(0).default(0),
  renewalBillingCycle: z.enum(["YEARLY", "HALF_YEARLY", "QUARTERLY", "MONTHLY"]).default("YEARLY"),
  vendorCostPaid: z.coerce.number().min(0).default(0),
  vendorPaymentMode: z.string().optional(),
  notes: z.string().optional().nullable(),
});

export type ComplimentaryOfferInput = z.infer<typeof complimentaryOfferInputSchema>;

export async function provisionComplimentaryOffersForProject(
  db: PrismaClient,
  project: { id: string; projectCode: string; title: string; clientId: string; branchId: string; subBranchId: string | null },
  offers: ComplimentaryOfferInput[],
  defaultStartDate: Date,
  actorUserId: string
) {
  if (!offers.length) return [];

  // Resolve a Hosting/Domain/AMC ServiceMaster (or auto-create one cleanly if catalog doesn't have one)
  let hostingService = await db.serviceMaster.findFirst({
    where: {
      isActive: true,
      OR: [
        { category: { slug: { in: ["domain-service", "cloud-service", "maintenance-service", "cloud-and-maintenance-service"] } } },
        { serviceType: ServiceType.SUBSCRIPTION },
      ],
    },
    orderBy: { createdAt: "asc" },
  });

  if (!hostingService) {
    let cat = await db.serviceCategory.findFirst({
      where: { slug: { in: ["domain-service", "cloud-service", "maintenance-service"] } },
    });
    if (!cat) {
      cat = await db.serviceCategory.upsert({
        where: { slug: "cloud-and-maintenance-service" },
        update: {},
        create: { name: "Domain, Server & Maintenance", slug: "cloud-and-maintenance-service", sortOrder: 50 },
      });
    }
    hostingService = await db.serviceMaster.upsert({
      where: { code: "DOM-SRV-AMC" },
      update: {},
      create: {
        categoryId: cat.id,
        name: "Domain & Server Hosting",
        code: "DOM-SRV-AMC",
        serviceType: ServiceType.SUBSCRIPTION,
        hsnSacCode: "998315",
        gstRate: 18,
      },
    });
  }

  const createdEngagements: Array<{ id: string; engagementCode: string; serviceStartDate: Date; serviceEndDate: Date; domainOrServerMeta: Prisma.JsonValue }> = [];
  const fy = getFinancialYear(defaultStartDate);

  for (const offer of offers) {
    const startDt = offer.startDate ? new Date(offer.startDate) : new Date(defaultStartDate);
    const endDt = addCycles(startDt, BillingCycleUnit.MONTHLY, offer.durationMonths);
    const code = await nextDocumentNumber(db, {
      docType: "ENGAGEMENT",
      prefix: "SUB",
      financialYear: fy,
      branchId: project.branchId,
      subBranchId: project.subBranchId,
    });

    const metaPayload: Record<string, unknown> = {
      isComplimentary: true,
      sourceProjectId: project.id,
      sourceProjectCode: project.projectCode,
      sourceProjectTitle: project.title,
      offerType: offer.offerType,
      title: offer.title.trim(),
      freeDurationMonths: offer.durationMonths,
      domainName: offer.domainName?.trim() || null,
      registrar: offer.registrar?.trim() || null,
      serverProvider: offer.serverProvider?.trim() || null,
      serverIpOrPanel: offer.serverIpOrPanel?.trim() || null,
      sslStatus: offer.sslStatus?.trim() || null,
      postFreeRenewalPrice: round2(offer.postFreeRenewalPrice || 0),
      renewalBillingCycle: offer.renewalBillingCycle,
      vendorCostPaid: round2(offer.vendorCostPaid || 0),
      notes: offer.notes?.trim() || null,
    };

    const isFutureStart = startDt.getTime() > Date.now() + 12 * 3600 * 1000;

    const eng = await db.$transaction(async (tx) => {
      const created = await tx.serviceEngagement.create({
        data: {
          engagementCode: code,
          branchId: project.branchId,
          subBranchId: project.subBranchId,
          clientId: project.clientId,
          serviceId: hostingService.id,
          billingType: BillingTaxType.NON_GST,
          billingCycle: BillingCycleUnit.MONTHLY,
          scheduleMode: InstallmentScheduleMode.SUBSCRIPTION_ADVANCE,
          invoiceMode: InvoiceIssuanceMode.CONSOLIDATED,
          totalServiceCycles: offer.durationMonths,
          advanceCyclesPaid: offer.durationMonths,
          unitCyclePrice: 0,
          setupFee: 0,
          discountAmount: 0,
          gstRate: 0,
          totalContractValue: 0,
          serviceStartDate: startDt,
          serviceEndDate: endDt,
          status: isFutureStart ? EngagementStatus.PENDING_START : EngagementStatus.ACTIVE,
          domainOrServerMeta: metaPayload as Prisma.InputJsonValue,
        },
      });

      await tx.serviceCycle.create({
        data: {
          engagementId: created.id,
          cycleNumber: 1,
          cycleLabel: `Complimentary ${offer.durationMonths}M Term (${startDt.toLocaleString("en-IN", { month: "short", year: "numeric" })})`,
          periodStart: startDt,
          periodEnd: endDt,
          status: "IN_PROGRESS",
        },
      });

      if (offer.vendorCostPaid && offer.vendorCostPaid > 0) {
        await recordAutoExpense(tx, {
          branchId: project.branchId,
          subBranchId: project.subBranchId,
          projectId: project.id,
          categoryName: "Domain & Server Hosting",
          title: `Complimentary Offer Vendor Cost: ${offer.title.trim()}${offer.domainName ? ` (${offer.domainName.trim()})` : ""} — ${project.projectCode}`,
          amount: offer.vendorCostPaid,
          expenseDate: startDt,
          paymentMode: offer.vendorPaymentMode || "BANK_TRANSFER",
          vendorName: offer.registrar || offer.serverProvider || "Hosting / Domain Vendor",
          notes: `Vendor purchase cost for complimentary ${offer.durationMonths}-month offer on ${project.projectCode} (${created.engagementCode})`,
          approvedById: actorUserId,
        });
      }

      return created;
    });

    await syncEngagementReminders(db, eng.id);
    createdEngagements.push({
      id: eng.id,
      engagementCode: eng.engagementCode,
      serviceStartDate: eng.serviceStartDate,
      serviceEndDate: eng.serviceEndDate,
      domainOrServerMeta: eng.domainOrServerMeta,
    });
  }

  return createdEngagements;
}
