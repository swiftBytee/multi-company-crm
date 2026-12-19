import app from "./app";
import { env } from "./config/env";
import { prisma } from "./config/prisma";
import { logger } from "./shared/logger";

const server = app.listen(env.PORT, () => {
  logger.info(`Saampark Group Control Plane API listening on http://localhost:${env.PORT}`);
});

async function shutdown(signal: string) {
  logger.info(`Received ${signal}. Closing Group Backend...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
