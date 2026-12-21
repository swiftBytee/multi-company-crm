"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/common/utility/cn";

export interface SearchableOption {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
  searchKeywords?: string;
}

interface SearchableSelectProps {
  options: SearchableOption[];
  value: string;
  onChange: (value: string, option?: SearchableOption) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  isDisabled?: boolean;
  isClearable?: boolean;
  isLoading?: boolean;
  hasError?: boolean;
  className?: string;
}

interface MenuPos {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openUp: boolean;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Select option...",
  searchPlaceholder = "Type to search...",
  emptyText = "No matching options",
  isDisabled = false,
  isClearable = true,
  isLoading = false,
  hasError = false,
  className,
}: SearchableSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [menuPos, setMenuPos] = React.useState<MenuPos | null>(null);
  const [portalEl, setPortalEl] = React.useState<HTMLElement | null>(null);

  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const selected = React.useMemo(
    () => options.find((o) => o.value === value) ?? null,
    [options, value]
  );

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const hay = `${o.label} ${o.subtitle ?? ""} ${o.badge ?? ""} ${o.searchKeywords ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  const computePosition = React.useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const dialogAncestor = trigger.closest('[role="dialog"]') as HTMLElement | null;
    const target = dialogAncestor ?? document.body;
    setPortalEl(target);

    const rect = trigger.getBoundingClientRect();
    const minMenuWidth = Math.max(rect.width, 260);
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(150, Math.min(280, (openUp ? spaceAbove : spaceBelow) - 44));

    // Clamp horizontally inside viewport so wide dropdowns near right edge never overflow
    let desiredLeft = rect.left;
    if (desiredLeft + minMenuWidth > window.innerWidth - 12) {
      desiredLeft = Math.max(12, window.innerWidth - minMenuWidth - 12);
    }

    if (dialogAncestor) {
      // DialogContent has CSS transform (-translate-x/y-1/2), so fixed coords are relative to dialogRect
      const dRect = dialogAncestor.getBoundingClientRect();
      setMenuPos({
        top: openUp ? rect.top - dRect.top - 4 : rect.bottom - dRect.top + 4,
        left: desiredLeft - dRect.left,
        width: minMenuWidth,
        maxHeight,
        openUp,
      });
    } else {
      setMenuPos({
        top: openUp ? rect.top - 4 : rect.bottom + 4,
        left: desiredLeft,
        width: minMenuWidth,
        maxHeight,
        openUp,
      });
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;
    computePosition();
    const raf = requestAnimationFrame(() => inputRef.current?.focus());

    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
      setQuery("");
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        setQuery("");
      }
    };
    const onScrollOrResize = () => computePosition();

    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open, computePosition]);

  const dropdownMenu =
    open && menuPos && portalEl
      ? createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: menuPos.top,
              left: menuPos.left,
              width: menuPos.width,
              transform: menuPos.openUp ? "translateY(-100%)" : undefined,
              zIndex: 200,
            }}
            className="bg-surface border border-border rounded-sm shadow-2xl overflow-hidden pointer-events-auto"
          >
            <div className="p-2 border-b border-border bg-muted/50 flex items-center gap-1.5">
              <Search size={13} className="text-muted-foreground shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div
              style={{ maxHeight: menuPos.maxHeight }}
              className="overflow-y-auto divide-y divide-border/40"
            >
              {filtered.length === 0 ? (
                <p className="text-[11px] text-muted-foreground text-center py-4">{emptyText}</p>
              ) : (
                filtered.map((opt) => {
                  const active = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onChange(opt.value, opt);
                        setOpen(false);
                        setQuery("");
                      }}
                      className={cn(
                        "w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer",
                        active
                          ? "bg-primary/10 text-primary font-semibold"
                          : "hover:bg-surface-hover text-foreground"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate">{opt.label}</span>
                          {opt.badge && (
                            <span className="px-1.5 py-0.5 rounded-sm bg-muted border border-border text-[10px] font-semibold text-muted-foreground shrink-0">
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        {opt.subtitle && (
                          <p className="text-[10.5px] text-muted-foreground truncate">{opt.subtitle}</p>
                        )}
                      </div>
                      {active && <Check size={13} className="text-primary shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          portalEl
        )
      : null;

  return (
    <div ref={containerRef} className={cn("relative w-full", className)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={isDisabled}
        onClick={() => !isDisabled && setOpen((v) => !v)}
        className={cn(
          "inputField flex items-center justify-between gap-2 text-left cursor-pointer",
          hasError && "border-danger",
          isDisabled && "opacity-75 cursor-not-allowed"
        )}
      >
        <span className={cn("truncate text-xs", !selected && "text-muted-foreground")}>
          {isLoading ? "Loading..." : selected ? selected.label : placeholder}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {isClearable && selected && !isDisabled && (
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                onChange("", undefined);
              }}
              className="p-0.5 rounded-sm text-muted-foreground hover:text-foreground hover:bg-surface-hover"
              title="Clear selection"
            >
              <X size={12} />
            </span>
          )}
          <ChevronDown
            size={14}
            className={cn("text-muted-foreground transition-transform", open && "rotate-180")}
          />
        </span>
      </button>
      {dropdownMenu}
    </div>
  );
}
