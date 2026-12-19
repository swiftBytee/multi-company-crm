import { Router } from "express";
import { z } from "zod";
import {
  BillingCycleUnit, BillingTaxType, CommissionBasis, DeliverableFrequency,
  DeliverableItemStatus, EarningSourceType, EarningStatus, InstallmentScheduleMode,
  InstallmentStatus, InvoiceIssuanceMode, PayoutType,
} from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { AppError } from "../../shared/errors";
import { addCycles } from "../../shared/date";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { getFinancialYear } from "../../shared/date";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { validateBody } from "../../shared/middleware/validate";

const router = Router();
router.use(requireAuth);

router.get("/", requirePermission("SUBSCRIPTIONS", "canView", { allowClientPortal: true }), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.serviceEngagement.findMany({
    where: {
      deletedAt: null,
      ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId } : {}),
      ...(req.query.clientId ? { clientId: String(req.query.clientId) } : {}),
    },
    include: {
      client: { select: { id: true, companyName: true } },
      service: { select: { id: true, name: true } },
      plan: { select: { id: true, name: true } },
      installments: { orderBy: { installmentNo: "asc" } },
      serviceCycles: {
        include: {
          deliverables: {
            include: {
              assignedToUser: { select: { id: true, fullName: true, email: true } },
              assignedTeam: { select: { id: true, name: true } },
            },
          },
          commissionVerification: {
            include: { verifiedBy: { select: { id: true, fullName: true } } },
          },
        },
        orderBy: { cycleNumber: "asc" },
      },
      commissionAllocations: { include: { user: { select: { id: true, fullName: true } } } },
    },
    orderBy: { createdAt: "desc" },
  }));
}));

// Digital Marketing / Recurring Worker Screen: "My Assigned Deliverables"
router.get("/my-deliverables", asyncHandler(async (req, res) => {
  const userTeams = await req.tenantDb.teamMember.findMany({ where: { userId: req.user!.sub }, select: { teamId: true } });
  const teamIds = userTeams.map((t) => t.teamId);
  const rows = await req.tenantDb.cycleDeliverable.findMany({
    where: {
      OR: [
        { assignedToUserId: req.user!.sub },
        ...(teamIds.length ? [{ assignedTeamId: { in: teamIds } }] : []),
      ],
    },
    include: {
      assignedToUser: { select: { id: true, fullName: true } },
      assignedTeam: { select: { id: true, name: true } },
      cycle: {
        include: {
          commissionVerification: true,
          engagement: {
            include: {
              client: { select: { id: true, clientCode: true, companyName: true } },
              service: { select: { id: true, name: true } },
              plan: { select: { id: true, name: true } },
            },
          },
        },
      },
      logs: {
        include: { completedBy: { select: { id: true, fullName: true } } },
        orderBy: { loggedAt: "desc" },
      },
    },
    orderBy: [{ status: "asc" }, { dueDate: "asc" }],
  });
  return sendSuccess(res, rows);
}));

// Full Client Recurring Progress Detail Page endpoint (all cycles, deliverables, assignees, proof logs, installments & invoices)
router.get("/:id", requirePermission("SUBSCRIPTIONS", "canView", { allowClientPortal: true }), asyncHandler(async (req, res) => {
  // Note: avoid matching /my-deliverables if mounted before
  const eng = await req.tenantDb.serviceEngagement.findUnique({
    where: { id: req.params.id },
    include: {
      client: { select: { id: true, clientCode: true, companyName: true, primaryContact: true, phone: true, email: true } },
      branch: { select: { id: true, branchCode: true, name: true } },
      service: { select: { id: true, code: true, name: true } },
      plan: { select: { id: true, name: true } },
      installments: {
        include: { invoice: { select: { id: true, invoiceNo: true, status: true } } },
        orderBy: { installmentNo: "asc" },
      },
      invoices: {
        where: { deletedAt: null },
        select: { id: true, invoiceNo: true, billingType: true, grandTotal: true, amountPaid: true, balanceDue: true, status: true, invoiceDate: true },
        orderBy: { invoiceDate: "desc" },
      },
      commissionAllocations: {
        include: { user: { select: { id: true, fullName: true, email: true } } },
      },
      serviceCycles: {
        include: {
          commissionVerification: {
            include: { verifiedBy: { select: { id: true, fullName: true } } },
          },
          deliverables: {
            include: {
              assignedToUser: { select: { id: true, fullName: true, email: true } },
              assignedTeam: { select: { id: true, name: true } },
              taskMaster: { select: { id: true, code: true, name: true } },
              logs: {
                include: { completedBy: { select: { id: true, fullName: true, email: true } } },
                orderBy: { loggedAt: "desc" },
              },
            },
            orderBy: { id: "asc" },
          },
        },
        orderBy: { cycleNumber: "asc" },
      },
    },
  });
  if (!eng || eng.deletedAt) throw new AppError(404, "Engagement not found");
  if (req.user!.linkedClientId && eng.clientId !== req.user!.linkedClientId) {
    throw new AppError(403, "Access denied to this engagement");
  }
  return sendSuccess(res, eng);
}));

