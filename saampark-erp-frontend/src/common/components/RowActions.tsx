"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Eye, MoreVertical, Pencil, Trash2 } from "lucide-react";
import { Button } from "./ui/button";

export interface ExtraAction {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  title?: string;
  className?: string;
}

export function RowActions({
  onView,
  onEdit,
  onDelete,
  disableDelete,
  extraActions,
}: {
  onView?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  disableDelete?: boolean;
  extraActions?: ExtraAction[];
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const items: Array<ExtraAction & { danger?: boolean }> = [];
  if (onView) items.push({ label: "View Details", icon: <Eye size={13} className="text-primary" />, onClick: onView });
  if (onEdit) items.push({ label: "Edit", icon: <Pencil size={13} className="text-amber-600" />, onClick: onEdit });
  for (const act of extraActions ?? []) {
    const isDanger = Boolean(act.className?.includes("danger") || /delete|cancel|revoke|reverse|remove/i.test(act.label));
    items.push({ ...act, danger: isDanger });
  }
  if (onDelete && !disableDelete) {
    items.push({ label: "Delete", icon: <Trash2 size={13} className="text-rose-600" />, onClick: onDelete, danger: true });
  }

  const updatePos = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = 200;
    const estHeight = Math.min(340, items.length * 34 + 16);
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow < estHeight && rect.top > estHeight ? rect.top - estHeight - 4 : rect.bottom + 4;
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
    setCoords({ top, left });
  }, [items.length]);

  useEffect(() => {
    if (!open) return;
    updatePos();
    const onDocClick = (e: MouseEvent) => {
      if (btnRef.current?.contains(e.target as Node) || menuRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const onScroll = () => setOpen(false);
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", updatePos);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", updatePos);
    };
  }, [open, updatePos]);

  if (items.length === 0) return null;

  return (
    <div className="flex items-center justify-end">
      <Button
        ref={btnRef}
        variant="ghost"
        size="icon"
        title="Actions"
        aria-label="Row actions"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="h-7 w-7 text-muted-foreground hover:text-foreground"
      >
        <MoreVertical size={15} />
      </Button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{ top: coords.top, left: coords.left, width: 200 }}
            className="fixed z-[9999] rounded-sm border border-border bg-surface shadow-xl py-1 text-xs animate-in fade-in-0 zoom-in-95 duration-100"
          >
            {items.map((item, idx) => (
              <button
                key={`${item.label}-${idx}`}
                type="button"
                title={item.title ?? item.label}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.onClick();
                }}
                className={`w-full px-3 py-2 flex items-center gap-2 text-left font-semibold transition-colors cursor-pointer ${
                  item.danger
                    ? "text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 border-t border-border/60 mt-0.5"
                    : "text-foreground hover:bg-surface-hover"
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}
