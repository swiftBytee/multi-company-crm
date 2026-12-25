"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Briefcase,
  Building2,
  FolderKanban,
  IdCard,
  LayoutGrid,
  List,
  Mail,
  Phone,
  Search,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { KpiCard } from "@/common/components/KpiCard";
import { DataTable } from "@/common/components/DataTable";
import { PaginationBar } from "@/common/components/PaginationBar";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { StatusBadge } from "@/common/components/StatusBadge";
import { CardGridSkeleton } from "@/common/components/Skeleton";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";

interface DirectoryUserRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  isSuperAdmin: boolean;
  isActive: boolean;
  roleLabel: string;
  employeeProfile?: {
    id: string;
    employeeCode: string;
    employeeCategory: string;
    employmentType: string;
    workMode: string;
    employmentStatus: string;
    branch?: { id: string; branchCode: string; name: string } | null;
    department?: { id: string; name: string; code: string } | null;
    designation?: { id: string; title: string } | null;
    shift?: { name: string; startTime: string; endTime: string } | null;
    idCards?: Array<{ id: string; cardNumber: string; status: string }>;
  } | null;
  partnerProfile?: { partnerCode: string; partnerType: string } | null;
  teamMemberships?: Array<{ team: { id: string; name: string } }>;
  _count: {
    projectAssignments: number;
    tasksAssigned: number;
    deliverablesAssigned: number;
    leadsAssigned: number;
    earnings: number;
  };
  earningsRollup: { paid: number; eligible: number; pending: number };
}

const ROLE_BUCKETS = [
  { id: "ALL", label: "All Profiles" },
  { id: "DEVELOPER", label: "Developers / Tech" },
  { id: "TEACHER", label: "Teachers / Trainers" },
  { id: "MARKETING", label: "Digital Marketers" },
  { id: "SALES", label: "Sales / Field" },
  { id: "ADMIN_HR", label: "Admin & HR" },
  { id: "PARTNER", label: "Partners / Referrers" },
];

function matchesRoleBucket(u: DirectoryUserRow, bucket: string): boolean {
  if (bucket === "ALL") return true;
  const text = `${u.roleLabel} ${u.employeeProfile?.designation?.title || ""} ${u.employeeProfile?.department?.name || ""} ${u.employeeProfile?.employeeCategory || ""}`.toLowerCase();
  if (bucket === "DEVELOPER") return /dev|engineer|tech|software|web|app|qa|ui|ux|coder|programmer/.test(text);
  if (bucket === "TEACHER") return /teach|train|faculty|mentor|tutor|instruct|educat|coach/.test(text);
  if (bucket === "MARKETING") return /market|seo|smm|social|content|video|editor|design|graphic|ads|dm/.test(text);
  if (bucket === "SALES") return /sales|field|telecall|bd|business dev|crm|growth/.test(text) || u.employeeProfile?.employeeCategory === "SALES_FIELD";
  if (bucket === "ADMIN_HR") return u.isSuperAdmin || /admin|hr|manager|director|lead|account|finance|ops/.test(text);
  if (bucket === "PARTNER") return Boolean(u.partnerProfile) || /partner|refer/.test(text);
  return true;
}

