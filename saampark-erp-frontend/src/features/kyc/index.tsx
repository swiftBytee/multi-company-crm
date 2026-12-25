"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { normalizePaginationMeta } from "@/common/constants/types";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { AlertTriangle, CheckCircle2, Clock, ExternalLink, ShieldCheck, Users } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { DataTable } from "@/common/components/DataTable";
import { KpiCard } from "@/common/components/KpiCard";
import { StatusBadge } from "@/common/components/StatusBadge";
import { UserAvatar } from "@/common/components/UserAvatar";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { UserKycDocumentsPanel } from "@/features/users/components/UserKycDocumentsPanel";

interface KycQueueRow {
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  employeeCode: string | null;
  branchName: string;
  designation: string;
  kycStatus: string;
  kycSelfieUrl: string | null;
  bankVerified: boolean;
  bgvStatus: string;
  panNumber: string | null;
  score: number;
  pendingDocsCount: number;
  verifiedDocsCount: number;
  rejectedDocsCount: number;
  totalDocsCount: number;
}

interface KycQueueResponse {
  kycPayoutPolicy: "SOFT_WARNING" | "HARD_BLOCK";
  summary: { total: number; verified: number; submitted: number; pendingDocs: number; incomplete: number };
  rows: KycQueueRow[];
}

export function KycVerificationQueueIndex() {
  const [inspectUser, setInspectUser] = useState<KycQueueRow | null>(null);
  const tbl = useServerTableState({ defaultLimit: 15 });
  const { data: qRes, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["kyc-review-queue", tbl.queryParams],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await apiClient.get<KycQueueResponse>("/api/kyc/queue", tbl.queryParams);
      return { payload: res.data, meta: normalizePaginationMeta(res.meta, res.data?.rows?.length ?? 0, tbl.page, tbl.limit) };
    },
  });
  const data = qRes?.payload;
  const rows = data?.rows ?? [];
  const s = data?.summary;

  const columns = useMemo<ColumnDef<KycQueueRow>[]>(
    () => [
      {
        accessorKey: "fullName",
        header: "Team Member",
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-[180px]">
              <UserAvatar name={r.fullName} avatarUrl={r.avatarUrl} size="sm" />
              <p className="text-[10.5px] font-mono text-muted-foreground mt-0.5">
                {r.employeeCode || "No Code"} • {r.designation} • {r.branchName}
              </p>
            </div>
          );
        },
      },
      {
        id: "otps",
        header: "Email & Mobile OTP",
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            <Badge tone={row.original.emailVerifiedAt ? "emerald" : "amber"}>
              Email {row.original.emailVerifiedAt ? "✓" : "Pending"}
            </Badge>
            <Badge tone={row.original.phoneVerifiedAt ? "emerald" : "amber"}>
              SMS {row.original.phoneVerifiedAt ? "✓" : "Pending"}
            </Badge>
            {row.original.bankVerified && <Badge tone="blue">Bank ✓</Badge>}
          </div>
        ),
      },
      {
        id: "score",
        header: "KYC Score & Docs",
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-[140px] space-y-1">
              <div className="flex justify-between font-mono text-[11px] font-bold">
                <span>{r.score}%</span>
                <span className="text-muted-foreground">{r.verifiedDocsCount}/{r.totalDocsCount} Docs</span>
              </div>
              <div className="h-1.5 rounded-sm bar-groove-3d overflow-hidden">
                <div style={{ width: `${r.score}%` }} className={`h-full ${r.score >= 90 ? "bg-emerald-500" : "bg-blue-600"}`} />
              </div>
              {r.pendingDocsCount > 0 && <span className="text-[10px] font-bold text-amber-600">{r.pendingDocsCount} pending review</span>}
            </div>
          );
        },
      },
      {
        accessorKey: "kycStatus",
        header: "KYC & BGV",
        cell: ({ row }) => (
          <div className="space-y-1">
            <StatusBadge status={row.original.kycStatus} />
            <div><Badge tone={row.original.bgvStatus === "CLEARED" ? "emerald" : "slate"}>BGV: {row.original.bgvStatus}</Badge></div>
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Review</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1.5">
            <Button size="sm" variant={row.original.kycStatus === "SUBMITTED" ? "success" : "secondary"} className="h-7 px-2.5 text-[11px]" onClick={() => setInspectUser(row.original)}>
              <ShieldCheck size={12} /> {row.original.kycStatus === "VERIFIED" ? "Inspect" : "Verify KYC"}
            </Button>
            <Link href={`/users/${row.original.userId}`}>
              <Button size="sm" variant="ghost" className="h-7 px-2"><ExternalLink size={12} /></Button>
            </Link>
          </div>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <ShieldCheck size={18} className="text-primary" /> Team KYC &amp; Document Verification Queue
          </h1>
          <p className="text-xs text-muted-foreground">
            Verify team Email/SMS OTPs, live selfies, PAN, masked Gov IDs, bank accounts &amp; signed agreements across all branches.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={data?.kycPayoutPolicy === "HARD_BLOCK" ? "rose" : "amber"}>
            Payout Policy: {data?.kycPayoutPolicy === "HARD_BLOCK" ? "HARD BLOCK Unverified KYC" : "SOFT WARNING Only"}
          </Badge>
          <Link href="/settings"><Button size="sm" variant="secondary">Change Policy</Button></Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard icon={Clock} colorClass="bg-gradient-to-br from-purple-500 to-indigo-600" value={s?.submitted ?? 0} label="Submitted for Verification" badgeText={`${s?.pendingDocs ?? 0} Pending Docs`} badgeTone="purple" />
        <KpiCard icon={CheckCircle2} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={s?.verified ?? 0} label="Fully Verified Staff" badgeText={`Out of ${s?.total ?? 0}`} badgeTone="emerald" />
        <KpiCard icon={AlertTriangle} colorClass="bg-gradient-to-br from-amber-500 to-orange-600" value={s?.incomplete ?? 0} label="Unverified / Incomplete" badgeText={data?.kycPayoutPolicy === "HARD_BLOCK" ? "Payout Held" : "Warning Active"} badgeTone="amber" />
        <KpiCard icon={Users} colorClass="bg-gradient-to-br from-blue-500 to-sky-600" value={s?.total ?? 0} label="Total Active Team" badgeText="All Branches" badgeTone="blue" />
      </div>

      <DataTable
        columns={columns}
        data={rows}
        isLoading={isLoading}
        serverPagination={tbl.bindServerPagination(qRes?.meta, isFetching)}
        onRefresh={() => void refetch()}
        exportFilename="team-kyc-verification.csv"
        quickFilters={[
          {
            id: "kycStatus",
            label: "KYC Statuses",
            options: ["SUBMITTED", "IN_PROGRESS", "REJECTED", "NOT_STARTED", "VERIFIED"].map((v) => ({ value: v, label: v.replaceAll("_", " ") })),
          },
        ]}
        searchPlaceholder="Search staff name, emp code, email, PAN, branch..."
      />

      <AppPopup
        visible={Boolean(inspectUser)}
        onClose={() => setInspectUser(null)}
        title={inspectUser ? `KYC & Document Locker — ${inspectUser.fullName}` : "KYC Review"}
        size="xl"
      >
        {inspectUser && <UserKycDocumentsPanel userId={inspectUser.userId} />}
      </AppPopup>
    </div>
  );
}
