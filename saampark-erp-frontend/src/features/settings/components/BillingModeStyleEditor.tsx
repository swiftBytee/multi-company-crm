"use client";

import * as React from "react";
import { Palette } from "lucide-react";
import { SectionHeading } from "@/common/components/SectionHeading";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";
import {
  BILLING_COLOR_PRESETS,
  type BillingModeThemeConfig,
} from "@/features/invoices/constants/billingThemeDefaults";

export interface ModeFieldsDraft {
  invoicePrefix: string;
  layoutStyle: string;
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  ifscCode: string;
  bankBranchName: string;
  upiId: string;
  termsAndConditions: string;
  theme: BillingModeThemeConfig;
}

const VISIBILITY_GROUPS: Array<{
  group: string;
  items: Array<{ key: keyof BillingModeThemeConfig; label: string }>;
}> = [
  {
    group: "Header & Legal Registrations",
    items: [
      { key: "showGstin", label: "Show Company GSTIN" },
      { key: "showClientGstin", label: "Show Client GSTIN" },
      { key: "showCin", label: "Show CIN" },
      { key: "showMsme", label: "Show MSME / Udyam No." },
      { key: "showCertificationBadge", label: "Show ISO / Certification Pill" },
      { key: "showBranchBanner", label: "Show Branch Info Strip" },
    ],
  },
  {
    group: "Cards, QR & Table Columns",
    items: [
      { key: "showPrimaryCategoryCard", label: "Show Primary Category Card" },
      { key: "showQuotationRef", label: "Show Linked Quotation Ref No." },
      { key: "showVerifyQr", label: "Show Scan & Verify QR" },
      { key: "showHsnColumn", label: "Show Separate HSN/SAC Column" },
      { key: "showTaxColumn", label: "Show GST / Taxes Column" },
      { key: "showAmountInWords", label: "Show Total Amount In Words" },
      { key: "showSplitSchedule", label: "Show Split Billing Schedule" },
      { key: "showReceiptsTable", label: "Show Recorded Receipts Table" },
    ],
  },
  {
    group: "Payment Details Visibility (Bank vs QR Only)",
    items: [
      { key: "showBankDetails", label: "Show Bank Name, A/C No., IFSC & Holder" },
      { key: "showUpiIdText", label: "Show UPI ID Text Pill" },
      { key: "showPaymentQr", label: "Show Scan-to-Pay QR Image" },
      { key: "showAcceptedMethods", label: "Show Accepted Methods Chips" },
      { key: "showSettlementBadge", label: "Show Settlement Badge Pill" },
    ],
  },
  {
    group: "Terms, Signatures & Footer",
    items: [
      { key: "showTerms", label: "Show Terms & Conditions Box" },
      { key: "showCustomerSignature", label: "Show Customer Signature Line" },
      { key: "showCompanyStamp", label: "Show Company Stamp Image" },
      { key: "showAuthorizedSignature", label: "Show Authorized Signatory Block" },
      { key: "showFooterBar", label: "Show Colored Bottom Footer Bar" },
    ],
  },
];

