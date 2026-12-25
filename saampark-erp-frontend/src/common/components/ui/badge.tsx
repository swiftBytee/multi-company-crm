import type { ReactNode } from "react";
import { cn } from "@/common/utility/cn";

export type BadgeTone = "emerald" | "blue" | "amber" | "rose" | "purple" | "slate";

const toneMap: Record<BadgeTone, string> = {
  emerald: "badge-emerald",
  blue: "badge-blue",
  amber: "badge-amber",
  rose: "badge-rose",
  purple: "badge-purple",
  slate: "badge-slate",
};

export function Badge({
  tone = "slate",
  className,
  title,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide whitespace-nowrap",
        toneMap[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
