"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Loader2, Search } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { Input } from "@/common/components/ui/input";
import { Badge } from "@/common/components/ui/badge";
import { useTenantStore } from "@/store/useTenantStore";
import { ERP_NAV_ITEMS } from "./navConfig";

interface GlobalSearchItem {
  type: string;
  code: string;
  title: string;
  meta: string;
  href: string;
}

const TYPE_TONES: Record<string, "blue" | "emerald" | "purple" | "amber" | "rose" | "slate"> = {
  Invoice: "blue",
  Quotation: "purple",
  Receipt: "emerald",
  Client: "blue",
  Lead: "amber",
  Project: "purple",
  Subscription: "emerald",
  Legal: "amber",
  Ticket: "rose",
  Staff: "slate",
  Task: "blue",
  "Secret Vault": "rose",
  Expense: "rose",
  "Recurring Bill": "amber",
  "E-Commerce Order": "emerald",
};

export function CommandSearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const canViewModule = useTenantStore((s) => s.canViewModule);
  const isSuperAdmin = useTenantStore((s) => Boolean(s.user?.isSuperAdmin));
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    if (!open) {
      setQuery("");
      setDebounced("");
    }
  }, [open]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 200);
    return () => clearTimeout(t);
  }, [query]);

  const { data: searchData, isFetching } = useQuery({
    queryKey: ["global-search", debounced],
    enabled: open && debounced.length >= 1,
    queryFn: async () =>
      (await apiClient.get<{ results: GlobalSearchItem[] }>("/api/org/global-search", { q: debounced })).data,
  });

  const q = query.trim().toLowerCase();

  const navMatches = useMemo(() => {
    const flat: Array<{ name: string; href: string; group: string }> = [];
    for (const item of ERP_NAV_ITEMS) {
      if (item.subItems?.length) {
        for (const sub of item.subItems) {
          if (canViewModule(sub.moduleCode)) flat.push({ name: sub.name, href: sub.href, group: item.name });
        }
      } else if (canViewModule(item.moduleCode)) {
        flat.push({ name: item.name, href: item.href, group: "Navigation" });
      }
    }
    if (isSuperAdmin) {
      flat.push({ name: "Secrets & Records Vault", href: "/vault", group: "Super Admin" });
    }
    return flat.filter((f) => !q || `${f.name} ${f.group}`.toLowerCase().includes(q)).slice(0, 8);
  }, [q, canViewModule, isSuperAdmin]);

  const results = searchData?.results ?? [];

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <AppPopup
      visible={open}
      onClose={onClose}
      title="Global Search by Number, Code or Name (Ctrl + K)"
      subtitle="Search Invoices (INV-...), Quotations (QTN-...), Receipts (RCP-...), Projects (PRJ-...), Leads, Clients, Tickets, Staff & Tasks."
      size="lg"
    >
      <div className="space-y-4">
        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Type invoice no (e.g. INV-2026/27-0001), phone, project code, ticket no, or client..."
          leftIcon={isFetching ? <Loader2 size={14} className="animate-spin text-primary" /> : <Search size={14} />}
        />

        <div className="space-y-3 max-h-[58vh] overflow-y-auto pr-1">
          {debounced.length >= 1 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">
                  Matching Records ({results.length})
                </p>
                {isFetching && <span className="text-[10px] text-primary font-semibold">Searching all modules...</span>}
              </div>
              {results.length === 0 && !isFetching ? (
                <p className="text-xs text-muted-foreground py-3 text-center border border-dashed border-border rounded-sm">
                  No records found matching &quot;{debounced}&quot;.
                </p>
              ) : (
                <div className="space-y-1">
                  {results.map((item, idx) => (
                    <button
                      key={`${item.type}-${item.code}-${idx}`}
                      type="button"
                      onClick={() => go(item.href)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-sm border border-border bg-surface hover:border-blue-400 hover:bg-blue-50/50 dark:hover:bg-slate-800 text-xs cursor-pointer transition-colors text-left"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Badge tone={TYPE_TONES[item.type] ?? "slate"}>{item.type}</Badge>
                        <span className="font-mono font-extrabold text-primary shrink-0">{item.code}</span>
                        <span className="font-semibold text-foreground truncate">{item.title}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10.5px] font-mono text-muted-foreground">{item.meta}</span>
                        <ArrowRight size={12} className="text-muted-foreground" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {navMatches.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">Quick Jump to Module</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {navMatches.map((m) => (
                  <button
                    key={m.href}
                    type="button"
                    onClick={() => go(m.href)}
                    className="flex items-center justify-between px-3 py-2 rounded-sm border border-border bg-surface hover:border-blue-400 hover:bg-blue-50/50 dark:hover:bg-slate-800 text-xs cursor-pointer transition-colors"
                  >
                    <span className="font-semibold text-foreground">{m.name}</span>
                    <ArrowRight size={13} className="text-muted-foreground" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </AppPopup>
  );
}
