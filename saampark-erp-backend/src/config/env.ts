import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5002),
  DATABASE_URL: z.string().min(1),
  GROUP_API_URL: z.string().url().default("http://localhost:5001"),
  INTERNAL_SSO_SECRET: z.string().min(16),
  TENANT_JWT_SECRET: z.string().min(16),
  TENANT_JWT_EXPIRES_IN: z.string().default("12h"),
  SECRET_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, "Must be 64 hex chars (32 bytes)"),
  DEFAULT_TENANT_DOMAIN: z.string().default("localhost:3001"),
  CORS_ORIGINS: z.string().default("http://localhost:3000,http://localhost:3001"),
  PUBLIC_VERIFY_BASE_URL: z.string().default("http://localhost:3001/public/verify"),
  ERP_FRONTEND_URL: z.string().default("http://localhost:3001"),
  MAX_TENANT_POOLS: z.coerce.number().int().positive().default(25),
  TENANT_POOL_IDLE_TTL_MS: z.coerce.number().int().positive().default(1800000),
  ENABLE_CRON_JOBS: z.string().default("true"),
  GSTIN_API_KEY: z.string().optional().default(""),
  GSTIN_CHECK_API_KEY: z.string().optional().default(""),
  APPYFLOW_GST_KEY: z.string().optional().default(""),
  RAZORPAY_KEY_ID: z.string().optional().default(""),
  RAZORPAY_KEY_SECRET: z.string().optional().default(""),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(""),
  PUBLIC_ORDER_AUTO_FULFILL: z.string().optional().default("false"),
  PUBLIC_CHECKOUT_ALLOW_DEMO_CONFIRM: z.string().optional().default("true"),
  STARTMESSAGING_API_URL: z.string().default("https://api.startmessaging.com"),
  STARTMESSAGING_API_KEY: z.string().optional().default(""),
  STARTMESSAGING_ROUTE_MODE: z.enum(["otp_send", "auth_api"]).default("otp_send"),
  STARTMESSAGING_TEMPLATE_ID: z.string().optional().default(""),
  STARTMESSAGING_AUTH_CHANNEL: z.enum(["sms", "whatsapp", "auto"]).default("sms"),
  STARTMESSAGING_APP_NAME: z.string().optional().default("Saampark ERP"),
  UPLOAD_ROOT: z.string().default("./uploads"),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().int().positive().default(15),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid ERP Backend env:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  corsOrigins: parsed.data.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
  cronEnabled: parsed.data.ENABLE_CRON_JOBS === "true",
  autoFulfillPublicOrders: parsed.data.PUBLIC_ORDER_AUTO_FULFILL === "true",
  allowDemoCheckoutConfirm: parsed.data.PUBLIC_CHECKOUT_ALLOW_DEMO_CONFIRM === "true" && parsed.data.NODE_ENV !== "production",
};
