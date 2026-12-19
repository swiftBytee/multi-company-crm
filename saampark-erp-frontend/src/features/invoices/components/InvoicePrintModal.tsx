"use client";

import { Printer } from "lucide-react";
import { AppPopup } from "@/common/components/AppPopup";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Button } from "@/common/components/ui/button";
import { resolveUploadUrl } from "@/common/utility/apiClient";
import { useInvoiceById } from "../hooks/useInvoices";

export function InvoicePrintModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: inv, isLoading } = useInvoiceById(id);
  const isGst = inv?.billingType === "GST";
  const bp = inv?.billingProfile;

  const bankName = isGst ? bp?.gstBankName : bp?.nonGstBankName;
  const accHolder = isGst ? bp?.gstAccountHolderName : bp?.nonGstAccountHolderName;
  const accNo = isGst ? bp?.gstAccountNumber : bp?.nonGstAccountNumber;
  const ifsc = isGst ? bp?.gstIfscCode : bp?.nonGstIfscCode;
  const upi = isGst ? bp?.gstUpiId : bp?.nonGstUpiId;
  const payQr = isGst ? bp?.gstPaymentQrUrl : bp?.nonGstPaymentQrUrl;

  // Merge custom invoice paymentScheduleJson OR linked subscription PaymentInstallments
  const splitScheduleRows =
    inv?.paymentScheduleJson && inv.paymentScheduleJson.length > 0
      ? inv.paymentScheduleJson.map((s) => ({
          key: `sched-${s.installmentNo}`,
          no: s.installmentNo,
          label: s.label,
          dueDate: s.dueDate,
          amount: Number(s.amount),
          paidAmount: Number(s.paidAmount || 0),
          status: s.status,
        }))
      : (inv?.installments ?? []).map((ins) => ({
          key: ins.id,
          no: ins.installmentNo,
          label: ins.label,
          dueDate: String(ins.dueDate).slice(0, 10),
          amount: Number(ins.totalAmount),
          paidAmount: Number(ins.paidAmount),
          status: ins.status,
        }));

  const receipts = inv?.receipts ?? [];

  return (
    <AppPopup
      visible={Boolean(id)}
      onClose={onClose}
      title={inv ? `${isGst ? "GST Tax Invoice" : "Bill of Supply (Non-GST)"} — ${inv.invoiceNo}` : "Invoice Preview"}
      size="xl"
      footer={
        <Button size="sm" onClick={() => window.print()} disabled={!inv}>
          <Printer size={13} /> Print / Save A4 PDF
        </Button>
      }
    >
      {isLoading || !inv ? (
        <p className="text-xs text-muted-foreground py-8 text-center">Loading invoice...</p>
      ) : (
        <div className="space-y-4 text-xs">
          <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
            <div className="space-y-1">
              {bp?.invoiceLogoUrl && (
                <img src={resolveUploadUrl(bp.invoiceLogoUrl)} alt="Logo" className="h-10 object-contain mb-1" />
              )}
              <h2 className="text-base font-extrabold">{bp?.billingEntityName || "Saampark Technology & Research PVT LTD"}</h2>
              <p className="text-muted-foreground">{bp?.addressLine}</p>
              {isGst && bp?.gstin && <p className="font-mono font-semibold">GSTIN: {bp.gstin}</p>}
            </div>
            <div className="text-right space-y-1">
              <p className="text-sm font-extrabold uppercase">{isGst ? "TAX INVOICE" : "BILL OF SUPPLY"}</p>
              <p className="font-mono font-bold text-primary">{inv.invoiceNo}</p>
              {(inv.project || inv.engagement || inv.quotation || inv.legalRecord) && (
                <p className="text-[10.5px] font-semibold text-foreground">
                  Ref:{" "}
                  {inv.project
                    ? `${inv.project.projectCode} (${inv.project.title})`
                    : inv.engagement
                      ? inv.engagement.engagementCode
                      : inv.quotation
                        ? inv.quotation.quotationNo
                        : inv.legalRecord?.recordCode}
                </p>
              )}
              <p className="text-muted-foreground">Date: {String(inv.invoiceDate).slice(0, 10)} • Due: {String(inv.dueDate).slice(0, 10)}</p>
              <StatusBadge status={inv.status} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-muted/30 border border-border rounded-sm">
            <div>
              <p className="text-[10px] font-bold uppercase text-muted-foreground">Bill To</p>
              <p className="font-bold text-sm">{inv.client?.companyName}</p>
              <p className="text-muted-foreground">{inv.client?.billingAddress || [inv.client?.city, inv.client?.state, inv.client?.pincode].filter(Boolean).join(", ")}</p>
              {inv.client?.gstin && <p className="font-mono">GSTIN: {inv.client.gstin}</p>}
            </div>
            <div className="sm:text-right">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">Payment Summary</p>
              <p>Grand Total: <strong>₹{Number(inv.grandTotal).toLocaleString("en-IN")}</strong></p>
              <p>Paid: <strong className="text-emerald-600">₹{Number(inv.amountPaid).toLocaleString("en-IN")}</strong></p>
              <p>Balance Due: <strong className="text-rose-600">₹{Number(inv.balanceDue).toLocaleString("en-IN")}</strong></p>
            </div>
          </div>

          {/* Line Items */}
          <div className="border border-border rounded-sm overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted border-b border-border">
                <tr>
                  <th className="p-2 text-left">Description</th>
                  <th className="p-2 text-left">HSN/SAC</th>
                  <th className="p-2 text-right">Qty</th>
                  <th className="p-2 text-right">Taxable</th>
                  {isGst && <th className="p-2 text-right">GST %</th>}
                  <th className="p-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {inv.items.map((it) => (
                  <tr key={it.id}>
                    <td className="p-2">{it.description}</td>
                    <td className="p-2 font-mono">{it.hsnSacCode || "—"}</td>
                    <td className="p-2 text-right">{it.quantity}</td>
                    <td className="p-2 text-right">₹{Number(it.taxableAmount).toLocaleString("en-IN")}</td>
                    {isGst && <td className="p-2 text-right">{Number(it.gstRate)}%</td>}
                    <td className="p-2 text-right font-semibold">₹{Number(it.totalAmount).toLocaleString("en-IN")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Split Billing / Milestone Payment Schedule Table */}
          {splitScheduleRows.length > 0 && (
            <div className="border border-border rounded-sm overflow-hidden">
              <div className="px-3 py-1.5 bg-blue-50/70 dark:bg-blue-500/10 border-b border-border flex items-center justify-between">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700 dark:text-blue-300">
                  Split Billing / Payment Schedule ({splitScheduleRows.length} Milestones)
                </p>
              </div>
              <table className="w-full text-xs">
                <thead className="bg-muted/70 border-b border-border">
                  <tr>
                    <th className="p-2 text-left">#</th>
                    <th className="p-2 text-left">Milestone / Installment</th>
                    <th className="p-2 text-left">Due Date</th>
                    <th className="p-2 text-right">Scheduled Amt</th>
                    <th className="p-2 text-right">Paid</th>
                    <th className="p-2 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {splitScheduleRows.map((row) => (
                    <tr key={row.key}>
                      <td className="p-2 font-mono">{row.no}</td>
                      <td className="p-2 font-semibold">{row.label}</td>
                      <td className="p-2 font-mono">{row.dueDate || "—"}</td>
                      <td className="p-2 text-right font-semibold">₹{row.amount.toLocaleString("en-IN")}</td>
                      <td className="p-2 text-right text-emerald-600 font-semibold">₹{row.paidAmount.toLocaleString("en-IN")}</td>
                      <td className="p-2 text-center"><StatusBadge status={row.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Recorded Split / Partial Payment Receipts */}
          {receipts.length > 0 && (
            <div className="border border-border rounded-sm overflow-hidden">
              <div className="px-3 py-1.5 bg-emerald-50/70 dark:bg-emerald-500/10 border-b border-border">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Payment Receipts Recorded ({receipts.length})
                </p>
              </div>
              <table className="w-full text-xs">
                <thead className="bg-muted/70 border-b border-border">
                  <tr>
                    <th className="p-2 text-left">Receipt No</th>
                    <th className="p-2 text-left">Date</th>
                    <th className="p-2 text-left">Mode</th>
                    <th className="p-2 text-left">Ref / Notes</th>
                    <th className="p-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {receipts.map((r) => (
                    <tr key={r.id}>
                      <td className="p-2 font-mono font-bold">{r.receiptNo}</td>
                      <td className="p-2 font-mono">{String(r.paidAt).slice(0, 10)}</td>
                      <td className="p-2 font-semibold">{r.paymentMode}</td>
                      <td className="p-2 text-muted-foreground">{[r.transactionId || r.chequeNo, r.notes].filter(Boolean).join(" • ") || "—"}</td>
                      <td className="p-2 text-right font-extrabold text-emerald-600">₹{Number(r.amount).toLocaleString("en-IN")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-border">
            <div className="space-y-1">
              <p className="font-bold uppercase text-[10px] text-muted-foreground">Bank &amp; UPI ({isGst ? "GST Account" : "Non-GST Account"})</p>
              {bankName && <p>Bank: <strong>{bankName}</strong></p>}
              {accHolder && <p>A/C Holder: {accHolder}</p>}
              {accNo && <p className="font-mono">A/C No: {accNo}</p>}
              {ifsc && <p className="font-mono">IFSC: {ifsc}</p>}
              {upi && <p className="font-mono">UPI: {upi}</p>}
            </div>

            <div className="flex items-center justify-center gap-4">
              {payQr && (
                <div className="text-center">
                  <img src={resolveUploadUrl(payQr)} alt="Pay QR" className="w-20 h-20 border border-border rounded-sm bg-white p-1" />
                  <p className="text-[9px] text-muted-foreground mt-0.5">Scan to Pay</p>
                </div>
              )}
              {inv.qrDataUrl && (
                <div className="text-center">
                  <img src={inv.qrDataUrl} alt="Verify QR" className="w-20 h-20 border border-border rounded-sm bg-white p-1" />
                  <p className="text-[9px] text-muted-foreground mt-0.5">Verify Authenticity</p>
                  {inv.verifyUrl && <p className="text-[8px] font-mono text-muted-foreground max-w-[140px] break-all mt-0.5">{inv.verifyUrl}</p>}
                </div>
              )}
            </div>

            <div className="space-y-1 text-right">
              <div className="flex justify-between"><span>Subtotal</span><span>₹{Number(inv.subtotal).toLocaleString("en-IN")}</span></div>
              {Number(inv.discountAmount) > 0 && (
                <div className="flex justify-between text-emerald-600"><span>Discount</span><span>-₹{Number(inv.discountAmount).toLocaleString("en-IN")}</span></div>
              )}
              {isGst && Number(inv.cgstAmount) > 0 && (
                <>
                  <div className="flex justify-between"><span>CGST</span><span>₹{Number(inv.cgstAmount).toLocaleString("en-IN")}</span></div>
                  <div className="flex justify-between"><span>SGST</span><span>₹{Number(inv.sgstAmount).toLocaleString("en-IN")}</span></div>
                </>
              )}
              {isGst && Number(inv.igstAmount) > 0 && (
                <div className="flex justify-between"><span>IGST</span><span>₹{Number(inv.igstAmount).toLocaleString("en-IN")}</span></div>
              )}
              <div className="flex justify-between font-extrabold text-sm pt-1 border-t border-border">
                <span>Grand Total</span><span>₹{Number(inv.grandTotal).toLocaleString("en-IN")}</span>
              </div>
              {bp?.authorizedSignatory && (
                <p className="text-[10px] text-muted-foreground pt-4">Authorized Signatory: {bp.authorizedSignatory}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </AppPopup>
  );
}
