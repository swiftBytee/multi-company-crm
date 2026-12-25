import { Router } from "express";
import { z } from "zod";
import { ProfileNoteVisibility, ProfileTargetType, TeamProfileStatus } from "@prisma/client";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { createUploader } from "../../shared/middleware/upload";
import * as profileController from "./profile.controller";

const router = Router();

const kycDocUploader = createUploader("hr-docs");
const avatarUploader = createUploader("avatars");

router.use(requireAuth);

// 360° Client Profile: ALL transactions, services, progress (2/5), quotes, tickets, legal services, certificates, emails, WA, notes
router.get("/clients/:clientId", profileController.getClientsById);

// Company-Scoped Team & User Profiles Directory (Developer, Teacher, Digital Marketer, Sales, HR, Admin, Partner)
router.get("/users", profileController.listUsers);

router.get("/me", profileController.getMyProfile);
router.post("/me/avatar", avatarUploader.single("file"), profileController.updateMyAvatar);
router.post("/users/:userId/avatar", avatarUploader.single("file"), profileController.updateUserAvatar);
router.post("/me/requests", kycDocUploader.single("file"), profileController.createProfileChangeRequest);
router.get("/requests", profileController.listProfileChangeRequests);
router.post("/requests/:requestId/review", requireAdminOrSuperAdmin, validateBody(z.object({ decision: z.enum(["APPROVED", "REJECTED"]), reviewerRemarks: z.string().optional() })), profileController.reviewProfileChangeRequest);
router.patch("/users/:userId/status", requireAdminOrSuperAdmin, validateBody(z.object({ profileStatus: z.nativeEnum(TeamProfileStatus), reason: z.string().optional() })), profileController.updateUserProfileStatus);

// 360° User Profile: Works for Developer, Teacher, Digital Marketer, Salesperson, Fixed-Salary Employee & Partner/Referrer!
router.get("/users/:userId", profileController.getUsersById);

router.get("/notes", profileController.listNotes);

router.delete("/notes/:id", profileController.deleteNotes);

// Timeline Notes for Client, User, Project or Engagement
router.post("/notes", validateBody(z.object({
  targetType: z.nativeEnum(ProfileTargetType),
  targetId: z.string().uuid(),
  note: z.string().min(2),
  visibility: z.nativeEnum(ProfileNoteVisibility).default(ProfileNoteVisibility.ADMIN_ONLY),
  isPinned: z.boolean().default(false),
})), profileController.createNotes);

// Self-Service & SuperAdmin KYC Personal + Banking Details Update
router.patch("/users/:userId/kyc-details", validateBody(z.object({
  panNumber: z.string().max(20).optional().nullable(),
  aadhaarMasked: z.string().max(24).optional().nullable(),
  uanNumber: z.string().max(30).optional().nullable(),
  esicNumber: z.string().max(30).optional().nullable(),
  bankName: z.string().max(100).optional().nullable(),
  bankAccountNo: z.string().max(40).optional().nullable(),
  bankIfsc: z.string().max(20).optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  bloodGroup: z.string().max(10).optional().nullable(),
  personalEmail: z.string().email().optional().nullable().or(z.literal("")),
  emergencyContact: z.string().max(30).optional().nullable(),
  emergencyRelation: z.string().max(50).optional().nullable(),
  currentAddress: z.string().max(500).optional().nullable(),
  permanentAddress: z.string().max(500).optional().nullable(),
})), profileController.updateUsersKycDetails);

// Self-Service & SuperAdmin KYC Document Upload (works even for SuperAdmin without pre-existing EmployeeProfile!)
router.post("/users/:userId/kyc-documents", kycDocUploader.single("file"), profileController.createUsersKycDocuments);

router.delete("/users/:userId/kyc-documents/:docId", profileController.deleteUsersKycDocuments);

export default router;
