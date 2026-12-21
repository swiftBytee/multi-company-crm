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
import { ArrowUpDown, Calendar, ChevronLeft, ChevronRight, Download, Filter, Printer, RefreshCw, Search, X } from "lucide-react";
import { downloadCsv } from "@/common/utility/csvExport";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { TableRowsSkeleton } from "./Skeleton";

export interface DataTableQuickFilter<TData> {
  id: string;
  label: string;
  options: Array<{ value: string; label: string }>;
  predicate: (row: TData, value: string) => boolean;
}

const DATE_KEYS = [
  "invoiceDate",
  "expenseDate",
  "paidAt",
  "dueDate",
  "dueOrExpiryDate",
  "serviceStartDate",
  "reminderDate",
  "deadlineDate",
  "attendanceDate",
  "shiftDate",
  "createdAt",
];

function collectRowText(obj: unknown, out: string[], depth = 0): void {
  if (obj === null || obj === undefined || depth > 3) return;
  if (typeof obj === "string" || typeof obj === "number" || typeof obj === "boolean") {
    out.push(String(obj));
    return;
  }
  if (Array.isArray(obj)) {
    for (let i = 0; i < Math.min(obj.length, 25); i++) {
      collectRowText(obj[i], out, depth + 1);
    }
    return;
  }
  if (typeof obj === "object") {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (k === "qrDataUrl" || k === "secretValueEncrypted" || k === "portalPasswordHash") continue;
      collectRowText(v, out, depth + 1);
    }
  }
}

function deepRowGlobalFilter<TData>(row: { original: TData }, _columnId: string, filterValue: unknown): boolean {
  const rawQuery = String(filterValue ?? "").trim().toLowerCase();
  if (!rawQuery) return true;
  const parts: string[] = [];
  collectRowText(row.original, parts, 0);
  const haystack = parts.join(" ").toLowerCase();
  if (haystack.includes(rawQuery)) return true;
  // Also match stripped alphanumeric numbers/codes (e.g., typing "2601" or "INV2026272601" or phone without dashes/spaces)
  const normQ = rawQuery.replace(/[^a-z0-9]/g, "");
  if (normQ.length >= 2) {
    const normHay = haystack.replace(/[^a-z0-9]/g, "");
    if (normHay.includes(normQ)) return true;
  }
  return false;
}

