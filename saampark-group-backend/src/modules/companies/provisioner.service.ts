import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import mysql from "mysql2/promise";
import { env } from "../../config/env";
import { AppError } from "../../shared/errors";
import { logger } from "../../shared/logger";

const execFileAsync = promisify(execFile);

function assertSafeDbName(dbName: string) {
  if (!/^[a-zA-Z0-9_]{3,60}$/.test(dbName)) {
    throw new AppError(400, "Invalid MySQL database identifier", "INVALID_DB_NAME");
  }
}

export async function provisionIsolatedTenantDatabase(input: {
  dbHost: string;
  dbPort: number;
  dbName: string;
  dbUser: string;
  dbPassword: string;
}) {
  assertSafeDbName(input.dbName);

  const adminConn = await mysql.createConnection({
    host: env.MYSQL_ADMIN_HOST,
    port: env.MYSQL_ADMIN_PORT,
    user: env.MYSQL_ADMIN_USER,
    password: env.MYSQL_ADMIN_PASSWORD,
  });

  try {
    await adminConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${input.dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
    );
    logger.info(`Database ready: ${input.dbName}`);
  } finally {
    await adminConn.end();
  }

  const encodedPass = encodeURIComponent(input.dbPassword);
  const encodedUser = encodeURIComponent(input.dbUser);
  const tenantUrl = `mysql://${encodedUser}:${encodedPass}@${input.dbHost}:${input.dbPort}/${input.dbName}`;

  const erpDir = path.resolve(process.cwd(), env.ERP_BACKEND_DIR);
  const npxBin = process.platform === "win32" ? "npx.cmd" : "npx";

  try {
    const { stdout } = await execFileAsync(npxBin, ["prisma", "db", "push", "--skip-generate"], {
      cwd: erpDir,
      env: { ...process.env, DATABASE_URL: tenantUrl },
      timeout: 120000,
    });
    logger.info(`Schema pushed to ${input.dbName}`);
    return { provisioned: true, dbName: input.dbName, output: stdout.slice(0, 1000) };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    throw new AppError(500, `DB created, but schema push failed: ${message}`, "PROVISION_PUSH_FAILED");
  }
}

export async function testTenantDbConnection(input: {
  dbHost: string;
  dbPort: number;
  dbName: string;
  dbUser: string;
  dbPassword: string;
}) {
  const conn = await mysql.createConnection({
    host: input.dbHost,
    port: input.dbPort,
    user: input.dbUser,
    password: input.dbPassword,
    database: input.dbName,
    connectTimeout: 5000,
  });
  try {
    await conn.ping();
    return { connected: true, dbName: input.dbName };
  } finally {
    await conn.end();
  }
}
