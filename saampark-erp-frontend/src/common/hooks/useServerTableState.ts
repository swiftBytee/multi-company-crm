"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { PaginationMeta } from "@/common/constants/types";

export interface ServerTablePaginationBinding {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  search: string;
  month: string;
  dateFrom: string;
  dateTo: string;
  sortBy: string;
  sortOrder: "asc" | "desc";
  filters: Record<string, string>;
  isFetching?: boolean;
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
  onSearchChange: (search: string) => void;
  onMonthChange: (month: string) => void;
  onDateFromChange: (dateFrom: string) => void;
  onDateToChange: (dateTo: string) => void;
  onSortChange: (sortBy: string, sortOrder: "asc" | "desc") => void;
  onFilterChange: (id: string, value: string) => void;
  onClearFilters: () => void;
}

export function useServerTableState(options?: {
  defaultLimit?: number;
  defaultSortBy?: string;
  defaultSortOrder?: "asc" | "desc";
  debounceMs?: number;
}) {
  const defaultLimit = options?.defaultLimit ?? 15;
  const debounceMs = options?.debounceMs ?? 350;

  const [page, setPage] = useState(1);
  const [limit, setLimitState] = useState(defaultLimit);
  const [search, setSearchState] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [month, setMonthState] = useState("");
  const [dateFrom, setDateFromState] = useState("");
  const [dateTo, setDateToState] = useState("");
  const [sortBy, setSortBy] = useState(options?.defaultSortBy ?? "");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">(options?.defaultSortOrder ?? "desc");
  const [filters, setFilters] = useState<Record<string, string>>({});

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, debounceMs);
    return () => clearTimeout(t);
  }, [search, debounceMs]);

  const setSearch = useCallback((val: string) => {
    setSearchState(val);
    setPage(1);
  }, []);

  const setLimit = useCallback((nextLimit: number) => {
    setLimitState(nextLimit);
    setPage(1);
  }, []);

  const setMonth = useCallback((val: string) => {
    setMonthState(val);
    if (val) {
      setDateFromState("");
      setDateToState("");
    }
    setPage(1);
  }, []);

  const setDateFrom = useCallback((val: string) => {
    setDateFromState(val);
    if (val) setMonthState("");
    setPage(1);
  }, []);

  const setDateTo = useCallback((val: string) => {
    setDateToState(val);
    if (val) setMonthState("");
    setPage(1);
  }, []);

  const setSort = useCallback((nextBy: string, nextOrder: "asc" | "desc") => {
    setSortBy(nextBy);
    setSortOrder(nextOrder);
    setPage(1);
  }, []);

  const setFilter = useCallback((id: string, value: string) => {
    setFilters((prev) => ({ ...prev, [id]: value }));
    setPage(1);
  }, []);

  const clearFilters = useCallback(() => {
    setFilters({});
    setMonthState("");
    setDateFromState("");
    setDateToState("");
    setPage(1);
  }, []);

  const queryParams = useMemo(() => {
    const out: Record<string, unknown> = { page, limit };
    if (debouncedSearch) out.search = debouncedSearch;
    if (month) out.month = month;
    if (dateFrom) out.dateFrom = dateFrom;
    if (dateTo) out.dateTo = dateTo;
    if (sortBy) {
      out.sortBy = sortBy;
      out.sortOrder = sortOrder;
    }
    for (const [k, v] of Object.entries(filters)) {
      if (v) out[k] = v;
    }
    return out;
  }, [page, limit, debouncedSearch, month, dateFrom, dateTo, sortBy, sortOrder, filters]);

  const bindServerPagination = useCallback(
    (meta?: Partial<PaginationMeta> | null, isFetching?: boolean): ServerTablePaginationBinding => {
      const total = typeof meta?.total === "number" ? meta.total : 0;
      const totalPages =
        typeof meta?.totalPages === "number" && meta.totalPages > 0
          ? meta.totalPages
          : Math.max(1, Math.ceil(total / Math.max(1, limit)));
      return {
        page,
        limit,
        total,
        totalPages,
        search,
        month,
        dateFrom,
        dateTo,
        sortBy,
        sortOrder,
        filters,
        isFetching,
        onPageChange: setPage,
        onLimitChange: setLimit,
        onSearchChange: setSearch,
        onMonthChange: setMonth,
        onDateFromChange: setDateFrom,
        onDateToChange: setDateTo,
        onSortChange: setSort,
        onFilterChange: setFilter,
        onClearFilters: clearFilters,
      };
    },
    [page, limit, search, month, dateFrom, dateTo, sortBy, sortOrder, filters, setLimit, setSearch, setMonth, setDateFrom, setDateTo, setSort, setFilter, clearFilters]
  );

  return {
    page,
    setPage,
    limit,
    setLimit,
    search,
    debouncedSearch,
    setSearch,
    month,
    setMonth,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    sortBy,
    sortOrder,
    setSort,
    filters,
    setFilter,
    clearFilters,
    queryParams,
    bindServerPagination,
  };
}
