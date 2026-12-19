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
    <div className={cn("flex items-center gap-1 border-b border-border overflow-x-auto pb-0", className)}>
      {tabs.map((tab) => {
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={cn(
              "px-3.5 py-2 text-xs font-bold border-b-2 rounded-t-sm transition-all whitespace-nowrap cursor-pointer -mb-[1px]",
              active
                ? "border-blue-600 text-blue-600 bg-blue-50/80 dark:bg-blue-500/15 dark:text-blue-400"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-surface-hover/60"
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
