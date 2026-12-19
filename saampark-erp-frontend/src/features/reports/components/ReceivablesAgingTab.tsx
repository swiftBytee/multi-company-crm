"use client";

import Link from "next/link";
import { AlertTriangle, Clock, Download } from "lucide-react";
import { KpiCard } from "@/common/components/KpiCard";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { downloadCsv } from "@/common/utility/csvExport";
import type { ReceivablesAgingReport } from "../hooks/useReports";

export function ReceivablesAgingTab({ data, isLoading }: { data?: ReceivablesAgingReport; isLoading: boolean }) {
  const b = data?.buckets;
  const rows = data?.rows ?? [];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard icon={Clock} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={`₹${(b?.current ?? 0).toLocaleString("en-IN")}`} label="Current (Not Overdue)" badgeTone="emerald" />
        <KpiCard icon={Clock} colorClass="bg-gradient-to-br from-blue-500 to-indigo-600" value={`₹${(b?.days1To30 ?? 0).toLocaleString("en-IN")}`} label="1–30 Days Overdue" badgeTone="blue" />
        <KpiCard icon={AlertTriangle} colorClass="bg-gradient-to-br from-amber-500 to-orange-600" value={`₹${((b?.days31To60 ?? 0) + (b?.days61To90 ?? 0)).toLocaleString("en-IN")}`} label="31–90 Days Overdue" badgeTone="amber" />
        <KpiCard icon={AlertTriangle} colorClass="bg-gradient-to-br from-rose-500 to-pink-600" value={`₹${(b?.days90Plus ?? 0).toLocaleString("en-IN")}`} label="90+ Days Critical" badgeText={`Total Due: ₹${(b?.totalDue ?? 0).toLocaleString("en-IN")}`} badgeTone="rose" />
      </div>

      <div className="card-3d overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <h2 className="text-sm font-extrabold">Overdue &amp; Pending Receivables ({rows.length})</h2>
          <Button
            size="sm"
            variant="secondary"
            disabled={rows.length === 0}
            onClick={() =>
              downloadCsv(
                "saampark-receivables-aging.csv",
                [
                  { key: "invoiceNo", label: "Invoice No" },
                  { key: "clientName", label: "Client" },
                  { key: "phone", label: "Phone" },
                  { key: "dueDate", label: "Due Date" },
                  { key: "daysOverdue", label: "Days Overdue" },
                  { key: "bucket", label: "Bucket" },
                  { key: "balanceDue", label: "Balance Due" },
                ],
                rows
              )
            }
          >
            <Download size={13} /> Export CSV
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border">
              <tr><th className="p-2.5 text-left">Invoice</th><th className="p-2.5 text-left">Client</th><th className="p-2.5 text-left">Due Date</th><th className="p-2.5 text-center">Aging</th><th className="p-2.5 text-right">Balance Due</th></tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {isLoading ? <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Loading...</td></tr> : rows.length === 0 ? <tr><td colSpan={5} className="p-6 text-center text-emerald-600 font-semibold">Zero overdue receivables!</td></tr> : rows.map((r) => (
                <tr key={r.id}>
                  <td className="p-2.5 font-mono font-bold">{r.invoiceNo}</td>
                  <td className="p-2.5"><Link href={`/clients/${r.clientId}`} className="font-bold text-primary hover:underline">{r.clientName}</Link><p className="text-[11px] text-muted-foreground">{r.phone}</p></td>
                  <td className="p-2.5 font-mono">{String(r.dueDate).slice(0, 10)}</td>
                  <td className="p-2.5 text-center"><Badge tone={r.daysOverdue > 30 ? "rose" : r.daysOverdue > 0 ? "amber" : "emerald"}>{r.daysOverdue > 0 ? `${r.daysOverdue}d overdue` : "Current"}</Badge></td>
                  <td className="p-2.5 text-right font-extrabold text-rose-600">₹{r.balanceDue.toLocaleString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
