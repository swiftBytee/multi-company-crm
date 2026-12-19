"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { DataTable } from "@/common/components/DataTable";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";

interface ReminderRow {
  id: string;
  reminderType: string;
  title: string;
  targetDate: string;
  totalSentCount: number;
  failedCount: number;
  emailSentCount: number;
  whatsappSentCount: number;
  status: string;
}

export function RemindersIndex() {
  const { data = [], isLoading } = useQuery({
    queryKey: ["erp-reminders"],
    queryFn: async () => (await apiClient.get<ReminderRow[]>("/api/reminders")).data,
  });

  const columns = React.useMemo<ColumnDef<ReminderRow>[]>(
    () => [
      { accessorKey: "title", header: "Reminder", cell: ({ row }) => <div><p className="font-bold">{row.original.title}</p><p className="text-[11px] text-muted-foreground">{row.original.reminderType}</p></div> },
      { accessorKey: "targetDate", header: "Target Date", cell: ({ row }) => String(row.original.targetDate).slice(0, 10) },
      {
        id: "counts",
        header: "Sent Counts",
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            <Badge tone="emerald">Total: {row.original.totalSentCount}</Badge>
            <Badge tone="blue">Email: {row.original.emailSentCount}</Badge>
            {row.original.failedCount > 0 && <Badge tone="rose">Failed: {row.original.failedCount}</Badge>}
          </div>
        ),
      },
      { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Bell size={18} className="text-primary" /> Unified Reminders &amp; Sent Counts</h1>
        <p className="text-xs text-muted-foreground">Tracks every automated and manual reminder dispatched across all modules.</p>
      </div>
      <DataTable columns={columns} data={data} isLoading={isLoading} searchPlaceholder="Search reminders..." />
    </div>
  );
}
