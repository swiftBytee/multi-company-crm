import { z } from "zod";

export const invoiceItemSchema = z.object({
  itemType: z.enum(["SERVICE", "PROJECT", "DIGITAL_MARKETING", "LEGAL", "CUSTOM"]),
  serviceId: z.string().optional().nullable(),
  deliverableTaskId: z.string().optional().nullable(),
  description: z.string().min(1, "Description required"),
  hsnSacCode: z.string().optional(),
  quantity: z.number().int().positive(),
  unitRate: z.number().min(0),
  discountAmount: z.number().min(0),
  gstRate: z.number().min(0).max(28),
});

export const invoicePaymentSplitSchema = z.object({
  label: z.string().min(1, "Milestone label required"),
  dueDate: z.string().min(8, "Due date required"),
  amount: z.number().positive("Amount > 0"),
  notes: z.string().optional(),
});

export const invoiceSchema = z.object({
  sourceType: z.enum(["DIRECT", "PROJECT", "SUBSCRIPTION_DM", "QUOTATION", "LEGAL_SERVICE"]),
  billingType: z.enum(["GST", "NON_GST"]),
  branchId: z.string().uuid("Select branch"),
  billingProfileId: z.string().uuid("Select billing profile"),
  clientId: z.string().uuid("Select client"),
  projectId: z.string().optional().nullable(),
  engagementId: z.string().optional().nullable(),
  quotationId: z.string().optional().nullable(),
  legalRecordId: z.string().optional().nullable(),
  legalRenewalId: z.string().optional().nullable(),
  installmentIds: z.array(z.string()),
  autoProvisionDelivery: z.boolean(),
  deliveryAssigneeUserId: z.string().optional().nullable(),
  deliveryAssigneeTeamId: z.string().optional().nullable(),
  paymentSplits: z.array(invoicePaymentSplitSchema),
  dueDate: z.string().min(8, "Due date required"),
  discountType: z.enum(["FLAT", "PERCENTAGE"]),
  discountValue: z.number().min(0),
  notes: z.string().optional(),
  isReferred: z.boolean(),
  referredByUserId: z.string().optional().nullable(),
  externalReferrerName: z.string().optional(),
  externalReferrerPhone: z.string().optional(),
  referralScope: z.enum(["FIRST_INVOICE_ONLY", "RECURRING_ALL_INVOICES"]),
  referralBasis: z.enum(["GRAND_TOTAL", "PRE_GST_BASE"]),
  referralCommissionType: z.enum(["PERCENTAGE", "FIXED"]),
  referralCommissionRate: z.number().min(0),
  referralNotes: z.string().optional(),
  items: z.array(invoiceItemSchema).min(1, "Add at least 1 item"),
});

export type InvoiceFormValues = z.infer<typeof invoiceSchema>;

export const receiptSplitRowSchema = z.object({
  amount: z.number().positive("Enter amount > 0"),
  paymentMode: z.enum(["UPI", "NEFT", "RTGS", "IMPS", "BANK_TRANSFER", "CASH", "CHEQUE", "CARD"]),
  transactionId: z.string().optional(),
  chequeNo: z.string().optional(),
  bankName: z.string().optional(),
  financialAccountId: z.string().optional().nullable(),
  notes: z.string().optional(),
});

export const receiptFormSchema = z.object({
  splits: z.array(receiptSplitRowSchema).min(1, "Add at least 1 payment row"),
});

export type ReceiptSplitRowValues = z.infer<typeof receiptSplitRowSchema>;
export type ReceiptFormValues = z.infer<typeof receiptFormSchema>;

export interface InvoicePaymentScheduleItem {
  installmentNo: number;
  label: string;
  dueDate: string;
  amount: number;
  paidAmount: number;
  status: "UNPAID" | "PARTIAL" | "PAID";
  notes?: string | null;
}

export interface InvoiceRecord {
  id: string;
  sourceType: "DIRECT" | "PROJECT" | "SUBSCRIPTION_DM" | "QUOTATION" | "LEGAL_SERVICE";
  billingType: "GST" | "NON_GST";
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  subtotal: number | string;
  discountAmount: number | string;
  cgstAmount: number | string;
  sgstAmount: number | string;
  igstAmount: number | string;
  roundOffAmount: number | string;
  grandTotal: number | string;
  amountPaid: number | string;
  balanceDue: number | string;
  status: string;
  publicVerifyToken: string;
  isReferred: boolean;
  referredByUser?: { id: string; fullName: string; email: string } | null;
  externalReferrerName: string | null;
  referralCommissionAmount: number | string | null;
  referralCommissionStatus: string;
  paymentScheduleJson?: InvoicePaymentScheduleItem[] | null;
  notes: string | null;
  project?: { id: string; projectCode: string; title: string } | null;
  engagement?: { id: string; engagementCode: string; service?: { name: string } } | null;
  quotation?: { id: string; quotationNo: string } | null;
  legalRecord?: { id: string; recordCode: string; title: string } | null;
  installments?: Array<{
    id: string;
    installmentNo: number;
    label: string;
    dueDate: string;
    totalAmount: number | string;
    paidAmount: number | string;
    status: string;
  }>;
  client?: { id: string; companyName: string; gstin?: string | null; billingAddress?: string | null; state?: string | null; stateCode?: string | null; city?: string | null; pincode?: string | null } | null;
  billingProfile?: {
    id: string;
    profileName: string;
    billingEntityName?: string;
    gstin?: string | null;
    addressLine?: string;
    stateCode?: string;
    gstBankName?: string | null;
    gstAccountHolderName?: string | null;
    gstAccountNumber?: string | null;
    gstIfscCode?: string | null;
    gstUpiId?: string | null;
    gstPaymentQrUrl?: string | null;
    nonGstBankName?: string | null;
    nonGstAccountHolderName?: string | null;
    nonGstAccountNumber?: string | null;
    nonGstIfscCode?: string | null;
    nonGstUpiId?: string | null;
    nonGstPaymentQrUrl?: string | null;
    invoiceLogoUrl?: string | null;
    signatureImageUrl?: string | null;
    companyStampUrl?: string | null;
    authorizedSignatory?: string | null;
  } | null;
  items: Array<{
    id: string;
    itemType?: string;
    description: string;
    hsnSacCode: string | null;
    quantity: number;
    unitRate: number | string;
    taxableAmount: number | string;
    gstRate: number | string;
    cgstAmount: number | string;
    sgstAmount: number | string;
    igstAmount: number | string;
    totalAmount: number | string;
  }>;
  receipts?: Array<{
    id: string;
    receiptNo: string;
    amount: number | string;
    paymentMode: string;
    transactionId?: string | null;
    chequeNo?: string | null;
    notes?: string | null;
    paidAt: string;
  }>;
  verifyUrl?: string;
  qrDataUrl?: string;
  autoCreated?: {
    project?: { id: string; projectCode: string; title: string };
    engagement?: { id: string; engagementCode: string; serviceName: string };
    legalRecord?: { id: string; recordCode: string; title: string };
  };
}