// Create ServiceEngagement with decoupled SUBSCRIPTION_ADVANCE / EQUAL_EMI / CUSTOM_SPLIT schedules
router.post("/", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  clientId: z.string().uuid(),
  serviceId: z.string().uuid(),
  planId: z.string().uuid().optional().nullable(),
  billingType: z.nativeEnum(BillingTaxType).default(BillingTaxType.GST),
  billingCycle: z.nativeEnum(BillingCycleUnit).default(BillingCycleUnit.MONTHLY),
  scheduleMode: z.nativeEnum(InstallmentScheduleMode),
  invoiceMode: z.nativeEnum(InvoiceIssuanceMode).default(InvoiceIssuanceMode.PER_INSTALLMENT),
  totalServiceCycles: z.coerce.number().int().positive().default(12),
  advanceCyclesPaid: z.coerce.number().int().min(0).default(0),
  unitCyclePrice: z.coerce.number().min(0),
  setupFee: z.coerce.number().min(0).default(0),
  discountAmount: z.coerce.number().min(0).default(0),
  gstRate: z.coerce.number().min(0).max(28).default(18),
  serviceStartDate: z.string(),
  downPaymentNow: z.coerce.number().min(0).default(0),
  emiCount: z.coerce.number().int().positive().optional(),
  defaultAssignedUserId: z.string().uuid().optional().nullable(),
  defaultAssignedTeamId: z.string().uuid().optional().nullable(),
  customSplits: z.array(z.object({
    label: z.string(),
    dueDate: z.string(),
    amount: z.coerce.number().positive(),
    isPaidNow: z.boolean().default(false),
  })).optional(),
  deliverablesOverride: z.array(z.object({
    taskMasterId: z.string().uuid().optional().nullable(),
    title: z.string().min(2),
    targetCount: z.coerce.number().int().positive(),
    unitLabel: z.string().default("Nos"),
    frequency: z.nativeEnum(DeliverableFrequency).default(DeliverableFrequency.PER_CYCLE),
    assignedToUserId: z.string().uuid().optional().nullable(),
    assignedTeamId: z.string().uuid().optional().nullable(),
  })).optional(),
  commissions: z.array(z.object({
    userId: z.string().uuid(),
    roleLabel: z.string().min(2),
    payoutType: z.nativeEnum(PayoutType).default(PayoutType.PERCENTAGE),
    rateValue: z.coerce.number().min(0),
  })).optional(),
  domainOrServerMeta: z.record(z.unknown()).optional(),
})), asyncHandler(async (req, res) => {
  const b = req.body;
  const startDate = new Date(b.serviceStartDate);
  const effectiveGst = b.billingType === BillingTaxType.NON_GST ? 0 : b.gstRate;

  const baseContract = Math.max(0, round2(b.unitCyclePrice * b.totalServiceCycles + b.setupFee - b.discountAmount));
  const taxTotal = round2((baseContract * effectiveGst) / 100);
  const grandTotal = round2(baseContract + taxTotal);
  const serviceEndDate = b.billingCycle === "ONE_TIME" ? startDate : addCycles(startDate, b.billingCycle, b.totalServiceCycles);
  const paymentClearTargetDate =
    b.scheduleMode === "SUBSCRIPTION_ADVANCE" && b.advanceCyclesPaid > 0
      ? addCycles(startDate, b.billingCycle, Math.max(0, b.totalServiceCycles - b.advanceCyclesPaid))
      : serviceEndDate;

  const engagementCode = await nextDocumentNumber(req.tenantDb, { docType: "ENGAGEMENT", prefix: "SRV", financialYear: getFinancialYear(), branchId: b.branchId });

  // Load plan deliverable templates if no custom override passed
  let configs = b.deliverablesOverride;
  if (!configs && b.planId) {
    const tpls = await req.tenantDb.planDeliverableTemplate.findMany({
      where: { planId: b.planId },
      include: { taskMaster: true },
      orderBy: { sortOrder: "asc" },
    });
    configs = tpls.map((t) => ({
      taskMasterId: t.taskMasterId,
      title: t.customTitle || t.taskMaster.name,
      targetCount: t.targetCount,
      unitLabel: t.unitLabel,
      frequency: t.frequency,
    }));
  }

  const created = await req.tenantDb.$transaction(async (tx) => {
    const eng = await tx.serviceEngagement.create({
      data: {
        engagementCode,
        branchId: b.branchId,
        subBranchId: b.subBranchId ?? null,
        clientId: b.clientId,
        serviceId: b.serviceId,
        planId: b.planId ?? null,
        billingType: b.billingType,
        billingCycle: b.billingCycle,
        scheduleMode: b.scheduleMode,
        invoiceMode: b.invoiceMode,
        totalServiceCycles: b.totalServiceCycles,
        advanceCyclesPaid: b.advanceCyclesPaid,
        unitCyclePrice: b.unitCyclePrice,
        setupFee: b.setupFee,
        discountAmount: b.discountAmount,
        gstRate: effectiveGst,
        totalContractValue: grandTotal,
        serviceStartDate: startDate,
        serviceEndDate,
        paymentClearTargetDate,
        domainOrServerMeta: b.domainOrServerMeta ?? undefined,
      },
    });

    // Save installment schedule
    if (b.scheduleMode === "SUBSCRIPTION_ADVANCE") {
      // e.g., 12 months @ ₹2,999 with 2 months advance -> #1 & #2 PAID Day 1, #3..#12 finish by Month 10 while service runs 12 months
      const perBase = round2(b.unitCyclePrice);
      const perTax = round2((perBase * effectiveGst) / 100);
      const perTotal = round2(perBase + perTax);
      for (let i = 1; i <= b.totalServiceCycles; i++) {
        const isAdv = i <= b.advanceCyclesPaid;
        const shiftedMonthOffset = isAdv ? 0 : i - b.advanceCyclesPaid;
        const dueDate = addCycles(startDate, b.billingCycle, shiftedMonthOffset);
        await tx.paymentInstallment.create({
          data: {
            engagementId: eng.id,
            installmentNo: i,
            label: isAdv ? `Advance Month #${i}` : `Installment #${i} (Month ${shiftedMonthOffset + 1})`,
            dueDate,
            baseAmount: perBase,
            taxAmount: perTax,
            totalAmount: perTotal,
            paidAmount: 0,
            isAdvance: isAdv,
            status: isAdv ? InstallmentStatus.DUE : InstallmentStatus.UPCOMING,
            paidAt: null,
          },
        });
      }
    } else if (b.scheduleMode === "EQUAL_EMI") {
      const paidNow = Math.min(grandTotal, round2(b.downPaymentNow));
      const balance = round2(grandTotal - paidNow);
      const n = Math.max(1, b.emiCount ?? 1);
      let idx = 1;
      if (paidNow > 0) {
        await tx.paymentInstallment.create({
          data: {
            engagementId: eng.id, installmentNo: idx++, label: "Down Payment (Paid Now)",
            dueDate: startDate, baseAmount: paidNow, taxAmount: 0, totalAmount: paidNow,
            paidAmount: paidNow, isAdvance: true, status: InstallmentStatus.PAID, paidAt: new Date(),
          },
        });
      }
      const emiBase = Math.floor((balance / n) * 100) / 100;
      let rem = balance;
      for (let k = 1; k <= n && balance > 0; k++) {
        const amt = k === n ? round2(rem) : emiBase;
        rem = round2(rem - amt);
        await tx.paymentInstallment.create({
          data: {
            engagementId: eng.id, installmentNo: idx++, label: `EMI ${k} of ${n}`,
            dueDate: addCycles(startDate, "MONTHLY", k), baseAmount: amt, taxAmount: 0, totalAmount: amt,
            paidAmount: 0, status: InstallmentStatus.UPCOMING,
          },
        });
      }
    } else if (b.scheduleMode === "CUSTOM_SPLIT" && b.customSplits?.length) {
      let idx = 1;
      for (const s of b.customSplits) {
        await tx.paymentInstallment.create({
          data: {
            engagementId: eng.id, installmentNo: idx++, label: s.label,
            dueDate: new Date(s.dueDate), baseAmount: s.amount, taxAmount: 0, totalAmount: s.amount,
            paidAmount: s.isPaidNow ? s.amount : 0, isAdvance: s.isPaidNow,
            status: s.isPaidNow ? InstallmentStatus.PAID : InstallmentStatus.UPCOMING,
            paidAt: s.isPaidNow ? new Date() : null,
          },
        });
      }
    }

    // Snapshot client deliverables + generate full ServiceCycles (runs all 12 months regardless of advance payoff!)
    if (configs?.length) {
      for (let i = 0; i < configs.length; i++) {
        await tx.engagementDeliverableConfig.create({
          data: {
            engagementId: eng.id,
            taskMasterId: configs[i].taskMasterId ?? null,
            title: configs[i].title,
            targetCount: configs[i].targetCount,
            unitLabel: configs[i].unitLabel,
            frequency: configs[i].frequency,
            sortOrder: i,
          },
        });
      }
    }

    const cycleCount = b.billingCycle === "ONE_TIME" ? 1 : b.totalServiceCycles;
    for (let c = 1; c <= cycleCount; c++) {
      const periodStart = addCycles(startDate, b.billingCycle, c - 1);
      const periodEnd = b.billingCycle === "ONE_TIME" ? serviceEndDate : addCycles(startDate, b.billingCycle, c);
      const cycle = await tx.serviceCycle.create({
        data: {
          engagementId: eng.id,
          cycleNumber: c,
          cycleLabel: `Cycle ${c} (${periodStart.toISOString().slice(0, 10)})`,
          periodStart,
          periodEnd,
          status: c === 1 ? "IN_PROGRESS" : "UPCOMING",
        },
      });
      await tx.cycleCommissionVerification.create({ data: { cycleId: cycle.id, isVerified: false } });
      if (configs?.length) {
        for (const cfg of configs) {
          if (cfg.frequency === DeliverableFrequency.ONE_TIME_TOTAL && c > 1) continue;
          await tx.cycleDeliverable.create({
            data: {
              cycleId: cycle.id,
              taskMasterId: cfg.taskMasterId ?? null,
              title: cfg.title,
              targetCount: cfg.targetCount,
              completedCount: 0,
              unitLabel: cfg.unitLabel,
              assignedToUserId: cfg.assignedToUserId ?? b.defaultAssignedUserId ?? null,
              assignedTeamId: cfg.assignedTeamId ?? b.defaultAssignedTeamId ?? null,
              dueDate: periodEnd,
            },
          });
        }
      }
    }

    if (b.commissions?.length) {
      for (const cm of b.commissions) {
        await tx.engagementCommissionAllocation.create({
          data: {
            engagementId: eng.id,
            userId: cm.userId,
            roleLabel: cm.roleLabel,
            commissionBasis: CommissionBasis.GRAND_TOTAL,
            payoutType: cm.payoutType,
            rateValue: cm.rateValue,
          },
        });
      }
    }

    return eng;
  });

  return sendSuccess(res, created, "Service engagement & schedule created", 201);
}));

