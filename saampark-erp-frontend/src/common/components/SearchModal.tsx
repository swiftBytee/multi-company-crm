"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { useIsMobile } from "@/common/hooks/useIsMobile";
import { AppPopup } from "./AppPopup";
import { Input } from "./ui/input";
import { LoadOverlay } from "./LoadOverlay";

export interface LookupColumn {
  key: string;
  label: string;
}

interface SearchModalProps<T extends { id: string }> {
  open: boolean;
  onClose: () => void;
  title?: string;
  endpoint: string;
  baseParams?: Record<string, unknown>;
  columns: LookupColumn[];
  onSelect: (row: T) => void;
  excludeIds?: string[];
}

export function SearchModal<T extends { id: string } & Record<string, unknown>>({
  open,
  onClose,
  title = "Search & Select",
  endpoint,
  baseParams,
  columns,
  onSelect,
  excludeIds = [],
}: SearchModalProps<T>) {
  const isMobile = useIsMobile();
  const [search, setSearch] = React.useState("");
  const [debounced, setDebounced] = React.useState("");

  React.useEffect(() => {
    if (!open) {
      setSearch("");
      setDebounced("");
      return;
    }
    const timer = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search, open]);

  const { data = [], isFetching } = useQuery({
    queryKey: ["lookup", endpoint, baseParams, debounced],
    enabled: open,
    queryFn: async () =>
      (await apiClient.get<T[]>(endpoint, { ...baseParams, ...(debounced ? { search: debounced } : {}) })).data,
  });

  const excluded = React.useMemo(() => new Set(excludeIds), [excludeIds]);
  const rows = React.useMemo(() => data.filter((r) => !excluded.has(r.id)), [data, excluded]);

  return (
    <AppPopup visible={open} onClose={onClose} title={title} size="lg">
      <div className="relative space-y-3 min-h-[260px]">
        <LoadOverlay visible={isFetching} label="Searching..." />
        <Input
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Type to search..."
          leftIcon={<Search size={14} />}
        />
        {rows.length === 0 && !isFetching ? (
          <p className="text-xs text-muted-foreground text-center py-10">No matching records found.</p>
        ) : !isMobile ? (
          <div className="border border-border rounded-sm overflow-auto max-h-[55vh]">
            <table className="w-full text-xs">
              <thead className="bg-muted border-b border-border sticky top-0">
                <tr>
                  {columns.map((c) => (
                    <th key={c.key} className="px-3 py-2 text-left font-bold uppercase text-[11px] text-muted-foreground">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => {
                      onSelect(row);
                      onClose();
                    }}
                    className="hover:bg-primary/5 cursor-pointer transition-colors"
                  >
                    {columns.map((c) => (
                      <td key={c.key} className="px-3 py-2">
                        {String(row[c.key] ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-2 max-h-[60vh] overflow-y-auto">
            {rows.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => {
                  onSelect(row);
                  onClose();
                }}
                className="w-full text-left border border-border rounded-sm p-3 bg-surface hover:border-primary/50 cursor-pointer space-y-1"
              >
                {columns.map((c) => (
                  <div key={c.key} className="flex justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">{c.label}</span>
                    <span className="font-semibold text-foreground">{String(row[c.key] ?? "—")}</span>
                  </div>
                ))}
              </button>
            ))}
          </div>
        )}
      </div>
    </AppPopup>
  );
}
