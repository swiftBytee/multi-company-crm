"use client";

import { MapPin, Target, Trophy, Users } from "lucide-react";
import { KpiCard } from "@/common/components/KpiCard";
import type { SalesFunnelReport } from "../hooks/useReports";

export function SalesFunnelTab({ data }: { data?: SalesFunnelReport }) {
  const s = data?.summary;
  const maxStage = Math.max(1, ...(data?.byStage ?? []).map((x) => x.count));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard icon={Target} colorClass="bg-gradient-to-br from-blue-500 to-indigo-600" value={s?.totalLeads ?? 0} label="Total Leads" badgeText={`${s?.lockedCount ?? 0} Locked`} badgeTone="blue" />
        <KpiCard icon={Trophy} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={`${s?.winRatePercent ?? 0}%`} label="Win Rate" badgeText={`${s?.wonCount ?? 0} Won / ${s?.lostCount ?? 0} Lost`} badgeTone="emerald" />
        <KpiCard icon={Users} colorClass="bg-gradient-to-br from-violet-500 to-purple-600" value={s?.convertedCount ?? 0} label="Converted to Clients" badgeTone="purple" />
        <KpiCard icon={MapPin} colorClass="bg-gradient-to-br from-amber-500 to-orange-600" value={s?.totalFieldVisits ?? 0} label="Field Sales Visits" badgeText={`${s?.positiveVisits ?? 0} Positive`} badgeTone="amber" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card-3d p-5 space-y-3">
          <h3 className="text-sm font-extrabold">Leads by Pipeline Stage</h3>
          {(data?.byStage ?? []).length === 0 ? <p className="text-xs text-muted-foreground">No leads yet.</p> : (data?.byStage ?? []).map((st) => (
            <div key={st.status} className="space-y-1">
              <div className="flex justify-between text-xs font-semibold">
                <span>{st.status.replaceAll("_", " ")}</span>
                <span>{st.count} leads • ₹{st.estimatedValue.toLocaleString("en-IN")}</span>
              </div>
              <div className="h-2.5 rounded-sm bar-groove-3d overflow-hidden">
                <div style={{ width: `${Math.round((st.count / maxStage) * 100)}%` }} className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 bar-fill-3d" />
              </div>
            </div>
          ))}
        </div>

        <div className="card-3d p-5 space-y-3">
          <h3 className="text-sm font-extrabold">Lead Source Performance</h3>
          {(data?.bySource ?? []).length === 0 ? <p className="text-xs text-muted-foreground">No sources logged.</p> : (data?.bySource ?? []).map((sr) => (
            <div key={sr.source} className="flex items-center justify-between border-b border-border/60 pb-2 text-xs">
              <span className="font-bold">{sr.source}</span>
              <span className="text-muted-foreground">{sr.count} leads • <strong className="text-emerald-600">{sr.wonCount} Won</strong></span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
