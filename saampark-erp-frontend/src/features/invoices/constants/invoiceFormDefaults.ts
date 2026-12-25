import type { InvoiceFormValues } from "../schemas/invoice.schema";

const in7Days = () => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

export const emptyInvoiceItem = {
  itemType: "CUSTOM" as const,
  serviceId: "",
  deliverableTaskId: "",
  description: "",
  hsnSacCode: "998314",
  unitLabel: "Nos",
  quantity: 1,
  unitRate: 0,
  discountAmount: 0,
  gstRate: 18,
};

export const makeInvoiceDefaults = (branchId = "", billingProfileId = ""): InvoiceFormValues => ({
  sourceType: "DIRECT",
  billingType: "GST",
  branchId,
  subBranchId: "",
  billingProfileId,
  clientId: "",
  projectId: "",
  engagementId: "",
  quotationId: "",
  legalRecordId: "",
  legalRenewalId: "",
  primaryCategoryId: "",
  installmentIds: [],
  autoProvisionDelivery: true,
  serviceStartDate: new Date().toISOString().slice(0, 10),
  deliveryAssigneeUserId: "",
  deliveryAssigneeTeamId: "",
  paymentSplits: [],
  dueDate: in7Days(),
  showDueDate: false,
  sendImmediately: false,
  discountType: "FLAT",
  discountValue: 0,
  notes: "Thank you for your business.",
  isReferred: false,
  referredByUserId: "",
  externalReferrerName: "",
  externalReferrerPhone: "",
  referralScope: "FIRST_INVOICE_ONLY",
  referralBasis: "GRAND_TOTAL",
  referralCommissionType: "PERCENTAGE",
  referralCommissionRate: 10,
  referralNotes: "",
  items: [{ ...emptyInvoiceItem }],
});

export const INVOICE_SOURCE_TABS = [
  { id: "DIRECT", label: "Direct / Services / Custom" },
  { id: "PROJECT", label: "Project Billing" },
  { id: "SUBSCRIPTION_DM", label: "Digital Marketing / Subscription" },
  { id: "QUOTATION", label: "From Quotation" },
  { id: "LEGAL_SERVICE", label: "Client Legal Service" },
] as const;

export const PAYMENT_MODE_OPTIONS = [
  { value: "UPI", label: "UPI" },
  { value: "NEFT", label: "NEFT" },
  { value: "RTGS", label: "RTGS" },
  { value: "IMPS", label: "IMPS" },
  { value: "BANK_TRANSFER", label: "Bank Transfer" },
  { value: "CASH", label: "Cash" },
  { value: "CHEQUE", label: "Cheque" },
  { value: "CARD", label: "Card" },
];
