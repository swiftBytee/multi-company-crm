"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Database, ExternalLink, PlugZap } from "lucide-react";
import { DataTable } from "@/common/components/DataTable";
import { RowActions } from "@/common/components/RowActions";
import { StatusBadge } from "@/common/components/StatusBadge";
import type { CompanyRecord } from "../schemas/company.schema";

interface CompanyTableProps {
  data: CompanyRecord[];
  isLoading: boolean;
  onView: (row: CompanyRecord) => void;
  onEdit: (row: CompanyRecord) => void;
  onProvision: (row: CompanyRecord) => void;
  onTestDb: (row: CompanyRecord) => void;
  onLaunchSso: (row: CompanyRecord) => void;
  toolbarRight?: React.ReactNode;
}

export function CompanyTable({
  data,
  isLoading,
  onView,
  onEdit,
  onProvision,
  onTestDb,
  onLaunchSso,
  toolbarRight,
}: CompanyTableProps) {
  const columns = React.useMemo<ColumnDef<CompanyRecord>[]>(
    () => [
      {
        accessorKey: "code",
        header: "Company",
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 min-w-[210px]">
            <div
              style={{ backgroundColor: row.original.accentColorHex || "#2563eb" }}
              className="w-8 h-8 rounded-sm text-white flex items-center justify-center font-black text-[10px] shrink-0"
            >
              {row.original.code.slice(0, 3)}
            </div>
            <div className="min-w-0">
              <p className="font-bold text-foreground truncate">{row.original.name}</p>
              <p className="text-[11px] text-muted-foreground">{row.original.code} • {row.original.primaryDomain}</p>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "dbName",
        header: "Tenant DB",
        cell: ({ row }) => (
          <div>
            <p className="font-mono text-[11px] text-foreground">{row.original.dbName}</p>
            <p className="text-[10px] text-muted-foreground">{row.original.dbHost}:{row.original.dbPort}</p>
          </div>
        ),
      },
      {
        id: "modules",
        header: "Modules",
        cell: ({ row }) => (
          <span className="font-semibold text-foreground">
            {Array.isArray(row.original.enabledModulesJson) ? row.original.enabledModulesJson.length : 0}
          </span>
        ),
      },
      {
        id: "users",
        header: "Assignments",
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {row.original._count?.userAssignments ?? 0} users • {row.original._count?.scopedRoles ?? 0} roles
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <RowActions
            onView={() => onView(row.original)}
            onEdit={() => onEdit(row.original)}
            extraActions={[
              {
                label: "Launch SSO",
                title: "Open tenant via SSO",
                icon: <ExternalLink size={14} className="text-blue-600" />,
                onClick: () => onLaunchSso(row.original),
              },
              {
                label: "Test DB",
                title: "Ping Tenant MySQL DB",
                icon: <PlugZap size={14} className="text-emerald-600" />,
                onClick: () => onTestDb(row.original),
              },
              {
                label: "Provision DB",
                title: "Create DB & Push Schema",
                icon: <Database size={14} className="text-amber-600" />,
                onClick: () => onProvision(row.original),
              },
            ]}
          />
        ),
      },
    ],
    [onView, onEdit, onProvision, onTestDb, onLaunchSso]
  );

  return (
    <DataTable
      columns={columns}
      data={data}
      isLoading={isLoading}
      searchPlaceholder="Search company, code, domain, DB..."
      toolbarRight={toolbarRight}
    />
  );
}
