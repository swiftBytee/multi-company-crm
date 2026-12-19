import { z } from "zod";

export const upsertGroupSmtpSchema = z.object({
  purpose: z.enum(["DEFAULT", "OTP_AUTH", "ONBOARDING", "ALERTS"]).default("DEFAULT"),
  host: z.string().min(2),
  port: z.coerce.number().int().positive().default(587),
  secure: z.boolean().default(false),
  username: z.string().min(1),
  password: z.string().min(1),
  fromName: z.string().min(1).default("Saampark Group"),
  fromEmail: z.string().email(),
  replyToEmail: z.string().email().optional().nullable(),
  isActive: z.boolean().default(true),
});

export const testGroupSmtpSchema = z.object({
  purpose: z.enum(["DEFAULT", "OTP_AUTH", "ONBOARDING", "ALERTS"]).default("DEFAULT"),
  toEmail: z.string().email(),
});
