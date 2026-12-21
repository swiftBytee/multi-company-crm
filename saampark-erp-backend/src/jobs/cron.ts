import fs from "fs";
import path from "path";
import cron from "node-cron";
import { EmailPurpose } from "@prisma/client";
import { env } from "../config/env";
import { getAllActivePools, warmupActiveTenantPools } from "../core/tenant-manager/poolManager";
import { processDueReminders } from "../core/reminders/reminder.service";
import { startOfDayUtc } from "../shared/date";
import { dispatchMultiChannelMessage } from "../shared/comms";

async function cleanupExpiredTicketFiles(db: ReturnType<typeof getAllActivePools>[number]["prisma"]) {
  const cutoff = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
  const oldMessages = await db.supportTicketMessage.findMany({
    where: { createdAt: { lt: cutoff } },
    select: { id: true, attachmentsJson: true },
    take: 250,
  });

  const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_ROOT);
  for (const msg of oldMessages) {
    if (!Array.isArray(msg.attachmentsJson) || msg.attachmentsJson.length === 0) continue;
    const atts = msg.attachmentsJson as Array<{ url?: string; fileName?: string; expired?: boolean; [k: string]: unknown }>;
    let changed = false;
    const nextAtts = atts.map((att) => {
      if (att.expired || !att.url) return att;
      changed = true;
      const rel = String(att.url).replace(/^\/?uploads\/?/, "");
      const diskPath = path.resolve(uploadRoot, rel);
      if (diskPath.startsWith(uploadRoot) && fs.existsSync(diskPath)) {
        try { fs.unlinkSync(diskPath); } catch { /* ignore */ }
      }
      return {
        ...att,
        url: "",
        expired: true,
        expiredAt: new Date().toISOString(),
        expiredNotice: "Attachment auto-deleted after 2-month retention policy",
      };
    });
    if (changed) {
      await db.supportTicketMessage.update({ where: { id: msg.id }, data: { attachmentsJson: nextAtts as never } });
    }
  }
}

async function sendClientBirthdayWishes(db: ReturnType<typeof getAllActivePools>[number]["prisma"]) {
  const istNow = new Date(Date.now() + 5.5 * 3600 * 1000);
  const targetDay = istNow.getUTCDate();
  const targetMonth = istNow.getUTCMonth();
  const currentYear = istNow.getUTCFullYear();

  const settings = await db.companyGeneralSetting.findFirst();
  const companyName = settings?.companyName || "Saampark";

  const clients = await db.client.findMany({
    where: {
      deletedAt: null,
      isActive: true,
      dateOfBirth: { not: null },
      OR: [{ birthdayLastSentYear: null }, { birthdayLastSentYear: { not: currentYear } }],
    },
    select: {
      id: true, branchId: true, subBranchId: true, companyName: true, primaryContact: true,
      proprietorName: true, email: true, whatsappPhone: true, phone: true, dateOfBirth: true,
    },
  });

  for (const c of clients) {
    if (!c.dateOfBirth) continue;
    const dob = new Date(c.dateOfBirth);
    if (dob.getUTCDate() !== targetDay || dob.getUTCMonth() !== targetMonth) continue;

    const personName = c.proprietorName || c.primaryContact || c.companyName;
    await dispatchMultiChannelMessage(db, {
      branchId: c.branchId,
      subBranchId: c.subBranchId,
      purpose: EmailPurpose.DEFAULT,
      toEmail: c.email,
      toPhone: c.whatsappPhone || c.phone,
      recipientName: personName,
      subject: `Happy Birthday, ${personName}! — Warm Wishes from ${companyName}`,
      htmlBody: `<div style="font-family:sans-serif;padding:16px;border:1px solid #e2e8f0;border-radius:8px;max-width:540px;"><h2 style="color:#1d4ed8;">Happy Birthday, ${personName}!</h2><p>Wishing you a joyful birthday and a prosperous year ahead from the entire team at <strong>${companyName}</strong>.</p><p>Thank you for being a valued partner with us!</p></div>`,
      textBody: `Happy Birthday ${personName}! Wishing you great health, happiness, and continued success from the entire team at ${companyName}.`,
      templateCode: "CLIENT_BIRTHDAY_WISH",
      entityType: "Client",
      entityId: c.id,
    });

    await db.client.update({ where: { id: c.id }, data: { birthdayLastSentYear: currentYear } });
  }
}

export function startCronJobs() {
  void warmupActiveTenantPools().then((count) => {
    console.log(`[CRON] Warmed up ${count} active tenant pool(s).`);
  });

  cron.schedule("0 * * * *", async () => {
    await warmupActiveTenantPools();
    const pools = getAllActivePools();
    const now = new Date();
    const today = startOfDayUtc(now);

    for (const pool of pools) {
      const db = pool.prisma;
      try {
        await db.whatsAppMessage.deleteMany({ where: { expiresAt: { lte: now } } });
        await db.salesRoutePing.deleteMany({ where: { expiresAt: { lte: now } } });

        await db.lead.updateMany({
          where: { deletedAt: null, isLocked: false, status: { notIn: ["WON", "LOST"] }, reminderDate: { lt: today } },
          data: { isLocked: true, lockedReason: "Overdue: Follow-up date exceeded without updates. Request Admin unlock permission.", lockedAt: now },
        });

        await db.invoice.updateMany({
          where: { deletedAt: null, status: { in: ["UNPAID", "PARTIALLY_PAID"] }, balanceDue: { gt: 0 }, dueDate: { lt: today } },
          data: { status: "OVERDUE" },
        });

        await db.quotation.updateMany({
          where: { deletedAt: null, status: { in: ["DRAFT", "SENT", "REVISED"] }, validUntil: { lt: today } },
          data: { status: "EXPIRED" },
        });

        await db.serviceEngagement.updateMany({
          where: { deletedAt: null, status: "PENDING_START", serviceStartDate: { lte: now } },
          data: { status: "ACTIVE" },
        });

        await processDueReminders(db);
      } catch (err) {
        console.error(`[CRON ERROR] ${pool.info.code}:`, err);
      }
    }
  });

  cron.schedule("30 18 * * *", async () => {
    await warmupActiveTenantPools();
    const pools = getAllActivePools();
    for (const pool of pools) {
      try {
        await pool.prisma.fieldShiftSession.updateMany({
          where: { status: "ACTIVE" },
          data: { status: "AUTO_CLOSED", endedAt: new Date(), notes: "Auto-closed at midnight cron" },
        });
        await cleanupExpiredTicketFiles(pool.prisma);
      } catch (err) {
        console.error(`[CRON MIDNIGHT ERROR] ${pool.info.code}:`, err);
      }
    }
  });

  cron.schedule("30 3 * * *", async () => {
    await warmupActiveTenantPools();
    const pools = getAllActivePools();
    for (const pool of pools) {
      try {
        await sendClientBirthdayWishes(pool.prisma);
      } catch (err) {
        console.error(`[CRON BIRTHDAY ERROR] ${pool.info.code}:`, err);
      }
    }
  });

  console.log("[CRON] Scheduled tenant warmup, overdue locks, 60-day ticket file cleanup, birthday wishes & reminder dispatcher.");
}
