import { Router } from "express";
import { z } from "zod";
import { WhatsAppDirection, WhatsAppMsgType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { decryptSecret, encryptSecret } from "../../shared/crypto";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { validateBody } from "../../shared/middleware/validate";
import { AppError } from "../../shared/errors";

const router = Router();

// Meta Webhook Verification (Public)
router.get("/webhook", asyncHandler(async (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && typeof token === "string") {
    const cfg = await req.tenantDb.whatsAppConfig.findFirst({ where: { webhookVerifyToken: token, isActive: true } });
    if (cfg) return res.status(200).send(String(challenge));
  }
  return res.sendStatus(403);
}));

// Meta Inbound Webhook Receiver (Public)
router.post("/webhook", asyncHandler(async (req, res) => {
  const entries = (req.body?.entry || []) as Array<{
    changes?: Array<{
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: Array<{ profile?: { name?: string }; wa_id?: string }>;
        messages?: Array<{ id?: string; from?: string; type?: string; text?: { body?: string } }>;
      };
    }>;
  }>;

  for (const entry of entries) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!phoneNumberId || !value?.messages?.length) continue;

      const cfg = await req.tenantDb.whatsAppConfig.findUnique({ where: { phoneNumberId } });
      const retentionDays = cfg?.chatLogRetentionDays ?? 90;
      const expiresAt = new Date(Date.now() + retentionDays * 86400000);
      const contactName = value.contacts?.[0]?.profile?.name ?? null;

      for (const msg of value.messages) {
        if (!msg.from) continue;
        const lead = await req.tenantDb.lead.findFirst({ where: { OR: [{ whatsappPhone: msg.from }, { phone: msg.from }] } });
        const client = await req.tenantDb.client.findFirst({ where: { OR: [{ whatsappPhone: msg.from }, { phone: msg.from }] } });

        const convo = await req.tenantDb.whatsAppConversation.upsert({
          where: { phoneNumberId_contactPhone: { phoneNumberId, contactPhone: msg.from } },
          update: {
            contactName: contactName ?? undefined,
            lastMessageText: msg.text?.body ?? `[${msg.type || "MEDIA"}]`,
            lastMessageAt: new Date(),
            windowExpiresAt: new Date(Date.now() + 24 * 3600000),
            unreadCount: { increment: 1 },
          },
          create: {
            phoneNumberId,
            contactPhone: msg.from,
            contactName,
            leadId: lead?.id ?? null,
            clientId: client?.id ?? null,
            lastMessageText: msg.text?.body ?? `[${msg.type || "MEDIA"}]`,
            windowExpiresAt: new Date(Date.now() + 24 * 3600000),
            unreadCount: 1,
          },
        });

        await req.tenantDb.whatsAppMessage.create({
          data: {
            conversationId: convo.id,
            wamid: msg.id ?? null,
            direction: WhatsAppDirection.INBOUND,
            messageType: WhatsAppMsgType.TEXT,
            body: msg.text?.body ?? null,
            deliveryStatus: "DELIVERED",
            expiresAt,
          },
        });
      }
    }
  }
  return res.sendStatus(200);
}));

router.use(requireAuth);

router.get("/configs", requireAdminOrSuperAdmin, asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.whatsAppConfig.findMany();
  return sendSuccess(res, rows.map(({ accessTokenEncrypted: _t, ...safe }) => safe));
}));

router.put("/configs", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid().optional().nullable(),
  phoneNumberId: z.string().min(4),
  wabaBusinessId: z.string().min(4),
  displayPhoneNumber: z.string().min(6),
  accessToken: z.string().min(10),
  webhookVerifyToken: z.string().min(6),
  chatLogRetentionDays: z.coerce.number().int().min(7).max(3650).default(90),
})), asyncHandler(async (req, res) => {
  const { accessToken, ...rest } = req.body;
  const saved = await req.tenantDb.whatsAppConfig.upsert({
    where: { phoneNumberId: rest.phoneNumberId },
    update: { ...rest, accessTokenEncrypted: encryptSecret(accessToken) },
    create: { ...rest, accessTokenEncrypted: encryptSecret(accessToken) },
  });
  const { accessTokenEncrypted: _t, ...safe } = saved;
  return sendSuccess(res, safe, "WhatsApp config saved");
}));

router.get("/conversations", requirePermission("WHATSAPP", "canView"), asyncHandler(async (req, res) => {
  return sendSuccess(res, await req.tenantDb.whatsAppConversation.findMany({
    include: { lead: { select: { id: true, businessName: true } }, client: { select: { id: true, companyName: true } } },
    orderBy: { lastMessageAt: "desc" },
  }));
}));

router.get("/conversations/:id/messages", asyncHandler(async (req, res) => {
  await req.tenantDb.whatsAppConversation.update({ where: { id: req.params.id }, data: { unreadCount: 0 } });
  return sendSuccess(res, await req.tenantDb.whatsAppMessage.findMany({
    where: { conversationId: req.params.id },
    orderBy: { sentAt: "asc" },
  }));
}));

router.post("/conversations/:id/send", requirePermission("WHATSAPP", "canCreate"), validateBody(z.object({
  body: z.string().min(1),
  templateName: z.string().optional(),
})), asyncHandler(async (req, res) => {
  const convo = await req.tenantDb.whatsAppConversation.findUnique({ where: { id: req.params.id } });
  if (!convo) throw new AppError(404, "Conversation not found");
  const cfg = await req.tenantDb.whatsAppConfig.findUnique({ where: { phoneNumberId: convo.phoneNumberId } });
  if (!cfg) throw new AppError(404, "WABA configuration missing");

  const token = decryptSecret(cfg.accessTokenEncrypted);
  let wamid: string | null = null;
  let deliveryStatus: "SENT" | "FAILED" = "SENT";
  let errorMessage: string | null = null;

  try {
    const resp = await fetch(`https://graph.facebook.com/v21.0/${cfg.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: convo.contactPhone,
        type: "text",
        text: { body: req.body.body },
      }),
    });
    const out = (await resp.json()) as { messages?: Array<{ id: string }>; error?: { message?: string } };
    if (!resp.ok) {
      deliveryStatus = "FAILED";
      errorMessage = out.error?.message ?? "WhatsApp Graph API error";
    } else {
      wamid = out.messages?.[0]?.id ?? null;
    }
  } catch (err: unknown) {
    deliveryStatus = "FAILED";
    errorMessage = err instanceof Error ? err.message : String(err);
  }

  const expiresAt = new Date(Date.now() + cfg.chatLogRetentionDays * 86400000);
  const message = await req.tenantDb.whatsAppMessage.create({
    data: {
      conversationId: convo.id,
      wamid,
      direction: WhatsAppDirection.OUTBOUND,
      messageType: req.body.templateName ? WhatsAppMsgType.TEMPLATE : WhatsAppMsgType.TEXT,
      body: req.body.body,
      templateName: req.body.templateName ?? null,
      deliveryStatus,
      errorMessage,
      sentByUserId: req.user!.sub,
      expiresAt,
    },
  });

  await req.tenantDb.whatsAppConversation.update({
    where: { id: convo.id },
    data: { lastMessageText: req.body.body, lastMessageAt: new Date() },
  });

  return sendSuccess(res, message, deliveryStatus === "SENT" ? "WhatsApp message sent" : "Message saved with delivery failure");
}));

export default router;
