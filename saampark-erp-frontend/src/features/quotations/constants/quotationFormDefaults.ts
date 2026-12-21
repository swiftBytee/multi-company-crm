import type { QuotationFormValues } from "../schemas/quotation.schema";

const in15Days = () => new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

export const emptyQuotationItem = {
  serviceId: "",
  planId: "",
  description: "",
  billingCycle: "ONE_TIME" as const,
  durationCycles: 1,
  advanceCycles: 0,
  unitPrice: 0,
  setupFee: 0,
  discountAmount: 0,
  gstRate: 18,
};

export const makeQuotationDefaults = (branchId = ""): QuotationFormValues => ({
  docType: "QUOTATION",
  billingType: "GST",
  branchId,
  subBranchId: "",
  billingProfileId: "",
  clientId: "",
  leadId: "",
  invoiceId: "",
  validUntil: in15Days(),
  discountType: "FLAT",
  discountValue: 0,
  termsNotes: "50% advance on kickoff, balance on delivery.",
  items: [{ ...emptyQuotationItem }],
});
