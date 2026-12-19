"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { MapPin, Plus } from "lucide-react";
import { DataTable } from "@/common/components/DataTable";
import { RowActions } from "@/common/components/RowActions";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import type { OperationMode } from "@/common/constants/types";
import { useBranches } from "./hooks/useBranches";
import type { BranchRecord } from "./schemas/branch.schema";
import { BranchForm } from "./components/BranchForm";

export function BranchesIndex() {
  const { data = [], isLoading } = useBranches();
  const [form, setForm] = React.useState<{ visible: boolean; mode: OperationMode; record: BranchRecord | null }>({
    visible: false, mode: "Add", record: null,
  });

  const columns = React.useMemo<ColumnDef<BranchRecord>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Branch",
        cell: ({ row }) => (
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold">{row.original.name}</span>
              {row.original.isHeadOffice && <Badge tone="blue">HQ</Badge>}
            </div>
            <p className="text-[11px] text-muted-foreground">{row.original.branchCode} • {row.original.city}, {row.original.state} ({row.original.stateCode})</p>
          </div>
        ),
      },
      {
        id: "geofence",
        header: "Geofence",
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1 text-[11px] font-mono">
            <MapPin size={12} className="text-primary" />
            {row.original.geofenceRadiusMeters}m {row.original.enforceStrictGeofence ? "(Strict)" : "(Review)"}
          </span>
        ),
      },
      {
        id: "sub",
        header: "Sub-Branches",
        cell: ({ row }) => <span>{row.original.subBranches?.length ?? 0}</span>,
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        cell: ({ row }) => (
          <RowActions
            onView={() => setForm({ visible: true, mode: "View", record: row.original })}
            onEdit={() => setForm({ visible: true, mode: "Edit", record: row.original })}
          />
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight">Branches &amp; Geofence</h1>
          <p className="text-xs text-muted-foreground">Manage office locations, GST state codes &amp; 5m selfie attendance zones.</p>
        </div>
        <Button size="sm" onClick={() => setForm({ visible: true, mode: "Add", record: null })}>
          <Plus size={14} /> Add Branch
        </Button>
      </div>
      <DataTable columns={columns} data={data} isLoading={isLoading} searchPlaceholder="Search branches..." />
      <BranchForm visible={form.visible} mode={form.mode} record={form.record} onClose={() => setForm({ visible: false, mode: "Add", record: null })} />
    </div>
  );
}
