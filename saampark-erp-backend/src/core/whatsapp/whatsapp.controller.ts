import { WhatsAppDirection, WhatsAppMsgType } from "@prisma/client";
import { asyncHandler } from "../../shared/asyncHandler";
import { sendSuccess } from "../../shared/response";
import { parsePagination, sendPaginated } from "../../shared/pagination";
import { decryptSecret, encryptSecret } from "../../shared/crypto";
import { AppError } from "../../shared/errors";
import { env } from "../../config/env";
import {
  backfillAllCrmContactsToWhatsapp,
  sendWhatsappPanelMessage,
  syncWhatsappContactWithTags,
  type TagSpec,
} from "./whatsappPanelSync.service";

// Meta Webhook Verification (Public)
export const listWebhook = asyncHandler(async (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && typeof token === "string") {
    const cfg = await req.tenantDb.whatsAppConfig.findFirst({ where: { webhookVerifyToken: token, isActive: true } });
    if (cfg) return res.status(200).send(String(challenge));
  }
  return res.sendStatus(403);
});

// Meta Inbound Webhook Receiver (Public)
export const createWebhook = asyncHandler(async (req, res) => {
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
});

export const listConfigs = asyncHandler(async (req, res) => {
  const rows = await req.tenantDb.whatsAppConfig.findMany();
  return sendSuccess(res, rows.map(({ accessTokenEncrypted: _t, ...safe }) => safe));
});

export const upsertConfigs = asyncHandler(async (req, res) => {
  const { accessToken, ...rest } = req.body;
  const saved = await req.tenantDb.whatsAppConfig.upsert({
    where: { phoneNumberId: rest.phoneNumberId },
    update: { ...rest, accessTokenEncrypted: encryptSecret(accessToken) },
    create: { ...rest, accessTokenEncrypted: encryptSecret(accessToken) },
  });
  const { accessTokenEncrypted: _t, ...safe } = saved;
  return sendSuccess(res, safe, "WhatsApp config saved");
});

