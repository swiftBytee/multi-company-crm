"use client";

import { useMemo, type ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Building2, FileText, GitBranch, Lock, Store, Unlock } from "lucide-react";
import { toast } from "sonner";
import { DataTable } from "@/common/components/DataTable";
import type { ServerTablePaginationBinding } from "@/common/hooks/useServerTableState";
import { RowActions } from "@/common/components/RowActions";
import { StatusBadge } from "@/common/components/StatusBadge";
import { UserAvatar } from "@/common/components/UserAvatar";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { formatTime12Hr } from "@/common/utility/timeFormat";
import { useTenantStore } from "@/store/useTenantStore";
import type { LeadRecord } from "../schemas/lead.schema";
import { useLockLead, useUnlockLead } from "../hooks/useLeads";

const SPECIAL_STAGES = [
  { id: "STORE_VISIT", label: "Store Visit", cls: "bg-amber-100 text-amber-800 border-amber-300", icon: Store },
  { id: "OFFICE_VISIT", label: "Office Visit", cls: "bg-orange-100 text-orange-800 border-orange-300", icon: Building2 },
  { id: "PROPOSAL_SENT", label: "Proposal Sent", cls: "bg-blue-100 text-blue-800 border-blue-300", icon: FileText },
];

export function LeadTable({
  data,
  isLoading,
  onStage,
  onEdit,
  onDelete,
  toolbarRight,
  serverPagination,
}: {
  data: LeadRecord[];
  isLoading: boolean;
  onStage: (l: LeadRecord) => void;
  onEdit: (l: LeadRecord) => void;
  onDelete: (l: LeadRecord) => void;
  toolbarRight?: ReactNode;
  serverPagination?: ServerTablePaginationBinding;
}) {
  const { user, activeRole } = useTenantStore();
  const isAdmin = Boolean(user?.isSuperAdmin || ["super-admin", "admin"].includes(activeRole?.slug || ""));
  const unlockMut = useUnlockLead();
  const lockMut = useLockLead();

  const columns = useMemo<ColumnDef<LeadRecord>[]>(
    () => [
      {
        accessorKey: "businessName",
        header: "Lead & Contacts",
        cell: ({ row }) => {
          const l = row.original;
          const blur = l.isLocked && !isAdmin;
          return (
            <div className={blur ? "blur-[2.5px] select-none opacity-70" : ""}>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-foreground">{l.businessName}</span>
                {l.convertedClientId && <Badge tone="emerald">Converted</Badge>}
              </div>
              <p className="text-[11px] text-muted-foreground font-mono">
                {l.leadCode} • {l.primaryContact} • {l.phone}
                {l.secondaryPhone ? ` / ${l.secondaryPhone}` : ""}
              </p>
            </div>
          );
        },
      },
      {
        id: "serviceSource",
        header: "Service & Source",
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <p className="font-semibold text-foreground">{row.original.interestedCat?.name || "General"}</p>
            <p className="text-[10.5px] text-muted-foreground">
              {row.original.source || "Direct"} • Gen: {row.original.createdAt ? String(row.original.createdAt).slice(0, 10) : "—"}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Stage & Highlights",
        cell: ({ row }) => {
          const l = row.original;
          const visited = new Set([...(l.stageHistory ?? []).map((h) => h.toStatus), l.status]);
          const hits = SPECIAL_STAGES.filter((s) => visited.has(s.id));
          return (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1">
                <button type="button" onClick={() => onStage(l)} className="cursor-pointer">
                  <StatusBadge status={l.status} />
                </button>
                {l.isLocked && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm bg-rose-600 text-white text-[9.5px] font-extrabold">
                    <Lock size={9} /> LOCKED
                  </span>
                )}
              </div>
              {hits.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {hits.map((h) => {
                    const Icon = h.icon;
                    return (
                      <span key={h.id} className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm border text-[9.5px] font-extrabold ${h.cls}`}>
                        <Icon size={9} /> {h.label}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: "reminder",
        header: "Reminder",
        cell: ({ row }) => {
          const l = row.original;
          if (!l.reminderDate) return <span className="text-muted-foreground text-[11px]">No Reminder</span>;
          const overdue = !["WON", "LOST"].includes(l.status) && new Date(l.reminderDate).getTime() < Date.now() - 86400000;
          return (
            <div className="font-mono text-[11px]">
              <p className={overdue ? "text-rose-600 font-extrabold" : "text-foreground font-semibold"}>
                {String(l.reminderDate).slice(0, 10)} {formatTime12Hr(l.reminderTime)}
              </p>
              {overdue && <span className="text-[9.5px] px-1 py-0.5 rounded-sm bg-rose-100 text-rose-700 font-bold">EXPIRED</span>}
            </div>
          );
        },
      },
      {
        id: "owners",
        header: "Assigned To",
        cell: ({ row }) => {
          const person = row.original.assignedTo || row.original.owner || row.original.telecaller;
          return <UserAvatar name={person?.fullName} avatarUrl={person?.avatarUrl} size="sm" />;
        },
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => {
          const l = row.original;
          return (
            <div className="flex items-center justify-end gap-1.5">
              {l.isLocked && isAdmin && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 px-2 text-emerald-700 border-emerald-300 bg-emerald-50 hover:bg-emerald-100"
                  onClick={async () => {
                    try {
                      await unlockMut.mutateAsync({ id: l.id, reason: "Direct unlock from table" });
                      toast.success(`Unlocked ${l.businessName}`);
                    } catch (e) { toast.error(e instanceof Error ? e.message : "Unlock failed"); }
                  }}
                >
                  <Unlock size={11} /> Unlock
                </Button>
              )}
              <RowActions
                onEdit={() => onEdit(l)}
                onDelete={() => onDelete(l)}
                extraActions={[
                  { label: "Pipeline & Stage", icon: <GitBranch size={14} className="text-primary" />, onClick: () => onStage(l) },
                  ...(isAdmin
                    ? [
                        l.isLocked
                          ? {
                              label: "Unlock Lead",
                              icon: <Unlock size={14} className="text-emerald-600" />,
                              onClick: () => void unlockMut.mutateAsync({ id: l.id, reason: "Direct Admin unlock" }).then(() => toast.success("Lead unlocked")),
                            }
                          : {
                              label: "Lock Lead",
                              icon: <Lock size={14} className="text-amber-600" />,
                              onClick: () => void lockMut.mutateAsync({ id: l.id, reason: "Locked by Admin" }).then(() => toast.success("Lead locked")),
                            },
                      ]
                    : []),
                ]}
              />
            </div>
          );
        },
      },
    ],
    [isAdmin, lockMut, onDelete, onEdit, onStage, unlockMut]
  );

  return (
    <DataTable
      columns={columns}
      data={data}
      isLoading={isLoading}
      dateFieldKey="createdAt"
      exportFilename="leads-pipeline.csv"
      toolbarRight={toolbarRight}
      hidePagination={!serverPagination}
      serverPagination={serverPagination}
      searchPlaceholder="Search lead code, name, phone, secondary phone, city..."
    />
  );
}
