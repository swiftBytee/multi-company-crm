"use client";

import { useMemo } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink, Power } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { Button } from "@/common/components/ui/button";
import { DataTable } from "@/common/components/DataTable";
import type { ServerTablePaginationBinding } from "@/common/hooks/useServerTableState";
import { RowActions } from "@/common/components/RowActions";
import { Badge } from "@/common/components/ui/badge";
import type { ClientRecord } from "../schemas/client.schema";

export function ClientTable({
  data,
  isLoading,
  onEdit,
  onDelete,
  serverPagination,
}: {
  data: ClientRecord[];
  isLoading: boolean;
  onEdit: (c: ClientRecord) => void;
  onDelete: (c: ClientRecord) => void;
  serverPagination?: ServerTablePaginationBinding;
}) {
  const qc = useQueryClient();
  const togglePortalMut = useMutation({
    mutationFn: async ({ id, portalEnabled }: { id: string; portalEnabled: boolean }) => apiClient.patch(`/api/crm/clients/${id}/portal-status`, { portalEnabled }),
    onSuccess: (res) => { qc.invalidateQueries({ queryKey: ["erp-clients"] }); toast.success(res.message || "Client portal status updated"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to update portal status"),
  });

  const columns = useMemo<ColumnDef<ClientRecord>[]>(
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
          <div className="flex flex-wrap gap-1 items-center">
            <Badge tone={row.original.gstin ? "blue" : "slate"}>{row.original.gstin || "Non-GST"}</Badge>
            <Badge tone={row.original.portalEnabled ? "emerald" : "rose"}>{row.original.portalEnabled ? "Portal Active" : "Portal Off"}</Badge>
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
            <Button size="sm" variant={row.original.portalEnabled ? "secondary" : "success"} className="h-7 px-2 text-[11px]" title={row.original.portalEnabled ? "Deactivate Client Portal" : "Activate Client Portal"} disabled={togglePortalMut.isPending} onClick={() => togglePortalMut.mutate({ id: row.original.id, portalEnabled: !row.original.portalEnabled })}>
              <Power size={11} /> {row.original.portalEnabled ? "Deactivate" : "Activate"}
            </Button>
            <Link href={`/clients/${row.original.id}`} className="p-1.5 rounded-lg text-primary hover:bg-primary/10" title="Open 360° Profile"><ExternalLink size={14} /></Link>
            <RowActions onEdit={() => onEdit(row.original)} onDelete={() => onDelete(row.original)} />
          </div>
        ),
      },
    ],
    [onEdit, onDelete, togglePortalMut]
  );

  return <DataTable columns={columns} data={data} isLoading={isLoading} serverPagination={serverPagination} searchPlaceholder="Search client, GSTIN, city, phone..." />;
}
