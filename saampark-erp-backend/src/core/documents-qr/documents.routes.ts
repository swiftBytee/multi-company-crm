import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import * as documentsController from "./documents.controller";

const router = Router();

// --- Public Universal QR Verification Endpoint (No Login Required) ---
router.get("/public/verify", documentsController.listPublicVerify);

router.use(requireAuth);

// --- Full-Time Employee ID Cards ---
router.get("/id-cards", documentsController.listIdCards);

router.get("/id-cards/:id", documentsController.getIdCards);

router.post("/id-cards/issue", requireAdminOrSuperAdmin, validateBody(z.object({
  employeeId: z.string().uuid(),
  templateId: z.string().uuid().optional(),
  validUntil: z.string().optional(),
  allowNonFullTimeOverride: z.boolean().default(false),
})), documentsController.issueIdCards);

router.post("/id-cards/:id/revoke", requireAdminOrSuperAdmin, validateBody(z.object({ reason: z.string().min(3) })), documentsController.revokeIdCards);

// --- Client Service / Product Delivery Certificates (Printable Decorated + Live QR) ---
router.get("/certificates", documentsController.listCertificates);

router.get("/certificates/:id", documentsController.getCertificatesById);

router.post("/certificates/issue", requireAdminOrSuperAdmin, validateBody(z.object({
  clientId: z.string().uuid(),
  projectId: z.string().uuid().optional().nullable(),
  engagementId: z.string().uuid().optional().nullable(),
  certificateTitle: z.string().min(3),
  awardedForSummary: z.string().min(5),
  validUntil: z.string().optional().nullable(),
})), documentsController.issueCertificates);

router.post("/certificates/:id/revoke", requireAdminOrSuperAdmin, validateBody(z.object({
  reason: z.string().min(3),
})), documentsController.revokeCertificates);

router.get("/letters", documentsController.listLetters);

router.get("/letters/:id", documentsController.getLettersById);

router.post("/letters", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  letterType: z.string().min(2),
  recipientType: z.enum(["EMPLOYEE", "CLIENT"]),
  recipientId: z.string().uuid(),
  recipientName: z.string().min(2),
  subject: z.string().min(2),
  bodyHtml: z.string().min(5),
})), documentsController.createLetters);

// --- QR Scan Logs ---
router.get("/qr-logs", requireAdminOrSuperAdmin, documentsController.listQrLogs);

export default router;
