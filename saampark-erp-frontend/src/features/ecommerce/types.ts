export type ServiceDeliveryTarget =
  | "PROJECT"
  | "SUBSCRIPTION_DM"
  | "SUBSCRIPTION_RETAINER"
  | "LEGAL_COMPLIANCE"
  | "DIRECT_SERVICE";

export const DELIVERY_TARGET_META: Record<
  ServiceDeliveryTarget,
  { label: string; shortLabel: string; tone: "blue" | "emerald" | "purple" | "amber" | "slate"; description: string }
> = {
  PROJECT: {
    label: "Projects Module (/projects)",
    shortLabel: "Project",
    tone: "blue",
    description: "Auto-creates Project + Starter Milestones + Team Assignment",
  },
  SUBSCRIPTION_DM: {
    label: "Digital Marketing (/engagements)",
    shortLabel: "Digital Marketing",
    tone: "purple",
    description: "Auto-creates DM Subscription + Cycle 1 Deliverables + Renewal Alerts",
  },
  SUBSCRIPTION_RETAINER: {
    label: "Retainers & Cloud/AMC (/engagements)",
    shortLabel: "Retainer / Cloud / AMC",
    tone: "emerald",
    description: "Auto-creates Hosting/Domain/AMC Retainer + 60-Day Renewal Alerts",
  },
  LEGAL_COMPLIANCE: {
    label: "Legal & Compliance (/legal-services)",
    shortLabel: "Legal Service",
    tone: "amber",
    description: "Auto-creates Legal Filing Record + Doc Checklist + Expiry Reminders",
  },
  DIRECT_SERVICE: {
    label: "Direct Billing Only (Invoice + Receipt)",
    shortLabel: "Direct Invoice",
    tone: "slate",
    description: "Issues GST/Non-GST Invoice + Receipt without spawning project/retainer",
  },
};

export interface EcommerceSummaryData {
  totalOrders: number;
  awaitingVerification: number;
  pendingPayment: number;
  confirmedOrders: number;
  confirmedRevenue: number;
  provisionedDeliveriesCount: number;
  publishedServices: number;
  totalServices: number;
  websiteEnquiries: number;
  gatewayStatus: {
    razorpayConfigured: boolean;
    autoFulfillEnabled: boolean;
    publicBasePath: string;
  };
}

export interface OrderCartItem {
  serviceId: string;
  serviceCode: string;
  serviceName: string;
  serviceType: string;
  deliveryTarget: ServiceDeliveryTarget;
  deliveryDays: number | null;
  categoryId: string;
  categorySlug: string;
  planId: string | null;
  planName: string | null;
  billingCycle: string;
  quantity: number;
  unitRate: number;
  setupFee: number;
  discountAmount: number;
  taxableAmount: number;
  gstRate: number;
  totalAmount: number;
}

export interface FulfillmentArtifact {
  module: ServiceDeliveryTarget;
  entityType: "Project" | "ServiceEngagement" | "LegalComplianceRecord" | "Invoice";
  id: string;
  code: string;
  title: string;
  href: string;
  serviceName: string;
}

export interface PublicOrderRow {
  id: string;
  orderNo: string;
  accessToken: string;
  branchId: string;
  subBranchId: string | null;
  clientId: string | null;
  invoiceId: string | null;
  receiptId: string | null;
  projectId: string | null;
  engagementId: string | null;
  legalRecordId: string | null;
  customerName: string;
  companyName: string | null;
  email: string;
  phone: string;
  whatsappPhone: string | null;
  gstin: string | null;
  city: string | null;
  state: string | null;
  billingType: "GST" | "NON_GST";
  paymentOption: "FULL" | "SPLIT_50_50";
  subtotal: number | string;
  discountAmount: number | string;
  cgstAmount: number | string;
  sgstAmount: number | string;
  igstAmount: number | string;
  grandTotal: number | string;
  payableNowAmount: number | string;
  amountReceived: number | string;
  itemsJson: OrderCartItem[];
  fulfillmentSummaryJson: FulfillmentArtifact[] | null;
  gateway: string;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  paymentMode: string | null;
  paymentReference: string | null;
  paymentProofUrl: string | null;
  status: string;
  verifiedAt: string | null;
  rejectionReason: string | null;
  paidAt: string | null;
  notes: string | null;
  createdAt: string;
  branch?: { id: string; branchCode: string; name: string } | null;
  client?: { id: string; clientCode: string; companyName: string } | null;
  verifiedBy?: { id: string; fullName: string; avatarUrl?: string | null } | null;
}

export interface StorefrontServiceRow {
  id: string;
  name: string;
  code: string;
  slug: string | null;
  resolvedSlug: string;
  serviceType: string;
  deliveryTarget: ServiceDeliveryTarget;
  resolvedDeliveryTarget: ServiceDeliveryTarget;
  shortDescription: string | null;
  description: string | null;
  thumbnailUrl: string | null;
  deliveryDays: number | null;
  hsnSacCode: string | null;
  gstRate: number | string;
  isPublishedOnWeb: boolean;
  isFeatured: boolean;
  category: { id: string; name: string; slug: string };
  plans: Array<{
    id: string;
    name: string;
    billingCycle: string;
    basePrice: number | string;
    setupFee: number | string;
    _count: { deliverableTemplates: number };
  }>;
  _count: { engagements: number; invoiceItems: number };
}

export interface WebsiteEnquiryRow {
  id: string;
  leadCode: string;
  businessName: string;
  primaryContact: string;
  phone: string;
  email: string | null;
  city: string | null;
  state: string | null;
  status: string;
  source: string | null;
  estimatedBudget: number | string | null;
  reminderNotes: string | null;
  createdAt: string;
  interestedCat?: { name: string } | null;
  assignedTo?: { id: string; fullName: string; avatarUrl?: string | null } | null;
}
