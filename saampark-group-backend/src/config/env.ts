import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5001),
  MASTER_DATABASE_URL: z.string().min(1),
  GROUP_JWT_SECRET: z.string().min(16),
  GROUP_JWT_EXPIRES_IN: z.string().default("12h"),
  INTERNAL_SSO_SECRET: z.string().min(16),
  DB_CREDENTIAL_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, "Must be 64 hex chars (32 bytes)"),
  CORS_ORIGINS: z.string().default("http://localhost:3000,http://localhost:3001"),
  MYSQL_ADMIN_HOST: z.string().default("127.0.0.1"),
  MYSQL_ADMIN_PORT: z.coerce.number().int().positive().default(3306),
  MYSQL_ADMIN_USER: z.string().default("root"),
  MYSQL_ADMIN_PASSWORD: z.string().default(""),
  ERP_BACKEND_DIR: z.string().default("../saampark-erp-backend"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid Group Backend environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  corsOrigins: parsed.data.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
};
