import { z } from "zod";

export const quotationItemSchema = z.object({
  serviceId: z.string().uuid("Pick a service"),
  planId: z.string().optional().nullable(),
  description: z.string().min(2, "Description required"),
  billingCycle: z.enum(["ONE_TIME", "MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY"]),
  durationCycles: z.number().int().positive(),
  advanceCycles: z.number().int().min(0),
  unitPrice: z.number().min(0),
  setupFee: z.number().min(0),
  discountAmount: z.number().min(0),
  gstRate: z.number().min(0).max(28),
});

export const quotationSchema = z.object({
  docType: z.enum(["QUOTATION", "ESTIMATE"]),
  billingType: z.enum(["GST", "NON_GST"]),
  branchId: z.string().uuid("Select branch"),
  subBranchId: z.string().optional().nullable(),
  billingProfileId: z.string().optional().nullable(),
  clientId: z.string().optional().nullable(),
  leadId: z.string().optional().nullable(),
  invoiceId: z.string().optional().nullable(),
  validUntil: z.string().min(8, "Expiry date required"),
  discountType: z.enum(["FLAT", "PERCENTAGE"]),
  discountValue: z.number().min(0),
  termsNotes: z.string().optional(),
  items: z.array(quotationItemSchema).min(1, "Add at least one line item"),
});

export type QuotationFormValues = z.infer<typeof quotationSchema>;

export interface QuotationRecord {
  id: string;
  docType: "QUOTATION" | "ESTIMATE";
  billingType: "GST" | "NON_GST";
  quotationNo: string;
  validUntil: string;
  subtotal: number | string;
  discountAmount: number | string;
  taxAmount: number | string;
  grandTotal: number | string;
  status: string;
  publicActionToken: string;
  publicVerifyToken: string;
  termsNotes: string | null;
  client?: { id: string; companyName: string; email: string | null } | null;
  lead?: { id: string; businessName: string; email: string | null } | null;
  invoices?: Array<{ id: string; invoiceNo: string; status: string }>;
  items: Array<{ id: string; description: string; durationCycles: number; unitPrice: number | string; gstRate: number | string; lineTotal: number | string }>;
  comments?: Array<{ id: string; authorType: string; authorName: string; actionTaken: string | null; message: string; createdAt: string }>;
  verifyUrl?: string;
  qrDataUrl?: string;
}