export const listConversations = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 20 });
  const where = p.search ? { OR: [{ contactPhone: { contains: p.search } }, { contactName: { contains: p.search } }, { lead: { businessName: { contains: p.search } } }, { client: { companyName: { contains: p.search } } }] } : {};
  const [rows, total] = await Promise.all([
    req.tenantDb.whatsAppConversation.findMany({ where, include: { lead: { select: { id: true, businessName: true } }, client: { select: { id: true, companyName: true } } }, orderBy: { lastMessageAt: "desc" }, skip: p.skip, take: p.take }),
    req.tenantDb.whatsAppConversation.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const getConversationsMessages = asyncHandler(async (req, res) => {
  const p = parsePagination(req, { defaultLimit: 50 });
  await req.tenantDb.whatsAppConversation.update({ where: { id: req.params.id }, data: { unreadCount: 0 } });
  const where = { conversationId: req.params.id };
  const [rows, total] = await Promise.all([
    req.tenantDb.whatsAppMessage.findMany({ where, orderBy: { sentAt: "asc" }, skip: p.skip, take: p.take }),
    req.tenantDb.whatsAppMessage.count({ where }),
  ]);
  return sendPaginated(res, rows, total, p);
});

export const sendConversations = asyncHandler(async (req, res) => {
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
});

const OWNER_EMAIL = (process.env.WHATSAPP_OWNER_EMAIL || "saampark.official@gmail.com").toLowerCase();

async function supaAdminRequest(supaUrl: string, serviceKey: string, method: string, path: string, body?: unknown) {
  const resp = await fetch(`${supaUrl}${path}`, {
    method,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    json = { raw: text };
  }
  return { ok: resp.ok, status: resp.status, data: json };
}

async function ensureSupaAuthUser(supaUrl: string, serviceKey: string, email: string, fullName: string) {
  const found = await supaAdminRequest(supaUrl, serviceKey, "GET", `/auth/v1/admin/users?page=1&per_page=100`);
  const users = Array.isArray((found.data as { users?: unknown[] } | null)?.users)
    ? ((found.data as { users: Array<{ id: string; email?: string }> }).users)
    : [];
  const match = users.find((u) => (u.email || "").toLowerCase() === email);
  if (match) return match;

  const created = await supaAdminRequest(supaUrl, serviceKey, "POST", "/auth/v1/admin/users", {
    email,
    email_confirm: true,
    user_metadata: { full_name: fullName, source: "saampark-erp-sso" },
  });
  if (!created.ok) {
    throw new AppError(502, String((created.data as { msg?: string; message?: string } | null)?.msg || "Unable to provision WhatsApp user"), "WHATSAPP_SSO_USER_FAILED");
  }
  return created.data as { id: string; email?: string };
}

export const issueWhatsappPanelSso = asyncHandler(async (req, res) => {
  const supaUrl = (process.env.WHATSAPP_SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = process.env.WHATSAPP_SUPABASE_SERVICE_KEY || "";
  if (!supaUrl || !serviceKey) {
    throw new AppError(500, "WhatsApp SSO is not configured on this server", "WHATSAPP_SSO_UNCONFIGURED");
  }

  const userEmail = String(req.user?.email || "").trim().toLowerCase();
  if (!userEmail) {
    throw new AppError(400, "Authenticated user email is required for WhatsApp SSO", "EMAIL_REQUIRED");
  }
  const fullName = req.user?.fullName || "Saampark User";

  const ownerUser = await ensureSupaAuthUser(supaUrl, serviceKey, OWNER_EMAIL, "Saampark Group");
  const ownerProf = await supaAdminRequest(
    supaUrl,
    serviceKey,
    "GET",
    `/rest/v1/profiles?user_id=eq.${encodeURIComponent(ownerUser.id)}&select=user_id,account_id`
  );
  const ownerAccountId = Array.isArray(ownerProf.data) ? (ownerProf.data[0] as { account_id?: string } | undefined)?.account_id : undefined;

  const targetUser = userEmail === OWNER_EMAIL ? ownerUser : await ensureSupaAuthUser(supaUrl, serviceKey, userEmail, fullName);
  if (userEmail !== OWNER_EMAIL && ownerAccountId) {
    await supaAdminRequest(
      supaUrl,
      serviceKey,
      "PATCH",
      `/rest/v1/profiles?user_id=eq.${encodeURIComponent(targetUser.id)}`,
      { account_id: ownerAccountId, account_role: "admin", full_name: fullName }
    );
  }

  const linkRes = await supaAdminRequest(supaUrl, serviceKey, "POST", "/auth/v1/admin/generate_link", {
    type: "magiclink",
    email: userEmail,
  });
  const tokenHash = (linkRes.data as { hashed_token?: string; properties?: { hashed_token?: string } } | null)?.hashed_token
    || (linkRes.data as { properties?: { hashed_token?: string } } | null)?.properties?.hashed_token;

  if (!linkRes.ok || !tokenHash) {
    throw new AppError(502, "Failed to generate WhatsApp SSO token", "WHATSAPP_SSO_LINK_FAILED");
  }

  return sendSuccess(res, {
    ssoUrl: `/whatsapp-panel/sso?token_hash=${encodeURIComponent(tokenHash)}&next=${encodeURIComponent("/dashboard")}`,
    email: userEmail,
  }, "WhatsApp SSO session issued");
});

export const getWhatsappPanelUnreadCount = asyncHandler(async (_req, res) => {
  const supaUrl = (process.env.WHATSAPP_SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = process.env.WHATSAPP_SUPABASE_SERVICE_KEY || "";
  if (!supaUrl || !serviceKey) {
    return sendSuccess(res, { totalUnread: 0, unreadChats: 0 });
  }

  const r = await supaAdminRequest(
    supaUrl,
    serviceKey,
    "GET",
    "/rest/v1/conversations?select=id,unread_count&unread_count=gt.0"
  );
  const rows = Array.isArray(r.data) ? (r.data as Array<{ id: string; unread_count?: number }>) : [];
  const totalUnread = rows.reduce((sum, row) => sum + Number(row.unread_count || 0), 0);
  return sendSuccess(res, { totalUnread, unreadChats: rows.length });
});

export const syncAllCrmContacts = asyncHandler(async (req, res) => {
  const result = await backfillAllCrmContactsToWhatsapp(req.tenantDb);
  return sendSuccess(res, result, "CRM contacts synced to WhatsApp Panel");
});

export const internalUserCreatedSync = asyncHandler(async (req, res) => {
  const secret = req.headers["x-internal-sso-secret"];
  if (!secret || secret !== env.INTERNAL_SSO_SECRET) {
    throw new AppError(401, "Invalid internal secret", "UNAUTHORIZED");
  }
  const { masterUserId, fullName, email, phone, dateOfBirth, password, isSuperAdmin, isActive, roleNames } = req.body as {
    masterUserId?: string;
    fullName?: string;
    email?: string;
    phone?: string | null;
    dateOfBirth?: string | null;
    password?: string;
    isSuperAdmin?: boolean;
    isActive?: boolean;
    roleNames?: string[];
  };

  if (masterUserId && email) {
    const normEmail = email.trim().toLowerCase();
    await req.tenantDb.tenantUserRef.upsert({
      where: { masterUserId },
      update: {
        fullName: fullName || normEmail,
        email: normEmail,
        phone: phone ?? null,
        ...(dateOfBirth !== undefined ? { dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null } : {}),
        isSuperAdmin: Boolean(isSuperAdmin),
        isActive: isActive !== undefined ? Boolean(isActive) : true,
      },
      create: {
        masterUserId,
        fullName: fullName || normEmail,
        email: normEmail,
        phone: phone ?? null,
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
        isSuperAdmin: Boolean(isSuperAdmin),
        isActive: isActive !== undefined ? Boolean(isActive) : true,
      },
    }).catch((err) => console.warn("[InternalUserSync] TenantUserRef upsert failed:", err));
  }

  if (!phone) {
    return sendSuccess(res, { synced: Boolean(masterUserId), sent: false }, "TenantUserRef synced (no phone for WhatsApp)");
  }

  const tags: TagSpec[] = [{ name: "Team Member", color: "#6366f1" }];
  if (isSuperAdmin) tags.push({ name: "Super Admin", color: "#ec4899" });
  for (const rName of roleNames ?? []) {
    if (!rName) continue;
    if (rName.toLowerCase().includes("admin") && !isSuperAdmin) {
      tags.push({ name: "Admin", color: "#8b5cf6" });
    }
    tags.push({ name: `Role: ${rName}`, color: "#0ea5e9" });
  }

  const contactId = await syncWhatsappContactWithTags({
    phone,
    name: fullName || email || "Team Member",
    email: email || null,
    company: "Saampark Team",
    addTags: tags,
  });

  let sent = false;
  if (password && email) {
    const portalUrl = "https://crm.saamparktechnology.com";
    const roleSummary = isSuperAdmin
      ? "Super Admin"
      : (roleNames ?? []).filter(Boolean).join(", ") || "Team Member";
    const text = [
      `*SAAMPARK CRM • ACCOUNT ACTIVATED*`,
      `────────────────────`,
      `Hello *${fullName || "Team Member"}*,`,
      ``,
      `Your workspace access is now live. Use the credentials below to sign in:`,
      ``,
      `*Portal:* ${portalUrl}`,
      `*Role:* ${roleSummary}`,
      `*Email:* ${email}`,
      `*Password:* \`${password}\``,
      ``,
      `────────────────────`,
      `_For security, please update your password after first login._`,
    ].join("\n");
    sent = await sendWhatsappPanelMessage(null, {
      phone,
      text,
      contactName: fullName || email,
      contactEmail: email,
      templateName: "saampark_team_onboarding",
      templateParams: [fullName || "Team Member", portalUrl, email, password],
    });
  }

  return sendSuccess(res, { synced: Boolean(contactId), sent }, "User synced to WhatsApp");
});

export const internalSendOtp = asyncHandler(async (req, res) => {
  const secret = req.headers["x-internal-sso-secret"];
  if (!secret || secret !== env.INTERNAL_SSO_SECRET) {
    throw new AppError(401, "Invalid internal secret", "UNAUTHORIZED");
  }
  const { phone, name, otp, purpose } = req.body as { phone?: string; name?: string; otp?: string; purpose?: string };
  if (!phone || !otp) throw new AppError(400, "phone and otp are required");
  const text = [
    `*SAAMPARK VERIFICATION OTP*`,
    `────────────────────`,
    `Hello *${name || "User"}*,`,
    `Your 6-digit verification OTP for *${purpose || "Account Verification"}* is:`,
    ``,
    `*${otp}*`,
    ``,
    `_Valid for 10 minutes. Do not share this code._`,
  ].join("\n");
  const sent = await sendWhatsappPanelMessage(req.tenantDb, { phone, text, contactName: name || null });
  return sendSuccess(res, { sent }, sent ? "OTP sent via WhatsApp" : "WhatsApp dispatch skipped");
});
