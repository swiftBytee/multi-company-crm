export interface BillingModeThemeConfig {
  documentTitle: string;
  schemeLabel: string;
  paymentSectionTitle: string;
  settlementBadgeText: string;
  acceptedMethods: string[];
  primaryHex: string;
  softBgHex: string;
  borderTintHex: string;
  badgeAccentHex: string;
  showGstin: boolean;
  showClientGstin: boolean;
  showCin: boolean;
  showMsme: boolean;
  showCertificationBadge: boolean;
  showBranchBanner: boolean;
  showPrimaryCategoryCard: boolean;
  showQuotationRef: boolean;
  showVerifyQr: boolean;
  showHsnColumn: boolean;
  showTaxColumn: boolean;
  showAmountInWords: boolean;
  showBankDetails: boolean;
  showUpiIdText: boolean;
  showPaymentQr: boolean;
  showAcceptedMethods: boolean;
  showSettlementBadge: boolean;
  showSplitSchedule: boolean;
  showReceiptsTable: boolean;
  showTerms: boolean;
  showCustomerSignature: boolean;
  showCompanyStamp: boolean;
  showAuthorizedSignature: boolean;
  showFooterBar: boolean;
}

export interface BillingProfileFull {
  id: string;
  branchId: string | null;
  subBranchId: string | null;
  profileName: string;
  billingEntityName: string;
  brandTitle: string | null;
  brandSubtitle: string | null;
  trademarkSymbol: string | null;
  certificationBadgeText: string | null;
  gstin: string | null;
  pan: string | null;
  cin: string | null;
  msmeUdyamNo: string | null;
  addressLine: string;
  postOffice: string | null;
  policeStation: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  stateCode: string;
  pincode: string | null;
  supportPhone: string | null;
  supportEmail: string | null;
  websiteUrl: string | null;
  gstInvoicePrefix: string;
  gstLayoutStyle: string;
  gstBankName: string | null;
  gstAccountHolderName: string | null;
  gstAccountNumber: string | null;
  gstIfscCode: string | null;
  gstBankBranchName: string | null;
  gstUpiId: string | null;
  gstPaymentQrUrl: string | null;
  gstThemeConfigJson: Partial<BillingModeThemeConfig> | null;
  gstTermsAndConditions: string | null;
  nonGstInvoicePrefix: string;
  nonGstLayoutStyle: string;
  nonGstBankName: string | null;
  nonGstAccountHolderName: string | null;
  nonGstAccountNumber: string | null;
  nonGstIfscCode: string | null;
  nonGstBankBranchName: string | null;
  nonGstUpiId: string | null;
  nonGstPaymentQrUrl: string | null;
  nonGstThemeConfigJson: Partial<BillingModeThemeConfig> | null;
  nonGstTermsAndConditions: string | null;
  invoiceLogoUrl: string | null;
  authorizedSignatory: string | null;
  authorizedSignatoryTitle: string | null;
  digitalAuthNote: string | null;
  signatureImageUrl: string | null;
  companyStampUrl: string | null;
  isDefault: boolean;
  branch?: { id: string; branchCode: string; name: string } | null;
  subBranch?: { id: string; subBranchCode: string; name: string } | null;
}

export const DEFAULT_GST_THEME: BillingModeThemeConfig = {
  documentTitle: "TAX INVOICE",
  schemeLabel: "Tax Invoice",
  paymentSectionTitle: "BANK & UPI PAYMENT DETAILS",
  settlementBadgeText: "Instant Settlement",
  acceptedMethods: ["GPay", "PhonePe", "Paytm", "NEFT/IMPS"],
  primaryHex: "#006d77",
  softBgHex: "#f0fdfa",
  borderTintHex: "#99e2d8",
  badgeAccentHex: "#d97706",
  showGstin: true,
  showClientGstin: true,
  showCin: true,
  showMsme: true,
  showCertificationBadge: true,
  showBranchBanner: true,
  showPrimaryCategoryCard: true,
  showQuotationRef: true,
  showVerifyQr: true,
  showHsnColumn: false,
  showTaxColumn: true,
  showAmountInWords: true,
  showBankDetails: true,
  showUpiIdText: true,
  showPaymentQr: true,
  showAcceptedMethods: true,
  showSettlementBadge: true,
  showSplitSchedule: true,
  showReceiptsTable: true,
  showTerms: true,
  showCustomerSignature: true,
  showCompanyStamp: true,
  showAuthorizedSignature: true,
  showFooterBar: true,
};

export const DEFAULT_NON_GST_THEME: BillingModeThemeConfig = {
  documentTitle: "NORMAL INVOICE",
  schemeLabel: "Normal Invoice",
  paymentSectionTitle: "UPI PAYMENT DETAILS",
  settlementBadgeText: "Instant Settlement",
  acceptedMethods: [],
  primaryHex: "#0088cc",
  softBgHex: "#eef8ff",
  borderTintHex: "#bae6fd",
  badgeAccentHex: "#d97706",
  showGstin: false,
  showClientGstin: false,
  showCin: true,
  showMsme: true,
  showCertificationBadge: true,
  showBranchBanner: true,
  showPrimaryCategoryCard: true,
  showQuotationRef: true,
  showVerifyQr: true,
  showHsnColumn: false,
  showTaxColumn: true,
  showAmountInWords: true,
  showBankDetails: false,
  showUpiIdText: false,
  showPaymentQr: true,
  showAcceptedMethods: false,
  showSettlementBadge: true,
  showSplitSchedule: true,
  showReceiptsTable: true,
  showTerms: true,
  showCustomerSignature: true,
  showCompanyStamp: true,
  showAuthorizedSignature: true,
  showFooterBar: true,
};

export function resolveBillingThemeConfig(
  isGst: boolean,
  raw?: Partial<BillingModeThemeConfig> | Record<string, unknown> | null
): BillingModeThemeConfig {
  const base = isGst ? DEFAULT_GST_THEME : DEFAULT_NON_GST_THEME;
  if (!raw || typeof raw !== "object") return { ...base };
  const merged = { ...base, ...(raw as Partial<BillingModeThemeConfig>) };
  if (!Array.isArray(merged.acceptedMethods)) {
    merged.acceptedMethods = [...base.acceptedMethods];
  }
  return merged;
}

export const BILLING_COLOR_PRESETS = [
  { name: "Deep Teal (GST Classic)", primaryHex: "#006d77", softBgHex: "#f0fdfa", borderTintHex: "#99e2d8", badgeAccentHex: "#d97706" },
  { name: "Sky Blue (Normal Invoice)", primaryHex: "#0088cc", softBgHex: "#eef8ff", borderTintHex: "#bae6fd", badgeAccentHex: "#d97706" },
  { name: "Royal Navy", primaryHex: "#1e3a8a", softBgHex: "#eff6ff", borderTintHex: "#bfdbfe", badgeAccentHex: "#d97706" },
  { name: "Emerald Executive", primaryHex: "#047857", softBgHex: "#ecfdf5", borderTintHex: "#a7f3d0", badgeAccentHex: "#b45309" },
  { name: "Indigo Modern", primaryHex: "#4338ca", softBgHex: "#eef2ff", borderTintHex: "#c7d2fe", badgeAccentHex: "#d97706" },
];
