"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { DataTable } from "@/common/components/DataTable";
import { RowActions } from "@/common/components/RowActions";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import type { RoleRecord } from "../schemas/role.schema";

export function RoleTable({
  data,
  isLoading,
  onEdit,
  onDelete,
  toolbarRight,
}: {
  data: RoleRecord[];
  isLoading: boolean;
  onEdit: (r: RoleRecord) => void;
  onDelete: (r: RoleRecord) => void;
  toolbarRight?: React.ReactNode;
}) {
  const columns = React.useMemo<ColumnDef<RoleRecord>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Role",
        cell: ({ row }) => (
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-foreground">{row.original.name}</span>
              {row.original.isSystem && <Badge tone="purple">System</Badge>}
            </div>
            <p className="text-[11px] font-mono text-muted-foreground">{row.original.slug}</p>
          </div>
        ),
      },
      {
        accessorKey: "scope",
        header: "Scope",
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <StatusBadge status={row.original.scope} />
            {row.original.company && (
              <span className="text-[11px] text-muted-foreground">({row.original.company.code})</span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "description",
        header: "Description",
        cell: ({ row }) => (
          <span className="text-muted-foreground line-clamp-1 max-w-xs">{row.original.description || "—"}</span>
        ),
      },
      {
        id: "users",
        header: "Assigned",
        cell: ({ row }) => <span>{row.original._count?.userAssignments ?? 0}</span>,
      },
      {
        accessorKey: "isActive",
        header: "Status",
        cell: ({ row }) => <StatusBadge status={row.original.isActive ? "ACTIVE" : "INACTIVE"} />,
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <RowActions
            onEdit={() => onEdit(row.original)}
            onDelete={() => onDelete(row.original)}
            disableDelete={row.original.isSystem}
            extraActions={[
              {
                label: "Copy ID",
                title: `Copy UUID: ${row.original.id}`,
                icon: <Copy size={13} className="text-muted-foreground" />,
                onClick: () => {
                  navigator.clipboard?.writeText(row.original.id);
                  toast.success(`Copied role ID for ${row.original.name}`);
                },
              },
            ]}
          />
        ),
      },
    ],
    [onEdit, onDelete]
  );

  return (
    <DataTable
      columns={columns}
      data={data}
      isLoading={isLoading}
      searchPlaceholder="Search roles by name or slug..."
      toolbarRight={toolbarRight}
    />
  );
}
