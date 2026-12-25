"use client";

import { useMemo, useState, type ReactNode } from "react";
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
import { ArrowUpDown, Calendar, Download, Filter, Printer, RefreshCw, Search, X } from "lucide-react";
import { downloadCsv } from "@/common/utility/csvExport";
import type { ServerTablePaginationBinding } from "@/common/hooks/useServerTableState";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { TableRowsSkeleton } from "./Skeleton";
import { PaginationBar } from "./PaginationBar";

export interface DataTableQuickFilter<TData> {
  id: string;
  label: string;
  options: Array<{ value: string; label: string }>;
  predicate?: (row: TData, value: string) => boolean;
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
  hidePagination?: boolean;
  hideDateFilter?: boolean;
  dateFieldKey?: string;
  isLoading?: boolean;
  emptyText?: string;
  toolbarRight?: ReactNode;
  quickFilters?: DataTableQuickFilter<TData>[];
  exportFilename?: string;
  onRefresh?: () => void;
  serverPagination?: ServerTablePaginationBinding;
}

export function DataTable<TData, TValue>({
  columns,
  data,
  searchPlaceholder = "Search records...",
  hideSearch = false,
  hidePagination = false,
  hideDateFilter = false,
  dateFieldKey,
  isLoading = false,
  emptyText = "No records found.",
  toolbarRight,
  quickFilters,
  exportFilename,
  onRefresh,
  serverPagination,
}: DataTableProps<TData, TValue>) {
  const isServer = Boolean(serverPagination);

  const [localSorting, setLocalSorting] = useState<SortingState>([]);
  const [localGlobalFilter, setLocalGlobalFilter] = useState("");
  const [localFilterValues, setLocalFilterValues] = useState<Record<string, string>>({});
  const [localMonthFilter, setLocalMonthFilter] = useState("");
  const [localDateFrom, setLocalDateFrom] = useState("");
  const [localDateTo, setLocalDateTo] = useState("");

  const filterValues = isServer ? serverPagination!.filters : localFilterValues;
  const monthFilter = isServer ? serverPagination!.month : localMonthFilter;
  const dateFrom = isServer ? serverPagination!.dateFrom : localDateFrom;
  const dateTo = isServer ? serverPagination!.dateTo : localDateTo;
  const searchVal = isServer ? serverPagination!.search : localGlobalFilter;

  const sorting: SortingState = useMemo(() => {
    if (isServer) {
      return serverPagination!.sortBy
        ? [{ id: serverPagination!.sortBy, desc: serverPagination!.sortOrder === "desc" }]
        : [];
    }
    return localSorting;
  }, [isServer, serverPagination, localSorting]);

  const hasDateValues = useMemo(() => {
    if (hideDateFilter) return false;
    if (isServer) return true;
    return data.some((r) => extractRowDateIso(r, dateFieldKey) !== null);
  }, [data, hideDateFilter, dateFieldKey, isServer]);

  const filteredData = useMemo(() => {
    if (isServer) return data;
    let rows = data;
    if (quickFilters && quickFilters.length > 0) {
      const active = quickFilters.filter((f) => filterValues[f.id] && f.predicate);
      if (active.length > 0) {
        rows = rows.filter((row) => active.every((f) => f.predicate!(row, filterValues[f.id])));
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
  }, [data, isServer, quickFilters, filterValues, monthFilter, dateFrom, dateTo, dateFieldKey]);

  const activeFilterCount =
    Object.values(filterValues).filter(Boolean).length +
    (monthFilter ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0);

  const table = useReactTable({
    data: filteredData,
    columns,
    state: isServer
      ? {
          sorting,
          pagination: {
            pageIndex: Math.max(0, serverPagination!.page - 1),
            pageSize: serverPagination!.limit,
          },
        }
      : { sorting, globalFilter: localGlobalFilter },
    manualPagination: isServer,
    manualFiltering: isServer,
    manualSorting: isServer,
    pageCount: isServer ? serverPagination!.totalPages : undefined,
    globalFilterFn: isServer ? undefined : deepRowGlobalFilter,
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(sorting) : updater;
      if (isServer) {
        if (next.length > 0) {
          serverPagination!.onSortChange(next[0].id, next[0].desc ? "desc" : "asc");
        } else {
          serverPagination!.onSortChange("", "desc");
        }
      } else {
        setLocalSorting(next);
      }
    },
    onGlobalFilterChange: isServer ? undefined : setLocalGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    ...(isServer
      ? {}
      : {
          getSortedRowModel: getSortedRowModel(),
          getFilteredRowModel: getFilteredRowModel(),
          ...(hidePagination ? {} : { getPaginationRowModel: getPaginationRowModel(), initialState: { pagination: { pageSize: 15 } } }),
        }),
  });

  const handleExportCsv = () => {
    const rows = (isServer ? table.getRowModel().rows : table.getFilteredRowModel().rows).map(
      (r) => r.original as Record<string, unknown>
    );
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

  const clientTotal = isServer ? 0 : table.getFilteredRowModel().rows.length;
  const clientPage = isServer ? 1 : table.getState().pagination.pageIndex + 1;
  const clientLimit = isServer ? 15 : table.getState().pagination.pageSize;
  const clientTotalPages = isServer ? 1 : Math.max(1, table.getPageCount());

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
                      onChange={(e) => {
                        if (isServer) serverPagination!.onFilterChange(qf.id, e.target.value);
                        else setLocalFilterValues((prev) => ({ ...prev, [qf.id]: e.target.value }));
                      }}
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
                      if (isServer) {
                        serverPagination!.onMonthChange(e.target.value);
                      } else {
                        setLocalMonthFilter(e.target.value);
                        if (e.target.value) { setLocalDateFrom(""); setLocalDateTo(""); }
                      }
                    }}
                    title="Filter by Month"
                    className={`inputField w-[132px] h-8 pl-6 pr-1.5 text-[11px] font-semibold ${monthFilter ? "border-primary text-primary" : ""}`}
                  />
                </div>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    if (isServer) serverPagination!.onDateFromChange(e.target.value);
                    else { setLocalDateFrom(e.target.value); if (e.target.value) setLocalMonthFilter(""); }
                  }}
                  title="From Date"
                  className={`inputField w-[124px] h-8 px-2 text-[11px] font-semibold hidden xl:block ${dateFrom ? "border-primary text-primary" : ""}`}
                />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    if (isServer) serverPagination!.onDateToChange(e.target.value);
                    else { setLocalDateTo(e.target.value); if (e.target.value) setLocalMonthFilter(""); }
                  }}
                  title="To Date"
                  className={`inputField w-[124px] h-8 px-2 text-[11px] font-semibold hidden xl:block ${dateTo ? "border-primary text-primary" : ""}`}
                />
              </div>
            )}

            <Badge tone="blue" className="h-7 px-2.5 font-mono shrink-0" title="Filtered record count">
              {(isServer ? serverPagination!.total : clientTotal).toLocaleString("en-IN")}{" "}
              {(isServer ? serverPagination!.total : clientTotal) === 1 ? "Row" : "Rows"}
            </Badge>

            {activeFilterCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (isServer) serverPagination!.onClearFilters();
                  else { setLocalFilterValues({}); setLocalMonthFilter(""); setLocalDateFrom(""); setLocalDateTo(""); }
                }}
                className="h-8 text-rose-600 hover:text-rose-700 shrink-0"
              >
                <X size={12} /> Clear ({activeFilterCount})
              </Button>
            )}

            {!hideSearch && (
              <Input
                value={searchVal}
                onChange={(e) => {
                  if (isServer) serverPagination!.onSearchChange(e.target.value);
                  else setLocalGlobalFilter(e.target.value);
                }}
                placeholder={searchPlaceholder}
                leftIcon={<Search size={13} />}
                className="h-8 w-52 sm:w-60"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {toolbarRight}
            <Button variant="secondary" size="sm" onClick={handleExportCsv} disabled={table.getRowModel().rows.length === 0} title="Export table to Excel CSV">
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

      {!hidePagination && (
        <PaginationBar
          page={isServer ? serverPagination!.page : clientPage}
          limit={isServer ? serverPagination!.limit : clientLimit}
          total={isServer ? serverPagination!.total : clientTotal}
          totalPages={isServer ? serverPagination!.totalPages : clientTotalPages}
          isFetching={isServer ? serverPagination!.isFetching : false}
          onPageChange={(nextPage) => {
            if (isServer) serverPagination!.onPageChange(nextPage);
            else table.setPageIndex(nextPage - 1);
          }}
          onLimitChange={(nextLimit) => {
            if (isServer) serverPagination!.onLimitChange(nextLimit);
            else table.setPageSize(nextLimit);
          }}
        />
      )}
    </div>
  );
}
