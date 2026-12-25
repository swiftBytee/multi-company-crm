import { EmailPurpose, PrismaClient, ReminderChannel, ReminderStatus, ReminderTriggerKind, ReminderType } from "@prisma/client";
import { dispatchTenantEmail } from "../../shared/mailer";
import { dispatchMultiChannelMessage } from "../../shared/comms";
import { daysBetweenUtc } from "../../shared/date";
import { sendWhatsappPanelMessage, syncWhatsappContactWithTags } from "../whatsapp/whatsappPanelSync.service";

export async function upsertReminderTracker(
  db: PrismaClient,
  input: {
    reminderType: ReminderType;
    customTypeLabel?: string | null;
    entityType: string;
    entityId: string;
    branchId?: string | null;
    subBranchId?: string | null;
    ownerUserId?: string | null;
    title: string;
    targetDate: Date;
    reminderTime?: string | null;
    channels: ReminderChannel[];
    scheduleOffsets: number[];
    overdueRepeatDays?: number | null;
    maxReminders?: number | null;
  }
) {
  return db.reminderTracker.upsert({
    where: {
      reminderType_entityType_entityId: {
        reminderType: input.reminderType,
        entityType: input.entityType,
        entityId: input.entityId,
      },
    },
    update: {
      title: input.title,
      targetDate: input.targetDate,
      status: ReminderStatus.ACTIVE,
      channelsJson: input.channels,
      scheduleOffsetsJson: input.scheduleOffsets,
      overdueRepeatDays: input.overdueRepeatDays ?? null,
      maxReminders: input.maxReminders ?? null,
    },
    create: {
      reminderType: input.reminderType,
      customTypeLabel: input.customTypeLabel ?? null,
      entityType: input.entityType,
      entityId: input.entityId,
      branchId: input.branchId ?? null,
      subBranchId: input.subBranchId ?? null,
      ownerUserId: input.ownerUserId ?? null,
      title: input.title,
      targetDate: input.targetDate,
      reminderTime: input.reminderTime ?? null,
      channelsJson: input.channels,
      scheduleOffsetsJson: input.scheduleOffsets,
      overdueRepeatDays: input.overdueRepeatDays ?? null,
      maxReminders: input.maxReminders ?? null,
      nextTriggerAt: input.targetDate,
    },
  });
}

