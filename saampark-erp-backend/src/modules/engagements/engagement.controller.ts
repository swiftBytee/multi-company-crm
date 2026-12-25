import { z } from "zod";
import { BillingCycleUnit, BillingTaxType, CommissionBasis, DeliverableFrequency, DeliverableItemStatus, EarningSourceType, EarningStatus, EngagementStatus, InstallmentStatus, PayoutType, Prisma } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { buildDateRangeFilter, mergeDateRanges, paginateArray, parsePagination, sendPaginated } from "../../shared/pagination";
import { AppError } from "../../shared/errors";
import { addCycles } from "../../shared/date";
import { nextDocumentNumber, round2 } from "../../shared/finance";
import { getFinancialYear, parseFinancialYearRange } from "../../shared/date";
import { assertBranchAccess, buildBranchScopeWhere } from "../../shared/middleware/branchScope";
import { syncEngagementReminders } from "../../core/reminders/reminder.service";
import { serializeDeliverableProofs } from "./engagement.service";

export const listAll = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15, defaultSortBy: "createdAt" });
  const branchWhere = req.user!.linkedClientId ? {} : await buildBranchScopeWhere(req);
  const fyRange = parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null);
  const dateRange = mergeDateRanges(fyRange, buildDateRangeFilter(p));
  const track = String(req.query.track || "").toLowerCase();
  const healthFilter = String(req.query.health || "").toUpperCase();
  const assigneeFilter = String(req.query.assignee || "").trim().toLowerCase();

  const where = {
    deletedAt: null,
    ...branchWhere,
    ...(req.user!.linkedClientId ? { clientId: req.user!.linkedClientId } : {}),
    ...(req.query.clientId ? { clientId: String(req.query.clientId) } : {}),
    ...(req.query.status ? { status: String(req.query.status) as EngagementStatus } : {}),
    ...(dateRange ? { serviceStartDate: dateRange } : {}),
    ...(p.search
      ? {
          OR: [
            { engagementCode: { contains: p.search } },
            { client: { companyName: { contains: p.search } } },
            { service: { name: { contains: p.search } } },
            { plan: { name: { contains: p.search } } },
          ],
        }
      : {}),
  };

  const includeShape = {
    client: { select: { id: true, companyName: true } },
    service: { select: { id: true, code: true, name: true, category: { select: { id: true, name: true, slug: true } } } },
    plan: { select: { id: true, name: true } },
    installments: { orderBy: { installmentNo: "asc" as const } },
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
      orderBy: { cycleNumber: "asc" as const },
    },
    commissionAllocations: { include: { user: { select: { id: true, fullName: true } } } },
  };

  const allRows = await req.tenantDb.serviceEngagement.findMany({
    where,
    include: includeShape,
    orderBy: { createdAt: "desc" },
  });

  const isDm = (eng: (typeof allRows)[number]) => {
    const meta = eng.domainOrServerMeta && typeof eng.domainOrServerMeta === "object" ? (eng.domainOrServerMeta as Record<string, unknown>) : null;
    if (meta?.isComplimentary === true) return false;
    const slug = (eng.service.category?.slug || "").toLowerCase();
    const catName = (eng.service.category?.name || "").toLowerCase();
    const srvName = (eng.service.name || "").toLowerCase();
    if (["domain-service", "cloud-service", "maintenance-service", "cloud-and-maintenance-service"].includes(slug) || /domain|hosting|server|ssl|amc|maintenance/.test(srvName)) {
      return false;
    }
    return slug === "digital-marketing" || catName.includes("digital marketing") || /digital\s*marketing|seo|smm|meta\s*ads|google\s*ads|social\s*media|digital\s*ads/.test(srvName);
  };

  const dmCount = allRows.filter(isDm).length;
  const retainerCount = allRows.length - dmCount;

  const filtered = allRows.filter((eng) => {
    if (track === "digital-marketing" && !isDm(eng)) return false;
    if (track === "retainers" && isDm(eng)) return false;
    const allDels = eng.serviceCycles.flatMap((c) => c.deliverables);
    const assignees = Array.from(new Set(allDels.map((d) => d.assignedToUser?.fullName || (d.assignedTeam ? `Team: ${d.assignedTeam.name}` : null)).filter(Boolean) as string[]));
    if (assigneeFilter && !assignees.some((a) => a.toLowerCase() === assigneeFilter)) return false;
    if (healthFilter) {
      const targetSum = allDels.reduce((s, d) => s + d.targetCount, 0);
      const verifiedCycles = eng.serviceCycles.filter((c) => c.commissionVerification?.isVerified).length;
      const openCycle = eng.serviceCycles.find((c) => !c.commissionVerification?.isVerified) ?? eng.serviceCycles[eng.serviceCycles.length - 1];
      const acDels = openCycle?.deliverables ?? [];
      const acTarget = acDels.reduce((s, d) => s + d.targetCount, 0);
      const acDone = acDels.reduce((s, d) => s + Math.min(d.completedCount, d.targetCount), 0);
      const hasReady = eng.serviceCycles.some((c) => !c.commissionVerification?.isVerified && c.deliverables.length > 0 && c.deliverables.every((d) => d.completedCount >= d.targetCount && d.status === "COMPLETED"));
      const hasOverdue = openCycle ? !openCycle.commissionVerification?.isVerified && new Date(openCycle.periodEnd).getTime() < Date.now() && acDone < acTarget : false;
      let h = "ON_TRACK";
      if (eng.serviceCycles.length > 0 && verifiedCycles === eng.serviceCycles.length) h = "COMPLETED";
      else if (hasReady) h = "READY_TO_VERIFY";
      else if (hasOverdue) h = "OVERDUE";
      else if (assignees.length === 0 && targetSum > 0) h = "AT_RISK";
      if (h !== healthFilter) return false;
    }
    return true;
  });

  const { items, total } = paginateArray(filtered, p);
  return sendPaginated(res, items, total, p, {
    summary: { allCount: allRows.length, dmCount, retainerCount },
  });
});

