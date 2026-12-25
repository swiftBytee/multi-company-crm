"use client";
import { formatDateTimeDMY } from "@/common/utility/dateFormat";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/common/components/DataTable";
import { Badge } from "@/common/components/ui/badge";
import { useGroupAuditLogs, type GroupAuditRecord } from "./hooks/useAuditLogs";

export function AuditLogsIndex() {
  const [action, setAction] = React.useState("");
  const { data = [], isLoading } = useGroupAuditLogs(
    action ? { action } : undefined,
  );

  const columns = React.useMemo<ColumnDef<GroupAuditRecord>[]>(
    () => [
      {
        accessorKey: "createdAt",
        header: "Timestamp",
        cell: ({ row }) => (
          <span className="text-[11px] font-mono text-muted-foreground whitespace-nowrap">
            {formatDateTimeDMY(row.original.createdAt)}
          </span>
        ),
      },
      {
        accessorKey: "action",
        header: "Action",
        cell: ({ row }) => <Badge tone="blue">{row.original.action}</Badge>,
      },
      { accessorKey: "entityType", header: "Entity" },
      { accessorKey: "description", header: "Details" },
      {
        id: "actor",
        header: "Actor",
        cell: ({ row }) => row.original.user?.email || "System",
      },
      {
        accessorKey: "ipAddress",
        header: "IP",
        cell: ({ row }) => row.original.ipAddress || "—",
      },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold text-foreground tracking-tight">
          Group Audit Logs
        </h1>
        <p className="text-xs text-muted-foreground">
          Central security trail of logins, SSO exchanges, DB provisions &amp;
          role updates.
        </p>
      </div>
      <DataTable
        columns={columns}
        data={data}
        isLoading={isLoading}
        searchPlaceholder="Search audit details..."
        toolbarRight={
          <select
            value={action}
            onChange={(e) => setAction(e.target.value)}
            className="inputField w-48"
          >
            <option value="">All Actions</option>
            <option value="LOGIN">LOGIN</option>
            <option value="SSO_CODE_ISSUED">SSO_CODE_ISSUED</option>
            <option value="SSO_EXCHANGE">SSO_EXCHANGE</option>
            <option value="COMPANY_CREATE">COMPANY_CREATE</option>
            <option value="DB_PROVISION">DB_PROVISION</option>
            <option value="ROLE_ASSIGN">ROLE_ASSIGN</option>
          </select>
        }
      />
    </div>
  );
}
