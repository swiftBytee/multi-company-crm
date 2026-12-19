import { PrismaClient, ReminderChannel, ReminderTriggerKind, ReminderType } from "@prisma/client";
import { dispatchTenantEmail } from "../../shared/mailer";
import { daysBetweenUtc } from "../../shared/date";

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
  // Prevent duplicate cron dispatch for same scheduleKey + recipient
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

    // Resolve recipient email for automated reminders (ownerUser or Legal client/assignee)
    const recipients: Array<{ email: string; userId?: string }> = [];
    if (t.ownerUserId) {
      const u = await db.tenantUserRef.findUnique({ where: { id: t.ownerUserId }, select: { id: true, email: true } });
      if (u?.email) recipients.push({ email: u.email, userId: u.id });
    }
    if (t.reminderType === "LEGAL_COMPLIANCE_EXPIRY") {
      const rec = await db.legalComplianceRecord.findUnique({
        where: { id: t.entityId },
        include: { client: { select: { email: true } }, assignedTo: { select: { id: true, email: true } } },
      });
      if (rec?.notifyClient && rec.client.email) recipients.push({ email: rec.client.email });
      if (rec?.notifyAssignedStaff && rec.assignedTo?.email) recipients.push({ email: rec.assignedTo.email, userId: rec.assignedTo.id });
    }

    for (const r of recipients) {
      const sent = await recordAndSendReminder(db, {
        trackerId: t.id,
        channel: ReminderChannel.EMAIL,
        recipientAddress: r.email,
        recipientUserId: r.userId ?? null,
        subject: `Reminder: ${t.title} (${daysLeft === 0 ? "Due Today" : daysLeft > 0 ? `Due in ${daysLeft} day(s)` : `${Math.abs(daysLeft)} day(s) overdue`})`,
        htmlBody: `<p>This is an automated reminder for <strong>${t.title}</strong>.</p><p>Target Date: ${t.targetDate.toISOString().slice(0, 10)}</p>`,
        triggerKind,
        scheduleKey,
      });
      if (sent) dispatched++;
    }
  }
  return { dispatched };
}
