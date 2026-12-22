import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { createUploader } from "../../shared/middleware/upload";
import { validateBody } from "../../shared/middleware/validate";
import * as kycController from "./kyc.controller";

const router = Router();

const kycUploader = createUploader("hr-docs");

router.use(requireAuth);

// ==============================================================================
// 1. LIVE IFSC LOOKUP (Auto-fill Bank Name & Branch via Razorpay Public IFSC API)
// ==============================================================================
router.get("/ifsc/:code", kycController.getIfscById);

// ==============================================================================
// 2. USER KYC STATUS & CHECKLIST
// ==============================================================================
router.get("/users/:userId/status", kycController.getUsersStatus);

// ==============================================================================
// 3. EMAIL OTP VERIFICATION (Send + Verify)
// ==============================================================================
router.post("/users/:userId/otp/email/send", validateBody(z.object({
  email: z.string().email().optional(),
})), kycController.sendUsersOtpEmail);

router.post("/users/:userId/otp/email/verify", validateBody(z.object({
  otp: z.string().length(6),
  email: z.string().email().optional(),
})), kycController.verifyUsersOtpEmail);

// ==============================================================================
// 4. MOBILE SMS OTP VERIFICATION VIA STARTMESSAGING (Dual-Route Flag Switch!)
// ==============================================================================
router.post("/users/:userId/otp/phone/send", validateBody(z.object({
  phone: z.string().min(8),
})), kycController.sendUsersOtpPhone);

router.post("/users/:userId/otp/phone/verify", validateBody(z.object({
  otp: z.string().length(6),
})), kycController.verifyUsersOtpPhone);

// ==============================================================================
// 5. DPDP PRIVACY CONSENT + LIVE SELFIE + FULL KYC PROFILE UPDATE
// ==============================================================================
router.post("/users/:userId/consent", validateBody(z.object({
  consentVersion: z.string().default("DPDP-2026-v1"),
})), kycController.createUsersConsent);

router.post("/users/:userId/selfie", kycUploader.single("file"), kycController.createUsersSelfie);

router.patch("/users/:userId/profile", validateBody(z.object({
  panNumber: z.string().max(20).optional().nullable(),
  aadhaarMasked: z.string().max(24).optional().nullable(),
  uanNumber: z.string().max(30).optional().nullable(),
  esicNumber: z.string().max(30).optional().nullable(),
  bankName: z.string().max(100).optional().nullable(),
  bankBranchName: z.string().max(120).optional().nullable(),
  bankAccountHolderName: z.string().max(120).optional().nullable(),
  bankAccountNo: z.string().max(40).optional().nullable(),
  bankIfsc: z.string().max(20).optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  gender: z.string().max(20).optional().nullable(),
  bloodGroup: z.string().max(10).optional().nullable(),
  maritalStatus: z.string().max(20).optional().nullable(),
  fatherOrSpouseName: z.string().max(120).optional().nullable(),
  personalEmail: z.string().email().optional().nullable().or(z.literal("")),
  emergencyContact: z.string().max(30).optional().nullable(),
  emergencyRelation: z.string().max(50).optional().nullable(),
  currentAddress: z.string().max(600).optional().nullable(),
  permanentAddress: z.string().max(600).optional().nullable(),
  nomineeName: z.string().max(120).optional().nullable(),
  nomineeRelation: z.string().max(60).optional().nullable(),
  nomineePhone: z.string().max(30).optional().nullable(),
  highestQualification: z.string().max(120).optional().nullable(),
  previousEmployerName: z.string().max(140).optional().nullable(),
  previousHrContact: z.string().max(140).optional().nullable(),
})), kycController.updateUsersProfile);

// ==============================================================================
// 6. UPLOAD KYC DOCUMENT (With UIDAI Masking & Automatic Expiry Reminders!)
// ==============================================================================
router.post("/users/:userId/documents", kycUploader.single("file"), kycController.createUsersDocuments);

// ==============================================================================
// 7. USER SUBMITS KYC FOR ADMIN / SUPERADMIN VERIFICATION
// ==============================================================================
router.post("/users/:userId/submit", kycController.submitUsers);

// ==============================================================================
// 8. ADMIN & SUPERADMIN KYC VERIFICATION QUEUE + DOCUMENT & FULL-KYC REVIEW
// ==============================================================================
router.get("/queue", requireAdminOrSuperAdmin, kycController.listQueue);

router.post("/documents/:docId/review", requireAdminOrSuperAdmin, validateBody(z.object({
  verificationStatus: z.enum(["VERIFIED", "REJECTED"]),
  rejectionReason: z.string().optional().nullable(),
})), kycController.reviewDocuments);

router.post("/users/:userId/review", requireAdminOrSuperAdmin, validateBody(z.object({
  decision: z.enum(["VERIFIED", "REJECTED"]),
  bankVerified: z.boolean().optional(),
  bgvStatus: z.enum(["PENDING", "IN_PROGRESS", "CLEARED", "FLAGGED"]).optional(),
  bgvNotes: z.string().optional().nullable(),
  rejectionReason: z.string().optional().nullable(),
  verifyAllPendingDocs: z.boolean().default(false),
})), kycController.reviewUsers);

// ==============================================================================
// 9. UNIFIED USER DOCUMENTS LOCKER (ID Cards, Letters, Certificates, KYC, Policies, Payslips, Tax, F&F!)
// ==============================================================================
router.get("/users/:userId/documents-vault", kycController.getUsersDocumentsVault);

// Digital Click-to-Sign Acceptance of Appointment Letter / Offer Letter / Official Letter
router.post("/letters/:letterId/accept", kycController.acceptLetters);

// Digital Click-to-Sign Acceptance of NDA / POSH / IT Policy
router.post("/policies/:policyId/acknowledge", kycController.acknowledgePolicies);

export default router;
