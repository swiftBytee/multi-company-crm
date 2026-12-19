import nodemailer from "nodemailer";
import { EmailPurpose, PrismaClient, SmtpScopeLevel } from "@prisma/client";
import { decryptSecret } from "./crypto";

/**
 * Deterministic SMTP resolution hierarchy:
 * 1. Sub-Branch (exact purpose) -> Sub-Branch (DEFAULT)
 * 2. Branch (exact purpose)     -> Branch (DEFAULT)
 * 3. Company (exact purpose)    -> Company (DEFAULT)
 */
export async function resolveBranchSmtp(
  db: PrismaClient,
  params: { branchId?: string | null; subBranchId?: string | null; purpose?: EmailPurpose }
) {
  const purpose = params.purpose ?? EmailPurpose.DEFAULT;
  const candidates: Array<{ scopeKey: string; scopeLevel: SmtpScopeLevel; purpose: EmailPurpose }> = [];

  if (params.subBranchId) {
    candidates.push({ scopeKey: `SUB_BRANCH:${params.subBranchId}`, scopeLevel: SmtpScopeLevel.SUB_BRANCH, purpose });
    if (purpose !== EmailPurpose.DEFAULT) {
      candidates.push({ scopeKey: `SUB_BRANCH:${params.subBranchId}`, scopeLevel: SmtpScopeLevel.SUB_BRANCH, purpose: EmailPurpose.DEFAULT });
    }
  }
  if (params.branchId) {
    candidates.push({ scopeKey: `BRANCH:${params.branchId}`, scopeLevel: SmtpScopeLevel.BRANCH, purpose });
    if (purpose !== EmailPurpose.DEFAULT) {
      candidates.push({ scopeKey: `BRANCH:${params.branchId}`, scopeLevel: SmtpScopeLevel.BRANCH, purpose: EmailPurpose.DEFAULT });
    }
  }
  candidates.push({ scopeKey: "COMPANY", scopeLevel: SmtpScopeLevel.COMPANY, purpose });
  if (purpose !== EmailPurpose.DEFAULT) {
    candidates.push({ scopeKey: "COMPANY", scopeLevel: SmtpScopeLevel.COMPANY, purpose: EmailPurpose.DEFAULT });
  }

  for (const c of candidates) {
    const cfg = await db.smtpConfig.findFirst({
      where: { scopeKey: c.scopeKey, purpose: c.purpose, isActive: true },
    });
    if (cfg) return cfg;
  }
  return null;
}

export async function dispatchTenantEmail(
  db: PrismaClient,
  input: {
    branchId?: string | null;
    subBranchId?: string | null;
    purpose?: EmailPurpose;
    to: string;
    recipientName?: string | null;
    subject: string;
    html: string;
    text?: string;
    templateCode: string;
    entityType?: string;
    entityId?: string;
    sentByUserId?: string | null;
  }
) {
  const cfg = await resolveBranchSmtp(db, {
    branchId: input.branchId,
    subBranchId: input.subBranchId,
    purpose: input.purpose,
  });

  if (!cfg) {
    const log = await db.emailDispatchLog.create({
      data: {
        branchId: input.branchId ?? null,
        subBranchId: input.subBranchId ?? null,
        senderEmail: "unconfigured@local",
        recipientEmail: input.to,
        recipientName: input.recipientName ?? null,
        subject: input.subject,
        templateCode: input.templateCode,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        status: "FAILED",
        errorMessage: "No active SMTP configuration found for company/branch/sub-branch",
        sentByUserId: input.sentByUserId ?? null,
      },
    });
    return { sent: false, logId: log.id, error: log.errorMessage };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: { user: cfg.username, pass: decryptSecret(cfg.passwordEncrypted) },
    });
    await transporter.sendMail({
      from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
      to: input.to,
      replyTo: cfg.replyToEmail ?? undefined,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
    const log = await db.emailDispatchLog.create({
      data: {
        branchId: input.branchId ?? null,
        subBranchId: input.subBranchId ?? null,
        smtpConfigId: cfg.id,
        senderEmail: cfg.fromEmail,
        recipientEmail: input.to,
        recipientName: input.recipientName ?? null,
        subject: input.subject,
        templateCode: input.templateCode,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        status: "SENT",
        sentByUserId: input.sentByUserId ?? null,
      },
    });
    return { sent: true, logId: log.id, senderEmail: cfg.fromEmail };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const log = await db.emailDispatchLog.create({
      data: {
        branchId: input.branchId ?? null,
        subBranchId: input.subBranchId ?? null,
        smtpConfigId: cfg.id,
        senderEmail: cfg.fromEmail,
        recipientEmail: input.to,
        recipientName: input.recipientName ?? null,
        subject: input.subject,
        templateCode: input.templateCode,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        status: "FAILED",
        errorMessage: msg.slice(0, 1000),
        sentByUserId: input.sentByUserId ?? null,
      },
    });
    return { sent: false, logId: log.id, error: msg };
  }
}