export async function syncInvoiceReminders(db: PrismaClient, invoiceId: string) {
  const inv = await db.invoice.findUnique({
    where: { id: invoiceId },
    include: { client: { select: { companyName: true, primaryContact: true, email: true, phone: true, whatsappPhone: true } } },
  });
  if (!inv) return;

  const clientPhone = inv.client.whatsappPhone || inv.client.phone;

  // Cancel / complete reminders if invoice is cancelled or fully paid
  if (inv.deletedAt || inv.status === "CANCELLED" || Number(inv.balanceDue) <= 0.01) {
    await db.reminderTracker.updateMany({
      where: {
        OR: [
          { entityType: "Invoice", entityId: inv.id },
          { entityType: "InvoiceSplit", entityId: { startsWith: `${inv.id}:` } },
        ],
        status: ReminderStatus.ACTIVE,
      },
      data: { status: inv.status === "CANCELLED" ? ReminderStatus.EXPIRED : ReminderStatus.COMPLETED },
    });
    if (clientPhone) {
      void syncWhatsappContactWithTags({
        phone: clientPhone,
        name: inv.client.primaryContact || inv.client.companyName,
        email: inv.client.email,
        company: inv.client.companyName,
        addTags: [{ name: "Client", color: "#10b981" }],
        removeTagNamesOrPrefixes: ["Invoice Due"],
      });
    }
    return;
  }

  if (clientPhone) {
    void syncWhatsappContactWithTags({
      phone: clientPhone,
      name: inv.client.primaryContact || inv.client.companyName,
      email: inv.client.email,
      company: inv.client.companyName,
      addTags: [
        { name: "Client", color: "#10b981" },
        { name: "Invoice Due", color: "#f59e0b" },
      ],
      removeTagNamesOrPrefixes: ["Lead: "],
    });
  }

  const splits = Array.isArray(inv.paymentScheduleJson)
    ? (inv.paymentScheduleJson as Array<{
        installmentNo: number;
        label: string;
        dueDate: string;
        amount: number;
        paidAmount?: number;
        status: string;
      }>)
    : [];

  if (splits.length > 0) {
    for (const sp of splits) {
      const entityId = `${inv.id}:${sp.installmentNo}`;
      const rem = Math.max(0, Number(sp.amount || 0) - Number(sp.paidAmount || 0));
      if (sp.status === "PAID" || rem <= 0.01) {
        await db.reminderTracker.updateMany({
          where: { entityType: "InvoiceSplit", entityId, status: ReminderStatus.ACTIVE },
          data: { status: ReminderStatus.COMPLETED },
        });
      } else if (sp.dueDate) {
        const dueDt = new Date(sp.dueDate);
        if (!Number.isNaN(dueDt.getTime())) {
          await upsertReminderTracker(db, {
            reminderType: ReminderType.INSTALLMENT_DUE,
            entityType: "InvoiceSplit",
            entityId,
            branchId: inv.branchId,
            subBranchId: inv.subBranchId,
            title: `EMI Due: ${inv.invoiceNo} — ${sp.label} (₹${rem.toFixed(0)}) • ${inv.client.companyName}`,
            targetDate: dueDt,
            channels: [ReminderChannel.EMAIL, ReminderChannel.WHATSAPP, ReminderChannel.IN_APP],
            scheduleOffsets: [5, 2, 0],
            overdueRepeatDays: 3,
          });
        }
      }
    }
  } else {
    await upsertReminderTracker(db, {
      reminderType: ReminderType.INVOICE_DUE,
      entityType: "Invoice",
      entityId: inv.id,
      branchId: inv.branchId,
      subBranchId: inv.subBranchId,
      title: `Invoice Due: ${inv.invoiceNo} (₹${Number(inv.balanceDue).toFixed(0)}) • ${inv.client.companyName}`,
      targetDate: inv.dueDate,
      channels: [ReminderChannel.EMAIL, ReminderChannel.WHATSAPP, ReminderChannel.IN_APP],
      scheduleOffsets: [5, 2, 0],
      overdueRepeatDays: 3,
    });
  }
}

