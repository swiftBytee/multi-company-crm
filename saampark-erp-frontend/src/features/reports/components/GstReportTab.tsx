"use client";

import { Download, DollarSign, FileText, Percent, Receipt } from "lucide-react";
import { KpiCard } from "@/common/components/KpiCard";
import { TableRowsSkeleton } from "@/common/components/Skeleton";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Button } from "@/common/components/ui/button";
import { downloadCsv } from "@/common/utility/csvExport";
import type { GstSummaryReport } from "../hooks/useReports";

export function GstReportTab({ data, isLoading }: { data?: GstSummaryReport; isLoading: boolean }) {
  const t = data?.totals;
  const rows = data?.register ?? [];

  const handleExport = () => {
    downloadCsv(
      "saampark-gst-sales-register.csv",
      [
        { key: "invoiceNo", label: "Invoice No" },
        { key: "invoiceDate", label: "Date" },
        { key: "billingType", label: "Tax Mode" },
        { key: "sourceType", label: "Source" },
        { key: "clientName", label: "Client" },
        { key: "clientGstin", label: "Client GSTIN" },
        { key: "placeOfSupply", label: "POS Code" },
        { key: "subtotal", label: "Taxable" },
        { key: "cgst", label: "CGST" },
        { key: "sgst", label: "SGST" },
        { key: "igst", label: "IGST" },
        { key: "grandTotal", label: "Grand Total" },
        { key: "balanceDue", label: "Due" },
        { key: "status", label: "Status" },
      ],
      rows
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard icon={DollarSign} colorClass="bg-gradient-to-br from-blue-500 to-blue-600" value={`₹${(t?.taxableSubtotal ?? 0).toLocaleString("en-IN")}`} label="Taxable Value" badgeText={`${t?.invoiceCount ?? 0} Invoices`} badgeTone="blue" />
        <KpiCard icon={Percent} colorClass="bg-gradient-to-br from-indigo-500 to-violet-600" value={`₹${(t?.totalTax ?? 0).toLocaleString("en-IN")}`} label="Total GST Liability" badgeText={`CGST ₹${t?.cgstTotal ?? 0} • SGST ₹${t?.sgstTotal ?? 0} • IGST ₹${t?.igstTotal ?? 0}`} badgeTone="purple" />
        <KpiCard icon={Receipt} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={`₹${(t?.gstGrandTotal ?? 0).toLocaleString("en-IN")}`} label="GST Invoiced" badgeText={`${t?.gstCount ?? 0} GST Bills`} badgeTone="emerald" />
        <KpiCard icon={FileText} colorClass="bg-gradient-to-br from-amber-500 to-orange-600" value={`₹${(t?.nonGstGrandTotal ?? 0).toLocaleString("en-IN")}`} label="Non-GST Invoiced" badgeText={`${t?.nonGstCount ?? 0} Bills of Supply`} badgeTone="amber" />
      </div>

      <div className="card-3d overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <h2 className="text-sm font-extrabold">GSTR-1 &amp; Non-GST Sales Register</h2>
          <Button size="sm" variant="secondary" onClick={handleExport} disabled={rows.length === 0}>
            <Download size={13} /> Export CSV
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border">
              <tr>
                <th className="p-2.5 text-left">Invoice</th>
                <th className="p-2.5 text-left">Client &amp; GSTIN</th>
                <th className="p-2.5 text-right">Taxable</th>
                <th className="p-2.5 text-right">CGST</th>
                <th className="p-2.5 text-right">SGST</th>
                <th className="p-2.5 text-right">IGST</th>
                <th className="p-2.5 text-right">Grand Total</th>
                <th className="p-2.5 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {isLoading ? (
                <TableRowsSkeleton rows={5} cols={8} />
              ) : rows.length === 0 ? (
                <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">No invoices in selected period.</td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id}>
                    <td className="p-2.5"><p className="font-mono font-bold">{r.invoiceNo}</p><p className="text-[10.5px] text-muted-foreground">{String(r.invoiceDate).slice(0, 10)} • {r.billingType}</p></td>
                    <td className="p-2.5"><p className="font-semibold">{r.clientName}</p><p className="text-[10.5px] font-mono text-muted-foreground">{r.clientGstin} (POS {r.placeOfSupply})</p></td>
                    <td className="p-2.5 text-right">₹{r.subtotal.toLocaleString("en-IN")}</td>
                    <td className="p-2.5 text-right">₹{r.cgst.toLocaleString("en-IN")}</td>
                    <td className="p-2.5 text-right">₹{r.sgst.toLocaleString("en-IN")}</td>
                    <td className="p-2.5 text-right">₹{r.igst.toLocaleString("en-IN")}</td>
                    <td className="p-2.5 text-right font-extrabold">₹{r.grandTotal.toLocaleString("en-IN")}</td>
                    <td className="p-2.5 text-center"><StatusBadge status={r.status} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
