"use client";

import Link from "next/link";
import { FolderKanban } from "lucide-react";
import type { DashboardSummaryData } from "../hooks/useDashboardSummary";

export function ProjectsOverviewCard({ data }: { data?: DashboardSummaryData }) {
  const pb = data?.projectsBreakdown ?? { total: 0, inProgress: 0, completed: 0, onHold: 0, avgProgress: 0 };
  const pct = Math.min(100, Math.max(0, pb.avgProgress));

  return (
    <div className="card-3d p-5 flex flex-col justify-between gap-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-sm bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-500/25 flex items-center justify-center">
            <FolderKanban size={15} />
          </div>
          <h3 className="text-sm font-extrabold text-foreground tracking-tight">Projects Overview</h3>
        </div>
        <Link href="/projects" className="text-[11px] font-bold text-blue-600 hover:underline">
          View all
        </Link>
      </div>

      {/* 3 Vivid Big Stat Columns */}
      <div className="grid grid-cols-3 gap-2 text-center py-2">
        <div>
          <p className="text-2xl sm:text-3xl font-black text-teal-600 dark:text-teal-400 leading-none">{pb.inProgress}</p>
          <p className="text-[11px] font-semibold text-muted-foreground mt-1.5">In Progress</p>
        </div>
        <div>
          <p className="text-2xl sm:text-3xl font-black text-blue-600 dark:text-blue-400 leading-none">{pb.completed}</p>
          <p className="text-[11px] font-semibold text-muted-foreground mt-1.5">Completed</p>
        </div>
        <div>
          <p className="text-2xl sm:text-3xl font-black text-amber-500 leading-none">{pb.onHold}</p>
          <p className="text-[11px] font-semibold text-muted-foreground mt-1.5">On Hold</p>
        </div>
      </div>

      {/* Tactile Mint Progress Bar */}
      <div className="relative h-8 rounded-sm bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 overflow-hidden flex items-center justify-center bar-groove-3d">
        <div
          style={{ width: `${Math.max(pct, pct > 0 ? 6 : 0)}%` }}
          className="absolute inset-y-0 left-0 bg-gradient-to-r from-emerald-400 to-teal-500 opacity-35 transition-all duration-500"
        />
        <span className="relative z-10 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
          Average Progression: {pct}%
        </span>
      </div>

      {/* Footer Dual Counters */}
      <div className="grid grid-cols-2 gap-2 pt-3 border-t border-border/70 text-center">
        <div>
          <p className="text-lg font-black text-foreground">{pb.total}</p>
          <p className="text-[11px] text-muted-foreground font-medium">Total Company Projects</p>
        </div>
        <div>
          <p className="text-lg font-black text-blue-600 dark:text-blue-400">{data?.totalLeads ?? 0}</p>
          <p className="text-[11px] text-muted-foreground font-medium">Active CRM Leads</p>
        </div>
      </div>
    </div>
  );
}
