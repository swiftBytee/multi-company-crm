"use client";

import * as React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink } from "lucide-react";
import { DataTable } from "@/common/components/DataTable";
import { RowActions } from "@/common/components/RowActions";
import { Badge } from "@/common/components/ui/badge";
import type { ClientRecord } from "../schemas/client.schema";

export function ClientTable({
  data,
  isLoading,
  onEdit,
  onDelete,
}: {
  data: ClientRecord[];
  isLoading: boolean;
  onEdit: (c: ClientRecord) => void;
  onDelete: (c: ClientRecord) => void;
}) {
  const columns = React.useMemo<ColumnDef<ClientRecord>[]>(
    () => [
      {
        accessorKey: "companyName",
        header: "Client",
        cell: ({ row }) => (
          <Link href={`/clients/${row.original.id}`} className="group block">
            <p className="font-bold text-primary group-hover:underline">{row.original.companyName}</p>
            <p className="text-[11px] text-muted-foreground">
              {row.original.clientCode} • {row.original.primaryContact}
            </p>
          </Link>
        ),
      },
      {
        accessorKey: "phone",
        header: "Contact",
        cell: ({ row }) => (
          <div>
            <p>{row.original.phone}</p>
            <p className="text-[11px] text-muted-foreground">{row.original.email || "—"}</p>
          </div>
        ),
      },
      {
        id: "location",
        header: "Location & State",
        cell: ({ row }) => (
          <div>
            <p>{[row.original.city, row.original.state].filter(Boolean).join(", ") || "—"}</p>
            <p className="text-[11px] text-muted-foreground">
              {row.original.pincode ? `PIN ${row.original.pincode}` : ""}
              {row.original.stateCode ? ` • GST ${row.original.stateCode}` : ""}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "gstin",
        header: "Tax / Referral",
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            <Badge tone={row.original.gstin ? "blue" : "slate"}>{row.original.gstin || "Non-GST"}</Badge>
            {row.original.isReferred && <Badge tone="purple">Referred</Badge>}
          </div>
        ),
      },
      {
        id: "counts",
        header: "Activity",
        cell: ({ row }) => (
          <span className="text-[11px] text-muted-foreground">
            {row.original._count?.projects ?? 0} proj • {row.original._count?.invoices ?? 0} inv • {row.original._count?.legalRecords ?? 0} legal
          </span>
        ),
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Link
              href={`/clients/${row.original.id}`}
              className="p-1.5 rounded-sm text-primary hover:bg-primary/10"
              title="Open 360° Profile"
            >
              <ExternalLink size={14} />
            </Link>
            <RowActions onEdit={() => onEdit(row.original)} onDelete={() => onDelete(row.original)} />
          </div>
        ),
      },
    ],
    [onEdit, onDelete]
  );

  return <DataTable columns={columns} data={data} isLoading={isLoading} searchPlaceholder="Search client, GSTIN, city, phone..." />;
}
