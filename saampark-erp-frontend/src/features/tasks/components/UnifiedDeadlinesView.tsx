"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, Clock, ExternalLink, Lock } from "lucide-react";
import { DataTable } from "@/common/components/DataTable";
import type { ServerTablePaginationBinding } from "@/common/hooks/useServerTableState";
import { StatusBadge } from "@/common/components/StatusBadge";
import { UserAvatar } from "@/common/components/UserAvatar";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { formatTime12Hr } from "@/common/utility/timeFormat";
import { SOURCE_META, type UnifiedTasksFeedResponse, type UnifiedWorkItem, type UnifiedWorkSource } from "../types";

const SOURCE_ORDER: UnifiedWorkSource[] = [
  "TASK",
  "LEAD_FOLLOWUP",
  "PROJECT_DEADLINE",
  "MILESTONE",
  "DM_DELIVERABLE",
  "LEGAL_FILING",
  "SUPPORT_TICKET",
];

export function UnifiedDeadlinesView({
  feed,
  isLoading,
  horizon,
  onHorizonChange,
  onQuickCompleteTask,
  onQuickCompleteMilestone,
  completingId,
  onRefresh,
  sourceFilter: propSourceFilter,
  onSourceFilterChange,
  serverPagination,
}: {
  feed: UnifiedTasksFeedResponse | undefined;
  isLoading: boolean;
  horizon: "ALL" | "TODAY" | "OVERDUE" | "UPCOMING";
  onHorizonChange: (next: "ALL" | "TODAY" | "OVERDUE" | "UPCOMING") => void;
  onQuickCompleteTask: (taskId: string) => void;
  onQuickCompleteMilestone: (milestoneId: string) => void;
  completingId: string | null;
  onRefresh: () => void;
  sourceFilter?: "ALL" | UnifiedWorkSource;
  onSourceFilterChange?: (next: "ALL" | UnifiedWorkSource) => void;
  serverPagination?: ServerTablePaginationBinding;
}) {
  const [localSourceFilter, setLocalSourceFilter] = useState<"ALL" | UnifiedWorkSource>("ALL");
  const sourceFilter = propSourceFilter ?? localSourceFilter;
  const setSourceFilter = (next: "ALL" | UnifiedWorkSource) => {
    if (onSourceFilterChange) onSourceFilterChange(next);
    else setLocalSourceFilter(next);
  };

  const items = feed?.items ?? [];
  const summary = feed?.summary;

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      if (sourceFilter !== "ALL" && it.source !== sourceFilter) return false;
      if (horizon === "TODAY" && !it.isToday) return false;
      if (horizon === "OVERDUE" && !it.isOverdue) return false;
      if (horizon === "UPCOMING" && (it.isOverdue || it.isToday || !it.dueDate)) return false;
      return true;
    });
  }, [items, sourceFilter, horizon]);

  const columns = useMemo<ColumnDef<UnifiedWorkItem>[]>(
    () => [
      {
        accessorKey: "source",
        header: "Module",
        cell: ({ row }) => {
          const meta = SOURCE_META[row.original.source];
          return (
            <div className="space-y-0.5 whitespace-nowrap">
              <Badge tone={meta.tone}>{meta.shortLabel}</Badge>
              <p className="font-mono text-[10px] font-bold text-muted-foreground">{row.original.code}</p>
            </div>
          );
        },
      },
      {
        accessorKey: "title",
        header: "Work Item & Context",
        cell: ({ row }) => {
          const it = row.original;
          return (
            <div className="min-w-[220px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <Link href={it.href} className="font-bold text-foreground hover:text-primary hover:underline">
                  {it.title}
                </Link>
                {it.isLocked && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm bg-rose-600 text-white text-[9.5px] font-extrabold">
                    <Lock size={9} /> LOCKED
                  </span>
                )}
                {it.progressLabel && !it.isLocked && (
                  <Badge tone="slate">{it.progressLabel}</Badge>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground truncate max-w-[360px] mt-0.5">{it.subtitle}</p>
            </div>
          );
        },
      },
      {
        id: "assignee",
        header: "Assigned To",
        cell: ({ row }) => (
          <UserAvatar
            name={row.original.assignee?.fullName}
            avatarUrl={row.original.assignee?.avatarUrl}
            size="sm"
          />
        ),
      },
      {
        accessorKey: "dueDate",
        header: "Due Date / Time",
        cell: ({ row }) => {
          const it = row.original;
          if (!it.dueDate) return <span className="text-muted-foreground text-[11px]">No deadline</span>;
          const timeLabel = formatTime12Hr(it.dueTime);
          return (
            <div className="font-mono text-xs whitespace-nowrap">
              <p
                className={`font-bold inline-flex items-center gap-1 ${
                  it.isOverdue ? "text-rose-600" : it.isToday ? "text-amber-600" : "text-foreground"
                }`}
              >
                <Clock size={11} />
                {it.dueDate}
                {timeLabel ? ` • ${timeLabel}` : ""}
              </p>
              <div>
                {it.isOverdue && (
                  <span className="text-[9.5px] px-1 py-0.5 rounded-sm bg-rose-100 text-rose-700 font-extrabold">OVERDUE</span>
                )}
                {it.isToday && (
                  <span className="text-[9.5px] px-1 py-0.5 rounded-sm bg-amber-100 text-amber-800 font-extrabold">DUE TODAY</span>
                )}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "priority",
        header: "Priority & Status",
        cell: ({ row }) => (
          <div className="space-y-1">
            <Badge
              tone={
                row.original.priority === "URGENT" || row.original.priority === "HIGH"
                  ? "rose"
                  : row.original.priority === "MEDIUM"
                    ? "amber"
                    : "slate"
              }
            >
              {row.original.priority}
            </Badge>
            <div>
              <StatusBadge status={row.original.status} />
            </div>
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Action</span>,
        enableSorting: false,
        cell: ({ row }) => {
          const it = row.original;
          const busy = completingId === it.entityId;
          return (
            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
              {it.canQuickComplete && it.source === "TASK" && (
                <Button
                  size="sm"
                  variant="success"
                  className="h-7 px-2 text-[11px]"
                  isLoading={busy}
                  onClick={() => onQuickCompleteTask(it.entityId)}
                >
                  <CheckCircle2 size={11} /> Done
                </Button>
              )}
              {it.canQuickComplete && it.source === "MILESTONE" && (
                <Button
                  size="sm"
                  variant="success"
                  className="h-7 px-2 text-[11px]"
                  isLoading={busy}
                  onClick={() => onQuickCompleteMilestone(it.entityId)}
                >
                  <CheckCircle2 size={11} /> Complete
                </Button>
              )}
              <Link href={it.href}>
                <Button size="sm" variant="secondary" className="h-7 px-2 text-[11px]">
                  Open <ExternalLink size={10} />
                </Button>
              </Link>
            </div>
          );
        },
      },
    ],
    [completingId, onQuickCompleteMilestone, onQuickCompleteTask]
  );

  return (
    <div className="space-y-3">
      {/* Time Horizon + Source Breakdown Filter Strip */}
      <div className="surface-card p-2.5 space-y-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "ALL" as const, label: `All Active (${summary?.total ?? 0})` },
              { id: "TODAY" as const, label: `Due Today (${summary?.todayCount ?? 0})` },
              { id: "OVERDUE" as const, label: `Overdue (${summary?.overdueCount ?? 0})` },
              { id: "UPCOMING" as const, label: `Upcoming (${summary?.upcomingCount ?? 0})` },
            ].map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => onHorizonChange(h.id)}
                className={`px-2.5 py-1 rounded-sm font-bold text-[11px] cursor-pointer transition-colors ${
                  horizon === h.id
                    ? h.id === "OVERDUE"
                      ? "bg-rose-600 text-white"
                      : h.id === "TODAY"
                        ? "bg-amber-600 text-white"
                        : "bg-primary text-white"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {h.label}
              </button>
            ))}
          </div>
          <span className="text-[10.5px] font-mono text-muted-foreground">
            Synced live across Tasks, Leads, Projects, Milestones, DM, Legal &amp; Tickets
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1 pt-1.5 border-t border-border/70">
          <button
            type="button"
            onClick={() => setSourceFilter("ALL")}
            className={`px-2 py-0.5 rounded-sm text-[10.5px] font-bold cursor-pointer ${
              sourceFilter === "ALL" ? "bg-foreground text-background" : "bg-muted/70 text-muted-foreground hover:text-foreground"
            }`}
          >
            All Modules ({summary?.total ?? 0})
          </button>
          {SOURCE_ORDER.map((src) => {
            const count = summary?.bySource?.[src] ?? 0;
            const active = sourceFilter === src;
            return (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className={`px-2 py-0.5 rounded-sm text-[10.5px] font-bold cursor-pointer ${
                  active ? "bg-primary text-white" : "bg-muted/70 text-muted-foreground hover:text-foreground"
                }`}
              >
                {SOURCE_META[src].shortLabel} ({count})
              </button>
            );
          })}
        </div>
      </div>

      <DataTable
        columns={columns}
        data={serverPagination ? items : filteredItems}
        isLoading={isLoading}
        serverPagination={serverPagination}
        onRefresh={onRefresh}
        dateFieldKey="dueDate"
        exportFilename="my-day-all-deadlines.csv"
        emptyText="All caught up! No matching deadlines, follow-ups, or open tasks in this view."
        searchPlaceholder="Search code (PRJ/LD/ENG/LGL/TKT), title, client, phone..."
      />
    </div>
  );
}
