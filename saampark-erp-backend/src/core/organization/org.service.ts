import { z } from "zod";

// --- Billing Design Studio (Separate GST & Non-GST styles, colors, field visibility, bank, QR, signature, stamp) ---
export const billingProfileBodySchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  subBranchId: z.string().uuid().optional().nullable(),
  profileName: z.string().min(2),
  billingEntityName: z.string().min(2),
  brandTitle: z.string().optional().nullable(),
  brandSubtitle: z.string().optional().nullable(),
  trademarkSymbol: z.string().max(10).optional().nullable(),
  certificationBadgeText: z.string().optional().nullable(),
  gstin: z.string().optional().nullable(),
  pan: z.string().optional().nullable(),
  cin: z.string().optional().nullable(),
  msmeUdyamNo: z.string().optional().nullable(),
  addressLine: z.string().min(2),
  postOffice: z.string().optional().nullable(),
  policeStation: z.string().optional().nullable(),
  district: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  stateCode: z.string().min(1),
  pincode: z.string().optional().nullable(),
  supportPhone: z.string().optional().nullable(),
  supportEmail: z.string().optional().nullable(),
  websiteUrl: z.string().optional().nullable(),
  gstInvoicePrefix: z.string().min(1).max(20).optional(),
  gstLayoutStyle: z.string().min(2).max(40).optional(),
  gstBankName: z.string().optional().nullable(),
  gstAccountHolderName: z.string().optional().nullable(),
  gstAccountNumber: z.string().optional().nullable(),
  gstIfscCode: z.string().optional().nullable(),
  gstBankBranchName: z.string().optional().nullable(),
  gstUpiId: z.string().optional().nullable(),
  gstThemeConfigJson: z.record(z.unknown()).optional().nullable(),
  gstTermsAndConditions: z.string().optional().nullable(),
  nonGstInvoicePrefix: z.string().min(1).max(20).optional(),
  nonGstLayoutStyle: z.string().min(2).max(40).optional(),
  nonGstBankName: z.string().optional().nullable(),
  nonGstAccountHolderName: z.string().optional().nullable(),
  nonGstAccountNumber: z.string().optional().nullable(),
  nonGstIfscCode: z.string().optional().nullable(),
  nonGstBankBranchName: z.string().optional().nullable(),
  nonGstUpiId: z.string().optional().nullable(),
  nonGstThemeConfigJson: z.record(z.unknown()).optional().nullable(),
  nonGstTermsAndConditions: z.string().optional().nullable(),
  authorizedSignatory: z.string().optional().nullable(),
  authorizedSignatoryTitle: z.string().optional().nullable(),
  digitalAuthNote: z.string().optional().nullable(),
  isDefault: z.boolean().optional(),
});

export const DEFAULT_UNITS = [
  { name: "Project", code: "PRJ", sortOrder: 1 },
  { name: "Monthly", code: "MON", sortOrder: 2 },
  { name: "Weekly", code: "WK", sortOrder: 3 },
  { name: "Nos", code: "NOS", sortOrder: 4 },
  { name: "Hours", code: "HRS", sortOrder: 5 },
  { name: "Days", code: "DAYS", sortOrder: 6 },
  { name: "Pack", code: "PACK", sortOrder: 7 },
];

// --- Free GSTIN Validation & Live Taxpayer Auto-Fill Proxy ---
export const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function verifyGstinChecksum(gstin: string): boolean {
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const val = GSTIN_CHARS.indexOf(gstin[i]);
    if (val < 0) return false;
    const prod = val * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(prod / 36) + (prod % 36);
  }
  const checkIdx = (36 - (sum % 36)) % 36;
  return GSTIN_CHARS[checkIdx] === gstin[14];
}

export const PAN_ENTITY_MAP: Record<string, { constitution: string; entityType: "INDIVIDUAL" | "ORGANIZATION" }> = {
  P: { constitution: "Proprietorship / Individual", entityType: "INDIVIDUAL" },
  C: { constitution: "Private / Public Limited Company", entityType: "ORGANIZATION" },
  F: { constitution: "Partnership Firm / LLP", entityType: "ORGANIZATION" },
  H: { constitution: "Hindu Undivided Family (HUF)", entityType: "ORGANIZATION" },
  T: { constitution: "Trust", entityType: "ORGANIZATION" },
  A: { constitution: "Association of Persons (AOP)", entityType: "ORGANIZATION" },
  B: { constitution: "Body of Individuals (BOI)", entityType: "ORGANIZATION" },
  L: { constitution: "Local Authority", entityType: "ORGANIZATION" },
  G: { constitution: "Government Body", entityType: "ORGANIZATION" },
  J: { constitution: "Artificial Juridical Person", entityType: "ORGANIZATION" },
};
