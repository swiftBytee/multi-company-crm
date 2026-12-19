"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { DollarSign, FolderKanban, ShieldCheck, Wallet } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { KpiCard } from "@/common/components/KpiCard";
import { Tabs } from "@/common/components/Tabs";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/common/components/ui/card";

interface UserProfileData {
  user: { id: string; fullName: string; email: string; employeeProfile?: { employeeCode: string; employeeCategory: string; workMode: string } | null; partnerProfile?: { partnerCode: string } | null };
  earningSummary: { totalProjected: number; awaitingClientPayment: number; eligible: number; paid: number; forfeitedUnassigned: number };
  projectAssignments: Array<{ id: string; roleInProj: string | null; isActive: boolean; unassignedReason: string | null; project: { projectCode: string; title: string; status: string } }>;
  earnings: Array<{ id: string; sourceType: string; roleLabel: string; earnedAmount: number; status: string }>;
}

export function UserProfile360({ userId }: { userId: string }) {
  const [tab, setTab] = React.useState("earnings");
  const { data, isLoading, error } = useQuery({
    queryKey: ["user-360", userId],
    queryFn: async () => (await apiClient.get<UserProfileData>(`/api/profiles/users/${userId}`)).data,
  });

  if (isLoading) return <p className="text-xs text-muted-foreground p-6">Loading 360° user profile...</p>;
  if (error || !data) return <p className="text-xs text-danger p-6">{error instanceof Error ? error.message : "User not found"}</p>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold tracking-tight">{data.user.fullName}</h1>
        <p className="text-xs text-muted-foreground">
          {data.user.email}
          {data.user.employeeProfile ? ` • ${data.user.employeeProfile.employeeCode} (${data.user.employeeProfile.employeeCategory})` : ""}
          {data.user.partnerProfile ? ` • Partner ${data.user.partnerProfile.partnerCode}` : ""}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard icon={DollarSign} colorClass="bg-gradient-to-br from-blue-600 to-indigo-600" value={`₹${data.earningSummary.totalProjected.toLocaleString("en-IN")}`} label="Projected" />
        <KpiCard icon={Wallet} colorClass="bg-gradient-to-br from-amber-500 to-orange-600" value={`₹${data.earningSummary.awaitingClientPayment.toLocaleString("en-IN")}`} label="Awaiting Payment" />
        <KpiCard icon={ShieldCheck} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={`₹${data.earningSummary.eligible.toLocaleString("en-IN")}`} label="Eligible" />
        <KpiCard icon={FolderKanban} colorClass="bg-gradient-to-br from-violet-500 to-purple-600" value={`₹${data.earningSummary.paid.toLocaleString("en-IN")}`} label="Paid Out" />
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "earnings", label: `Earnings (${data.earnings.length})` },
          { id: "projects", label: `Projects (${data.projectAssignments.length})` },
        ]}
      />

      {tab === "earnings" && (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Source</th><th className="p-2.5 text-left">Role</th><th className="p-2.5 text-right">Amount</th><th className="p-2.5 text-center">Status</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {data.earnings.map((e) => <tr key={e.id}><td className="p-2.5 font-semibold">{e.sourceType}</td><td className="p-2.5">{e.roleLabel}</td><td className="p-2.5 text-right">₹{Number(e.earnedAmount).toLocaleString("en-IN")}</td><td className="p-2.5 text-center"><StatusBadge status={e.status} /></td></tr>)}
            </tbody>
          </table>
        </div>
      )}

      {tab === "projects" && (
        <div className="space-y-2">
          {data.projectAssignments.map((a) => (
            <Card key={a.id}>
              <CardHeader><CardTitle>{a.project.projectCode} — {a.project.title}</CardTitle><StatusBadge status={a.isActive ? "ACTIVE" : "INACTIVE"} label={a.isActive ? "Assigned" : "Unassigned"} /></CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Role: {a.roleInProj || "—"} {a.unassignedReason ? `• Reason: ${a.unassignedReason}` : ""}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
