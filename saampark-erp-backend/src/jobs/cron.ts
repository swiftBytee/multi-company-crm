import cron from "node-cron";
import { getAllActivePools, warmupActiveTenantPools } from "../core/tenant-manager/poolManager";
import { processDueReminders } from "../core/reminders/reminder.service";
import { startOfDayUtc } from "../shared/date";

export function startCronJobs() {
  // Warm up active tenant DB pools right after boot so cron runs even with zero HTTP traffic
  void warmupActiveTenantPools().then((count) => {
    console.log(`[CRON] Warmed up ${count} active tenant pool(s).`);
  });

  // Hourly: refresh active pools, purge expired WhatsApp/GPS logs, auto-lock overdue leads & dispatch due reminders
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
          where: {
            deletedAt: null,
            isLocked: false,
            status: { notIn: ["WON", "LOST"] },
            reminderDate: { lt: today },
          },
          data: {
            isLocked: true,
            lockedReason: "Overdue: Lead reminder date expired without updates.",
            lockedAt: now,
          },
        });
        await processDueReminders(db);
      } catch (err) {
        console.error(`[CRON ERROR] ${pool.info.code}:`, err);
      }
    }
  });

  // Daily midnight IST (18:30 UTC): auto-close forgotten active salesperson field shifts
  cron.schedule("30 18 * * *", async () => {
    await warmupActiveTenantPools();
    const pools = getAllActivePools();
    for (const pool of pools) {
      try {
        await pool.prisma.fieldShiftSession.updateMany({
          where: { status: "ACTIVE" },
          data: { status: "AUTO_CLOSED", endedAt: new Date(), notes: "Auto-closed at midnight cron" },
        });
      } catch (err) {
        console.error(`[CRON MIDNIGHT ERROR] ${pool.info.code}:`, err);
      }
    }
  });

  console.log("[CRON] Scheduled tenant warmup, retention purges, lead auto-lock, reminder dispatcher & midnight shift auto-close.");
}