export async function syncEngagementReminders(db: PrismaClient, engagementId: string) {
  const eng = await db.serviceEngagement.findUnique({
    where: { id: engagementId },
    include: {
      client: { select: { companyName: true } },
      service: { select: { name: true } },
      installments: { orderBy: { installmentNo: "asc" } },
    },
  });
  if (!eng) return;

  const isClosed = Boolean(eng.deletedAt) || eng.status === "CANCELLED" || eng.status === "COMPLETED";
  if (isClosed || eng.status === "PAUSED") {
    const nextStatus = eng.status === "PAUSED" ? ReminderStatus.PAUSED : eng.status === "COMPLETED" ? ReminderStatus.COMPLETED : ReminderStatus.EXPIRED;
    await db.reminderTracker.updateMany({
      where: {
        OR: [
          { entityType: "ServiceEngagement", entityId: eng.id },
          { entityType: "PaymentInstallment", entityId: { in: eng.installments.map((i) => i.id) } },
        ],
        status: ReminderStatus.ACTIVE,
      },
      data: { status: nextStatus },
    });
    return;
  }

  // 1. Pre-expiry renewal reminder — Domain & Server / Complimentary Offers fire 60/30/15/7/3/1/0 days before expiry!
  if (eng.serviceEndDate) {
    const meta =
      eng.domainOrServerMeta && typeof eng.domainOrServerMeta === "object"
        ? (eng.domainOrServerMeta as Record<string, unknown>)
        : null;
    const isDomainOrServer = Boolean(
      meta && (meta.isComplimentary || meta.domainName || meta.serverProvider || meta.offerType)
    );

    if (isDomainOrServer) {
      const labelTitle =
        (typeof meta?.title === "string" && meta.title) ||
        (typeof meta?.domainName === "string" && meta.domainName) ||
        eng.service.name;
      const prefix = meta?.isComplimentary ? "Free Offer Expiring" : "Domain/Server Renewal";
      await upsertReminderTracker(db, {
        reminderType: ReminderType.DOMAIN_SERVER_RENEWAL,
        entityType: "ServiceEngagement",
        entityId: eng.id,
        branchId: eng.branchId,
        subBranchId: eng.subBranchId,
        title: `${prefix}: ${labelTitle} (${eng.engagementCode}) • ${eng.client.companyName}`,
        targetDate: eng.serviceEndDate,
        channels: [ReminderChannel.EMAIL, ReminderChannel.WHATSAPP, ReminderChannel.IN_APP],
        scheduleOffsets: [60, 30, 15, 7, 3, 1, 0],
        overdueRepeatDays: 7,
      });
    } else {
      await upsertReminderTracker(db, {
        reminderType: ReminderType.SUBSCRIPTION_RENEWAL,
        entityType: "ServiceEngagement",
        entityId: eng.id,
        branchId: eng.branchId,
        subBranchId: eng.subBranchId,
        title: `Plan Expiring Soon: ${eng.service.name} (${eng.engagementCode}) • ${eng.client.companyName}`,
        targetDate: eng.serviceEndDate,
        channels: [ReminderChannel.EMAIL, ReminderChannel.WHATSAPP, ReminderChannel.IN_APP],
        scheduleOffsets: [30, 15, 7, 3, 1, 0],
        overdueRepeatDays: 7,
      });
    }
  }

  // 2. Monthly EMI installment due reminders
  for (const ins of eng.installments) {
    const rem = Math.max(0, Number(ins.totalAmount) - Number(ins.paidAmount));
    if (ins.status === "PAID" || rem <= 0.01) {
      await db.reminderTracker.updateMany({
        where: { entityType: "PaymentInstallment", entityId: ins.id, status: ReminderStatus.ACTIVE },
        data: { status: ReminderStatus.COMPLETED },
      });
    } else {
      await upsertReminderTracker(db, {
        reminderType: ReminderType.INSTALLMENT_DUE,
        entityType: "PaymentInstallment",
        entityId: ins.id,
        branchId: eng.branchId,
        subBranchId: eng.subBranchId,
        title: `Monthly EMI Due: ${eng.engagementCode} — ${ins.label} (₹${rem.toFixed(0)}) • ${eng.client.companyName}`,
        targetDate: ins.dueDate,
        channels: [ReminderChannel.EMAIL, ReminderChannel.WHATSAPP, ReminderChannel.IN_APP],
        scheduleOffsets: [5, 2, 0],
        overdueRepeatDays: 3,
      });
    }
  }
}

