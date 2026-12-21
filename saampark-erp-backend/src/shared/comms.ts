import { EmailPurpose, PrismaClient } from "@prisma/client";
import { decryptSecret } from "./crypto";
import { dispatchTenantEmail } from "./mailer";

function normalizeIndianWhatsAppPhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

export async function dispatchMultiChannelMessage(
  db: PrismaClient,
  params: {
    branchId?: string | null;
    subBranchId?: string | null;
    purpose?: EmailPurpose;
    toEmail?: string | null;
    toPhone?: string | null;
    recipientName?: string | null;
    subject: string;
    htmlBody: string;
    textBody: string;
    templateCode?: string;
    entityType?: string;
    entityId?: string;
    sentByUserId?: string | null;
  }
): Promise<{ emailSent: boolean; whatsappSent: boolean }> {
  let emailSent = false;
  let whatsappSent = false;

  if (params.toEmail) {
    try {
      const mail = await dispatchTenantEmail(db, {
        branchId: params.branchId,
        subBranchId: params.subBranchId,
        purpose: params.purpose ?? EmailPurpose.DEFAULT,
        to: params.toEmail,
        recipientName: params.recipientName ?? undefined,
        subject: params.subject,
        html: params.htmlBody,
        templateCode: params.templateCode ?? "GENERAL_NOTIFICATION",
        entityType: params.entityType,
        entityId: params.entityId,
        sentByUserId: params.sentByUserId ?? undefined,
      });
      emailSent = Boolean(mail.sent);
    } catch {
      emailSent = false;
    }
  }

  const waPhone = normalizeIndianWhatsAppPhone(params.toPhone);
  if (waPhone) {
    try {
      const cfg = await db.whatsAppConfig.findFirst({
        where: {
          isActive: true,
          ...(params.branchId ? { OR: [{ branchId: params.branchId }, { branchId: null }] } : {}),
        },
        orderBy: { updatedAt: "desc" },
      });
      if (cfg) {
        const token = decryptSecret(cfg.accessTokenEncrypted);
        const resp = await fetch(`https://graph.facebook.com/v21.0/${cfg.phoneNumberId}/messages`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: waPhone,
            type: "text",
            text: { body: params.textBody },
          }),
        });
        whatsappSent = resp.ok;
      }
    } catch {
      whatsappSent = false;
    }
  }

  return { emailSent, whatsappSent };
}
