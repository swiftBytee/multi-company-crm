"use client";

import * as React from "react";
import { cn } from "@/common/utility/cn";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton-shimmer rounded-sm", className)} aria-hidden="true" />;
}

export function KpiRowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card-3d p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <Skeleton className="h-9 w-9" />
            <Skeleton className="h-5 w-20" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-3.5 w-36" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TableRowsSkeleton({ rows = 6, cols = 6 }: { rows?: number; cols?: number }) {
  const widths = ["w-36", "w-28", "w-24", "w-20", "w-16", "w-24"];
  return (
    <>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <tr key={rIdx}>
          {Array.from({ length: cols }).map((__, cIdx) => (
            <td key={cIdx} className="px-3 py-3">
              <div className="space-y-1.5">
                <Skeleton className={cn("h-3.5", widths[(rIdx + cIdx) % widths.length])} />
                {cIdx === 0 && <Skeleton className="h-2.5 w-24 opacity-75" />}
              </div>
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function TableSkeleton({ rows = 6, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="surface-card overflow-hidden">
      <div className="p-3 border-b border-border flex items-center justify-between gap-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-8 w-32" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted/70 border-b border-border">
            <tr>
              {Array.from({ length: cols }).map((_, i) => (
                <th key={i} className="px-3 py-2.5 text-left">
                  <Skeleton className="h-3 w-20" />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            <TableRowsSkeleton rows={rows} cols={cols} />
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function CardGridSkeleton({ count = 4, cols = 2 }: { count?: number; cols?: 2 | 3 }) {
  return (
    <div className={cn("grid grid-cols-1 gap-4", cols === 3 ? "md:grid-cols-2 lg:grid-cols-3" : "lg:grid-cols-2")}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card-3d p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1.5 flex-1">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-32" />
            </div>
            <Skeleton className="h-5 w-16" />
          </div>
          <Skeleton className="h-2.5 w-full" />
          <div className="flex items-center justify-between pt-2 border-t border-border">
            <Skeleton className="h-7 w-24" />
            <Skeleton className="h-7 w-32" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-64" />
          <Skeleton className="h-3.5 w-80" />
        </div>
        <Skeleton className="h-7 w-36" />
      </div>
      <KpiRowSkeleton count={4} />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="card-3d p-5 space-y-4">
            <div className="flex justify-between items-center">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-5 w-16" />
            </div>
            <Skeleton className="h-36 w-full" />
            <div className="grid grid-cols-3 gap-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          </div>
        ))}
      </div>
      <CardGridSkeleton count={2} cols={2} />
    </div>
  );
}

export function DetailPageSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-36" />
          <Skeleton className="h-6 w-72" />
          <Skeleton className="h-3.5 w-60" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-8 w-28" />
        </div>
      </div>
      <KpiRowSkeleton count={4} />
      <div className="flex gap-2 border-b border-border pb-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-32" />
        ))}
      </div>
      <TableSkeleton rows={5} cols={5} />
    </div>
  );
}

export function DocumentPreviewSkeleton() {
  return (
    <div className="p-5 bg-surface border border-border rounded-sm space-y-4">
      <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-16 w-16" />
          <div className="space-y-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-3.5 w-64" />
          </div>
        </div>
        <Skeleton className="h-16 w-44" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
      <TableSkeleton rows={4} cols={5} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    </div>
  );
}

export function PageShellSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-3.5 w-80" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-8 w-32" />
        </div>
      </div>
      <KpiRowSkeleton count={4} />
      <TableSkeleton rows={6} cols={6} />
    </div>
  );
}
