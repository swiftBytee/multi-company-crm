"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { useIsMobile } from "@/common/hooks/useIsMobile";
import { AppPopup } from "./AppPopup";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { LoadOverlay } from "./LoadOverlay";
import type { LookupColumn } from "./SearchModal";

interface MultipleSearchModalProps<T extends { id: string } & Record<string, unknown>> {
  open: boolean;
  onClose: () => void;
  title?: string;
  endpoint: string;
  baseParams?: Record<string, unknown>;
  columns: LookupColumn[];
  onConfirmSelect: (rows: T[]) => void;
  initialSelected?: T[];
  adjAmt?: number;
}

export function MultipleSearchModal<T extends { id: string } & Record<string, unknown>>({
  open,
  onClose,
  title = "Select Multiple Records",
  endpoint,
  baseParams,
  columns,
  onConfirmSelect,
  initialSelected = [],
  adjAmt,
}: MultipleSearchModalProps<T>) {
  const isMobile = useIsMobile();
  const [search, setSearch] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [selected, setSelected] = React.useState<T[]>(initialSelected);

  React.useEffect(() => {
    if (!open) return;
    setSelected(initialSelected);
    setSearch("");
    setDebounced("");
  }, [open, initialSelected]);

  React.useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search, open]);

  const { data = [], isFetching } = useQuery({
    queryKey: ["multi-lookup", endpoint, baseParams, debounced],
    enabled: open,
    queryFn: async () =>
      (await apiClient.get<T[]>(endpoint, { ...baseParams, ...(debounced ? { search: debounced } : {}) })).data,
  });

  const selectedIds = new Set(selected.map((s) => s.id));

  const toggle = (row: T) => {
    setSelected((prev) =>
      prev.some((r) => r.id === row.id) ? prev.filter((r) => r.id !== row.id) : [...prev, row]
    );
  };

  return (
    <AppPopup
      visible={open}
      onClose={onClose}
      title={title}
      size="lg"
      footer={
        <>
          <span className="text-xs text-muted-foreground mr-auto">
            Selected: <strong>{selected.length}</strong>
            {typeof adjAmt === "number" ? ` • Target Amt: ₹${adjAmt.toFixed(2)}` : ""}
          </span>
          <Button
            size="sm"
            disabled={selected.length === 0}
            onClick={() => {
              onConfirmSelect(selected);
              onClose();
            }}
          >
            Add Selected ({selected.length})
          </Button>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <div className="relative space-y-3 min-h-[260px]">
        <LoadOverlay visible={isFetching} label="Loading..." />
        <Input
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search..."
          leftIcon={<Search size={14} />}
        />
        {!isMobile ? (
          <div className="border border-border rounded-sm overflow-auto max-h-[52vh]">
            <table className="w-full text-xs">
              <thead className="bg-muted border-b border-border sticky top-0">
                <tr>
                  <th className="w-10 px-3 py-2 text-left">Pick</th>
                  {columns.map((c) => (
                    <th key={c.key} className="px-3 py-2 text-left font-bold uppercase text-[11px] text-muted-foreground">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {data.map((row) => {
                  const checked = selectedIds.has(row.id);
                  return (
                    <tr
                      key={row.id}
                      onClick={() => toggle(row)}
                      className={`cursor-pointer ${checked ? "bg-primary/10" : "hover:bg-primary/5"}`}
                    >
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggle(row)}
                          onClick={(e) => e.stopPropagation()}
                          className="accent-primary"
                        />
                      </td>
                      {columns.map((c) => (
                        <td key={c.key} className="px-3 py-2">
                          {String(row[c.key] ?? "—")}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-2 max-h-[55vh] overflow-y-auto">
            {data.map((row) => {
              const checked = selectedIds.has(row.id);
              return (
                <div
                  key={row.id}
                  onClick={() => toggle(row)}
                  className={`border rounded-sm p-3 cursor-pointer ${checked ? "border-primary bg-primary/5" : "border-border bg-surface"}`}
                >
                  <div className="flex justify-end mb-1">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(row)}
                      onClick={(e) => e.stopPropagation()}
                      className="accent-primary"
                    />
                  </div>
                  {columns.map((c) => (
                    <div key={c.key} className="flex justify-between gap-2 py-0.5 text-xs">
                      <span className="text-muted-foreground">{c.label}</span>
                      <span className="font-semibold text-foreground">{String(row[c.key] ?? "—")}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppPopup>
  );
}
