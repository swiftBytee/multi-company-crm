"use client";

import { CheckCircle2, Clock, DollarSign, Download, ShieldCheck } from "lucide-react";
import { KpiCard } from "@/common/components/KpiCard";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Button } from "@/common/components/ui/button";
import { downloadCsv } from "@/common/utility/csvExport";
import type { CommissionsPayoutReport } from "../hooks/useReports";

export function CommissionsReportTab({ data }: { data?: CommissionsPayoutReport }) {
  const s = data?.summary;
  const entries = data?.entries ?? [];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard icon={Clock} colorClass="bg-gradient-to-br from-amber-500 to-orange-600" value={`₹${((s?.pendingCompletion ?? 0) + (s?.awaitingPayment ?? 0)).toLocaleString("en-IN")}`} label="Held / Awaiting Pay" badgeTone="amber" />
        <KpiCard icon={ShieldCheck} colorClass="bg-gradient-to-br from-blue-500 to-indigo-600" value={`₹${((s?.eligible ?? 0) + (s?.approved ?? 0)).toLocaleString("en-IN")}`} label="Eligible for Payout" badgeTone="blue" />
        <KpiCard icon={CheckCircle2} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={`₹${(s?.paid ?? 0).toLocaleString("en-IN")}`} label="Paid Out" badgeTone="emerald" />
        <KpiCard icon={DollarSign} colorClass="bg-gradient-to-br from-rose-500 to-pink-600" value={`₹${(s?.forfeitedOrCancelled ?? 0).toLocaleString("en-IN")}`} label="Forfeited / Cancelled" badgeTone="rose" />
      </div>

      <div className="card-3d overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <h2 className="text-sm font-extrabold">Commission &amp; Referral Ledger ({entries.length})</h2>
          <Button
            size="sm"
            variant="secondary"
            disabled={entries.length === 0}
            onClick={() =>
              downloadCsv(
                "saampark-commissions-report.csv",
                [
                  { key: "userName", label: "Earner" },
                  { key: "sourceType", label: "Source" },
                  { key: "roleLabel", label: "Role" },
                  { key: "ref", label: "Reference" },
                  { key: "basisAmount", label: "Grand Total Basis" },
                  { key: "rateApplied", label: "Rate" },
                  { key: "earnedAmount", label: "Earned" },
                  { key: "status", label: "Status" },
                ],
                entries
              )
            }
          >
            <Download size={13} /> Export CSV
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Earner</th><th className="p-2.5 text-left">Source / Ref</th><th className="p-2.5 text-right">Basis</th><th className="p-2.5 text-right">Earned</th><th className="p-2.5 text-center">Status</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {entries.map((e) => (
                <tr key={e.id}><td className="p-2.5 font-bold">{e.userName} <span className="font-normal text-muted-foreground">({e.roleLabel})</span></td><td className="p-2.5 font-mono">{e.sourceType} • {e.ref}</td><td className="p-2.5 text-right">₹{e.basisAmount.toLocaleString("en-IN")} ({e.rateApplied}%)</td><td className="p-2.5 text-right font-extrabold text-emerald-600">₹{e.earnedAmount.toLocaleString("en-IN")}</td><td className="p-2.5 text-center"><StatusBadge status={e.status} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