function extractRowDateIso(row: unknown, explicitKey?: string): string | null {
  if (!row || typeof row !== "object") return null;
  const obj = row as Record<string, unknown>;
  const keys = explicitKey ? [explicitKey, ...DATE_KEYS] : DATE_KEYS;
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}/.test(val)) {
      return val.slice(0, 10);
    }
  }
  return null;
}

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
  quickFilters?: DataTableQuickFilter<TData>[];
  exportFilename?: string;
  onRefresh?: () => void;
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
  quickFilters,
  exportFilename,
  onRefresh,
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = React.useState("");
  const [filterValues, setFilterValues] = React.useState<Record<string, string>>({});
  const [monthFilter, setMonthFilter] = React.useState("");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");

  const hasDateValues = React.useMemo(
    () => !hideDateFilter && data.some((r) => extractRowDateIso(r, dateFieldKey) !== null),
    [data, hideDateFilter, dateFieldKey]
  );

  const filteredData = React.useMemo(() => {
    let rows = data;
    if (quickFilters && quickFilters.length > 0) {
      const active = quickFilters.filter((f) => filterValues[f.id]);
      if (active.length > 0) {
        rows = rows.filter((row) => active.every((f) => f.predicate(row, filterValues[f.id])));
      }
    }
    if (monthFilter || dateFrom || dateTo) {
      rows = rows.filter((row) => {
        const d = extractRowDateIso(row, dateFieldKey);
        if (!d) return false;
        if (monthFilter && !d.startsWith(monthFilter)) return false;
        if (dateFrom && d < dateFrom) return false;
        if (dateTo && d > dateTo) return false;
        return true;
      });
    }
    return rows;
  }, [data, quickFilters, filterValues, monthFilter, dateFrom, dateTo, dateFieldKey]);

  const activeFilterCount =
    Object.values(filterValues).filter(Boolean).length +
    (monthFilter ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0);

  const table = useReactTable({
    data: filteredData,
    columns,
    state: { sorting, globalFilter },
    globalFilterFn: deepRowGlobalFilter,
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 15 } },
  });

  const handleExportCsv = () => {
    const rows = table.getFilteredRowModel().rows.map((r) => r.original as Record<string, unknown>);
    if (rows.length === 0) return;
    const sample = rows[0];
    const keys = Object.keys(sample).filter((k) => {
      const v = sample[k];
      return v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean";
    });
    if (keys.length === 0) return;
    downloadCsv(
      exportFilename || `export-${new Date().toISOString().slice(0, 10)}.csv`,
      keys.map((k) => ({ key: k, label: k })),
      rows
    );
  };

  return (
    <div className="space-y-3">
      <div className="surface-card p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[200px]">
            {onRefresh && (
              <Button variant="secondary" size="icon" title="Refresh records" onClick={onRefresh} className="h-8 w-8 shrink-0">
                <RefreshCw size={13} />
              </Button>
            )}
            {quickFilters && quickFilters.length > 0 && (
              <>
                {quickFilters.map((qf) => (
                  <div key={qf.id} className="relative inline-flex items-center shrink-0">
                    <Filter size={11} className="absolute left-2.5 text-muted-foreground pointer-events-none" />
                    <select
                      value={filterValues[qf.id] || ""}
                      onChange={(e) => setFilterValues((prev) => ({ ...prev, [qf.id]: e.target.value }))}
                      className={`inputField w-auto min-w-[120px] h-8 pl-7 pr-6 text-xs font-semibold ${
                        filterValues[qf.id] ? "border-primary text-primary bg-blue-50/40 dark:bg-blue-950/30" : ""
                      }`}
                    >
                      <option value="">All {qf.label}</option>
                      {qf.options.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </>
            )}

            {hasDateValues && (
              <div className="inline-flex flex-wrap items-center gap-1.5 shrink-0">
                <div className="relative inline-flex items-center">
                  <Calendar size={11} className="absolute left-2 text-indigo-500 pointer-events-none" />
                  <input
                    type="month"
                    value={monthFilter}
                    onChange={(e) => {
                      setMonthFilter(e.target.value);
                      if (e.target.value) { setDateFrom(""); setDateTo(""); }
                    }}
                    title="Filter by Month"
                    className={`inputField w-[132px] h-8 pl-6 pr-1.5 text-[11px] font-semibold ${monthFilter ? "border-primary text-primary" : ""}`}
                  />
                </div>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => { setDateFrom(e.target.value); if (e.target.value) setMonthFilter(""); }}
                  title="From Date"
                  className={`inputField w-[124px] h-8 px-2 text-[11px] font-semibold hidden xl:block ${dateFrom ? "border-primary text-primary" : ""}`}
                />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => { setDateTo(e.target.value); if (e.target.value) setMonthFilter(""); }}
                  title="To Date"
                  className={`inputField w-[124px] h-8 px-2 text-[11px] font-semibold hidden xl:block ${dateTo ? "border-primary text-primary" : ""}`}
                />
              </div>
            )}

            {activeFilterCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setFilterValues({}); setMonthFilter(""); setDateFrom(""); setDateTo(""); }}
                className="h-8 text-rose-600 hover:text-rose-700 shrink-0"
              >
                <X size={12} /> Clear ({activeFilterCount})
              </Button>
            )}

            {!hideSearch && (
              <Input
                value={globalFilter}
                onChange={(e) => setGlobalFilter(e.target.value)}
                placeholder={searchPlaceholder}
                leftIcon={<Search size={13} />}
                className="h-8 w-52 sm:w-60"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {toolbarRight}
            <Button variant="secondary" size="sm" onClick={handleExportCsv} disabled={table.getFilteredRowModel().rows.length === 0} title="Export table to Excel CSV">
              <Download size={12} /> Excel
            </Button>
            <Button variant="secondary" size="sm" onClick={() => window.print()} title="Print table" className="hidden sm:inline-flex">
              <Printer size={12} /> Print
            </Button>
          </div>
        </div>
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
                <TableRowsSkeleton rows={6} cols={columns.length} />
              ) : table.getRowModel().rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="h-24 text-center text-muted-foreground">{emptyText}</td>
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

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <select
            value={table.getState().pagination.pageSize}
            onChange={(e) => table.setPageSize(Number(e.target.value))}
            className="inputField h-7 w-16 text-xs"
          >
            {[10, 15, 25, 50, 100].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <span>
            Page {table.getState().pagination.pageIndex + 1} of {Math.max(1, table.getPageCount())} ({table.getFilteredRowModel().rows.length} rows)
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>
            <ChevronLeft size={14} /> Prev
          </Button>
          <Button variant="secondary" size="sm" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>
            Next <ChevronRight size={14} />
          </Button>
        </div>
      </div>
    </div>
  );
}
