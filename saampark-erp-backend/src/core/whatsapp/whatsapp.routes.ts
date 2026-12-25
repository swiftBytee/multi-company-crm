import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { validateBody } from "../../shared/middleware/validate";
import * as whatsappController from "./whatsapp.controller";

const router = Router();

// Meta Webhook Verification (Public)
router.get("/webhook", whatsappController.listWebhook);

// Meta Inbound Webhook Receiver (Public)
router.post("/webhook", whatsappController.createWebhook);

// Internal User Creation Sync & Credential Dispatch (Group Backend -> Tenant CRM)
router.post("/internal/user-created", whatsappController.internalUserCreatedSync);
router.post("/internal/send-otp", whatsappController.internalSendOtp);

router.use(requireAuth);

router.post("/sso", requirePermission("WHATSAPP", "canView"), whatsappController.issueWhatsappPanelSso);
router.get("/unread-count", requirePermission("WHATSAPP", "canView"), whatsappController.getWhatsappPanelUnreadCount);
router.post("/sync-contacts", requireAdminOrSuperAdmin, whatsappController.syncAllCrmContacts);

router.get("/configs", requireAdminOrSuperAdmin, whatsappController.listConfigs);

router.put("/configs", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid().optional().nullable(),
  phoneNumberId: z.string().min(4),
  wabaBusinessId: z.string().min(4),
  displayPhoneNumber: z.string().min(6),
  accessToken: z.string().min(10),
  webhookVerifyToken: z.string().min(6),
  chatLogRetentionDays: z.coerce.number().int().min(7).max(3650).default(90),
})), whatsappController.upsertConfigs);

router.get("/conversations", requirePermission("WHATSAPP", "canView"), whatsappController.listConversations);

router.get("/conversations/:id/messages", whatsappController.getConversationsMessages);

router.post("/conversations/:id/send", requirePermission("WHATSAPP", "canCreate"), validateBody(z.object({
  body: z.string().min(1),
  templateName: z.string().optional(),
})), whatsappController.sendConversations);

export default router;
