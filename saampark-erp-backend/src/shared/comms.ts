import { EmailPurpose, PrismaClient } from "@prisma/client";
import { dispatchTenantEmail } from "./mailer";
import { sendWhatsappPanelMessage } from "../core/whatsapp/whatsappPanelSync.service";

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

  if (params.toPhone) {
    const formatted = [
      `*${params.subject}*`,
      `────────────────────`,
      params.textBody,
      `────────────────────`,
      `_Saampark Technology & Research Pvt. Ltd._`,
    ].join("\n");
    whatsappSent = await sendWhatsappPanelMessage(db, {
      phone: params.toPhone,
      text: formatted,
      branchId: params.branchId,
      contactName: params.recipientName,
      contactEmail: params.toEmail,
    });
  }

  return { emailSent, whatsappSent };
}
