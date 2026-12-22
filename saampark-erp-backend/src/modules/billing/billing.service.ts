import { z } from "zod";
import { round2 } from "../../shared/finance";

export interface InvoicePaymentSplit {
  installmentNo: number;
  label: string;
  dueDate: string;
  amount: number;
  paidAmount: number;
  status: "UNPAID" | "PARTIAL" | "PAID";
  notes?: string | null;
}

export function allocatePaidToSplits(rawSchedule: unknown, totalPaid: number): InvoicePaymentSplit[] | null {
  if (!Array.isArray(rawSchedule) || rawSchedule.length === 0) return null;
  let remaining = round2(Math.max(0, totalPaid));
  return rawSchedule.map((entry, idx) => {
    const item = entry as Partial<InvoicePaymentSplit>;
    const amt = round2(Number(item.amount || 0));
    const paid = round2(Math.min(amt, remaining));
    remaining = round2(Math.max(0, remaining - paid));
    const status: "UNPAID" | "PARTIAL" | "PAID" =
      paid >= amt - 0.01 && amt > 0 ? "PAID" : paid > 0 ? "PARTIAL" : "UNPAID";
    return {
      installmentNo: Number(item.installmentNo || idx + 1),
      label: String(item.label || `Installment #${idx + 1}`),
      dueDate: String(item.dueDate || ""),
      amount: amt,
      paidAmount: paid,
      status,
      notes: item.notes ?? null,
    };
  });
}

export const PROJECT_CATEGORY_SLUGS = new Set([
  "website-development",
  "software-development",
  "android-ios-application",
]);

export const SUBSCRIPTION_DM_CATEGORY_SLUGS = new Set([
  "digital-marketing",
  "domain-service",
  "cloud-service",
  "maintenance-service",
  "cloud-and-maintenance-service",
]);

export const LEGAL_CATEGORY_SLUGS = new Set(["legal-compliance-services"]);

export const PROJECT_KEYWORD_RE = /\b(website|web\s*app|web\s*dev|software|mobile\s*app|android|ios|erp|crm|portal|ecommerce|e-commerce)\b/i;

export const DM_KEYWORD_RE = /\b(digital\s*marketing|seo|smm|meta\s*ads|google\s*ads|reel|social\s*media|retainer|hosting|domain|cloud|maintenance|amc)\b/i;

export const LEGAL_KEYWORD_RE = /\b(itr|gst\s*filing|trade\s*license|trademark|roc|fssai|msme|udyam|incorporation|audit)\b/i;

// --- Record Single OR Multi-Row Split Payment Receipts (Auto-updates Invoice, Split Schedule, Bank Ledgers, QR, Project & Referral Commissions!) ---
export const receiptSplitRowSchema = z.object({
  amount: z.coerce.number().positive(),
  paymentMode: z.string().min(2),
  transactionId: z.string().optional(),
  chequeNo: z.string().optional(),
  bankName: z.string().optional(),
  financialAccountId: z.string().uuid().optional().nullable(),
  notes: z.string().optional(),
});