export async function recordAndSendReminder(
  db: PrismaClient,
  params: {
    trackerId: string;
    channel: ReminderChannel;
    recipientAddress: string;
    recipientUserId?: string | null;
    subject: string;
    htmlBody: string;
    triggerKind: ReminderTriggerKind;
    scheduleKey?: string | null;
    sentByUserId?: string | null;
  }
) {
  const tracker = await db.reminderTracker.findUnique({ where: { id: params.trackerId } });
  if (!tracker) return null;
  if (tracker.maxReminders && tracker.totalSentCount >= tracker.maxReminders && params.triggerKind !== "MANUAL_RESEND") {
    return null;
  }
  if (params.scheduleKey) {
    const exists = await db.reminderDispatchLog.findFirst({
      where: {
        reminderTrackerId: tracker.id,
        scheduleKey: params.scheduleKey,
        recipientAddress: params.recipientAddress,
        channel: params.channel,
      },
    });
    if (exists) return null;
  }

  let status = "SENT";
  let errorMsg: string | null = null;
  let linkedEmailLogId: string | null = null;

  if (params.channel === ReminderChannel.EMAIL) {
    const mail = await dispatchTenantEmail(db, {
      branchId: tracker.branchId,
      subBranchId: tracker.subBranchId,
      to: params.recipientAddress,
      subject: params.subject,
      html: params.htmlBody,
      templateCode: `REMINDER_${tracker.reminderType}`,
      entityType: tracker.entityType,
      entityId: tracker.entityId,
      sentByUserId: params.sentByUserId,
    });
    status = mail.sent ? "SENT" : "FAILED";
    errorMsg = mail.error ?? null;
    linkedEmailLogId = mail.logId;
  } else if (params.channel === ReminderChannel.WHATSAPP) {
    const plain = params.htmlBody.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const formatted = [
      `*SAAMPARK BILLING • REMINDER*`,
      `────────────────────`,
      `*${params.subject}*`,
      ``,
      plain,
      ``,
      `────────────────────`,
      `_Saampark Technology & Research Pvt. Ltd._`,
    ].join("\n");
    const ok = await sendWhatsappPanelMessage(db, {
      phone: params.recipientAddress,
      text: formatted,
      branchId: tracker.branchId,
    });
    status = ok ? "SENT" : "FAILED";
    if (!ok) errorMsg = "WhatsApp delivery failed or 24h window closed";
  }

  const attemptNumber = tracker.totalSentCount + tracker.failedCount + 1;

  const log = await db.reminderDispatchLog.create({
    data: {
      reminderTrackerId: tracker.id,
      attemptNumber,
      scheduleKey: params.scheduleKey ?? null,
      triggerKind: params.triggerKind,
      channel: params.channel,
      recipientAddress: params.recipientAddress,
      recipientUserId: params.recipientUserId ?? null,
      subjectOrPreview: params.subject,
      deliveryStatus: status,
      errorMessage: errorMsg,
      linkedEmailLogId,
      sentByUserId: params.sentByUserId ?? null,
    },
  });

  await db.reminderTracker.update({
    where: { id: tracker.id },
    data: {
      totalSentCount: status === "FAILED" ? tracker.totalSentCount : { increment: 1 },
      failedCount: status === "FAILED" ? { increment: 1 } : tracker.failedCount,
      emailSentCount: params.channel === "EMAIL" && status !== "FAILED" ? { increment: 1 } : tracker.emailSentCount,
      whatsappSentCount: params.channel === "WHATSAPP" && status !== "FAILED" ? { increment: 1 } : tracker.whatsappSentCount,
      inAppSentCount: params.channel === "IN_APP" && status !== "FAILED" ? { increment: 1 } : tracker.inAppSentCount,
      smsSentCount: params.channel === "SMS" && status !== "FAILED" ? { increment: 1 } : tracker.smsSentCount,
      lastSentAt: new Date(),
      lastChannel: params.channel,
      lastDeliveryStatus: status,
    },
  });

  return log;
}

