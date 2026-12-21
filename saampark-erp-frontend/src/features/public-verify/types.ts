export interface VerifyIssuer {
  companyName: string;
  brandTitle?: string | null;
  brandSubtitle?: string | null;
  certificationBadgeText?: string | null;
  gstin?: string | null;
  cin?: string | null;
  msmeUdyamNo?: string | null;
  address?: string | null;
  supportPhone?: string | null;
  supportEmail?: string | null;
  websiteUrl?: string | null;
  logoUrl?: string | null;
  companyStampUrl?: string | null;
  authorizedSignatory?: string | null;
  authorizedSignatoryTitle?: string | null;
  accentColorHex?: string;
  branch?: {
    id: string;
    branchCode: string;
    name: string;
    city: string;
    state: string;
    phone?: string | null;
    email?: string | null;
  } | null;
}

export type VerifyDetails =
  | {
      kind: "INVOICE";
      billingType: "GST" | "NON_GST";
      sourceType: string;
      invoiceDate: string;
      dueDate: string;
      status: string;
      subtotal: number;
      discountAmount: number;
      taxTotal: number;
      grandTotal: number;
      amountPaid: number;
      balanceDue: number;
      receiptCount: number;
      client?: { companyName: string; clientCode?: string; city?: string | null; state?: string | null; gstin?: string | null } | null;
      linkedRef?: string | null;
      items: Array<{ description: string; quantity: number; gstRate: number; totalAmount: number }>;
      scheduleSummary?: { totalSplits: number; paidSplits: number } | null;
    }
  | {
      kind: "CLIENT_CERTIFICATE";
      certificateTitle: string;
      recipientName: string;
      awardedForSummary: string;
      validUntil?: string | null;
      status: string;
      revokedAt?: string | null;
      revokedReason?: string | null;
      client?: { companyName: string; clientCode?: string; city?: string | null; state?: string | null } | null;
      linkedRef?: string | null;
    }
  | {
      kind: "EMPLOYEE_ID_CARD";
      cardNumber: string;
      versionNo: number;
      designationLabel: string;
      departmentLabel?: string | null;
      photoUrl?: string | null;
      employeeCode: string;
      employmentType: string;
      employmentStatus: string;
      dateOfJoining?: string | null;
      validUntil?: string | null;
      status: string;
      revokedReason?: string | null;
      workBranch?: { name: string; branchCode: string; city?: string; state?: string } | null;
    }
  | {
      kind: "PAYMENT_RECEIPT";
      receiptNo: string;
      amount: number;
      paymentMode: string;
      paidAt: string;
      transactionId?: string | null;
      client?: { companyName: string; clientCode?: string } | null;
      invoice: { invoiceNo: string; grandTotal: number; amountPaid: number; balanceDue: number; status: string };
    }
  | {
      kind: "QUOTATION";
      docType: string;
      billingType: string;
      validUntil: string;
      status: string;
      grandTotal: number;
      itemCount: number;
      partyName: string;
      publicActionToken: string;
    }
  | {
      kind: "PAYSLIP";
      payslipNo: string;
      month: number;
      year: number;
      employeeCode: string;
      designation?: string | null;
      workingDays: number;
      presentDays: number;
      grossEarnings: number;
      totalDeductions: number;
      netPayable: number;
      paymentStatus: string;
      paidAt?: string | null;
    }
  | {
      kind: "OFFICIAL_LETTER";
      letterNo: string;
      letterType: string;
      recipientName: string;
      subject: string;
      issuedDate: string;
      status: string;
    }
  | {
      kind: "FNF_SETTLEMENT";
      settlementNo: string;
      employeeCode: string;
      lastWorkingDay: string;
      netSettlementAmount: number;
      status: string;
      approvedAt?: string | null;
      paidAt?: string | null;
    };

export interface VerifyResult {
  verified: boolean;
  docType: string;
  documentNumber: string;
  holderName: string;
  issuedDate: string;
  statusLabel: string;
  summary?: Record<string, unknown> | null;
  details?: VerifyDetails | null;
  issuer?: VerifyIssuer | null;
  audit?: {
    verifiedAt: string;
    scanCount: number;
    verificationId: string;
  };
  verifyUrl?: string;
  qrDataUrl?: string;
}
