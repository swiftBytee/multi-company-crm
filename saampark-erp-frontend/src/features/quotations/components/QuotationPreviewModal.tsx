"use client";

import { Copy, Printer, Send } from "lucide-react";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Button } from "@/common/components/ui/button";
import { useQuotationById, useSendQuotationEmail } from "../hooks/useQuotations";

export function QuotationPreviewModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: q, isLoading } = useQuotationById(id);
  const sendMut = useSendQuotationEmail();

  const handleSend = async () => {
    if (!q) return;
    try {
      await sendMut.mutateAsync(q.id);
      toast.success("Proposal emailed with public acceptance link");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Email send failed");
    }
  };

  const copyActionLink = () => {
    if (!q) return;
    const url = `${window.location.origin}/proposals/${q.publicActionToken}`;
    navigator.clipboard?.writeText(url);
    toast.success("Public proposal link copied");
  };

  return (
    <AppPopup
      visible={Boolean(id)}
      onClose={onClose}
      title={q ? `${q.docType} — ${q.quotationNo}` : "Preview"}
      size="xl"
      footer={
        q ? (
          <>
            <Button variant="secondary" size="sm" onClick={copyActionLink}><Copy size={13} /> Copy Client Link</Button>
            <Button variant="secondary" size="sm" onClick={handleSend} isLoading={sendMut.isPending}><Send size={13} /> Email Client</Button>
            <Button size="sm" onClick={() => window.print()}><Printer size={13} /> Print A4</Button>
          </>
        ) : undefined
      }
    >
      {isLoading || !q ? (
        <p className="text-xs text-muted-foreground py-8 text-center">Loading document...</p>
      ) : (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
            <div>
              <h2 className="text-base font-extrabold">{q.docType} • {q.quotationNo}</h2>
              <p className="text-xs text-muted-foreground">
                For: <strong className="text-foreground">{q.client?.companyName || q.lead?.businessName || "—"}</strong> • Valid Until: {String(q.validUntil).slice(0, 10)}
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <StatusBadge status={q.status} />
                <StatusBadge status={q.billingType} />
              </div>
            </div>
            {q.qrDataUrl && (
              <div className="text-center shrink-0">
                <img src={q.qrDataUrl} alt="Verify QR" className="w-20 h-20 border border-border rounded-sm bg-white p-1" />
                <p className="text-[9px] text-muted-foreground mt-0.5">Scan to Verify</p>
              </div>
            )}
          </div>

          <div className="border border-border rounded-sm overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted border-b border-border">
                <tr>
                  <th className="p-2 text-left">Description</th>
                  <th className="p-2 text-right">Cycles</th>
                  <th className="p-2 text-right">Rate</th>
                  <th className="p-2 text-right">GST %</th>
                  <th className="p-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {q.items.map((it) => (
                  <tr key={it.id}>
                    <td className="p-2">{it.description}</td>
                    <td className="p-2 text-right">{it.durationCycles}</td>
                    <td className="p-2 text-right">₹{Number(it.unitPrice).toLocaleString("en-IN")}</td>
                    <td className="p-2 text-right">{Number(it.gstRate)}%</td>
                    <td className="p-2 text-right font-semibold">₹{Number(it.lineTotal).toLocaleString("en-IN")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <div className="w-64 space-y-1 text-xs">
              <div className="flex justify-between"><span>Subtotal</span><span>₹{Number(q.subtotal).toLocaleString("en-IN")}</span></div>
              <div className="flex justify-between"><span>Discount</span><span>-₹{Number(q.discountAmount).toLocaleString("en-IN")}</span></div>
              <div className="flex justify-between"><span>Tax</span><span>₹{Number(q.taxAmount).toLocaleString("en-IN")}</span></div>
              <div className="flex justify-between font-extrabold text-sm pt-1 border-t border-border">
                <span>Grand Total</span><span>₹{Number(q.grandTotal).toLocaleString("en-IN")}</span>
              </div>
            </div>
          </div>

          {q.termsNotes && (
            <div className="p-3 bg-muted/40 border border-border rounded-sm text-xs">
              <p className="font-bold mb-1">Terms &amp; Notes</p>
              <p className="text-muted-foreground whitespace-pre-line">{q.termsNotes}</p>
            </div>
          )}
        </div>
      )}
    </AppPopup>
  );
}
