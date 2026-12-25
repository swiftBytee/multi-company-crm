import { Router } from "express";
import { z } from "zod";
import { CrmEntityType, LeadStatus } from "@prisma/client";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import { validateBody } from "../../shared/middleware/validate";
import * as crmController from "./crm.controller";

const router = Router();

router.use(requireAuth);

// --- Tags ---
router.get("/duplicates", crmController.listDuplicates);

router.get("/tags", crmController.listTags);

router.post("/tags", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(1),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#3b82f6"),
  scope: z.enum(["LEAD", "CLIENT", "ALL"]).default("ALL"),
})), crmController.createTags);

// --- Leads ---
router.get("/leads", requirePermission("LEADS", "canView"), crmController.listLeads);

router.get("/leads/:id", crmController.getLeadsById);

router.post("/leads", requirePermission("LEADS", "canCreate"), validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  entityType: z.nativeEnum(CrmEntityType).default(CrmEntityType.ORGANIZATION),
  businessName: z.string().min(2),
  businessVertical: z.string().optional(),
  primaryContact: z.string().min(1),
  secondaryContact: z.string().optional(),
  managerName: z.string().optional(),
  phone: z.string().min(6),
  secondaryPhone: z.string().optional(),
  whatsappPhone: z.string().optional(),
  email: z.string().email().optional().nullable(),
  website: z.string().optional(),
  gstin: z.string().optional(),
  address: z.string().optional(),
  postOffice: z.string().optional(),
  policeStation: z.string().optional(),
  district: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional(),
  source: z.string().optional(),
  referrerName: z.string().optional(),
  isReferred: z.boolean().default(false),
  referredByUserId: z.string().uuid().optional().nullable(),
  interestedCatId: z.string().uuid().optional().nullable(),
  estimatedBudget: z.coerce.number().optional(),
  telecallerId: z.string().uuid().optional().nullable(),
  ownerId: z.string().uuid().optional().nullable(),
  assignedToId: z.string().uuid().optional().nullable(),
  reminderDate: z.string().optional().nullable(),
  reminderTime: z.string().optional(),
  reminderNotes: z.string().optional(),
  isExistingCustomer: z.boolean().default(false),
  existingClientId: z.string().uuid().optional().nullable(),
  tagIds: z.array(z.string().uuid()).optional(),
})), crmController.createLeads);

router.post("/leads/bulk-stage", requirePermission("LEADS", "canEdit"), validateBody(z.object({
  leadIds: z.array(z.string().uuid()).min(1),
  stages: z.array(z.nativeEnum(LeadStatus)).min(1),
  remarks: z.string().optional(),
  reminderDate: z.string().optional().nullable(),
  reminderTime: z.string().optional().nullable(),
  clientOtp: z.string().length(6).optional(),
})), crmController.bulkAdvanceLeadStages);

// Request 6-digit Client Email OTP before Admin manually marks Lead as WON
router.post("/leads/:id/request-won-otp", requireAdminOrSuperAdmin, crmController.createLeadsRequestWonOtp);

// Update Lead Stage (records FULL stage history incl. loop-backs; WON requires Client Email OTP)
router.post("/leads/:id/stage", requirePermission("LEADS", "canEdit"), validateBody(z.object({
  toStatus: z.nativeEnum(LeadStatus),
  remarks: z.string().optional(),
  clientOtp: z.string().length(6).optional(),
})), crmController.createLeadsStage);

router.post("/leads/:id/request-unlock", validateBody(z.object({
  reason: z.string().min(3),
})), crmController.unlockLeadsRequest);

router.post("/leads/:id/lock", requireAdminOrSuperAdmin, validateBody(z.object({ reason: z.string().optional() })), crmController.lockLeads);

router.post("/leads/:id/unlock", requireAdminOrSuperAdmin, validateBody(z.object({
  reason: z.string().optional(),
  nextReminderDate: z.string().optional().nullable(),
})), crmController.unlockLeads);

router.post("/leads/:id/convert", requireAdminOrSuperAdmin, crmController.convertLeads);

