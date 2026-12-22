import { z } from "zod";
import { decryptSecret } from "../../shared/crypto";

export const vaultSchema = z.object({
  title: z.string().min(2),
  category: z.string().min(2).default("PROJECT_CREDENTIAL"),
  platform: z.string().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  clientId: z.string().uuid().optional().nullable(),
  url: z.string().optional().nullable(),
  usernameOrEmail: z.string().optional().nullable(),
  secretValue: z.string().optional().nullable(),
  secondarySecret: z.string().optional().nullable(),
  tags: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export function safeDecrypt(enc?: string | null): string {
  if (!enc) return "";
  try {
    return decryptSecret(enc);
  } catch {
    return "";
  }
}
