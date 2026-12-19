import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/common/utility/cn";
import { Badge, type BadgeTone } from "./ui/badge";

export function KpiCard({
  icon: Icon,
  colorClass,
  shadowClass = "shadow-blue-500/25",
  value,
  label,
  subtext,
  badgeText,
  badgeTone = "blue",
  topChip,
  footerNode,
}: {
  icon: LucideIcon;
  colorClass: string;
  shadowClass?: string;
  value: string | number;
  label: string;
  subtext?: string;
  badgeText?: string;
  badgeTone?: BadgeTone;
  topChip?: React.ReactNode;
  footerNode?: React.ReactNode;
}) {
  return (
    <div className="card-3d p-4 sm:p-5 flex items-center justify-between gap-4 group relative overflow-hidden">
      {/* Subtle top specular reflection */}
      <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-white dark:via-white/25 to-transparent pointer-events-none" />

      <div
        className={cn(
          "w-13 h-13 rounded-sm flex items-center justify-center text-white shrink-0 kpi-plate-3d group-hover:scale-105",
          colorClass,
          shadowClass
        )}
      >
        <Icon size={23} strokeWidth={2.2} />
      </div>

      <div className="text-right min-w-0 flex-1">
        <div className="flex items-center justify-end gap-2">
          <span className="text-2xl sm:text-[26px] font-black tracking-tight text-foreground leading-none truncate">
            {value}
          </span>
          {topChip}
        </div>
        <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground mt-1.5">
          {label}
        </p>
        <div className="mt-2 flex items-center justify-end gap-1.5 flex-wrap">
          {footerNode ? (
            footerNode
          ) : badgeText ? (
            <Badge tone={badgeTone}>{badgeText}</Badge>
          ) : subtext ? (
            <span className="text-[11px] font-medium text-muted-foreground truncate">{subtext}</span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
