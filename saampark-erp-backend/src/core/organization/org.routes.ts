import { Router } from "express";
import { z } from "zod";
import { EmailPurpose, SmtpScopeLevel, ThemeScopeLevel, UiThemeMode } from "@prisma/client";
import { requireAuth, requireAdminOrSuperAdmin } from "../../shared/middleware/auth";
import { validateBody } from "../../shared/middleware/validate";
import { createUploader } from "../../shared/middleware/upload";
import * as orgController from "./org.controller";
import { billingProfileBodySchema } from "./org.service";

const router = Router();

const brandUploader = createUploader("branding");

// Resolve effective UI theme palette (Sub-Branch -> Branch -> Company)
router.get("/theme/effective", requireAuth, orgController.listThemeEffective);

router.use(requireAuth);

// --- India Post Pincode Auto-Lookup Proxy (Zero Browser CORS Issues) ---
router.get("/pincode/:pincode", orgController.getPincodeById);

// --- Live Tenant Dashboard KPI Summary (Powers Full Colorful Visual Widgets) ---
router.get("/dashboard/summary", orgController.listDashboardSummary);

// --- General Settings ---
router.get("/settings", orgController.listSettings);

router.put("/settings", requireAdminOrSuperAdmin, validateBody(z.object({
  companyName: z.string().min(2).optional(),
  legalName: z.string().min(2).optional(),
  tagline: z.string().nullable().optional(),
  primaryEmail: z.string().email().optional(),
  primaryPhone: z.string().min(6).optional(),
  website: z.string().nullable().optional(),
  logoUrl: z.string().nullable().optional(),
  publicVerifyBaseUrl: z.string().url().optional(),
  routePingRetentionDays: z.coerce.number().int().min(7).max(3650).optional(),
  defaultFuelRatePerKm: z.coerce.number().min(0).optional(),
  clientLeadsMinDmMonths: z.coerce.number().int().min(1).max(60).optional(),
  kycPayoutPolicy: z.enum(["SOFT_WARNING", "HARD_BLOCK"]).optional(),
})), orgController.upsertSettings);

// --- Branches ---
router.get("/branches", orgController.listBranches);

router.post("/branches", requireAdminOrSuperAdmin, validateBody(z.object({
  branchCode: z.string().min(2).max(30),
  name: z.string().min(2),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  address: z.string().min(2),
  postOffice: z.string().optional(),
  policeStation: z.string().optional(),
  district: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(1),
  stateCode: z.string().min(1),
  pincode: z.string().min(4),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  geofenceRadiusMeters: z.coerce.number().int().min(1).max(5000).default(5),
  enforceStrictGeofence: z.boolean().default(true),
  allowedOfficeIpsJson: z.array(z.string()).optional(),
  isHeadOffice: z.boolean().default(false),
  useParentTheme: z.boolean().default(true),
})), orgController.createBranches);

router.patch("/branches/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2).optional(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  address: z.string().min(2).optional(),
  postOffice: z.string().optional().nullable(),
  policeStation: z.string().optional().nullable(),
  district: z.string().optional().nullable(),
  city: z.string().min(1).optional(),
  state: z.string().min(1).optional(),
  stateCode: z.string().min(1).optional(),
  pincode: z.string().min(4).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
  geofenceRadiusMeters: z.coerce.number().int().min(1).max(5000).optional(),
  enforceStrictGeofence: z.boolean().optional(),
  allowedOfficeIpsJson: z.array(z.string()).optional(),
  isHeadOffice: z.boolean().optional(),
  useParentTheme: z.boolean().optional(),
  isActive: z.boolean().optional(),
})), orgController.updateBranches);

// --- Sub-Branches ---
router.get("/sub-branches", orgController.listSubBranches);

router.post("/sub-branches", requireAdminOrSuperAdmin, validateBody(z.object({
  branchId: z.string().uuid(),
  subBranchCode: z.string().min(2).max(30),
  name: z.string().min(2),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  address: z.string().min(2),
  postOffice: z.string().optional(),
  policeStation: z.string().optional(),
  district: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(1),
  stateCode: z.string().min(1),
  pincode: z.string().min(4),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  geofenceRadiusMeters: z.coerce.number().int().min(1).max(5000).default(5),
  useParentGeofence: z.boolean().default(true),
  enforceStrictGeofence: z.boolean().default(true),
  useParentTheme: z.boolean().default(true),
  useParentBillingProfile: z.boolean().default(false),
})), orgController.createSubBranches);

