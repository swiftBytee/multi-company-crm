import { z } from "zod";

export const groupSmtpSchema = z.object({
  purpose: z.enum(["DEFAULT", "OTP_AUTH", "ONBOARDING", "ALERTS"]),
  host: z.string().min(2),
  port: z.number().int().positive(),
  secure: z.boolean(),
  username: z.string().min(1),
  password: z.string().min(1, "Enter SMTP password to save"),
  fromName: z.string().min(1),
  fromEmail: z.string().email(),
  replyToEmail: z.string().email().optional().or(z.literal("")),
  isActive: z.boolean(),
});

export type GroupSmtpValues = z.infer<typeof groupSmtpSchema>;

export interface GroupSmtpRecord {
  id: string;
  purpose: "DEFAULT" | "OTP_AUTH" | "ONBOARDING" | "ALERTS";
  host: string;
  port: number;
  secure: boolean;
  username: string;
  fromName: string;
  fromEmail: string;
  replyToEmail: string | null;
  isActive: boolean;
  updatedAt: string;
}
