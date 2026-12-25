"use client";

import * as React from "react";
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowUpDown, Calendar, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  searchPlaceholder?: string;
  hideSearch?: boolean;
  hideDateFilter?: boolean;
  dateFieldKey?: string;
  isLoading?: boolean;
  emptyText?: string;
  toolbarRight?: React.ReactNode;
}

const DATE_KEYS = ["createdAt", "updatedAt", "lastLoginAt", "dateOfBirth"];

function extractDateIso(row: unknown, explicitKey?: string): string | null {
  if (!row || typeof row !== "object") return null;
  const obj = row as Record<string, unknown>;
  for (const k of explicitKey ? [explicitKey, ...DATE_KEYS] : DATE_KEYS) {
    const val = obj[k];
    if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
  }
  return null;
}

function buildPageButtons(currentPage: number, totalPages: number): Array<number | "ellipsis"> {
  const safeTotal = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, currentPage), safeTotal);
  if (safeTotal <= 7) return Array.from({ length: safeTotal }, (_, i) => i + 1);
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
      if (gap === 2) out.push(sorted[i - 1] + 1);
      else if (gap > 2) out.push("ellipsis");
    }
    out.push(num);
  }
  return out;
}

export function DataTable<TData, TValue>({
  columns,
  data,
  searchPlaceholder = "Search records...",
  hideSearch = false,
  hideDateFilter = false,
  dateFieldKey,
  isLoading = false,
  emptyText = "No records found.",
  toolbarRight,
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = React.useState("");
  const [monthFilter, setMonthFilter] = React.useState("");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");

  const hasDateValues = React.useMemo(
    () => !hideDateFilter && data.some((r) => extractDateIso(r, dateFieldKey) !== null),
    [data, hideDateFilter, dateFieldKey]
  );

  const dateFilteredData = React.useMemo(() => {
    if (!monthFilter && !dateFrom && !dateTo) return data;
    return data.filter((r) => {
      const d = extractDateIso(r, dateFieldKey);
      if (!d) return false;
      if (monthFilter && !d.startsWith(monthFilter)) return false;
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      return true;
    });
  }, [data, monthFilter, dateFrom, dateTo, dateFieldKey]);

  const table = useReactTable({
    data: dateFilteredData,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 15 } },
  });

  const filteredCount = table.getFilteredRowModel().rows.length;
  const pageIndex = table.getState().pagination.pageIndex;
  const currentPage = pageIndex + 1;
  const totalPages = Math.max(1, table.getPageCount());
  const pageButtons = buildPageButtons(currentPage, totalPages);

  return (
    <div className="space-y-3">
      <div className="surface-card p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
          {!hideSearch && (
            <div className="w-full sm:w-64">
              <Input
                value={globalFilter}
                onChange={(e) => setGlobalFilter(e.target.value)}
                placeholder={searchPlaceholder}
                leftIcon={<Search size={14} />}
                className="h-8"
              />
            </div>
          )}

          {hasDateValues && (
            <div className="inline-flex flex-wrap items-center gap-1.5">
              <div className="relative inline-flex items-center">
                <Calendar size={11} className="absolute left-2.5 text-indigo-500 pointer-events-none" />
                <input
                  type="month"
                  value={monthFilter}
                  onChange={(e) => { setMonthFilter(e.target.value); if (e.target.value) { setDateFrom(""); setDateTo(""); } }}
                  title="Filter by Month"
                  className="inputField w-[132px] h-8 pl-7 pr-1.5 text-[11px] font-semibold"
                />
              </div>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => { setDateFrom(e.target.value); if (e.target.value) setMonthFilter(""); }}
                title="From Date"
                className="inputField w-[124px] h-8 px-2 text-[11px] font-semibold"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => { setDateTo(e.target.value); if (e.target.value) setMonthFilter(""); }}
                title="To Date"
                className="inputField w-[124px] h-8 px-2 text-[11px] font-semibold"
              />
              {(monthFilter || dateFrom || dateTo) && (
                <Button variant="ghost" size="sm" className="h-8 text-rose-600" onClick={() => { setMonthFilter(""); setDateFrom(""); setDateTo(""); }}>
                  <X size={12} /> Clear
                </Button>
              )}
            </div>
          )}

          <Badge tone="blue" className="h-7 px-2.5 font-mono">
            {filteredCount} {filteredCount === 1 ? "Row" : "Rows"}
          </Badge>
        </div>

        {toolbarRight && <div className="flex flex-wrap items-center gap-2">{toolbarRight}</div>}
      </div>

      <div className="surface-card overflow-hidden">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/80 border-b border-border">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => (
                    <th
                      key={header.id}
                      onClick={header.column.getCanSort() ? header.column.getToggleSortingHandler() : undefined}
                      className={`h-10 px-3 text-left font-bold uppercase tracking-wider text-[11px] text-muted-foreground whitespace-nowrap ${
                        header.column.getCanSort() ? "cursor-pointer select-none hover:text-foreground" : ""
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                        {header.column.getCanSort() && <ArrowUpDown size={11} className="opacity-50" />}
                      </span>
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-border/70">
              {isLoading ? (
                <tr>
                  <td colSpan={columns.length} className="h-32 text-center">
                    <div className="flex items-center justify-center gap-2 text-muted-foreground">
                      <span className="h-4 w-4 rounded-full border-2 border-primary/25 border-t-primary animate-spin" />
                      <span>Loading records...</span>
                    </div>
                  </td>
                </tr>
              ) : table.getRowModel().rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                    {emptyText}
                  </td>
                </tr>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <tr key={row.id} className="hover:bg-primary/[0.03] dark:hover:bg-white/[0.03] transition-colors">
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-3 py-2.5 align-middle text-foreground">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="surface-card px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Page <strong className="text-foreground font-mono">{currentPage}</strong> of{" "}
          <strong className="text-foreground font-mono">{totalPages}</strong> (
          <strong className="text-foreground font-mono">{filteredCount}</strong> rows)
        </span>
        <div className="flex flex-wrap items-center gap-1">
          <Button variant="secondary" size="sm" className="h-7 px-2" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>
            <ChevronLeft size={13} /> Prev
          </Button>
          {pageButtons.map((item, idx) =>
            item === "ellipsis" ? (
              <span key={`el-${idx}`} className="px-1.5 font-bold select-none">...</span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => table.setPageIndex(item - 1)}
                className={`min-w-[28px] h-7 px-2 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer ${
                  item === currentPage
                    ? "bg-primary text-white border-primary"
                    : "bg-surface text-foreground border-border hover:border-primary/60"
                }`}
              >
                {item}
              </button>
            )
          )}
          <Button variant="secondary" size="sm" className="h-7 px-2" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>
            Next <ChevronRight size={13} />
          </Button>
        </div>
      </div>
    </div>
  );
}
