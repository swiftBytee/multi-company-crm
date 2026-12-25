import nodemailer from "nodemailer";
import { prisma } from "../../config/prisma";
import { AppError } from "../../shared/errors";
import { decryptSecret, encryptSecret } from "../../shared/crypto";

export async function listConfigs() {
  const rows = await prisma.groupSmtpConfig.findMany({ orderBy: { purpose: "asc" } });
  return rows.map(({ passwordEncrypted: _p, ...rest }) => rest);
}

export async function upsertConfig(input: {
  purpose: string;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: string;
  fromName: string;
  fromEmail: string;
  replyToEmail?: string | null;
  isActive: boolean;
}) {
  const row = await prisma.groupSmtpConfig.upsert({
    where: { purpose: input.purpose },
    update: {
      host: input.host,
      port: input.port,
      secure: input.secure,
      username: input.username,
      passwordEncrypted: encryptSecret(input.password),
      fromName: input.fromName,
      fromEmail: input.fromEmail,
      replyToEmail: input.replyToEmail ?? null,
      isActive: input.isActive,
    },
    create: {
      purpose: input.purpose,
      host: input.host,
      port: input.port,
      secure: input.secure,
      username: input.username,
      passwordEncrypted: encryptSecret(input.password),
      fromName: input.fromName,
      fromEmail: input.fromEmail,
      replyToEmail: input.replyToEmail ?? null,
      isActive: input.isActive,
    },
  });
  const { passwordEncrypted: _p, ...safe } = row;
  return safe;
}

export async function sendTestEmail(purpose: string, toEmail: string) {
  const cfg =
    (await prisma.groupSmtpConfig.findFirst({ where: { purpose, isActive: true } })) ??
    (await prisma.groupSmtpConfig.findFirst({ where: { purpose: "DEFAULT", isActive: true } }));

  if (!cfg) {
    throw new AppError(404, "No active Group SMTP configuration found");
  }

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.username, pass: decryptSecret(cfg.passwordEncrypted) },
  });

  const info = await transporter.sendMail({
    from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
    to: toEmail,
    replyTo: cfg.replyToEmail ?? undefined,
    subject: `Saampark Group SMTP Test (${cfg.purpose})`,
    text: "This is a live verification email from Saampark Group Control Plane.",
  });

  return { messageId: info.messageId, fromEmail: cfg.fromEmail, toEmail };
}

export async function sendGroupEmail(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  purpose?: string;
}): Promise<boolean> {
  try {
    const cfg =
      (params.purpose
        ? await prisma.groupSmtpConfig.findFirst({ where: { purpose: params.purpose, isActive: true } })
        : null) ??
      (await prisma.groupSmtpConfig.findFirst({ where: { purpose: "DEFAULT", isActive: true } })) ??
      (await prisma.groupSmtpConfig.findFirst({ where: { isActive: true } }));

    if (!cfg) {
      console.warn("[GroupSMTP] No active Group SMTP config found; skipping email to", params.to);
      return false;
    }

    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: { user: cfg.username, pass: decryptSecret(cfg.passwordEncrypted) },
    });

    await transporter.sendMail({
      from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
      to: params.to,
      replyTo: cfg.replyToEmail ?? undefined,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    return true;
  } catch (err) {
    console.warn("[GroupSMTP] Failed to send email:", err);
    return false;
  }
}