router.patch("/leads/:id", requirePermission("LEADS", "canEdit"), validateBody(z.object({
  entityType: z.nativeEnum(CrmEntityType).optional(),
  businessName: z.string().min(2).optional(),
  businessVertical: z.string().optional().nullable(),
  primaryContact: z.string().min(1).optional(),
  secondaryContact: z.string().optional().nullable(),
  phone: z.string().min(6).optional(),
  secondaryPhone: z.string().optional().nullable(),
  whatsappPhone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  website: z.string().optional().nullable(),
  gstin: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  postOffice: z.string().optional().nullable(),
  policeStation: z.string().optional().nullable(),
  district: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  pincode: z.string().optional().nullable(),
  source: z.string().optional().nullable(),
  referrerName: z.string().optional().nullable(),
  isReferred: z.boolean().optional(),
  referredByUserId: z.string().uuid().optional().nullable(),
  interestedCatId: z.string().uuid().optional().nullable(),
  estimatedBudget: z.coerce.number().min(0).optional().nullable(),
  telecallerId: z.string().uuid().optional().nullable(),
  ownerId: z.string().uuid().optional().nullable(),
  assignedToId: z.string().uuid().optional().nullable(),
  reminderDate: z.string().optional().nullable(),
  reminderTime: z.string().optional().nullable(),
  reminderNotes: z.string().optional().nullable(),
  isExistingCustomer: z.boolean().optional(),
  existingClientId: z.string().uuid().optional().nullable(),
})), crmController.updateLeads);

router.delete("/leads/:id", requireAdminOrSuperAdmin, crmController.deleteLeads);

// --- Clients ---
router.get("/clients", requirePermission("CLIENTS", "canView", { allowClientPortal: true }), crmController.listClients);

router.post("/clients", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchId: z.string().uuid().optional().nullable(),
  entityType: z.nativeEnum(CrmEntityType).default(CrmEntityType.ORGANIZATION),
  clientGroup: z.string().optional(),
  companyName: z.string().min(2),
  primaryContact: z.string().min(1),
  designation: z.string().optional().nullable(),
  proprietorName: z.string().optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  hasPrivateLeadsAccess: z.boolean().default(false),
  phone: z.string().min(6),
  whatsappPhone: z.string().optional(),
  email: z.string().email().optional().nullable(),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  billingAddress: z.string().optional(),
  postOffice: z.string().optional(),
  policeStation: z.string().optional(),
  district: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  stateCode: z.string().optional(),
  pincode: z.string().optional(),
  isReferred: z.boolean().default(false),
  referredByUserId: z.string().uuid().optional().nullable(),
  externalReferrerName: z.string().optional(),
  externalReferrerPhone: z.string().optional(),
})), crmController.createClients);

router.get("/clients/:id", crmController.getClientsById);

router.delete("/clients/:id", requireAdminOrSuperAdmin, crmController.deleteClients);

router.patch("/clients/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid().optional(),
  subBranchId: z.string().uuid().optional().nullable(),
  entityType: z.nativeEnum(CrmEntityType).optional(),
  clientGroup: z.string().optional().nullable(),
  companyName: z.string().min(2).optional(),
  primaryContact: z.string().min(1).optional(),
  designation: z.string().optional().nullable(),
  proprietorName: z.string().optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  hasPrivateLeadsAccess: z.boolean().optional(),
  phone: z.string().min(6).optional(),
  whatsappPhone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  gstin: z.string().optional().nullable(),
  pan: z.string().optional().nullable(),
  billingAddress: z.string().optional().nullable(),
  postOffice: z.string().optional().nullable(),
  policeStation: z.string().optional().nullable(),
  district: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  stateCode: z.string().optional().nullable(),
  pincode: z.string().optional().nullable(),
  isReferred: z.boolean().optional(),
  referredByUserId: z.string().uuid().optional().nullable(),
  externalReferrerName: z.string().optional().nullable(),
  externalReferrerPhone: z.string().optional().nullable(),
  disableOnlinePayment: z.boolean().optional(),
})), crmController.updateClients);

// Provision / Reset Direct Client Portal Login Credentials
router.post("/clients/:id/portal-credentials", requireAdminOrSuperAdmin, validateBody(z.object({
  email: z.string().email().optional(),
  password: z.string().min(6).optional(),
  portalEnabled: z.boolean().default(true),
  sendEmail: z.boolean().default(true),
})), crmController.createClientsPortalCredentials);

router.patch("/clients/:id/portal-status", requireAdminOrSuperAdmin, validateBody(z.object({
  portalEnabled: z.boolean(),
})), crmController.toggleClientPortalStatus);

export default router;