export function UsersDirectoryIndex() {
  const [bucket, setBucket] = useState("ALL");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [branchFilter, setBranchFilter] = useState("");
  const tbl = useServerTableState({ defaultLimit: 12 });
  const { data: usersRes, isLoading, isFetching } = usePaginatedApi<DirectoryUserRow, { totalAll: number; activeStaffCount: number; totalEligible: number; totalPaid: number; activeWorkloads: number }>(
    ["profiles-users-directory", bucket, branchFilter],
    "/api/profiles/users",
    { ...tbl.queryParams, bucket: bucket !== "ALL" ? bucket : undefined, branchId: branchFilter || undefined }
  );
  const users = usersRes?.items ?? [];
  const uSummary = usersRes?.meta.summary;
  const { data: allBranches = [] } = useQuery({
    queryKey: ["topbar-branches", "all"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string }>>("/api/org/branches", { all: "true" })).data,
  });
  const branchOptions = useMemo(() => allBranches.map((b) => ({ id: b.id, label: `${b.branchCode} — ${b.name}` })), [allBranches]);
  const filtered = users;
  const totalAll = uSummary?.totalAll ?? usersRes?.meta.total ?? users.length;
  const activeStaffCount = uSummary?.activeStaffCount ?? users.filter((u) => u.isActive && (!u.employeeProfile || u.employeeProfile.employmentStatus === "ACTIVE")).length;
  const totalEligible = uSummary?.totalEligible ?? Math.round(users.reduce((s, u) => s + u.earningsRollup.eligible, 0));
  const totalPaid = uSummary?.totalPaid ?? Math.round(users.reduce((s, u) => s + u.earningsRollup.paid, 0));
  const activeWorkloads = uSummary?.activeWorkloads ?? users.reduce((s, u) => s + u._count.projectAssignments + u._count.deliverablesAssigned, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <Users size={18} className="text-primary" /> Team &amp; Staff 360° Profiles
          </h1>
          <p className="text-xs text-muted-foreground">
            Ultra-rich 360° company profiles for Developers, Teachers, Digital Marketers, Sales, HR, Admins &amp; Partners.
          </p>
        </div>
        <div className="inline-flex rounded-sm border border-border bg-surface p-0.5">
          <button type="button" onClick={() => setViewMode("cards")} className={`px-3 py-1 rounded-sm text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${viewMode === "cards" ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground"}`}>
            <LayoutGrid size={13} /> Cards
          </button>
          <button type="button" onClick={() => setViewMode("table")} className={`px-3 py-1 rounded-sm text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${viewMode === "table" ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground"}`}>
            <List size={13} /> Table
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard icon={Users} colorClass="bg-gradient-to-br from-blue-500 to-indigo-600" value={totalAll} label="Company Profiles" badgeText={`${activeStaffCount} Active`} badgeTone="blue" />
        <KpiCard icon={FolderKanban} colorClass="bg-gradient-to-br from-violet-500 to-purple-600" value={activeWorkloads} label="Active Work Assignments" badgeText="Projects + Deliverables" badgeTone="purple" />
        <KpiCard icon={ShieldCheck} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={`₹${totalEligible.toLocaleString("en-IN")}`} label="Eligible Commissions" badgeText="Ready for Payout" badgeTone="emerald" />
        <KpiCard icon={Wallet} colorClass="bg-gradient-to-br from-amber-500 to-orange-600" value={`₹${totalPaid.toLocaleString("en-IN")}`} label="Total Commissions Paid" badgeText="Disbursed to Team" badgeTone="amber" />
      </div>

      {/* Single-Row Role Pills + Branch + Search */}
      <div className="surface-card p-2.5 flex flex-wrap items-center gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1">
          {ROLE_BUCKETS.map((rb) => {
            const active = bucket === rb.id;
            return (
              <button
                key={rb.id}
                type="button"
                onClick={() => { setBucket(rb.id); tbl.setPage(1); }}
                className={`px-2.5 py-1.5 rounded-sm font-bold text-[11.5px] transition-colors cursor-pointer ${
                  active ? "bg-primary text-white shadow-2xs" : "bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                {rb.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {branchOptions.length > 0 && (
            <select value={branchFilter} onChange={(e) => { setBranchFilter(e.target.value); tbl.setPage(1); }} className="inputField w-auto h-8 px-2.5 text-xs font-semibold">
              <option value="">All Branches</option>
              {branchOptions.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select>
          )}
          <Input value={tbl.search} onChange={(e) => tbl.setSearch(e.target.value)} placeholder="Search name, role, emp code..." leftIcon={<Search size={13} />} className="h-8 w-52" />
        </div>
      </div>

      {viewMode === "table" ? (
        <DataTable
          data={filtered}
          isLoading={isLoading}
          serverPagination={tbl.bindServerPagination(usersRes?.meta, isFetching)}
          exportFilename="team-profiles.csv"
          hideSearch
          columns={[
            {
              accessorKey: "fullName",
              header: "Team Member",
              cell: ({ row }) => (
                <Link href={`/users/${row.original.id}`} className="font-extrabold text-primary hover:underline block">
                  {row.original.fullName}
                  <p className="text-[10.5px] font-mono text-muted-foreground font-normal">{row.original.email}</p>
                </Link>
              ),
            },
            {
              accessorKey: "roleLabel",
              header: "Role / Designation",
              cell: ({ row }) => (
                <div className="space-y-0.5">
                  <Badge tone="blue">{row.original.roleLabel}</Badge>
                  {row.original.employeeProfile?.department && <p className="text-[10.5px] text-muted-foreground">{row.original.employeeProfile.department.name}</p>}
                </div>
              ),
            },
            {
              id: "branch",
              header: "Branch & Mode",
              cell: ({ row }) => (
                <div>
                  <p className="font-semibold">{row.original.employeeProfile?.branch?.name || "All Branches"}</p>
                  <p className="text-[10.5px] text-muted-foreground">{row.original.employeeProfile?.workMode || "OFFICE"}</p>
                </div>
              ),
            },
            {
              id: "workload",
              header: "Active Workload",
              cell: ({ row }) => (
                <div className="flex flex-wrap gap-1">
                  <Badge tone="purple">{row.original._count.projectAssignments} Proj</Badge>
                  <Badge tone="blue">{row.original._count.deliverablesAssigned} Deliv</Badge>
                  <Badge tone="amber">{row.original._count.tasksAssigned} Tasks</Badge>
                </div>
              ),
            },
            {
              id: "earnings",
              header: "Eligible / Paid",
              cell: ({ row }) => (
                <div className="font-mono text-[11px]">
                  <p className="text-emerald-700 font-bold">Paid: ₹{row.original.earningsRollup.paid.toLocaleString("en-IN")}</p>
                  <p className="text-blue-600">Elig: ₹{row.original.earningsRollup.eligible.toLocaleString("en-IN")}</p>
                </div>
              ),
            },
            {
              id: "open",
              header: () => <span className="ml-auto">Profile</span>,
              cell: ({ row }) => (
                <div className="flex justify-end">
                  <Link href={`/users/${row.original.id}`}>
                    <Button size="sm" variant="secondary">Open 360° <ArrowRight size={12} /></Button>
                  </Link>
                </div>
              ),
            },
          ]}
        />
      ) : isLoading ? (
        <CardGridSkeleton count={6} cols={3} />
      ) : filtered.length === 0 ? (
        <div className="card-3d p-10 text-center text-xs text-muted-foreground">No team profiles match your selected filter.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((u) => {
            const emp = u.employeeProfile;
            return (
              <div key={u.id} className="card-3d p-4 flex flex-col justify-between gap-3 text-xs">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {u.avatarUrl ? (
                        <img src={resolveUploadUrl(u.avatarUrl)} alt={u.fullName} className="w-12 h-12 rounded-sm object-cover border border-border shrink-0" />
                      ) : (
                        <div className="w-12 h-12 rounded-sm bg-gradient-to-br from-[#0A1128] to-blue-700 text-white font-black text-base flex items-center justify-center shrink-0 shadow-xs">
                          {u.fullName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <Link href={`/users/${u.id}`} className="font-extrabold text-sm text-foreground hover:text-primary hover:underline truncate block">
                          {u.fullName}
                        </Link>
                        <div className="flex flex-wrap items-center gap-1 mt-0.5">
                          <Badge tone={u.isSuperAdmin ? "purple" : "blue"}>{u.roleLabel}</Badge>
                          {emp?.employeeCode && <span className="font-mono text-[10px] text-muted-foreground">{emp.employeeCode}</span>}
                          {u.partnerProfile && <Badge tone="amber">{u.partnerProfile.partnerCode}</Badge>}
                        </div>
                      </div>
                    </div>
                    <StatusBadge status={emp?.employmentStatus || (u.isActive ? "ACTIVE" : "INACTIVE")} />
                  </div>

                  <div className="space-y-1 text-[11px] text-muted-foreground">
                    <p className="inline-flex items-center gap-1.5 truncate w-full"><Mail size={11} className="text-primary shrink-0" /> {u.email}</p>
                    {u.phone && <p className="inline-flex items-center gap-1.5"><Phone size={11} className="text-emerald-600 shrink-0" /> {u.phone}</p>}
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                      {emp?.branch && <span className="inline-flex items-center gap-1"><Building2 size={11} className="text-indigo-500" /> {emp.branch.name}</span>}
                      {emp?.department && <span className="inline-flex items-center gap-1"><Briefcase size={11} className="text-amber-500" /> {emp.department.name}</span>}
                      {emp?.idCards?.[0] && <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold"><IdCard size={11} /> {emp.idCards[0].cardNumber}</span>}
                    </div>
                  </div>

                  {/* Workload & Earnings Mini Strip */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/70 text-center">
                    <div className="p-1.5 rounded-sm bg-muted/50">
                      <p className="text-[9.5px] uppercase font-bold text-muted-foreground">Projects</p>
                      <p className="font-mono font-extrabold text-sm text-foreground">{u._count.projectAssignments}</p>
                    </div>
                    <div className="p-1.5 rounded-sm bg-muted/50">
                      <p className="text-[9.5px] uppercase font-bold text-muted-foreground">Deliv / Tasks</p>
                      <p className="font-mono font-extrabold text-sm text-primary">{u._count.deliverablesAssigned + u._count.tasksAssigned}</p>
                    </div>
                    <div className="p-1.5 rounded-sm bg-emerald-50/70 dark:bg-emerald-950/20">
                      <p className="text-[9.5px] uppercase font-bold text-emerald-700">Paid Out</p>
                      <p className="font-mono font-extrabold text-sm text-emerald-700">₹{u.earningsRollup.paid.toLocaleString("en-IN")}</p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border">
                  <span className="text-[10.5px] font-mono text-muted-foreground">
                    {emp?.workMode || "OFFICE"}{emp?.shift ? ` • ${emp.shift.startTime}-${emp.shift.endTime}` : ""}
                  </span>
                  <Link href={`/users/${u.id}`}>
                    <Button size="sm">Open 360° Profile <ArrowRight size={12} /></Button>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {viewMode === "cards" && (
        <PaginationBar page={tbl.page} limit={tbl.limit} total={usersRes?.meta.total ?? filtered.length} totalPages={usersRes?.meta.totalPages} isFetching={isFetching} onPageChange={tbl.setPage} onLimitChange={tbl.setLimit} pageSizeOptions={[9, 12, 24, 48]} />
      )}
    </div>
  );
}
