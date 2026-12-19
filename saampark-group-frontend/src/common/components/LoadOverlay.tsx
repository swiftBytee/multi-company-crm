"use client";

export function LoadOverlay({ visible, label = "Processing..." }: { visible: boolean; label?: string }) {
  if (!visible) return null;
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-surface/65 backdrop-blur-[1px] rounded-sm">
      <div className="flex items-center gap-2.5 bg-surface border border-border px-4 py-2.5 rounded-sm shadow-md">
        <span className="h-4 w-4 rounded-full border-2 border-primary/25 border-t-primary animate-spin" />
        <span className="text-xs font-semibold text-foreground">{label}</span>
      </div>
    </div>
  );
}