export function BillingModeStyleEditor({
  modeLabel,
  value,
  onChange,
}: {
  modeLabel: "GST" | "NON_GST";
  value: ModeFieldsDraft;
  onChange: (next: ModeFieldsDraft) => void;
}) {
  const updateTheme = <K extends keyof BillingModeThemeConfig>(key: K, val: BillingModeThemeConfig[K]) => {
    onChange({ ...value, theme: { ...value.theme, [key]: val } });
  };

  return (
    <div className="space-y-5">
      {/* Labels & Prefix */}
      <SectionHeading title={`${modeLabel === "GST" ? "GST Tax Invoice" : "Non-GST Normal Invoice"} Labels & Numbering`} />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <Label required>Invoice Prefix</Label>
          <Input
            value={value.invoicePrefix}
            onChange={(e) => onChange({ ...value, invoicePrefix: e.target.value })}
            placeholder={modeLabel === "GST" ? "INV" : "NG"}
            className="font-mono uppercase"
          />
        </div>
        <div>
          <Label required>Header Document Title</Label>
          <Input
            value={value.theme.documentTitle}
            onChange={(e) => updateTheme("documentTitle", e.target.value)}
            placeholder={modeLabel === "GST" ? "TAX INVOICE" : "NORMAL INVOICE"}
          />
        </div>
        <div>
          <Label>Scheme Label</Label>
          <Input
            value={value.theme.schemeLabel}
            onChange={(e) => updateTheme("schemeLabel", e.target.value)}
            placeholder={modeLabel === "GST" ? "Tax Invoice" : "Normal Invoice"}
          />
        </div>
        <div>
          <Label>Payment Card Heading</Label>
          <Input
            value={value.theme.paymentSectionTitle}
            onChange={(e) => updateTheme("paymentSectionTitle", e.target.value)}
            placeholder={modeLabel === "GST" ? "BANK & UPI PAYMENT DETAILS" : "UPI PAYMENT DETAILS"}
          />
        </div>
        <div>
          <Label>Settlement Badge</Label>
          <Input
            value={value.theme.settlementBadgeText}
            onChange={(e) => updateTheme("settlementBadgeText", e.target.value)}
            placeholder="Instant Settlement"
          />
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <Label>Accepted Payment Method Chips (comma-separated)</Label>
          <Input
            value={value.theme.acceptedMethods.join(", ")}
            onChange={(e) =>
              updateTheme(
                "acceptedMethods",
                e.target.value
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean)
              )
            }
            placeholder="GPay, PhonePe, Paytm, NEFT/IMPS"
          />
        </div>
      </div>

      {/* Independent Color Palette */}
      <SectionHeading
        title="Color Theme & Presets"
        right={
          <div className="flex flex-wrap gap-1.5">
            {BILLING_COLOR_PRESETS.map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() =>
                  onChange({
                    ...value,
                    theme: {
                      ...value.theme,
                      primaryHex: preset.primaryHex,
                      softBgHex: preset.softBgHex,
                      borderTintHex: preset.borderTintHex,
                      badgeAccentHex: preset.badgeAccentHex,
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-sm border border-border bg-surface hover:border-primary text-[10.5px] font-semibold cursor-pointer"
              >
                <span className="w-3 h-3 rounded-full border border-black/15" style={{ backgroundColor: preset.primaryHex }} />
                {preset.name}
              </button>
            ))}
          </div>
        }
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { key: "primaryHex" as const, label: "Primary Color (Header / Table / Pill)" },
          { key: "softBgHex" as const, label: "Soft Card Background Tint" },
          { key: "borderTintHex" as const, label: "Card Border Tint" },
          { key: "badgeAccentHex" as const, label: "Certification Pill Accent" },
        ].map((c) => (
          <div key={c.key}>
            <Label className="inline-flex items-center gap-1"><Palette size={11} /> {c.label}</Label>
            <div className="flex gap-2">
              <input
                type="color"
                value={value.theme[c.key]}
                onChange={(e) => updateTheme(c.key, e.target.value)}
                className="h-9 w-11 border border-border rounded-sm p-0.5 cursor-pointer shrink-0"
              />
              <Input
                value={value.theme[c.key]}
                onChange={(e) => updateTheme(c.key, e.target.value)}
                className="font-mono"
              />
            </div>
          </div>
        ))}
      </div>

      {/* Bank & UPI Details for this Mode */}
      <SectionHeading title={`${modeLabel === "GST" ? "GST" : "Non-GST"} Bank Account & UPI Details`} />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div><Label>Bank Name</Label><Input value={value.bankName} onChange={(e) => onChange({ ...value, bankName: e.target.value })} placeholder="e.g. Union Bank Of India" /></div>
        <div><Label>Account Holder Name</Label><Input value={value.accountHolderName} onChange={(e) => onChange({ ...value, accountHolderName: e.target.value })} placeholder="Legal Entity / Proprietor Name" /></div>
        <div><Label>Account Number</Label><Input value={value.accountNumber} onChange={(e) => onChange({ ...value, accountNumber: e.target.value })} className="font-mono" placeholder="Account number" /></div>
        <div><Label>IFSC Code</Label><Input value={value.ifscCode} onChange={(e) => onChange({ ...value, ifscCode: e.target.value })} className="font-mono uppercase" placeholder="e.g. UBIN0913031" /></div>
        <div><Label>Bank Branch</Label><Input value={value.bankBranchName} onChange={(e) => onChange({ ...value, bankBranchName: e.target.value })} placeholder="Branch name" /></div>
        <div><Label>UPI ID</Label><Input value={value.upiId} onChange={(e) => onChange({ ...value, upiId: e.target.value })} className="font-mono" placeholder="e.g. business@upi" /></div>
      </div>

      {/* Field Visibility Checkboxes */}
      <SectionHeading title="Field Visibility Controls (Choose Exactly What Appears on This Invoice Type)" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {VISIBILITY_GROUPS.map((grp) => (
          <div key={grp.group} className="p-3 rounded-sm border border-border bg-muted/25 space-y-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-primary">{grp.group}</p>
            <div className="space-y-1.5">
              {grp.items.map((item) => (
                <label key={item.key} className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(value.theme[item.key])}
                    onChange={(e) => updateTheme(item.key, e.target.checked as never)}
                    className="accent-primary h-3.5 w-3.5 cursor-pointer"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Terms & Conditions */}
      <SectionHeading title="Terms & Conditions (One Point Per Line)" />
      <Textarea
        rows={5}
        value={value.termsAndConditions}
        onChange={(e) => onChange({ ...value, termsAndConditions: e.target.value })}
        placeholder={"1. E.& O.E.\n2. Total payment due to be paid within due date.\n3. Please include invoice number in payment notes."}
      />
    </div>
  );
}
