import crypto from "crypto";
import { PrismaClient } from "@prisma/client";
import { decryptSecret } from "../../shared/crypto";

function decryptWaPanelToken(raw: string): string {
  if (!raw || raw.startsWith("EAA")) return raw;
  const keyHex = process.env.WHATSAPP_ENCRYPTION_KEY || "";
  const parts = raw.split(":");
  if (parts.length === 3 && keyHex.length === 64) {
    const [ivHex, ctHex, tagHex] = parts;
    const decipher = crypto.createDecipheriv("aes-256-gcm", Buffer.from(keyHex, "hex"), Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    return decipher.update(ctHex, "hex", "utf8") + decipher.final("utf8");
  }
  return raw;
}

const OWNER_EMAIL = "superadmin@saampark.com";

export interface TagSpec {
  name: string;
  color: string;
}

const LEAD_STAGE_COLORS: Record<string, string> = {
  NEW: "#3b82f6",
  CONTACTED: "#06b6d4",
  QUALIFIED: "#8b5cf6",
  PROPOSAL: "#f59e0b",
  NEGOTIATION: "#ec4899",
  WON: "#10b981",
  LOST: "#ef4444",
};

export function formatLeadStageTag(status?: string | null): TagSpec {
  const key = String(status || "NEW").toUpperCase();
  const label = key
    .split("_")
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(" ");
  return {
    name: `Lead: ${label}`,
    color: LEAD_STAGE_COLORS[key] || "#3b82f6",
  };
}

export function normalizeWaDigits(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

let cachedOwnerCtx: { accountId: string; userId: string } | null = null;

function getSupaEnv(): { url: string; key: string } | null {
  const url = (process.env.WHATSAPP_SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.WHATSAPP_SUPABASE_SERVICE_KEY || "";
  if (!url || !key) return null;
  return { url, key };
}

async function supaReq<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
  extraHeaders?: Record<string, string>
): Promise<{ ok: boolean; status: number; data: T | null }> {
  const cfg = getSupaEnv();
  if (!cfg) return { ok: false, status: 0, data: null };
  const resp = await fetch(`${cfg.url}${path}`, {
    method,
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const txt = await resp.text();
  let json: T | null = null;
  try {
    json = txt ? (JSON.parse(txt) as T) : null;
  } catch {
    json = null;
  }
  return { ok: resp.ok, status: resp.status, data: json };
}

async function getOwnerContext(): Promise<{ accountId: string; userId: string } | null> {
  if (cachedOwnerCtx) return cachedOwnerCtx;
  const prof = await supaReq<Array<{ user_id: string; account_id: string }>>(
    "GET",
    `/rest/v1/profiles?email=eq.${encodeURIComponent(OWNER_EMAIL)}&select=user_id,account_id&limit=1`
  );
  const first = Array.isArray(prof.data) ? prof.data[0] : undefined;
  if (first?.account_id && first?.user_id) {
    cachedOwnerCtx = { accountId: first.account_id, userId: first.user_id };
    return cachedOwnerCtx;
  }
  const anyProf = await supaReq<Array<{ user_id: string; account_id: string }>>(
    "GET",
    `/rest/v1/profiles?select=user_id,account_id&limit=1`
  );
  const anyFirst = Array.isArray(anyProf.data) ? anyProf.data[0] : undefined;
  if (anyFirst?.account_id && anyFirst?.user_id) {
    cachedOwnerCtx = { accountId: anyFirst.account_id, userId: anyFirst.user_id };
    return cachedOwnerCtx;
  }
  return null;
}

async function ensureContact(params: {
  phone: string;
  name?: string | null;
  email?: string | null;
  company?: string | null;
}): Promise<string | null> {
  const ctx = await getOwnerContext();
  const norm = normalizeWaDigits(params.phone);
  if (!ctx || !norm) return null;

  const existing = await supaReq<Array<{ id: string }>>(
    "GET",
    `/rest/v1/contacts?account_id=eq.${ctx.accountId}&phone_normalized=eq.${norm}&select=id&limit=1`
  );
  const row = Array.isArray(existing.data) ? existing.data[0] : undefined;
  if (row?.id) {
    await supaReq("PATCH", `/rest/v1/contacts?id=eq.${row.id}`, {
      ...(params.name ? { name: params.name } : {}),
      ...(params.email ? { email: params.email } : {}),
      ...(params.company ? { company: params.company } : {}),
    });
    return row.id;
  }

  const created = await supaReq<Array<{ id: string }>>(
    "POST",
    `/rest/v1/contacts`,
    {
      account_id: ctx.accountId,
      user_id: ctx.userId,
      phone: `+${norm}`,
      name: params.name || `+${norm}`,
      email: params.email || null,
      company: params.company || null,
    },
    { Prefer: "return=representation" }
  );
  return Array.isArray(created.data) ? created.data[0]?.id ?? null : null;
}

async function ensureTag(tag: TagSpec): Promise<string | null> {
  const ctx = await getOwnerContext();
  if (!ctx) return null;

  const existing = await supaReq<Array<{ id: string }>>(
    "GET",
    `/rest/v1/tags?account_id=eq.${ctx.accountId}&name=eq.${encodeURIComponent(tag.name)}&select=id&limit=1`
  );
  const row = Array.isArray(existing.data) ? existing.data[0] : undefined;
  if (row?.id) return row.id;

  const created = await supaReq<Array<{ id: string }>>(
    "POST",
    `/rest/v1/tags`,
    {
      account_id: ctx.accountId,
      user_id: ctx.userId,
      name: tag.name,
      color: tag.color,
    },
    { Prefer: "return=representation" }
  );
  return Array.isArray(created.data) ? created.data[0]?.id ?? null : null;
}

async function logOutboundToInbox(params: {
  phone: string;
  contactName?: string | null;
  contactEmail?: string | null;
  text: string;
  wamid?: string | null;
  templateName?: string | null;
  mediaUrl?: string | null;
}) {
  try {
    const ctx = await getOwnerContext();
    if (!ctx) return;
    const contactId = await ensureContact({
      phone: params.phone,
      name: params.contactName,
      email: params.contactEmail,
    });
    if (!contactId) return;

    const nowIso = new Date().toISOString();
    const convRes = await supaReq<Array<{ id: string }>>(
      "GET",
      `/rest/v1/conversations?account_id=eq.${ctx.accountId}&contact_id=eq.${contactId}&select=id&limit=1`
    );
    let conversationId = Array.isArray(convRes.data) ? convRes.data[0]?.id : undefined;

    if (!conversationId) {
      const createdConv = await supaReq<Array<{ id: string }>>(
        "POST",
        `/rest/v1/conversations`,
        {
          account_id: ctx.accountId,
          user_id: ctx.userId,
          contact_id: contactId,
          status: "open",
          last_message_text: params.text.slice(0, 240),
          last_message_at: nowIso,
          unread_count: 0,
        },
        { Prefer: "return=representation" }
      );
      conversationId = Array.isArray(createdConv.data) ? createdConv.data[0]?.id : undefined;
    } else {
      await supaReq("PATCH", `/rest/v1/conversations?id=eq.${conversationId}`, {
        status: "open",
        last_message_text: params.text.slice(0, 240),
        last_message_at: nowIso,
      });
    }

    if (!conversationId) return;

    await supaReq("POST", `/rest/v1/messages`, {
      conversation_id: conversationId,
      sender_type: "agent",
      sender_id: ctx.userId,
      content_type: params.mediaUrl ? "document" : "text",
      content_text: params.text,
      media_url: params.mediaUrl || null,
      template_name: params.templateName || null,
      message_id: params.wamid || null,
      status: "sent",
    });
  } catch (err) {
    console.warn("[WhatsAppPanelSync] Failed to log outbound message to inbox:", err);
  }
}

export async function syncWhatsappContactWithTags(params: {
  phone?: string | null;
  name?: string | null;
  email?: string | null;
  company?: string | null;
  addTags?: TagSpec[];
  removeTagNamesOrPrefixes?: string[];
}): Promise<string | null> {
  try {
    if (!params.phone || !getSupaEnv()) return null;
    const contactId = await ensureContact({
      phone: params.phone,
      name: params.name,
      email: params.email,
      company: params.company,
    });
    if (!contactId) return null;

    const currentRes = await supaReq<Array<{ id: string; tag_id: string; tags?: { id: string; name: string } | null }>>(
      "GET",
      `/rest/v1/contact_tags?contact_id=eq.${contactId}&select=id,tag_id,tags(id,name)`
    );
    const current = Array.isArray(currentRes.data) ? currentRes.data : [];

    const prefixes = params.removeTagNamesOrPrefixes ?? [];
    if (prefixes.length > 0) {
      for (const link of current) {
        const tName = link.tags?.name || "";
        if (prefixes.some((p) => tName === p || tName.startsWith(p))) {
          await supaReq("DELETE", `/rest/v1/contact_tags?id=eq.${link.id}`);
        }
      }
    }

    const existingTagNames = new Set(current.map((l) => l.tags?.name).filter(Boolean));
    for (const tag of params.addTags ?? []) {
      if (existingTagNames.has(tag.name)) continue;
      const tagId = await ensureTag(tag);
      if (tagId) {
        await supaReq("POST", `/rest/v1/contact_tags`, {
          contact_id: contactId,
          tag_id: tagId,
        });
      }
    }
    return contactId;
  } catch (err) {
    console.error("[WhatsAppPanelSync] syncContact failed:", err);
    return null;
  }
}

export async function sendWhatsappPanelMessage(
  db: PrismaClient | null,
  params: {
    phone?: string | null;
    text: string;
    branchId?: string | null;
    contactName?: string | null;
    contactEmail?: string | null;
    templateName?: string;
    templateParams?: string[];
    documentUrl?: string | null;
    documentFilename?: string | null;
  }
): Promise<boolean> {
  const waPhone = normalizeWaDigits(params.phone);
  if (!waPhone) return false;

  try {
    let phoneNumberId = "";
    let accessToken = "";

    if (db) {
      const cfg = await db.whatsAppConfig.findFirst({
        where: {
          isActive: true,
          ...(params.branchId ? { OR: [{ branchId: params.branchId }, { branchId: null }] } : {}),
        },
        orderBy: { updatedAt: "desc" },
      });
      if (cfg) {
        phoneNumberId = cfg.phoneNumberId;
        accessToken = decryptSecret(cfg.accessTokenEncrypted);
      }
    }

    if (!phoneNumberId || !accessToken) {
      const waCfg = await supaReq<Array<{ phone_number_id?: string; access_token?: string }>>(
        "GET",
        `/rest/v1/whatsapp_config?status=eq.connected&select=phone_number_id,access_token&limit=1`
      );
      const row = Array.isArray(waCfg.data) ? waCfg.data[0] : undefined;
      if (row?.phone_number_id && row?.access_token) {
        phoneNumberId = row.phone_number_id;
        accessToken = decryptWaPanelToken(row.access_token);
      }
    }

    if (!phoneNumberId || !accessToken) {
      console.warn("[WhatsAppPanelSync] No connected WhatsApp config found");
      return false;
    }

    const sendGraph = async (payload: Record<string, unknown>) => {
      const r = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const txt = await r.text().catch(() => "");
      let json: { messages?: Array<{ id?: string }> } | null = null;
      try { json = txt ? JSON.parse(txt) : null; } catch { json = null; }
      return { ok: r.ok, status: r.status, txt, wamid: json?.messages?.[0]?.id ?? null };
    };

    // 1. Try formatted text message first (works seamlessly inside 24h window)
    let res = await sendGraph({
      messaging_product: "whatsapp",
      to: waPhone,
      type: "text",
      text: { body: params.text },
    });
    let usedTemplate: string | null = null;

    // 2. If 24h window closed and templateName provided, fallback to Meta Template (with optional PDF header)
    if (!res.ok && params.templateName) {
      const components: Array<Record<string, unknown>> = [];
      if (params.documentUrl) {
        components.push({
          type: "header",
          parameters: [
            {
              type: "document",
              document: {
                link: params.documentUrl,
                filename: params.documentFilename || "Document.pdf",
              },
            },
          ],
        });
      }
      if (params.templateParams?.length) {
        components.push({
          type: "body",
          parameters: params.templateParams.map((t) => ({ type: "text", text: String(t) })),
        });
      }
      const tplRes = await sendGraph({
        messaging_product: "whatsapp",
        to: waPhone,
        type: "template",
        template: {
          name: params.templateName,
          language: { code: "en" },
          ...(components.length ? { components } : {}),
        },
      });
      if (tplRes.ok) {
        res = tplRes;
        usedTemplate = params.templateName;
      } else {
        console.warn("[WhatsAppPanelSync] Meta template send failed:", tplRes.status, tplRes.txt);
      }
    }

    if (!res.ok) {
      console.warn("[WhatsAppPanelSync] Meta API send failed:", res.status, res.txt);
      return false;
    }

    await logOutboundToInbox({
      phone: waPhone,
      contactName: params.contactName,
      contactEmail: params.contactEmail,
      text: params.text,
      wamid: res.wamid,
      templateName: usedTemplate,
      mediaUrl: params.documentUrl,
    });

    return true;
  } catch (err) {
    console.error("[WhatsAppPanelSync] sendWhatsappPanelMessage failed:", err);
    return false;
  }
}

export async function backfillAllCrmContactsToWhatsapp(db: PrismaClient) {
  let leadsSynced = 0;
  let clientsSynced = 0;
  let usersSynced = 0;

  const leads = await db.lead.findMany({
    where: { deletedAt: null, convertedClientId: null },
    select: { businessName: true, primaryContact: true, phone: true, whatsappPhone: true, email: true, status: true },
  });
  for (const l of leads) {
    const phone = l.whatsappPhone || l.phone;
    if (!phone) continue;
    const id = await syncWhatsappContactWithTags({
      phone,
      name: l.primaryContact || l.businessName,
      email: l.email,
      company: l.businessName,
      addTags: [formatLeadStageTag(l.status)],
      removeTagNamesOrPrefixes: ["Lead: "],
    });
    if (id) leadsSynced++;
  }

  const clients = await db.client.findMany({
    where: { deletedAt: null },
    select: { companyName: true, primaryContact: true, phone: true, whatsappPhone: true, email: true },
  });
  for (const c of clients) {
    const phone = c.whatsappPhone || c.phone;
    if (!phone) continue;
    const id = await syncWhatsappContactWithTags({
      phone,
      name: c.primaryContact || c.companyName,
      email: c.email,
      company: c.companyName,
      addTags: [{ name: "Client", color: "#10b981" }],
      removeTagNamesOrPrefixes: ["Lead: "],
    });
    if (id) clientsSynced++;
  }

  const users = await db.tenantUserRef.findMany({
    where: { isActive: true },
    select: { fullName: true, email: true, phone: true, isSuperAdmin: true },
  });
  for (const u of users) {
    if (!u.phone) continue;
    const tags: TagSpec[] = [{ name: "Team Member", color: "#6366f1" }];
    if (u.isSuperAdmin) tags.push({ name: "Super Admin", color: "#ec4899" });
    const id = await syncWhatsappContactWithTags({
      phone: u.phone,
      name: u.fullName,
      email: u.email,
      company: "Saampark Team",
      addTags: tags,
    });
    if (id) usersSynced++;
  }

  return { leadsSynced, clientsSynced, usersSynced };
}