export async function processDueReminders(db: PrismaClient) {
  const now = new Date();
  const trackers = await db.reminderTracker.findMany({
    where: {
      status: "ACTIVE",
      OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }],
    },
  });

  let dispatched = 0;
  for (const t of trackers) {
    const daysLeft = daysBetweenUtc(now, t.targetDate);
    const offsets = Array.isArray(t.scheduleOffsetsJson) ? (t.scheduleOffsetsJson as number[]) : [7, 1, 0];

    let scheduleKey: string | null = null;
    let triggerKind: ReminderTriggerKind = ReminderTriggerKind.AUTO_SCHEDULED;

    if (offsets.includes(daysLeft)) {
      scheduleKey = daysLeft > 0 ? `BEFORE_${daysLeft}D` : "DUE_DAY";
    } else if (daysLeft < 0 && t.overdueRepeatDays && Math.abs(daysLeft) % t.overdueRepeatDays === 0) {
      scheduleKey = `OVERDUE_${Math.abs(daysLeft)}D`;
      triggerKind = ReminderTriggerKind.OVERDUE_REPEAT;
    }
    if (!scheduleKey) continue;

    const recipients: Array<{ email: string; userId?: string }> = [];
    const seenEmails = new Set<string>();
    const addRecipient = (email?: string | null, userId?: string) => {
      if (!email) return;
      const clean = email.trim().toLowerCase();
      if (!clean || seenEmails.has(clean)) return;
      seenEmails.add(clean);
      recipients.push({ email: clean, userId });
    };

    let customSubject = `Reminder: ${t.title} (${daysLeft === 0 ? "Due Today" : daysLeft > 0 ? `Due in ${daysLeft} day(s)` : `${Math.abs(daysLeft)} day(s) overdue`})`;
    let customHtml = `<p>This is an automated reminder for <strong>${t.title}</strong>.</p><p>Target Date: <b>${t.targetDate.toISOString().slice(0, 10)}</b></p>`;

    if (t.ownerUserId) {
      const u = await db.tenantUserRef.findUnique({ where: { id: t.ownerUserId }, select: { id: true, email: true } });
      addRecipient(u?.email, u?.id);
    }

    if (t.reminderType === "LEGAL_COMPLIANCE_EXPIRY") {
      const rec = await db.legalComplianceRecord.findUnique({
        where: { id: t.entityId },
        include: { client: { select: { email: true } }, assignedTo: { select: { id: true, email: true } } },
      });
      if (rec?.notifyClient) addRecipient(rec.client.email);
      if (rec?.notifyAssignedStaff) addRecipient(rec.assignedTo?.email, rec.assignedTo?.id);
    } else if (t.entityType === "Invoice" || t.entityType === "InvoiceSplit") {
      const invId = t.entityType === "InvoiceSplit" ? t.entityId.split(":")[0] : t.entityId;
      const inv = await db.invoice.findUnique({
        where: { id: invId },
        include: { client: { select: { companyName: true, primaryContact: true, email: true } } },
      });
      if (inv && inv.status !== "CANCELLED" && Number(inv.balanceDue) > 0.01) {
        addRecipient(inv.client.email);
        customSubject = `Payment Reminder: ${inv.invoiceNo} (${daysLeft === 0 ? "Due Today" : daysLeft > 0 ? `Due in ${daysLeft} day(s)` : `${Math.abs(daysLeft)} day(s) overdue`})`;
        customHtml = `<p>Dear ${inv.client.primaryContact || inv.client.companyName},</p><p>This is a friendly reminder regarding <strong>${t.title}</strong>.</p><p>Invoice Balance Due: <b>₹${Number(inv.balanceDue).toLocaleString("en-IN")}</b> • Target Due Date: <b>${t.targetDate.toISOString().slice(0, 10)}</b>.</p><p>Please ignore if already paid.</p>`;
      }
    } else if (t.entityType === "PaymentInstallment") {
      const ins = await db.paymentInstallment.findUnique({
        where: { id: t.entityId },
        include: {
          engagement: {
            include: { client: { select: { companyName: true, primaryContact: true, email: true } }, service: { select: { name: true } } },
          },
        },
      });
      if (ins && ins.status !== "PAID") {
        addRecipient(ins.engagement.client.email);
        const rem = Math.max(0, Number(ins.totalAmount) - Number(ins.paidAmount));
        customSubject = `EMI Payment Reminder: ${ins.engagement.engagementCode} — ${ins.label}`;
        customHtml = `<p>Dear ${ins.engagement.client.primaryContact || ins.engagement.client.companyName},</p><p>Your scheduled EMI <strong>${ins.label}</strong> for <strong>${ins.engagement.service.name}</strong> (${ins.engagement.engagementCode}) is ${daysLeft === 0 ? "due today" : daysLeft > 0 ? `due in ${daysLeft} day(s)` : `${Math.abs(daysLeft)} day(s) overdue`}.</p><p>Amount Payable: <b>₹${rem.toLocaleString("en-IN")}</b> • Due Date: <b>${t.targetDate.toISOString().slice(0, 10)}</b>.</p>`;
      }
    } else if (t.reminderType === "DOMAIN_SERVER_RENEWAL" && t.entityType === "ServiceEngagement") {
      const eng = await db.serviceEngagement.findUnique({
        where: { id: t.entityId },
        include: {
          client: { select: { companyName: true, primaryContact: true, email: true, phone: true, whatsappPhone: true } },
          service: { select: { name: true } },
          branch: { select: { email: true, name: true } },
        },
      });
      if (eng && eng.status === "ACTIVE") {
        const meta =
          eng.domainOrServerMeta && typeof eng.domainOrServerMeta === "object"
            ? (eng.domainOrServerMeta as Record<string, unknown>)
            : null;
        const isFree = Boolean(meta?.isComplimentary);
        const domainName = typeof meta?.domainName === "string" ? meta.domainName : "";
        const serverProvider = typeof meta?.serverProvider === "string" ? meta.serverProvider : "";
        const renewPrice = Number(meta?.postFreeRenewalPrice || eng.unitCyclePrice || 0);
        const offerTitle = (typeof meta?.title === "string" && meta.title) || eng.service.name;
        const expDateStr = t.targetDate.toISOString().slice(0, 10);

        addRecipient(eng.client.email);
        addRecipient(eng.branch?.email);
        const admins = await db.tenantUserRef.findMany({
          where: { isSuperAdmin: true, isActive: true, linkedClientId: null },
          select: { id: true, email: true },
        });
        for (const a of admins) addRecipient(a.email, a.id);

        customSubject = `${isFree ? "Complimentary Hosting/Domain Expiring" : "Domain & Server Renewal Alert"}: ${domainName || offerTitle} (${daysLeft === 0 ? "Expires Today" : daysLeft > 0 ? `${daysLeft}d left` : "Expired"})`;
        customHtml = `<p>Dear ${eng.client.primaryContact || eng.client.companyName},</p><p>Your ${isFree ? "complimentary " : ""}<strong>${offerTitle}</strong>${domainName ? ` for <b>${domainName}</b>` : ""}${serverProvider ? ` (${serverProvider})` : ""} (${eng.engagementCode}) expires on <b style="color:#dc2626;">${expDateStr}</b> (${daysLeft > 0 ? `${daysLeft} day(s) remaining` : daysLeft === 0 ? "expires today" : "expired"}).</p>${renewPrice > 0 ? `<p>Standard renewal rate: <b>₹${renewPrice.toLocaleString("en-IN")}</b>.</p>` : ""}<p>Please confirm renewal ahead of expiry to avoid any website or server downtime.</p>`;

        // Also send WhatsApp alert directly to client if WABA configured
        const waPhone = eng.client.whatsappPhone || eng.client.phone;
        if (waPhone) {
          await dispatchMultiChannelMessage(db, {
            branchId: eng.branchId,
            subBranchId: eng.subBranchId,
            purpose: EmailPurpose.DEFAULT,
            toEmail: null,
            toPhone: waPhone,
            recipientName: eng.client.primaryContact || eng.client.companyName,
            subject: customSubject,
            htmlBody: customHtml,
            textBody: `${isFree ? "Complimentary Offer Expiring" : "Renewal Alert"}: ${offerTitle}${domainName ? ` (${domainName})` : ""} expires on ${expDateStr}.${renewPrice > 0 ? ` Renewal rate: Rs.${renewPrice.toLocaleString("en-IN")}.` : ""} Reply to renew before expiry.`,
            templateCode: "REMINDER_DOMAIN_SERVER_RENEWAL",
            entityType: "ServiceEngagement",
            entityId: eng.id,
          });
        }
      }
    } else if (t.reminderType === "SUBSCRIPTION_RENEWAL" && t.entityType === "ServiceEngagement") {
      const eng = await db.serviceEngagement.findUnique({
        where: { id: t.entityId },
        include: { client: { select: { companyName: true, primaryContact: true, email: true } }, service: { select: { name: true } }, plan: { select: { name: true } } },
      });
      if (eng && eng.status === "ACTIVE") {
        addRecipient(eng.client.email);
        customSubject = `Renewal Alert: Your ${eng.service.name} plan expires ${daysLeft === 0 ? "today" : daysLeft > 0 ? `in ${daysLeft} day(s)` : "soon"}`;
        customHtml = `<p>Dear ${eng.client.primaryContact || eng.client.companyName},</p><p>Your subscription <strong>${eng.service.name}${eng.plan ? ` (${eng.plan.name})` : ""}</strong> (${eng.engagementCode}) is scheduled to expire on <strong>${t.targetDate.toISOString().slice(0, 10)}</strong> (${daysLeft > 0 ? `${daysLeft} day(s) remaining` : daysLeft === 0 ? "expires today" : "expired"}).</p><p>Contact our team to renew seamlessly without service interruption.</p>`;
      }
    }

    for (const r of recipients) {
      const sent = await recordAndSendReminder(db, {
        trackerId: t.id,
        channel: ReminderChannel.EMAIL,
        recipientAddress: r.email,
        recipientUserId: r.userId ?? null,
        subject: customSubject,
        htmlBody: customHtml,
        triggerKind,
        scheduleKey,
      });
      if (sent) dispatched++;
    }
  }
  return { dispatched };
}
