import { z } from "zod";
import { BillingCycleUnit, BillingTaxType, EarningSourceType, EarningStatus, EngagementStatus, InstallmentScheduleMode, InvoiceIssuanceMode, Prisma, PrismaClient, ProjectStatus, ServiceType } from "@prisma/client";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { addCycles, getFinancialYear } from "../../shared/date";
import { recordAutoExpense } from "../../shared/autoExpense";
import { syncEngagementReminders } from "../../core/reminders/reminder.service";
import { classifyMediaType, toPublicUploadUrl } from "../../shared/middleware/upload";
import type { BranchOnlyWhere, BranchScopeWhere } from "../../shared/middleware/branchScope";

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

  // Resolve a Hosting/Domain/AMC ServiceMaster ONLY (never pick a Digital Marketing subscription!)
  let hostingService = await db.serviceMaster.findFirst({
    where: {
      isActive: true,
      category: { slug: { in: ["domain-service", "cloud-service", "maintenance-service", "cloud-and-maintenance-service"] } },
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
export type UnifiedWorkSource =
  | "TASK"
  | "LEAD_FOLLOWUP"
  | "PROJECT_DEADLINE"
  | "MILESTONE"
  | "DM_DELIVERABLE"
  | "LEGAL_FILING"
  | "SUPPORT_TICKET";

export interface UnifiedWorkItem {
  uid: string;
  entityId: string;
  source: UnifiedWorkSource;
  code: string;
  title: string;
  subtitle: string;
  dueDate: string | null;
  dueTime: string | null;
  priority: string;
  status: string;
  isOverdue: boolean;
  isToday: boolean;
  isLocked: boolean;
  progressLabel: string | null;
  href: string;
  assignee: { id?: string; fullName: string; avatarUrl?: string | null } | null;
  canQuickComplete: boolean;
}

function toIsoDateOnly(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
}

export async function getUnifiedTasksFeed(
  db: PrismaClient,
  params: {
    userId: string;
    isAdmin: boolean;
    filterAssignedToId?: string | null;
    branchOnlyWhere: BranchOnlyWhere;
    branchScopeWhere: BranchScopeWhere;
    sourceFilter?: string | null;
  }
) {
  const targetUserId = params.isAdmin ? (params.filterAssignedToId || null) : params.userId;

  // Resolve team pods the target user belongs to (so team-assigned projects, milestones & deliverables show up!)
  let teamIds: string[] = [];
  if (targetUserId) {
    const memberships = await db.teamMember.findMany({
      where: { userId: targetUserId },
      select: { teamId: true },
    });
    teamIds = memberships.map((m) => m.teamId);
  }

  const assignmentFilter = targetUserId
    ? {
        assignments: {
          some: {
            isActive: true,
            OR: [{ userId: targetUserId }, ...(teamIds.length > 0 ? [{ teamId: { in: teamIds } }] : [])],
          },
        },
      }
    : {};

  const deliverableAssigneeFilter = targetUserId
    ? {
        OR: [
          { assignedToUserId: targetUserId },
          ...(teamIds.length > 0 ? [{ assignedTeamId: { in: teamIds } }] : []),
        ],
      }
    : {};

  const leadAssigneeFilter = targetUserId
    ? {
        OR: [
          { assignedToId: targetUserId },
          { ownerId: targetUserId },
          { telecallerId: targetUserId },
        ],
      }
    : {};

  const [tasks, leads, projects, milestones, deliverables, legalRecords, tickets] = await Promise.all([
    // 1. Open Manual / Project / Engagement Tasks
    db.task.findMany({
      where: {
        ...params.branchOnlyWhere,
        status: { not: "DONE" },
        ...(targetUserId ? { assignedToId: targetUserId } : {}),
      },
      include: {
        project: { select: { id: true, projectCode: true, title: true } },
        engagement: { select: { id: true, engagementCode: true, service: { select: { name: true } } } },
        assignedTo: { select: { id: true, fullName: true, avatarUrl: true } },
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      take: 250,
    }),

    // 2. Active Lead Follow-Ups (with a scheduled reminderDate)
    db.lead.findMany({
      where: {
        deletedAt: null,
        ...params.branchScopeWhere,
        status: { notIn: ["WON", "LOST"] },
        reminderDate: { not: null },
        ...leadAssigneeFilter,
      },
      select: {
        id: true,
        leadCode: true,
        businessName: true,
        primaryContact: true,
        phone: true,
        status: true,
        reminderDate: true,
        reminderTime: true,
        reminderNotes: true,
        isLocked: true,
        assignedTo: { select: { id: true, fullName: true, avatarUrl: true } },
        owner: { select: { id: true, fullName: true, avatarUrl: true } },
        telecaller: { select: { id: true, fullName: true, avatarUrl: true } },
      },
      orderBy: [{ reminderDate: "asc" }],
      take: 200,
    }),

    // 3. Active Projects with Deadlines
    db.project.findMany({
      where: {
        deletedAt: null,
        ...params.branchScopeWhere,
        status: { not: ProjectStatus.COMPLETED },
        deadlineDate: { not: null },
        ...assignmentFilter,
      },
      include: {
        client: { select: { companyName: true } },
        assignments: {
          where: { isActive: true },
          include: { user: { select: { id: true, fullName: true, avatarUrl: true } } },
          take: 1,
        },
      },
      orderBy: [{ deadlineDate: "asc" }],
      take: 150,
    }),

    // 4. Incomplete Project Milestones with Due Dates
    db.projectMilestone.findMany({
      where: {
        isCompleted: false,
        dueDate: { not: null },
        project: {
          deletedAt: null,
          ...params.branchScopeWhere,
          status: { not: ProjectStatus.COMPLETED },
          ...assignmentFilter,
        },
      },
      include: {
        project: {
          select: {
            id: true,
            projectCode: true,
            title: true,
            client: { select: { companyName: true } },
            assignments: {
              where: { isActive: true },
              include: { user: { select: { id: true, fullName: true, avatarUrl: true } } },
              take: 1,
            },
          },
        },
      },
      orderBy: [{ dueDate: "asc" }],
      take: 200,
    }),

    // 5. Incomplete Digital Marketing / Retainer Cycle Deliverables
    db.cycleDeliverable.findMany({
      where: {
        status: { not: "COMPLETED" },
        ...deliverableAssigneeFilter,
        cycle: {
          engagement: {
            deletedAt: null,
            status: "ACTIVE",
            ...params.branchScopeWhere,
          },
        },
      },
      include: {
        assignedToUser: { select: { id: true, fullName: true, avatarUrl: true } },
        cycle: {
          select: {
            cycleLabel: true,
            periodEnd: true,
            engagement: {
              select: {
                id: true,
                engagementCode: true,
                client: { select: { companyName: true } },
                service: { select: { name: true } },
              },
            },
          },
        },
      },
      orderBy: [{ dueDate: "asc" }],
      take: 200,
    }),

    // 6. Active Legal & Compliance Deadlines
    db.legalComplianceRecord.findMany({
      where: {
        deletedAt: null,
        ...params.branchScopeWhere,
        status: { in: ["ACTIVE", "DUE_SOON", "DOCS_PENDING", "OVERDUE"] },
        ...(targetUserId ? { assignedToUserId: targetUserId } : {}),
      },
      include: {
        client: { select: { companyName: true } },
        category: { select: { name: true } },
        assignedTo: { select: { id: true, fullName: true, avatarUrl: true } },
      },
      orderBy: [{ dueOrExpiryDate: "asc" }],
      take: 150,
    }),

    // 7. Open Support Tickets
    db.supportTicket.findMany({
      where: {
        ...params.branchOnlyWhere,
        status: { in: ["OPEN", "IN_PROGRESS", "WAITING_CLIENT"] },
        ...(targetUserId ? { assignedToId: targetUserId } : {}),
      },
      include: {
        client: { select: { companyName: true } },
        project: { select: { projectCode: true } },
        assignedTo: { select: { id: true, fullName: true, avatarUrl: true } },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 150,
    }),
  ]);

  // Use India Standard Time (UTC+5:30) date boundary for accurate "Today" vs "Overdue"
  const istNow = new Date(Date.now() + 330 * 60 * 1000);
  const todayIso = istNow.toISOString().slice(0, 10);

  const items: UnifiedWorkItem[] = [];

  for (const t of tasks) {
    const due = toIsoDateOnly(t.dueDate);
    items.push({
      uid: `TASK:${t.id}`,
      entityId: t.id,
      source: "TASK",
      code: t.project?.projectCode || t.engagement?.engagementCode || "TASK",
      title: t.title,
      subtitle: t.project
        ? `${t.project.projectCode} — ${t.project.title}`
        : t.engagement
          ? `${t.engagement.engagementCode} — ${t.engagement.service?.name || "Retainer"}`
          : "General Daily Task",
      dueDate: due,
      dueTime: null,
      priority: t.priority,
      status: t.status,
      isOverdue: Boolean(due && due < todayIso),
      isToday: Boolean(due && due === todayIso),
      isLocked: false,
      progressLabel: null,
      href: t.project ? `/projects/${t.project.id}` : t.engagement ? `/engagements/${t.engagement.id}` : "/tasks",
      assignee: t.assignedTo ?? null,
      canQuickComplete: true,
    });
  }

  for (const l of leads) {
    const due = toIsoDateOnly(l.reminderDate);
    const person = l.assignedTo || l.owner || l.telecaller || null;
    items.push({
      uid: `LEAD_FOLLOWUP:${l.id}`,
      entityId: l.id,
      source: "LEAD_FOLLOWUP",
      code: l.leadCode,
      title: `Follow-up: ${l.businessName}`,
      subtitle: `${l.primaryContact} • ${l.phone}${l.reminderNotes ? ` • ${l.reminderNotes.slice(0, 60)}` : ""}`,
      dueDate: due,
      dueTime: l.reminderTime || null,
      priority: l.isLocked || (due && due < todayIso) ? "URGENT" : due === todayIso ? "HIGH" : "MEDIUM",
      status: l.status,
      isOverdue: Boolean(due && due < todayIso),
      isToday: Boolean(due && due === todayIso),
      isLocked: l.isLocked,
      progressLabel: l.isLocked ? "LOCKED" : null,
      href: "/leads",
      assignee: person,
      canQuickComplete: false,
    });
  }

  for (const p of projects) {
    const due = toIsoDateOnly(p.deadlineDate);
    items.push({
      uid: `PROJECT_DEADLINE:${p.id}`,
      entityId: p.id,
      source: "PROJECT_DEADLINE",
      code: p.projectCode,
      title: `Project Deadline: ${p.title}`,
      subtitle: `Client: ${p.client.companyName}`,
      dueDate: due,
      dueTime: null,
      priority: due && due <= todayIso ? "URGENT" : "HIGH",
      status: p.status,
      isOverdue: Boolean(due && due < todayIso),
      isToday: Boolean(due && due === todayIso),
      isLocked: false,
      progressLabel: `${p.progressPercent}%`,
      href: `/projects/${p.id}`,
      assignee: p.assignments[0]?.user ?? null,
      canQuickComplete: false,
    });
  }

  for (const ms of milestones) {
    const due = toIsoDateOnly(ms.dueDate);
    items.push({
      uid: `MILESTONE:${ms.id}`,
      entityId: ms.id,
      source: "MILESTONE",
      code: ms.project.projectCode,
      title: `Milestone: ${ms.title}`,
      subtitle: `${ms.project.title} • ${ms.project.client.companyName}`,
      dueDate: due,
      dueTime: null,
      priority: due && due < todayIso ? "URGENT" : due === todayIso ? "HIGH" : "MEDIUM",
      status: "PENDING",
      isOverdue: Boolean(due && due < todayIso),
      isToday: Boolean(due && due === todayIso),
      isLocked: false,
      progressLabel: null,
      href: `/projects/${ms.project.id}`,
      assignee: ms.project.assignments[0]?.user ?? null,
      canQuickComplete: true,
    });
  }

  for (const d of deliverables) {
    const due = toIsoDateOnly(d.dueDate || d.cycle.periodEnd);
    const eng = d.cycle.engagement;
    items.push({
      uid: `DM_DELIVERABLE:${d.id}`,
      entityId: d.id,
      source: "DM_DELIVERABLE",
      code: eng.engagementCode,
      title: d.title,
      subtitle: `${eng.client.companyName} • ${d.cycle.cycleLabel} (${eng.service.name})`,
      dueDate: due,
      dueTime: null,
      priority: due && due < todayIso ? "HIGH" : "MEDIUM",
      status: d.status,
      isOverdue: Boolean(due && due < todayIso),
      isToday: Boolean(due && due === todayIso),
      isLocked: false,
      progressLabel: `${d.completedCount}/${d.targetCount} ${d.unitLabel}`,
      href: `/engagements/${eng.id}`,
      assignee: d.assignedToUser ?? null,
      canQuickComplete: false,
    });
  }

  for (const lg of legalRecords) {
    const due = toIsoDateOnly(lg.dueOrExpiryDate);
    items.push({
      uid: `LEGAL_FILING:${lg.id}`,
      entityId: lg.id,
      source: "LEGAL_FILING",
      code: lg.recordCode,
      title: lg.title,
      subtitle: `${lg.client.companyName} • ${lg.category.name}`,
      dueDate: due,
      dueTime: null,
      priority: lg.status === "OVERDUE" || (due && due < todayIso) ? "URGENT" : due === todayIso ? "HIGH" : "MEDIUM",
      status: lg.status,
      isOverdue: Boolean(due && due < todayIso),
      isToday: Boolean(due && due === todayIso),
      isLocked: false,
      progressLabel: null,
      href: "/legal-services",
      assignee: lg.assignedTo ?? null,
      canQuickComplete: false,
    });
  }

  for (const tk of tickets) {
    const createdIso = toIsoDateOnly(tk.createdAt);
    items.push({
      uid: `SUPPORT_TICKET:${tk.id}`,
      entityId: tk.id,
      source: "SUPPORT_TICKET",
      code: tk.ticketNo,
      title: tk.subject,
      subtitle: `${tk.client.companyName}${tk.project ? ` • ${tk.project.projectCode}` : ""}`,
      dueDate: createdIso,
      dueTime: null,
      priority: tk.priority,
      status: tk.status,
      isOverdue: false,
      isToday: createdIso === todayIso,
      isLocked: false,
      progressLabel: null,
      href: "/tickets",
      assignee: tk.assignedTo ?? null,
      canQuickComplete: false,
    });
  }

  const filtered = params.sourceFilter && params.sourceFilter !== "ALL"
    ? items.filter((it) => it.source === params.sourceFilter)
    : items;

  const prioWeight: Record<string, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  filtered.sort((a, b) => {
    const bucket = (x: UnifiedWorkItem) => (x.isOverdue ? 0 : x.isToday ? 1 : x.dueDate ? 2 : 3);
    const ba = bucket(a);
    const bb = bucket(b);
    if (ba !== bb) return ba - bb;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    return (prioWeight[a.priority] ?? 2) - (prioWeight[b.priority] ?? 2);
  });

  const bySource: Record<UnifiedWorkSource, number> = {
    TASK: 0,
    LEAD_FOLLOWUP: 0,
    PROJECT_DEADLINE: 0,
    MILESTONE: 0,
    DM_DELIVERABLE: 0,
    LEGAL_FILING: 0,
    SUPPORT_TICKET: 0,
  };
  for (const it of items) bySource[it.source] += 1;

  return {
    todayIso,
    summary: {
      total: items.length,
      todayCount: items.filter((i) => i.isToday).length,
      overdueCount: items.filter((i) => i.isOverdue).length,
      upcomingCount: items.filter((i) => !i.isOverdue && !i.isToday && Boolean(i.dueDate)).length,
      noDateCount: items.filter((i) => !i.dueDate).length,
      bySource,
    },
    items: filtered,
  };
}
