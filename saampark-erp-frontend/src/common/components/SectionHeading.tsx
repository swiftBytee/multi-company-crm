import type { ReactNode } from "react";
export function SectionHeading({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 border-l-4 border-primary pl-3 py-1 bg-primary/5 rounded-r-sm">
      <h2 className="text-xs font-bold text-foreground uppercase tracking-wider">{title}</h2>
      {right}
    </div>
  );
}
