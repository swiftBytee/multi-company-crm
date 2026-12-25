"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { GitBranch, MapPin, Plus } from "lucide-react";
import { DataTable } from "@/common/components/DataTable";
import { RowActions } from "@/common/components/RowActions";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { Tabs } from "@/common/components/Tabs";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import type { OperationMode } from "@/common/constants/types";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { useBranches, usePaginatedBranches, usePaginatedSubBranches } from "./hooks/useBranches";
import type { BranchRecord, SubBranchRecord } from "./schemas/branch.schema";
import { BranchForm } from "./components/BranchForm";
import { SubBranchForm } from "./components/SubBranchForm";

export function BranchesIndex() {
  const [tab, setTab] = useState("branches");
  const [filterBranchId, setFilterBranchId] = useState("");

  const brTbl = useServerTableState({ defaultLimit: 15 });
  const subTbl = useServerTableState({ defaultLimit: 15 });
  const { data: allBranches = [] } = useBranches();
  const { data: brRes, isLoading: loadingBranches, isFetching: fetchingBr } = usePaginatedBranches(brTbl.queryParams);
  const { data: subRes, isLoading: loadingSubs, isFetching: fetchingSub } = usePaginatedSubBranches({ ...subTbl.queryParams, branchId: filterBranchId || undefined });
  const branches = brRes?.items ?? [];
  const subBranches = subRes?.items ?? [];

  const [branchForm, setBranchForm] = useState<{
    visible: boolean;
    mode: OperationMode;
    record: BranchRecord | null;
  }>({ visible: false, mode: "Add", record: null });

  const [subForm, setSubForm] = useState<{
    visible: boolean;
    mode: OperationMode;
    record: SubBranchRecord | null;
    defaultBranchId?: string;
  }>({ visible: false, mode: "Add", record: null });

  const branchColumns = useMemo<ColumnDef<BranchRecord>[]>(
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
            <p className="text-[11px] text-muted-foreground">
              {row.original.branchCode} • {row.original.city}, {row.original.state} (GST {row.original.stateCode})
            </p>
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
        cell: ({ row }) => {
          const count = row.original.subBranches?.length ?? 0;
          return (
            <button
              type="button"
              onClick={() => {
                setFilterBranchId(row.original.id);
                setTab("sub-branches");
              }}
              className="cursor-pointer"
              title="View sub-branches under this branch"
            >
              <Badge tone={count > 0 ? "purple" : "slate"}>{count} Sub-Branch{count === 1 ? "" : "es"}</Badge>
            </button>
          );
        },
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <RowActions
            onView={() => setBranchForm({ visible: true, mode: "View", record: row.original })}
            onEdit={() => setBranchForm({ visible: true, mode: "Edit", record: row.original })}
            extraActions={[
              {
                label: "+ Sub-Branch",
                title: `Add sub-branch under ${row.original.name}`,
                icon: <GitBranch size={13} className="text-primary" />,
                onClick: () =>
                  setSubForm({
                    visible: true,
                    mode: "Add",
                    record: null,
                    defaultBranchId: row.original.id,
                  }),
              },
            ]}
          />
        ),
      },
    ],
    []
  );

  const subBranchColumns = useMemo<ColumnDef<SubBranchRecord>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Sub-Branch",
        cell: ({ row }) => (
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold">{row.original.name}</span>
              <Badge tone="purple">{row.original.subBranchCode}</Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {row.original.city}, {row.original.state} (GST {row.original.stateCode}) • PIN {row.original.pincode}
            </p>
          </div>
        ),
      },
      {
        id: "parent",
        header: "Parent Branch",
        cell: ({ row }) => (
          <Badge tone="blue">
            {row.original.branch ? `${row.original.branch.branchCode} — ${row.original.branch.name}` : "Parent"}
          </Badge>
        ),
      },
      {
        id: "geofence",
        header: "Geofence",
        cell: ({ row }) =>
          row.original.useParentGeofence ? (
            <Badge tone="slate">Inherits Parent</Badge>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] font-mono">
              <MapPin size={12} className="text-primary" />
              {row.original.geofenceRadiusMeters}m {row.original.enforceStrictGeofence ? "(Strict)" : "(Review)"}
            </span>
          ),
      },
      {
        id: "inherit",
        header: "Config",
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            <Badge tone={row.original.useParentBillingProfile ? "slate" : "emerald"}>
              {row.original.useParentBillingProfile ? "Parent Billing" : "Own Billing"}
            </Badge>
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <RowActions
            onView={() => setSubForm({ visible: true, mode: "View", record: row.original })}
            onEdit={() => setSubForm({ visible: true, mode: "Edit", record: row.original })}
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
          <h1 className="text-lg font-extrabold tracking-tight">Branches, Sub-Branches &amp; Geofence</h1>
          <p className="text-xs text-muted-foreground">
            Manage parent branches, satellite sub-branches, GST state codes &amp; 5m selfie attendance zones.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={branches.length === 0}
            onClick={() =>
              setSubForm({
                visible: true,
                mode: "Add",
                record: null,
                defaultBranchId: filterBranchId || branches[0]?.id,
              })
            }
          >
            <GitBranch size={14} /> Add Sub-Branch
          </Button>
          <Button size="sm" onClick={() => setBranchForm({ visible: true, mode: "Add", record: null })}>
            <Plus size={14} /> Add Branch
          </Button>
        </div>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "branches", label: `Branches (${brRes?.meta.total ?? branches.length})` },
          { id: "sub-branches", label: `Sub-Branches (${subRes?.meta.total ?? subBranches.length})` },
        ]}
      />

      {tab === "branches" ? (
        <DataTable columns={branchColumns} data={branches} isLoading={loadingBranches} serverPagination={brTbl.bindServerPagination(brRes?.meta, fetchingBr)} searchPlaceholder="Search branches..." />
      ) : (
        <DataTable
          columns={subBranchColumns}
          data={subBranches}
          isLoading={loadingSubs}
          serverPagination={subTbl.bindServerPagination(subRes?.meta, fetchingSub)}
          searchPlaceholder="Search sub-branches by name, code, city..."
          toolbarRight={
            <div className="w-56">
              <SearchableSelect
                options={allBranches.map((b) => ({ value: b.id, label: b.name, badge: b.branchCode }))}
                value={filterBranchId}
                onChange={(v) => { setFilterBranchId(v); subTbl.setPage(1); }}
                placeholder="Filter by parent branch..."
              />
            </div>
          }
        />
      )}

      <BranchForm
        visible={branchForm.visible}
        mode={branchForm.mode}
        record={branchForm.record}
        onClose={() => setBranchForm({ visible: false, mode: "Add", record: null })}
      />

      <SubBranchForm
        visible={subForm.visible}
        mode={subForm.mode}
        record={subForm.record}
        defaultBranchId={subForm.defaultBranchId}
        branches={branches}
        onClose={() => setSubForm({ visible: false, mode: "Add", record: null })}
      />
    </div>
  );
}
