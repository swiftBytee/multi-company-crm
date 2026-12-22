import { env } from "../config/env";

export function normalizeIndianPhoneE164(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (raw.trim().startsWith("+") && digits.length >= 10) return `+${digits}`;
  return `+${digits}`;
}

export interface SmsOtpSendResult {
  sent: boolean;
  providerMode: "otp_send" | "auth_api" | "dev_fallback";
  messageId?: string | null;
  error?: string | null;
  devOtpPreview?: string;
}

/**
 * StartMessaging Dual-Route SMS OTP Dispatcher
 * Controlled via env.STARTMESSAGING_ROUTE_MODE:
 *  - "otp_send" : POST ${STARTMESSAGING_API_URL}/otp/send (Header: X-API-Key, local OTP hash verification)
 *  - "auth_api" : POST ${STARTMESSAGING_API_URL}/v1/auth/send-otp (Header: Authorization: Bearer, verified via /v1/auth/verify-otp)
 */
export async function sendStartMessagingOtp(params: {
  phone: string;
  otp?: string;
  appName?: string;
}): Promise<SmsOtpSendResult> {
  const e164 = normalizeIndianPhoneE164(params.phone);
  const baseUrl = env.STARTMESSAGING_API_URL.replace(/\/+$/, "");
  const apiKey = (env.STARTMESSAGING_API_KEY || "").trim();
  const mode = env.STARTMESSAGING_ROUTE_MODE;

  if (!apiKey) {
    if (env.NODE_ENV !== "production") {
      return {
        sent: true,
        providerMode: "dev_fallback",
        messageId: `dev-${Date.now()}`,
        devOtpPreview: params.otp,
      };
    }
    return {
      sent: false,
      providerMode: mode,
      error: "STARTMESSAGING_API_KEY is not configured in backend .env",
    };
  }

  try {
    if (mode === "auth_api") {
      const resp = await fetch(`${baseUrl}/v1/auth/send-otp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          phone: e164,
          channel: env.STARTMESSAGING_AUTH_CHANNEL,
          otp_length: 6,
          expiry_seconds: 600,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        data?: { requestId?: string; id?: string; messageId?: string };
        requestId?: string;
      };
      if (!resp.ok) {
        return {
          sent: false,
          providerMode: "auth_api",
          error: json.message || `StartMessaging auth_api returned HTTP ${resp.status}`,
        };
      }
      return {
        sent: true,
        providerMode: "auth_api",
        messageId: json.data?.requestId || json.data?.messageId || json.data?.id || json.requestId || null,
      };
    }

    // Default Route: "otp_send" -> POST /otp/send with X-API-Key
    const payload: Record<string, unknown> = {
      phoneNumber: e164,
      variables: {
        otp: params.otp || "",
        appName: params.appName || env.STARTMESSAGING_APP_NAME || "Saampark ERP",
      },
    };
    if (env.STARTMESSAGING_TEMPLATE_ID) {
      payload.templateId = env.STARTMESSAGING_TEMPLATE_ID;
    }

    const resp = await fetch(`${baseUrl}/otp/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": apiKey,
      },
      body: JSON.stringify(payload),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      success?: boolean;
      message?: string;
      data?: { messageId?: string; id?: string };
      messageId?: string;
    };
    if (!resp.ok) {
      return {
        sent: false,
        providerMode: "otp_send",
        error: json.message || `StartMessaging otp_send returned HTTP ${resp.status}`,
      };
    }
    return {
      sent: true,
      providerMode: "otp_send",
      messageId: json.data?.messageId || json.data?.id || json.messageId || null,
    };
  } catch (err) {
    return {
      sent: false,
      providerMode: mode,
      error: err instanceof Error ? err.message : "Failed to reach StartMessaging API",
    };
  }
}

export async function verifyStartMessagingAuthOtp(params: {
  phone: string;
  otp: string;
}): Promise<{ verified: boolean; error?: string | null }> {
  const e164 = normalizeIndianPhoneE164(params.phone);
  const baseUrl = env.STARTMESSAGING_API_URL.replace(/\/+$/, "");
  const apiKey = (env.STARTMESSAGING_API_KEY || "").trim();
  if (!apiKey) return { verified: false, error: "STARTMESSAGING_API_KEY missing" };

  try {
    const resp = await fetch(`${baseUrl}/v1/auth/verify-otp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ phone: e164, otp: params.otp }),
    });
    const json = (await resp.json().catch(() => ({}))) as { success?: boolean; verified?: boolean; message?: string };
    if (!resp.ok || json.success === false || json.verified === false) {
      return { verified: false, error: json.message || "Invalid or expired OTP" };
    }
    return { verified: true };
  } catch (err) {
    return { verified: false, error: err instanceof Error ? err.message : "StartMessaging verify failed" };
  }
}
