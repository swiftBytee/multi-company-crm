"use client";

import { ExternalLink, Printer } from "lucide-react";
import { AppPopup } from "@/common/components/AppPopup";
import { DocumentPreviewSkeleton } from "@/common/components/Skeleton";
import { Button } from "@/common/components/ui/button";
import { printHtmlDocument } from "@/common/utility/printHtml";
import { useInvoiceById } from "../hooks/useInvoices";
import { buildInvoicePrintHtml, InvoiceDocumentView } from "./InvoiceDocumentView";

export function InvoicePrintModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: inv, isLoading } = useInvoiceById(id);
  const isGst = inv?.billingType === "GST";

  const handlePrint = () => {
    if (!inv) return;
    printHtmlDocument(buildInvoicePrintHtml(inv), `Invoice-${inv.invoiceNo}`);
  };

  return (
    <AppPopup
      visible={Boolean(id)}
      onClose={onClose}
      title={inv ? `${isGst ? "GST Tax Invoice" : "Normal Invoice (Non-GST)"} — ${inv.invoiceNo}` : "Invoice Preview"}
      subtitle="Styled dynamically from your Billing Design Studio profile (separate GST & Non-GST colors, bank visibility, QR & signature)."
      size="xl"
      footer={
        inv ? (
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => window.open(`/public/verify?token=${encodeURIComponent(inv.publicVerifyToken)}`, "_blank", "noopener,noreferrer")}
            >
              <ExternalLink size={13} /> Open Public Verify
            </Button>
            <Button size="sm" onClick={handlePrint}>
              <Printer size={13} /> Print A4 / Save PDF
            </Button>
          </>
        ) : undefined
      }
    >
      {isLoading || !inv ? (
        <DocumentPreviewSkeleton />
      ) : (
        <InvoiceDocumentView invoice={inv} />
      )}
    </AppPopup>
  );
}
