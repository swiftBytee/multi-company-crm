import { Response } from "express";
import { z } from "zod";
import { BillingTaxType } from "@prisma/client";
import { env } from "../../config/env";
import { computeLineTax, round2 } from "../../shared/finance";

export function setPublicCache(res: Response, seconds = 60) {
  res.setHeader("Cache-Control", `public, max-age=${seconds}, stale-while-revalidate=${seconds * 2}`);
}

export function setNoStore(res: Response) {
  res.setHeader("Cache-Control", "no-store");
}

export function sendPublicSuccess<T>(res: Response, data: T, message: string, statusCode = 200, meta: Record<string, unknown> | null = null) {
  return res.status(statusCode).json({ success: true, message, data, meta });
}

export function buildSupportedPaymentMethods() {
  const checkoutReady = Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
  return {
    gateway: checkoutReady ? "RAZORPAY" : "DIRECT_UPI_VERIFY",
    currency: "INR",
    checkoutReady,
    requiresAdminVerification: !env.autoFulfillPublicOrders,
    methods: [
      {
        code: "UPI",
        label: "UPI (Instant Pay / QR)",
        provider: checkoutReady ? "RAZORPAY" : "DIRECT_UPI",
        supportedModes: ["GPay", "PhonePe", "Paytm", "BHIM", "UPI QR / ID"],
        instantActivation: env.autoFulfillPublicOrders,
        description: "Zero-fee UPI payment with GST tax invoice & dedicated Client 360° Portal.",
      },
      {
        code: "CARD",
        label: "Credit & Debit Cards",
        provider: "RAZORPAY",
        supportedModes: ["Visa", "Mastercard", "RuPay", "Maestro"],
        instantActivation: env.autoFulfillPublicOrders,
        description: "All major domestic and corporate credit & debit cards supported.",
      },
      {
        code: "NETBANKING",
        label: "NetBanking",
        provider: "RAZORPAY",
        supportedModes: ["SBI", "HDFC", "ICICI", "Axis", "Kotak", "50+ Indian Banks"],
        instantActivation: env.autoFulfillPublicOrders,
        description: "Direct online bank transfer across all major Indian banks.",
      },
      {
        code: "WALLET",
        label: "Digital Wallets",
        provider: "RAZORPAY",
        supportedModes: ["Paytm", "PhonePe", "Amazon Pay", "Mobikwik", "Freecharge"],
        instantActivation: env.autoFulfillPublicOrders,
        description: "Pay quickly using supported Indian digital wallets.",
      },
      {
        code: "SPLIT_MILESTONE",
        label: "50% Kickoff Advance / Milestone Split",
        provider: checkoutReady ? "RAZORPAY" : "DIRECT_UPI",
        supportedModes: ["50% Advance + 50% On Delivery", "Monthly Subscription Retainers"],
        instantActivation: env.autoFulfillPublicOrders,
        description: "Pay 50% upfront to kick off delivery and pay the remaining 50% on handover.",
      },
    ],
  };
}

export function computeExclusiveTaxSummary(params: {
  baseAmount: number;
  gstRate: number;
  hsnSacCode?: string | null;
  billingType: BillingTaxType;
  issuerStateCode: string;
  customerStateCode?: string | null;
  issuerStateName?: string | null;
}) {
  const tax = computeLineTax({
    billingType: params.billingType,
    quantity: 1,
    unitRate: params.baseAmount,
    discountAmount: 0,
    gstRate: params.gstRate,
    issuerStateCode: params.issuerStateCode,
    placeOfSupplyStateCode: params.customerStateCode ?? params.issuerStateCode,
  });
  return {
    hsnSacCode: params.billingType === BillingTaxType.NON_GST ? null : (params.hsnSacCode || "998314"),
    gstRatePercent: tax.gstRate,
    taxableValue: tax.taxableAmount.toFixed(2),
    cgstAmount: tax.cgstAmount.toFixed(2),
    sgstAmount: tax.sgstAmount.toFixed(2),
    igstAmount: tax.igstAmount.toFixed(2),
    gstAmount: round2(tax.cgstAmount + tax.sgstAmount + tax.igstAmount).toFixed(2),
    totalAmount: tax.totalAmount.toFixed(2),
    currency: "INR",
    companyState: params.issuerStateName || "West Bengal",
    pricingMode: params.billingType === BillingTaxType.NON_GST ? "NON_GST" : "GST_EXCLUSIVE",
  };
}

export function buildSplitBreakdown(totalAmount: number) {
  const half1 = round2(totalAmount / 2);
  const half2 = round2(Math.max(0, totalAmount - half1));
  return [
    { sequenceNumber: 1, label: "50% Kickoff Advance", amount: half1.toFixed(2), dueDescription: "Due at checkout (starts project / service after verification)" },
    { sequenceNumber: 2, label: "50% On Delivery", amount: half2.toFixed(2), dueDescription: "Due upon project completion / handover" },
  ];
}

// 14. Checkout Quote Preview
export const cartItemSchema = z.object({
  serviceId: z.string().min(1),
  planId: z.string().uuid().optional().nullable(),
  quantity: z.coerce.number().int().min(1).max(36).default(1),
});