// Roll-forward partial payment shortfall or record installment payment
router.post("/installments/:id/record-payment", requireAdminOrSuperAdmin, validateBody(z.object({
  amountPaid: z.coerce.number().positive(),
  rollShortfallToNext: z.boolean().default(true),
  notes: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const inst = await req.tenantDb.paymentInstallment.findUnique({ where: { id: req.params.id } });
  if (!inst) throw new AppError(404, "Installment not found");
  const newPaid = round2(Number(inst.paidAmount) + req.body.amountPaid);
  const total = Number(inst.totalAmount);
  const shortfall = round2(total - newPaid);

  const updated = await req.tenantDb.$transaction(async (tx) => {
    const u = await tx.paymentInstallment.update({
      where: { id: inst.id },
      data: {
        paidAmount: newPaid,
        status: shortfall <= 0 ? InstallmentStatus.PAID : InstallmentStatus.PARTIAL,
        paidAt: shortfall <= 0 ? new Date() : inst.paidAt,
        notes: req.body.notes ?? inst.notes,
      },
    });
    if (shortfall > 0 && req.body.rollShortfallToNext) {
      const next = await tx.paymentInstallment.findFirst({
        where: { engagementId: inst.engagementId, installmentNo: { gt: inst.installmentNo }, status: { in: ["UPCOMING", "DUE"] } },
        orderBy: { installmentNo: "asc" },
      });
      if (next) {
        await tx.paymentInstallment.update({
          where: { id: next.id },
          data: {
            baseAmount: round2(Number(next.baseAmount) + shortfall),
            totalAmount: round2(Number(next.totalAmount) + shortfall),
            notes: `Includes ₹${shortfall} shortfall rolled from #${inst.installmentNo}`,
          },
        });
      }
    }
    return u;
  });
  return sendSuccess(res, updated, "Installment payment updated");
}));

router.post("/deliverables/:id/log", validateBody(z.object({
  quantityAdded: z.coerce.number().int().positive().default(1),
  proofUrl: z.string().optional(),
  proofAttachmentsJson: z.array(z.string()).optional(),
  timeSpentMinutes: z.coerce.number().int().positive().optional(),
  remarks: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const del = await req.tenantDb.cycleDeliverable.findUnique({ where: { id: req.params.id } });
  if (!del) throw new AppError(404, "Deliverable not found");

  const nextCompleted = del.completedCount + req.body.quantityAdded;
  const nextStatus = nextCompleted >= del.targetCount ? DeliverableItemStatus.COMPLETED : DeliverableItemStatus.IN_PROGRESS;

  const result = await req.tenantDb.$transaction(async (tx) => {
    const log = await tx.deliverableLog.create({
      data: {
        cycleDeliverableId: del.id,
        completedByUserId: req.user!.sub,
        quantityAdded: req.body.quantityAdded,
        proofUrl: req.body.proofUrl ?? null,
        proofAttachmentsJson: req.body.proofAttachmentsJson ?? undefined,
        timeSpentMinutes: req.body.timeSpentMinutes ?? null,
        remarks: req.body.remarks ?? null,
      },
    });
    const updated = await tx.cycleDeliverable.update({
      where: { id: del.id },
      data: { completedCount: nextCompleted, status: nextStatus },
    });
    return { log, deliverable: updated };
  });
  return sendSuccess(res, result, `Progress updated to ${nextCompleted} / ${del.targetCount}`, 201);
}));

// Assign or Reassign a Single Deliverable Task to a Staff User or Team Pod
router.patch("/deliverables/:id/assign", requireAdminOrSuperAdmin, validateBody(z.object({
  assignedToUserId: z.string().uuid().optional().nullable(),
  assignedTeamId: z.string().uuid().optional().nullable(),
  instructions: z.string().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const del = await req.tenantDb.cycleDeliverable.findUnique({ where: { id: req.params.id } });
  if (!del) throw new AppError(404, "Deliverable not found");
  const updated = await req.tenantDb.cycleDeliverable.update({
    where: { id: del.id },
    data: {
      assignedToUserId: req.body.assignedToUserId !== undefined ? req.body.assignedToUserId : del.assignedToUserId,
      assignedTeamId: req.body.assignedTeamId !== undefined ? req.body.assignedTeamId : del.assignedTeamId,
      ...(req.body.instructions !== undefined ? { instructions: req.body.instructions } : {}),
    },
    include: {
      assignedToUser: { select: { id: true, fullName: true, email: true } },
      assignedTeam: { select: { id: true, name: true } },
    },
  });
  return sendSuccess(res, updated, "Deliverable assignment updated");
}));

// Bulk-Assign All Deliverables in an Engagement (or Specific Cycle) to a Staff User / Team Pod
router.patch("/:id/assign", requireAdminOrSuperAdmin, validateBody(z.object({
  cycleId: z.string().uuid().optional().nullable(),
  assignedToUserId: z.string().uuid().optional().nullable(),
  assignedTeamId: z.string().uuid().optional().nullable(),
})), asyncHandler(async (req, res) => {
  const eng = await req.tenantDb.serviceEngagement.findUnique({
    where: { id: req.params.id },
    include: { serviceCycles: { select: { id: true } } },
  });
  if (!eng || eng.deletedAt) throw new AppError(404, "Engagement not found");

  const targetCycleIds = req.body.cycleId
    ? [req.body.cycleId]
    : eng.serviceCycles.map((c) => c.id);

  const result = await req.tenantDb.cycleDeliverable.updateMany({
    where: { cycleId: { in: targetCycleIds } },
    data: {
      assignedToUserId: req.body.assignedToUserId ?? null,
      assignedTeamId: req.body.assignedTeamId ?? null,
    },
  });
  return sendSuccess(res, { updatedCount: result.count }, `Assigned ${result.count} deliverable(s)`);
}));

// Admin "Verify & Mark Eligible" button — STRICTLY BLOCKED until 100% of Cycle Deliverables are COMPLETED!
router.post("/cycles/:cycleId/verify-commission", requireAdminOrSuperAdmin, validateBody(z.object({
  remarks: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const cycle = await req.tenantDb.serviceCycle.findUnique({
    where: { id: req.params.cycleId },
    include: {
      deliverables: true,
      commissionVerification: true,
      engagement: { include: { commissionAllocations: { where: { isActive: true } } } },
    },
  });
  if (!cycle) throw new AppError(404, "Service cycle not found");
  if (cycle.commissionVerification?.isVerified) {
    throw new AppError(400, "This cycle has already been verified", "CYCLE_ALREADY_VERIFIED");
  }
  if (cycle.deliverables.length === 0) {
    throw new AppError(400, "Cannot verify a cycle with zero deliverables", "NO_CYCLE_DELIVERABLES");
  }

  const incomplete = cycle.deliverables.filter(
    (d) => d.completedCount < d.targetCount || d.status !== DeliverableItemStatus.COMPLETED
  );
  if (incomplete.length > 0) {
    const summary = incomplete
      .map((d) => `${d.title} (${d.completedCount}/${d.targetCount} ${d.unitLabel})`)
      .join(", ");
    throw new AppError(
      400,
      `Cannot verify cycle until 100% of deliverables are completed. Pending: ${summary}`,
      "CYCLE_DELIVERABLES_INCOMPLETE"
    );
  }

  const eng = cycle.engagement;
  const perCycleGrandTotal = round2(Number(eng.unitCyclePrice) * (1 + Number(eng.gstRate) / 100));

  const createdEarnings = await req.tenantDb.$transaction(async (tx) => {
    await tx.serviceCycle.update({
      where: { id: cycle.id },
      data: { status: "COMPLETED" },
    });
    await tx.cycleCommissionVerification.upsert({
      where: { cycleId: cycle.id },
      update: { isVerified: true, verifiedById: req.user!.sub, verifiedAt: new Date(), remarks: req.body.remarks },
      create: { cycleId: cycle.id, isVerified: true, verifiedById: req.user!.sub, verifiedAt: new Date(), remarks: req.body.remarks },
    });
    const entries = [];
    for (const alloc of eng.commissionAllocations) {
      const amount =
        alloc.payoutType === PayoutType.PERCENTAGE
          ? round2((perCycleGrandTotal * Number(alloc.rateValue)) / 100)
          : round2(Number(alloc.rateValue));
      const e = await tx.userEarningLedger.create({
        data: {
          userId: alloc.userId,
          sourceType: EarningSourceType.RECURRING_CYCLE,
          engagementId: eng.id,
          cycleId: cycle.id,
          roleLabel: alloc.roleLabel,
          grandTotalBasisAmount: perCycleGrandTotal,
          rateApplied: alloc.rateValue,
          earnedAmount: amount,
          status: EarningStatus.ELIGIBLE,
          adminVerifiedAt: new Date(),
          remarks: req.body.remarks || `Verified cycle ${cycle.cycleNumber}`,
        },
      });
      entries.push(e);
    }
    return entries;
  });

  return sendSuccess(res, createdEarnings, "Cycle verified (100% tasks completed) and commissions marked ELIGIBLE");
}));

export default router;
