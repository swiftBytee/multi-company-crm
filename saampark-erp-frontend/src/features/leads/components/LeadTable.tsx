"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { GitBranch, Lock } from "lucide-react";
import { DataTable } from "@/common/components/DataTable";
import { RowActions } from "@/common/components/RowActions";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import type { LeadRecord } from "../schemas/lead.schema";

export function LeadTable({
  data,
  isLoading,
  onStage,
  onEdit,
  onDelete,
  toolbarRight,
}: {
  data: LeadRecord[];
  isLoading: boolean;
  onStage: (l: LeadRecord) => void;
  onEdit: (l: LeadRecord) => void;
  onDelete: (l: LeadRecord) => void;
  toolbarRight?: React.ReactNode;
}) {
  const columns = React.useMemo<ColumnDef<LeadRecord>[]>(
    () => [
      {
        accessorKey: "businessName",
        header: "Lead",
        cell: ({ row }) => (
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-foreground">{row.original.businessName}</span>
              {row.original.isLocked && <Lock size={12} className="text-rose-500" />}
              {row.original.convertedClientId && <Badge tone="emerald">Converted</Badge>}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {row.original.leadCode} • {row.original.primaryContact} • {row.original.phone}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Stage",
        cell: ({ row }) => (
          <button type="button" onClick={() => onStage(row.original)} className="cursor-pointer">
            <StatusBadge status={row.original.status} />
          </button>
        ),
      },
      {
        id: "location",
        header: "Location",
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {[row.original.city, row.original.state].filter(Boolean).join(", ") || "—"}
          </span>
        ),
      },
      {
        id: "owners",
        header: "Assigned To",
        cell: ({ row }) => (
          <span className="text-[11px]">
            {row.original.assignedTo?.fullName || row.original.owner?.fullName || "Unassigned"}
          </span>
        ),
      },
      {
        accessorKey: "estimatedBudget",
        header: "Budget",
        cell: ({ row }) =>
          row.original.estimatedBudget ? `₹${Number(row.original.estimatedBudget).toLocaleString("en-IN")}` : "—",
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <RowActions
            onEdit={() => onEdit(row.original)}
            onDelete={() => onDelete(row.original)}
            extraActions={[
              {
                label: "Pipeline",
                title: "Stage History, WON OTP & Convert",
                icon: <GitBranch size={14} className="text-primary" />,
                onClick: () => onStage(row.original),
              },
            ]}
          />
        ),
      },
    ],
    [onStage, onEdit, onDelete]
  );

  return (
    <DataTable
      columns={columns}
      data={data}
      isLoading={isLoading}
      searchPlaceholder="Search lead, phone, code, city..."
      toolbarRight={toolbarRight}
    />
  );
}
