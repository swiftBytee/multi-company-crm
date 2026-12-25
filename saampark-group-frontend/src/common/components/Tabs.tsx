"use client";

import { cn } from "@/common/utility/cn";

export interface TabItem {
  id: string;
  label: string;
}

export function Tabs({
  tabs,
  activeTab,
  onChange,
  className,
}: {
  tabs: TabItem[];
  activeTab: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/75 border border-border/70 overflow-x-auto max-w-full shadow-inner", className)}>
      {tabs.map((tab) => {
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={cn(
              "px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer",
              active
                ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-[0_2px_8px_rgba(15,23,42,0.08)] ring-1 ring-slate-200/70 dark:ring-slate-700"
                : "text-muted-foreground hover:text-foreground hover:bg-white/50 dark:hover:bg-slate-700/40"
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