router.patch("/sub-branches/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(2).optional(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  address: z.string().min(2).optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  stateCode: z.string().optional(),
  pincode: z.string().optional(),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
  geofenceRadiusMeters: z.coerce.number().int().min(1).max(5000).optional(),
  useParentGeofence: z.boolean().optional(),
  enforceStrictGeofence: z.boolean().optional(),
  useParentTheme: z.boolean().optional(),
  useParentBillingProfile: z.boolean().optional(),
  isActive: z.boolean().optional(),
})), orgController.updateSubBranches);

// --- Theme Palette Studio (Company / Branch / Sub-Branch) ---
router.put("/theme", requireAdminOrSuperAdmin, validateBody(z.object({
  scopeLevel: z.nativeEnum(ThemeScopeLevel),
  branchId: z.string().uuid().optional().nullable(),
  subBranchId: z.string().uuid().optional().nullable(),
  paletteName: z.string().default("Custom Palette"),
  themeMode: z.nativeEnum(UiThemeMode).default(UiThemeMode.LIGHT),
  primaryHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  primaryForegroundHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#ffffff"),
  secondaryHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#0ea5e9"),
  accentHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#6366f1"),
  sidebarBgHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#0f172a"),
  sidebarTextHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#e2e8f0"),
  sidebarActiveBgHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#2563eb"),
  headerBgHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#ffffff"),
  surfaceBgHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#f8fafc"),
  cardBgHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#ffffff"),
  borderHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#e2e8f0"),
  customTokensJson: z.record(z.unknown()).optional(),
})), orgController.upsertTheme);

// --- Multi-Level SMTP Config (Company / Branch / Sub-Branch × EmailPurpose) ---
router.get("/smtp", requireAdminOrSuperAdmin, orgController.listSmtp);

router.put("/smtp", requireAdminOrSuperAdmin, validateBody(z.object({
  scopeLevel: z.nativeEnum(SmtpScopeLevel),
  branchId: z.string().uuid().optional().nullable(),
  subBranchId: z.string().uuid().optional().nullable(),
  purpose: z.nativeEnum(EmailPurpose).default(EmailPurpose.DEFAULT),
  label: z.string().optional(),
  host: z.string().min(2),
  port: z.coerce.number().int().positive().default(587),
  secure: z.boolean().default(false),
  username: z.string().min(1),
  password: z.string().min(1),
  fromName: z.string().min(1),
  fromEmail: z.string().email(),
  replyToEmail: z.string().email().optional().nullable(),
  isActive: z.boolean().default(true),
})), orgController.upsertSmtp);

router.post("/smtp/test", requireAdminOrSuperAdmin, validateBody(z.object({
  toEmail: z.string().email(),
  branchId: z.string().uuid().optional().nullable(),
  subBranchId: z.string().uuid().optional().nullable(),
  purpose: z.nativeEnum(EmailPurpose).default(EmailPurpose.DEFAULT),
})), orgController.createSmtpTest);

router.get("/billing-profiles", orgController.listBillingProfiles);

router.post("/billing-profiles", requireAdminOrSuperAdmin, validateBody(billingProfileBodySchema), orgController.createBillingProfiles);

router.patch("/billing-profiles/:id", requireAdminOrSuperAdmin, validateBody(billingProfileBodySchema.partial()), orgController.updateBillingProfiles);

router.post("/billing-profiles/:id/upload/:assetField", requireAdminOrSuperAdmin, brandUploader.single("file"), orgController.uploadBillingProfiles);

// --- Email Trigger Rules & Dispatch Logs ---
router.get("/email-triggers", requireAdminOrSuperAdmin, orgController.listEmailTriggers);

router.patch("/email-triggers/:id", requireAdminOrSuperAdmin, validateBody(z.object({
  isActive: z.boolean().optional(),
  notifyClient: z.boolean().optional(),
  notifyAssignedTeam: z.boolean().optional(),
  notifyFallbackRolesOnEmpty: z.boolean().optional(),
  subjectTemplate: z.string().optional(),
})), orgController.updateEmailTriggers);

router.get("/email-logs", requireAdminOrSuperAdmin, orgController.listEmailLogs);

router.get("/units", orgController.listUnits);

router.post("/units", requireAdminOrSuperAdmin, validateBody(z.object({
  name: z.string().min(1),
  code: z.string().min(1).transform((v) => v.trim().toUpperCase()),
  sortOrder: z.coerce.number().int().default(10),
})), orgController.createUnits);

router.delete("/units/:id", requireAdminOrSuperAdmin, orgController.deleteUnits);

router.get("/gstin/:gstin", orgController.getGstinById);

// Global Search by Number, Code, Phone or Title Across ALL Modules
router.get("/global-search", orgController.listGlobalSearch);

export default router;