// Digital Marketing / Recurring Worker Screen: "My Assigned Deliverables"
export const listMyDeliverables = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 15 });
  const userTeams = await req.tenantDb.teamMember.findMany({ where: { userId: req.user!.sub }, select: { teamId: true } });
  const teamIds = userTeams.map((t) => t.teamId);
  const where = {
    OR: [
      { assignedToUserId: req.user!.sub },
      ...(teamIds.length ? [{ assignedTeamId: { in: teamIds } }] : []),
    ],
  };
  const [rows, total] = await Promise.all([
    req.tenantDb.cycleDeliverable.findMany({
      where,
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
      skip: p.skip,
      take: p.take,
    }),
    req.tenantDb.cycleDeliverable.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

// Full Client Recurring Progress Detail Page endpoint (all cycles, deliverables, assignees, proof logs, installments & invoices)
export const getById = asyncHandler(async (req, res) => {
  // Note: avoid matching /my-deliverables if mounted before
  const eng = await req.tenantDb.serviceEngagement.findUnique({
    where: { id: req.params.id },
    include: {
      client: { select: { id: true, clientCode: true, companyName: true, primaryContact: true, phone: true, email: true } },
      branch: { select: { id: true, branchCode: true, name: true } },
      service: { select: { id: true, code: true, name: true, category: { select: { id: true, name: true, slug: true } } } },
      plan: {
        select: {
          id: true,
          name: true,
          billingCycle: true,
          defaultDurationCount: true,
          basePrice: true,
          deliverableTemplates: {
            include: { taskMaster: { select: { id: true, code: true, name: true, defaultUnitLabel: true } } },
            orderBy: { sortOrder: "asc" },
          },
        },
      },
      deliverableConfigs: {
        include: { taskMaster: { select: { id: true, code: true, name: true, defaultUnitLabel: true } } },
        orderBy: { sortOrder: "asc" },
      },
      earnings: {
        include: { user: { select: { id: true, fullName: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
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
  if (!req.user!.linkedClientId) await assertBranchAccess(req, eng.branchId, eng.subBranchId);
  const [tasks, expenses] = await Promise.all([
    req.tenantDb.task.findMany({
      where: { engagementId: eng.id },
      include: { assignedTo: { select: { id: true, fullName: true, email: true, avatarUrl: true } } },
      orderBy: [{ status: "asc" }, { dueDate: "asc" }],
    }),
    req.tenantDb.expense.findMany({
      where: { engagementId: eng.id, deletedAt: null },
      include: { category: { select: { name: true } } },
      orderBy: { expenseDate: "desc" },
    }),
  ]);
  return sendSuccess(res, { ...eng, tasks, expenses });
});

// Create ServiceEngagement with decoupled SUBSCRIPTION_ADVANCE / EQUAL_EMI / CUSTOM_SPLIT schedules
export const create = asyncHandler(async (req, res) => {
  const b = req.body;
  await assertBranchAccess(req, b.branchId, b.subBranchId);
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
            instructions: configs[i].instructions ?? null,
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
              instructions: cfg.instructions ?? null,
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

  await syncEngagementReminders(req.tenantDb, created.id);
  return sendSuccess(res, created, "Service engagement & schedule created", 201);
});

// Roll-forward partial payment shortfall or record installment payment
export const createInstallmentsRecordPayment = asyncHandler(async (req, res) => {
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
  await syncEngagementReminders(req.tenantDb, inst.engagementId);
  return sendSuccess(res, updated, "Installment payment updated");
});

export const createDeliverablesLog = asyncHandler(async (req, res) => {
    const parsed = z.object({
      quantityAdded: z.coerce.number().int().positive().default(1),
      proofUrl: z.string().optional().or(z.literal("")),
      timeSpentMinutes: z.coerce.number().int().min(0).optional().or(z.literal("")),
      remarks: z.string().optional().or(z.literal("")),
    }).parse(req.body);

    const del = await req.tenantDb.cycleDeliverable.findUnique({
      where: { id: req.params.id },
      include: { cycle: { include: { commissionVerification: true } } },
    });
    if (!del) throw new AppError(404, "Deliverable not found");
    if (del.cycle.commissionVerification?.isVerified) {
      throw new AppError(400, "Cycle is already verified and locked. Reopen cycle first to log changes.", "CYCLE_LOCKED");
    }

    const uploadedFiles = serializeDeliverableProofs(req.files as Express.Multer.File[] | undefined);
    const nextCompleted = del.completedCount + parsed.quantityAdded;
    const nextStatus =
      nextCompleted >= del.targetCount ? DeliverableItemStatus.COMPLETED : DeliverableItemStatus.IN_PROGRESS;
    const mins =
      typeof parsed.timeSpentMinutes === "number" && parsed.timeSpentMinutes > 0
        ? parsed.timeSpentMinutes
        : null;

    const result = await req.tenantDb.$transaction(async (tx) => {
      const log = await tx.deliverableLog.create({
        data: {
          cycleDeliverableId: del.id,
          completedByUserId: req.user!.sub,
          quantityAdded: parsed.quantityAdded,
          proofUrl: parsed.proofUrl ? parsed.proofUrl.trim() : null,
          proofAttachmentsJson: uploadedFiles.length > 0 ? uploadedFiles : undefined,
          timeSpentMinutes: mins,
          remarks: parsed.remarks ? parsed.remarks.trim() : null,
        },
        include: { completedBy: { select: { id: true, fullName: true } } },
      });
      const updated = await tx.cycleDeliverable.update({
        where: { id: del.id },
        data: { completedCount: nextCompleted, status: nextStatus },
      });
      return { log, deliverable: updated };
    });
    return sendSuccess(res, result, `Progress updated to ${nextCompleted} / ${del.targetCount}`, 201);
  });

// Undo / Delete a Deliverable Proof Log (decrements completedCount cleanly)
export const deleteDeliverableLogs = asyncHandler(async (req, res) => {
  const log = await req.tenantDb.deliverableLog.findUnique({
    where: { id: req.params.logId },
    include: { cycleDeliverable: { include: { cycle: { include: { commissionVerification: true } } } } },
  });
  if (!log) throw new AppError(404, "Deliverable log not found");
  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  if (!isAdmin && log.completedByUserId !== req.user!.sub) {
    throw new AppError(403, "Only Admin or the author can remove this progress log");
  }
  if (log.cycleDeliverable.cycle.commissionVerification?.isVerified) {
    throw new AppError(400, "Cannot remove logs on a verified cycle. Reopen cycle first.", "CYCLE_LOCKED");
  }

  const del = log.cycleDeliverable;
  const nextCompleted = Math.max(0, del.completedCount - log.quantityAdded);
  const nextStatus =
    nextCompleted >= del.targetCount
      ? DeliverableItemStatus.COMPLETED
      : nextCompleted > 0
        ? DeliverableItemStatus.IN_PROGRESS
        : DeliverableItemStatus.PENDING;

  const updated = await req.tenantDb.$transaction(async (tx) => {
    await tx.deliverableLog.delete({ where: { id: log.id } });
    return tx.cycleDeliverable.update({
      where: { id: del.id },
      data: { completedCount: nextCompleted, status: nextStatus },
    });
  });

  return sendSuccess(res, updated, `Log undone — progress now ${nextCompleted} / ${del.targetCount}`);
});

// Add New Deliverable Commitment to Engagement (Single Cycle or All Unverified Cycles!)
export const createDeliverables = asyncHandler(async (req, res) => {
  const b = req.body;
  const eng = await req.tenantDb.serviceEngagement.findUnique({
    where: { id: req.params.id },
    include: {
      serviceCycles: {
        include: { commissionVerification: true },
        orderBy: { cycleNumber: "asc" },
      },
    },
  });
  if (!eng || eng.deletedAt) throw new AppError(404, "Engagement not found");
  await assertBranchAccess(req, eng.branchId, eng.subBranchId);

  const targetCycles =
    b.applyToScope === "ALL_UNVERIFIED_CYCLES"
      ? eng.serviceCycles.filter((c) => !c.commissionVerification?.isVerified)
      : eng.serviceCycles.filter((c) => (b.cycleId ? c.id === b.cycleId : c.cycleNumber === 1));

  if (targetCycles.length === 0) {
    throw new AppError(400, "No open/unverified cycle found for this deliverable");
  }

  const created = await req.tenantDb.$transaction(async (tx) => {
    if (b.applyToScope === "ALL_UNVERIFIED_CYCLES") {
      await tx.engagementDeliverableConfig.create({
        data: {
          engagementId: eng.id,
          taskMasterId: b.taskMasterId ?? null,
          title: b.title,
          targetCount: b.targetCount,
          unitLabel: b.unitLabel,
          frequency: DeliverableFrequency.PER_CYCLE,
          instructions: b.instructions ?? null,
        },
      });
    }
    const items = [];
    for (const cyc of targetCycles) {
      const row = await tx.cycleDeliverable.create({
        data: {
          cycleId: cyc.id,
          taskMasterId: b.taskMasterId ?? null,
          title: b.title,
          targetCount: b.targetCount,
          completedCount: 0,
          unitLabel: b.unitLabel,
          assignedToUserId: b.assignedToUserId ?? null,
          assignedTeamId: b.assignedTeamId ?? null,
          dueDate: b.dueDate ? new Date(b.dueDate) : cyc.periodEnd,
          instructions: b.instructions ?? null,
        },
      });
      items.push(row);
    }
    return items;
  });

  return sendSuccess(res, { count: created.length, items: created }, `Added '${b.title}' (${b.targetCount} ${b.unitLabel}) to ${created.length} cycle(s)`, 201);
});

// Edit Deliverable Commitment (Title, Target, Unit, Due Date, Instructions, Status, Assignee)
export const updateDeliverables = asyncHandler(async (req, res) => {
  const del = await req.tenantDb.cycleDeliverable.findUnique({
    where: { id: req.params.id },
    include: { cycle: { include: { commissionVerification: true } } },
  });
  if (!del) throw new AppError(404, "Deliverable not found");
  if (del.cycle.commissionVerification?.isVerified) {
    throw new AppError(400, "Cycle is verified and locked", "CYCLE_LOCKED");
  }

  const isAdmin = req.user!.isSuperAdmin || ["super-admin", "admin"].includes(req.user!.activeRoleSlug);
  const b = req.body;
  // Non-admin assignees may update status to IN_PROGRESS; Admin may edit everything
  if (!isAdmin && (b.title !== undefined || b.targetCount !== undefined || b.assignedToUserId !== undefined || b.assignedTeamId !== undefined)) {
    throw new AppError(403, "Only Admin can edit target counts or reassignments");
  }

  const nextTarget = b.targetCount ?? del.targetCount;
  let nextStatus = b.status ?? del.status;
  if (b.targetCount !== undefined && b.status === undefined) {
    nextStatus = del.completedCount >= nextTarget ? DeliverableItemStatus.COMPLETED : del.completedCount > 0 ? DeliverableItemStatus.IN_PROGRESS : DeliverableItemStatus.PENDING;
  }

  const updated = await req.tenantDb.cycleDeliverable.update({
    where: { id: del.id },
    data: {
      ...(b.title !== undefined ? { title: b.title } : {}),
      ...(b.targetCount !== undefined ? { targetCount: b.targetCount } : {}),
      ...(b.unitLabel !== undefined ? { unitLabel: b.unitLabel } : {}),
      ...(b.dueDate !== undefined ? { dueDate: b.dueDate ? new Date(b.dueDate) : null } : {}),
      ...(b.instructions !== undefined ? { instructions: b.instructions } : {}),
      ...(b.assignedToUserId !== undefined ? { assignedToUserId: b.assignedToUserId } : {}),
      ...(b.assignedTeamId !== undefined ? { assignedTeamId: b.assignedTeamId } : {}),
      status: nextStatus,
    },
  });
  return sendSuccess(res, updated, "Deliverable updated");
});

// Delete Deliverable Commitment from an Open Cycle
export const deleteDeliverables = asyncHandler(async (req, res) => {
  const del = await req.tenantDb.cycleDeliverable.findUnique({
    where: { id: req.params.id },
    include: { cycle: { include: { commissionVerification: true } } },
  });
  if (!del) throw new AppError(404, "Deliverable not found");
  if (del.cycle.commissionVerification?.isVerified) {
    throw new AppError(400, "Cannot delete deliverables on a verified cycle", "CYCLE_LOCKED");
  }
  await req.tenantDb.cycleDeliverable.delete({ where: { id: del.id } });
  return sendSuccess(res, { deleted: true }, "Deliverable removed");
});

// Assign or Reassign a Single Deliverable Task to a Staff User or Team Pod
export const updateDeliverablesAssign = asyncHandler(async (req, res) => {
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
});

// Bulk-Assign All Deliverables in an Engagement (or Specific Cycle) to a Staff User / Team Pod
export const updateAssign = asyncHandler(async (req, res) => {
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
});

// Admin "Verify & Mark Eligible" button — STRICTLY BLOCKED until 100% of Cycle Deliverables are COMPLETED!
export const createCyclesVerifyCommission = asyncHandler(async (req, res) => {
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
});

// Admin Unverify / Reopen Cycle (resets wrongly verified cycles cleanly if commissions not yet PAID)
export const createCyclesUnverifyCommission = asyncHandler(async (req, res) => {
  const cycle = await req.tenantDb.serviceCycle.findUnique({
    where: { id: req.params.cycleId },
    include: { commissionVerification: true },
  });
  if (!cycle) throw new AppError(404, "Service cycle not found");
  if (!cycle.commissionVerification?.isVerified) {
    throw new AppError(400, "This cycle is not currently verified");
  }

  const paidEarnings = await req.tenantDb.userEarningLedger.count({
    where: { cycleId: cycle.id, status: EarningStatus.PAID },
  });
  if (paidEarnings > 0) {
    throw new AppError(400, "Cannot unverify cycle because commission payout has already been PAID", "CYCLE_COMMISSION_ALREADY_PAID");
  }

  await req.tenantDb.$transaction(async (tx) => {
    await tx.cycleCommissionVerification.update({
      where: { cycleId: cycle.id },
      data: {
        isVerified: false,
        verifiedById: null,
        verifiedAt: null,
        remarks: req.body.reason ? `Reopened: ${req.body.reason}` : "Reopened by Admin",
      },
    });
    await tx.serviceCycle.update({
      where: { id: cycle.id },
      data: { status: "IN_PROGRESS" },
    });
    await tx.userEarningLedger.updateMany({
      where: { cycleId: cycle.id, status: { in: [EarningStatus.ELIGIBLE, EarningStatus.APPROVED] } },
      data: { status: EarningStatus.CANCELLED, remarks: req.body.reason || "Cycle verification reset by Admin" },
    });
  });

  return sendSuccess(res, { reopened: true }, "Cycle reopened and unverified cleanly");
});

export const updateStartDate = asyncHandler(async (req, res) => {
  const eng = await req.tenantDb.serviceEngagement.findUnique({
    where: { id: req.params.id },
    include: { serviceCycles: { include: { commissionVerification: true, deliverables: true }, orderBy: { cycleNumber: "asc" } } },
  });
  if (!eng || eng.deletedAt) throw new AppError(404, "Engagement not found");
  await assertBranchAccess(req, eng.branchId, eng.subBranchId);

  const newStart = new Date(req.body.serviceStartDate);
  const newEnd = eng.billingCycle === "ONE_TIME" ? newStart : addCycles(newStart, eng.billingCycle, eng.totalServiceCycles);
  const isFuture = !req.body.activateNow && newStart.getTime() > Date.now() + 12 * 3600 * 1000;

  const updated = await req.tenantDb.$transaction(async (tx) => {
    const u = await tx.serviceEngagement.update({
      where: { id: eng.id },
      data: { serviceStartDate: newStart, serviceEndDate: newEnd, status: isFuture ? EngagementStatus.PENDING_START : EngagementStatus.ACTIVE },
    });
    for (const cyc of eng.serviceCycles) {
      if (cyc.commissionVerification?.isVerified) continue;
      const pStart = eng.billingCycle === "ONE_TIME" ? newStart : addCycles(newStart, eng.billingCycle, cyc.cycleNumber - 1);
      const pEnd = eng.billingCycle === "ONE_TIME" ? newEnd : addCycles(newStart, eng.billingCycle, cyc.cycleNumber);
      const label = `${eng.billingCycle === "MONTHLY" ? "Month" : "Cycle"} ${cyc.cycleNumber} (${pStart.toLocaleString("en-IN", { month: "short", year: "numeric" })})`;
      await tx.serviceCycle.update({ where: { id: cyc.id }, data: { periodStart: pStart, periodEnd: pEnd, cycleLabel: label } });
      await tx.cycleDeliverable.updateMany({ where: { cycleId: cyc.id, status: { not: DeliverableItemStatus.COMPLETED } }, data: { dueDate: pEnd } });
    }
    return u;
  });

  await syncEngagementReminders(req.tenantDb, eng.id);
  return sendSuccess(res, updated, "Service start date & open cycles rescheduled cleanly");
});

export const updateStatus = asyncHandler(async (req, res) => {
  const eng = await req.tenantDb.serviceEngagement.findUnique({ where: { id: req.params.id } });
  if (!eng || eng.deletedAt) throw new AppError(404, "Engagement not found");
  await assertBranchAccess(req, eng.branchId, eng.subBranchId);
  const updated = await req.tenantDb.serviceEngagement.update({ where: { id: eng.id }, data: { status: req.body.status } });
  await syncEngagementReminders(req.tenantDb, eng.id);
  return sendSuccess(res, updated, `Subscription marked ${req.body.status}`);
});

// Update Domain / Server / Complimentary Offer Metadata on an Engagement
export const updateDomainServerMeta = asyncHandler(async (req, res) => {
  const existing = await req.tenantDb.serviceEngagement.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw new AppError(404, "Engagement not found");
  await assertBranchAccess(req, existing.branchId, existing.subBranchId);

  const prevMeta =
    existing.domainOrServerMeta && typeof existing.domainOrServerMeta === "object"
      ? (existing.domainOrServerMeta as Record<string, unknown>)
      : {};
  const nextMeta = { ...prevMeta, ...req.body };

  const updated = await req.tenantDb.serviceEngagement.update({
    where: { id: existing.id },
    data: { domainOrServerMeta: nextMeta as Prisma.InputJsonValue },
  });
  await syncEngagementReminders(req.tenantDb, updated.id);
  return sendSuccess(res, updated, "Domain & server details updated");
});

export const renew = asyncHandler(async (req, res) => {
  const src = await req.tenantDb.serviceEngagement.findUnique({
    where: { id: req.params.id },
    include: { deliverableConfigs: { orderBy: { sortOrder: "asc" } }, commissionAllocations: true, serviceCycles: { include: { deliverables: true }, orderBy: { cycleNumber: "desc" }, take: 1 } },
  });
  if (!src || src.deletedAt) throw new AppError(404, "Engagement not found");
  await assertBranchAccess(req, src.branchId, src.subBranchId);

  const srcMeta =
    src.domainOrServerMeta && typeof src.domainOrServerMeta === "object"
      ? (src.domainOrServerMeta as Record<string, unknown>)
      : null;
  const wasComplimentary = Boolean(srcMeta?.isComplimentary);
  const effBillingCycle: BillingCycleUnit =
    req.body.billingCycle ??
    (wasComplimentary && typeof srcMeta?.renewalBillingCycle === "string"
      ? (srcMeta.renewalBillingCycle as BillingCycleUnit)
      : src.billingCycle);
  const cyclesCount = req.body.totalServiceCycles ?? (wasComplimentary && effBillingCycle === BillingCycleUnit.YEARLY ? 1 : src.totalServiceCycles);
  const startDt = req.body.serviceStartDate ? new Date(req.body.serviceStartDate) : new Date(src.serviceEndDate);
  const endDt = effBillingCycle === "ONE_TIME" ? startDt : addCycles(startDt, effBillingCycle, cyclesCount);
  const defaultUnitPrice = wasComplimentary && Number(srcMeta?.postFreeRenewalPrice || 0) > 0
    ? Number(srcMeta?.postFreeRenewalPrice)
    : Number(src.unitCyclePrice);
  const unitPrice = req.body.unitCyclePrice !== undefined ? Number(req.body.unitCyclePrice) : defaultUnitPrice;
  const effBillingType: BillingTaxType = req.body.billingType ?? (wasComplimentary && unitPrice > 0 ? BillingTaxType.GST : src.billingType);
  const gstR = effBillingType === BillingTaxType.NON_GST ? 0 : Number(src.gstRate || 18);
  const totalContractValue = round2(unitPrice * cyclesCount * (1 + gstR / 100));
  const code = await nextDocumentNumber(req.tenantDb, { docType: "ENGAGEMENT", prefix: "SUB", financialYear: getFinancialYear(), branchId: src.branchId });
  const assigneeByTitle = new Map((src.serviceCycles[0]?.deliverables ?? []).map((d) => [d.title, { u: d.assignedToUserId, t: d.assignedTeamId }]));

  const nextMeta = srcMeta
    ? ({
        ...srcMeta,
        isComplimentary: false,
        convertedFromComplimentary: wasComplimentary || Boolean(srcMeta.convertedFromComplimentary),
        previousEngagementCode: src.engagementCode,
      } as Prisma.InputJsonValue)
    : undefined;

  const renewed = await req.tenantDb.$transaction(async (tx) => {
    const eng = await tx.serviceEngagement.create({
      data: {
        engagementCode: code, branchId: src.branchId, subBranchId: src.subBranchId, clientId: src.clientId, serviceId: src.serviceId, planId: src.planId,
        billingType: effBillingType, billingCycle: effBillingCycle, scheduleMode: src.scheduleMode, invoiceMode: src.invoiceMode,
        totalServiceCycles: cyclesCount, advanceCyclesPaid: 0, unitCyclePrice: unitPrice, gstRate: gstR, totalContractValue,
        serviceStartDate: startDt, serviceEndDate: endDt,
        status: startDt.getTime() > Date.now() + 12 * 3600 * 1000 ? EngagementStatus.PENDING_START : EngagementStatus.ACTIVE,
        ...(nextMeta !== undefined ? { domainOrServerMeta: nextMeta } : {}),
      },
    });
    for (let i = 0; i < src.deliverableConfigs.length; i++) {
      const cfg = src.deliverableConfigs[i];
      await tx.engagementDeliverableConfig.create({ data: { engagementId: eng.id, taskMasterId: cfg.taskMasterId, title: cfg.title, targetCount: cfg.targetCount, unitLabel: cfg.unitLabel, frequency: cfg.frequency, instructions: cfg.instructions, sortOrder: i } });
    }
    for (let c = 1; c <= cyclesCount; c++) {
      const pStart = effBillingCycle === "ONE_TIME" ? startDt : addCycles(startDt, effBillingCycle, c - 1);
      const pEnd = effBillingCycle === "ONE_TIME" ? endDt : addCycles(startDt, effBillingCycle, c);
      const cyc = await tx.serviceCycle.create({ data: { engagementId: eng.id, cycleNumber: c, cycleLabel: `Month ${c} (${pStart.toLocaleString("en-IN", { month: "short", year: "numeric" })})`, periodStart: pStart, periodEnd: pEnd, status: c === 1 ? "IN_PROGRESS" : "UPCOMING" } });
      await tx.cycleCommissionVerification.create({ data: { cycleId: cyc.id, isVerified: false } });
      for (const cfg of src.deliverableConfigs) {
        if (cfg.frequency === DeliverableFrequency.ONE_TIME_TOTAL && c > 1) continue;
        const prev = assigneeByTitle.get(cfg.title);
        await tx.cycleDeliverable.create({ data: { cycleId: cyc.id, taskMasterId: cfg.taskMasterId, title: cfg.title, targetCount: cfg.targetCount, unitLabel: cfg.unitLabel, instructions: cfg.instructions, assignedToUserId: prev?.u ?? null, assignedTeamId: prev?.t ?? null, dueDate: pEnd } });
      }
      await tx.paymentInstallment.create({ data: { engagementId: eng.id, installmentNo: c, label: `Renewal Month ${c}`, dueDate: pStart, baseAmount: unitPrice, taxAmount: round2((unitPrice * gstR) / 100), totalAmount: round2(unitPrice * (1 + gstR / 100)), status: InstallmentStatus.UPCOMING } });
    }
    for (const cm of src.commissionAllocations) {
      await tx.engagementCommissionAllocation.create({ data: { engagementId: eng.id, userId: cm.userId, roleLabel: cm.roleLabel, commissionBasis: cm.commissionBasis, payoutType: cm.payoutType, rateValue: cm.rateValue } });
    }
    return eng;
  });

  await syncEngagementReminders(req.tenantDb, renewed.id);
  return sendSuccess(res, renewed, `Renewed as ${renewed.engagementCode} (${cyclesCount} cycles)`, 201);
});

export const createDeliverablesCarryForward = asyncHandler(async (req, res) => {
  const del = await req.tenantDb.cycleDeliverable.findUnique({ where: { id: req.params.id }, include: { cycle: { include: { commissionVerification: true } } } });
  if (!del) throw new AppError(404, "Deliverable not found");
  if (del.cycle.commissionVerification?.isVerified) throw new AppError(400, "Cycle is already verified and locked");
  const remaining = del.targetCount - del.completedCount;
  if (remaining <= 0) throw new AppError(400, "No remaining units to carry forward");

  const nextCycle = await req.tenantDb.serviceCycle.findFirst({
    where: { engagementId: del.cycle.engagementId, cycleNumber: { gt: del.cycle.cycleNumber } },
    orderBy: { cycleNumber: "asc" },
    include: { deliverables: true, commissionVerification: true },
  });
  if (!nextCycle) throw new AppError(400, "No next cycle exists to carry forward into");
  if (nextCycle.commissionVerification?.isVerified) throw new AppError(400, "Next cycle is already verified");

  const note = `Carried forward +${remaining} ${del.unitLabel} from ${del.cycle.cycleLabel}${req.body.reason ? ` (${req.body.reason})` : ""}`;

  await req.tenantDb.$transaction(async (tx) => {
    await tx.cycleDeliverable.update({ where: { id: del.id }, data: { targetCount: del.completedCount, status: DeliverableItemStatus.COMPLETED, instructions: del.instructions ? `${del.instructions} | ${note}` : note } });
    const match = nextCycle.deliverables.find((d) => d.title === del.title);
    if (match) {
      const nextTarget = match.targetCount + remaining;
      await tx.cycleDeliverable.update({ where: { id: match.id }, data: { targetCount: nextTarget, status: match.completedCount >= nextTarget ? DeliverableItemStatus.COMPLETED : match.completedCount > 0 ? DeliverableItemStatus.IN_PROGRESS : DeliverableItemStatus.PENDING, instructions: match.instructions ? `${match.instructions} | ${note}` : note } });
    } else {
      await tx.cycleDeliverable.create({ data: { cycleId: nextCycle.id, taskMasterId: del.taskMasterId, title: del.title, targetCount: remaining, completedCount: 0, unitLabel: del.unitLabel, assignedToUserId: del.assignedToUserId, assignedTeamId: del.assignedTeamId, dueDate: nextCycle.periodEnd, instructions: note } });
    }
  });

  return sendSuccess(res, { carriedForward: remaining, targetCycleLabel: nextCycle.cycleLabel }, `Carried forward ${remaining} ${del.unitLabel} to ${nextCycle.cycleLabel}`);
});
