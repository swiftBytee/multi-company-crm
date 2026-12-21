"use client";

import * as React from "react";
import { Copy, ExternalLink, Printer, Send } from "lucide-react";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { DocumentPreviewSkeleton } from "@/common/components/Skeleton";
import { Button } from "@/common/components/ui/button";
import { printHtmlDocument } from "@/common/utility/printHtml";
import { resolveBillingThemeConfig, type BillingProfileFull } from "@/features/invoices/constants/billingThemeDefaults";
import { buildInvoicePrintHtml, InvoiceDocumentView } from "@/features/invoices/components/InvoiceDocumentView";
import type { InvoiceRecord } from "@/features/invoices/schemas/invoice.schema";
import { useQuotationById, useSendQuotationEmail } from "../hooks/useQuotations";

export function QuotationPreviewModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: q, isLoading } = useQuotationById(id);
  const sendMut = useSendQuotationEmail();

  const handleSend = async () => {
    if (!q) return;
    try { await sendMut.mutateAsync(q.id); toast.success("Proposal emailed with public acceptance link"); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Email send failed"); }
  };

  const copyActionLink = () => {
    if (!q) return;
    navigator.clipboard?.writeText(`${window.location.origin}/proposals/${q.publicActionToken}`);
    toast.success("Public proposal link copied");
  };

  const adapted = React.useMemo(() => {
    if (!q) return null;
    const raw = q as unknown as {
      billingProfile?: Partial<BillingProfileFull> | null;
      branch?: InvoiceRecord["branch"];
      subBranch?: InvoiceRecord["subBranch"];
      client?: InvoiceRecord["client"];
      lead?: { id: string; businessName: string; phone?: string | null; email?: string | null; address?: string | null; city?: string | null; state?: string | null; pincode?: string | null; gstin?: string | null } | null;
      createdAt?: string; subtotal?: number | string; discountAmount?: number | string; taxTotal?: number | string; termsNotes?: string | null;
      items: Array<{ id: string; description: string; durationCycles: number; unitPrice: number | string; gstRate?: number | string; lineTotal: number | string; service?: { id: string; name: string; hsnSacCode?: string | null; category?: { name: string } | null } | null }>;
    };
    const isGst = q.billingType === "GST";
    const baseTheme = resolveBillingThemeConfig(isGst, isGst ? raw.billingProfile?.gstThemeConfigJson : raw.billingProfile?.nonGstThemeConfigJson);
    const quoteTheme = { ...baseTheme, documentTitle: q.docType === "ESTIMATE" ? "ESTIMATE" : "QUOTATION", schemeLabel: q.docType === "ESTIMATE" ? "Project Estimate" : isGst ? "GST Proposal" : "Commercial Proposal", showSplitSchedule: false, showReceiptsTable: false };
    const taxTotal = Number(raw.taxTotal || 0);
    const party = raw.client ? raw.client : raw.lead ? { id: raw.lead.id, companyName: raw.lead.businessName, phone: raw.lead.phone, email: raw.lead.email, billingAddress: raw.lead.address, city: raw.lead.city, state: raw.lead.state, pincode: raw.lead.pincode, gstin: raw.lead.gstin } : null;

    const record: InvoiceRecord = {
      id: q.id, sourceType: "QUOTATION", billingType: q.billingType, invoiceNo: q.quotationNo,
      invoiceDate: raw.createdAt || new Date().toISOString(), dueDate: q.validUntil,
      subtotal: raw.subtotal ?? q.grandTotal, discountAmount: raw.discountAmount ?? 0,
      cgstAmount: isGst ? taxTotal / 2 : 0, sgstAmount: isGst ? taxTotal / 2 : 0, igstAmount: 0, roundOffAmount: 0,
      grandTotal: q.grandTotal, amountPaid: 0, balanceDue: q.grandTotal, status: q.status,
      publicVerifyToken: q.publicVerifyToken, isReferred: false, externalReferrerName: null, referralCommissionAmount: null, referralCommissionStatus: "NOT_APPLICABLE",
      notes: raw.termsNotes ?? null, branch: raw.branch ?? null, subBranch: raw.subBranch ?? null, client: party, billingProfile: raw.billingProfile ?? null,
      qrDataUrl: q.qrDataUrl, verifyUrl: q.verifyUrl,
      items: (raw.items ?? []).map((it) => {
        const lineTot = Number(it.lineTotal || 0);
        const gstR = isGst ? Number(it.gstRate || 0) : 0;
        const taxable = gstR > 0 ? lineTot / (1 + gstR / 100) : lineTot;
        const itemTax = Math.max(0, lineTot - taxable);
        return { id: it.id, itemType: "SERVICE", description: it.description, hsnSacCode: it.service?.hsnSacCode || null, quantity: Math.max(1, it.durationCycles || 1), unitRate: Number(it.unitPrice || 0), taxableAmount: taxable, gstRate: gstR, cgstAmount: itemTax / 2, sgstAmount: itemTax / 2, igstAmount: 0, totalAmount: lineTot, service: it.service ?? null };
      }),
    };
    return { record, quoteTheme };
  }, [q]);

  return (
    <AppPopup
      visible={Boolean(id)}
      onClose={onClose}
      title={q ? `${q.docType} — ${q.quotationNo}` : "Proposal Preview"}
      subtitle="Styled dynamically from your Billing Design Studio with QR authenticity & client acceptance link."
      size="xl"
      footer={
        q && adapted ? (
          <>
            <Button variant="secondary" size="sm" onClick={copyActionLink}><Copy size={13} /> Copy Client Link</Button>
            <Button variant="secondary" size="sm" onClick={() => window.open(`/proposals/${encodeURIComponent(q.publicActionToken)}`, "_blank", "noopener,noreferrer")}><ExternalLink size={13} /> Open Client Page</Button>
            <Button variant="secondary" size="sm" onClick={handleSend} isLoading={sendMut.isPending}><Send size={13} /> Email Proposal</Button>
            <Button size="sm" onClick={() => printHtmlDocument(buildInvoicePrintHtml(adapted.record, adapted.quoteTheme), `${q.docType}-${q.quotationNo}`)}><Printer size={13} /> Print A4 / Save PDF</Button>
          </>
        ) : undefined
      }
    >
      {isLoading || !adapted ? <DocumentPreviewSkeleton /> : <InvoiceDocumentView invoice={adapted.record} themeOverride={adapted.quoteTheme} />}
    </AppPopup>
  );
}
