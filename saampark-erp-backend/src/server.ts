import app from "./app";
import { env } from "./config/env";
import { disconnectAllTenantPools } from "./core/tenant-manager/poolManager";
import { startCronJobs } from "./jobs/cron";

const server = app.listen(env.PORT, () => {
  console.log(`[INFO] Saampark Multi-Tenant ERP Backend listening on http://localhost:${env.PORT}`);
  if (env.cronEnabled) {
    startCronJobs();
  }
});

async function shutdown(signal: string) {
  console.log(`[INFO] Received ${signal}. Shutting down ERP Backend...`);
  server.close(async () => {
    await disconnectAllTenantPools();
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
