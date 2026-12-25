"use client";

import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "./ui/button";

export interface PaginationBarProps {
  page: number;
  limit: number;
  total: number;
  totalPages?: number;
  onPageChange: (nextPage: number) => void;
  onLimitChange?: (nextLimit: number) => void;
  pageSizeOptions?: number[];
  isFetching?: boolean;
  compact?: boolean;
}

/**
 * Generates numbered pagination buttons:
 *   Prev  1  2  ...  last-1  last  Next
 * Keeps current page and immediate neighbors visible when navigating mid-range.
 */
export function buildPageButtons(currentPage: number, totalPages: number): Array<number | "ellipsis"> {
  const safeTotal = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, currentPage), safeTotal);

  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, i) => i + 1);
  }

  const pages = new Set<number>([1, 2, safeTotal - 1, safeTotal]);
  for (let p = safePage - 1; p <= safePage + 1; p++) {
    if (p >= 1 && p <= safeTotal) pages.add(p);
  }

  const sorted = Array.from(pages).sort((a, b) => a - b);
  const out: Array<number | "ellipsis"> = [];
  for (let i = 0; i < sorted.length; i++) {
    const num = sorted[i];
    if (i > 0) {
      const gap = num - sorted[i - 1];
      if (gap === 2) {
        out.push(sorted[i - 1] + 1);
      } else if (gap > 2) {
        out.push("ellipsis");
      }
    }
    out.push(num);
  }
  return out;
}

export function PaginationBar({
  page,
  limit,
  total,
  totalPages: propTotalPages,
  onPageChange,
  onLimitChange,
  pageSizeOptions = [10, 15, 25, 50, 100],
  isFetching = false,
  compact = false,
}: PaginationBarProps) {
  const safeLimit = Math.max(1, limit || 15);
  const totalPages = Math.max(1, propTotalPages ?? Math.ceil(Math.max(0, total) / safeLimit));
  const safePage = Math.min(Math.max(1, page || 1), totalPages);
  const startIdx = total === 0 ? 0 : (safePage - 1) * safeLimit + 1;
  const endIdx = Math.min(total, safePage * safeLimit);
  const buttons = buildPageButtons(safePage, totalPages);

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground ${
        compact ? "pt-2" : "surface-card px-3 py-2"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {onLimitChange && (
          <select
            value={safeLimit}
            onChange={(e) => onLimitChange(Number(e.target.value))}
            className="inputField h-7 w-16 text-xs font-semibold"
            aria-label="Rows per page"
          >
            {pageSizeOptions.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        )}
        <span className="font-medium">
          Showing <strong className="text-foreground font-mono">{startIdx}–{endIdx}</strong> of{" "}
          <strong className="text-foreground font-mono">{total.toLocaleString("en-IN")}</strong>{" "}
          <span className="hidden sm:inline">
            (Page <strong className="text-foreground font-mono">{safePage}</strong> of{" "}
            <strong className="text-foreground font-mono">{totalPages}</strong>)
          </span>
        </span>
        {isFetching && <Loader2 size={13} className="animate-spin text-primary shrink-0" />}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <Button
          variant="secondary"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage <= 1}
        >
          <ChevronLeft size={13} /> Prev
        </Button>

        {buttons.map((item, idx) =>
          item === "ellipsis" ? (
            <span
              key={`el-${idx}`}
              className="px-1.5 text-xs font-bold text-muted-foreground select-none"
              aria-hidden="true"
            >
              ...
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => item !== safePage && onPageChange(item)}
              aria-current={item === safePage ? "page" : undefined}
              className={`min-w-[28px] h-7 px-2 rounded-sm text-xs font-mono font-bold border transition-colors cursor-pointer ${
                item === safePage
                  ? "bg-primary text-white border-primary shadow-2xs"
                  : "bg-surface text-foreground border-border hover:border-primary/60 hover:bg-surface-hover"
              }`}
            >
              {item}
            </button>
          )
        )}

        <Button
          variant="secondary"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage >= totalPages}
        >
          Next <ChevronRight size={13} />
        </Button>
      </div>
    </div>
  );
}
