"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, FileText, FolderKanban, Search, Target, Users } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { Input } from "@/common/components/ui/input";
import { Badge } from "@/common/components/ui/badge";
import { useTenantStore } from "@/store/useTenantStore";
import { ERP_NAV_ITEMS } from "./navConfig";

export function CommandSearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const canViewModule = useTenantStore((s) => s.canViewModule);
  const [query, setQuery] = React.useState("");

  React.useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const { data: clients = [] } = useQuery({
    queryKey: ["cmd-clients"],
    enabled: open && canViewModule("CLIENTS"),
    queryFn: async () => (await apiClient.get<Array<{ id: string; clientCode: string; companyName: string }>>("/api/crm/clients")).data,
  });
  const { data: leads = [] } = useQuery({
    queryKey: ["cmd-leads"],
    enabled: open && canViewModule("LEADS"),
    queryFn: async () => (await apiClient.get<Array<{ id: string; leadCode: string; businessName: string; status: string }>>("/api/crm/leads")).data,
  });
  const { data: invoices = [] } = useQuery({
    queryKey: ["cmd-invoices"],
    enabled: open && canViewModule("INVOICES"),
    queryFn: async () => (await apiClient.get<Array<{ id: string; invoiceNo: string; grandTotal: number | string; client?: { companyName: string } }>>("/api/billing/invoices")).data,
  });
  const { data: projects = [] } = useQuery({
    queryKey: ["cmd-projects"],
    enabled: open && canViewModule("PROJECTS"),
    queryFn: async () => (await apiClient.get<Array<{ id: string; projectCode: string; title: string }>>("/api/projects")).data,
  });

  const q = query.trim().toLowerCase();

  const navMatches = React.useMemo(() => {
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
    return flat.filter((f) => !q || `${f.name} ${f.group}`.toLowerCase().includes(q)).slice(0, 8);
  }, [q, canViewModule]);

  const clientMatches = React.useMemo(
    () => (q ? clients.filter((c) => `${c.companyName} ${c.clientCode}`.toLowerCase().includes(q)).slice(0, 5) : []),
    [clients, q]
  );
  const leadMatches = React.useMemo(
    () => (q ? leads.filter((l) => `${l.businessName} ${l.leadCode}`.toLowerCase().includes(q)).slice(0, 5) : []),
    [leads, q]
  );
  const invoiceMatches = React.useMemo(
    () => (q ? invoices.filter((i) => `${i.invoiceNo} ${i.client?.companyName || ""}`.toLowerCase().includes(q)).slice(0, 5) : []),
    [invoices, q]
  );
  const projectMatches = React.useMemo(
    () => (q ? projects.filter((p) => `${p.title} ${p.projectCode}`.toLowerCase().includes(q)).slice(0, 5) : []),
    [projects, q]
  );

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <AppPopup visible={open} onClose={onClose} title="Quick Command Search (Ctrl + K)" subtitle="Jump to any module or search Clients, Leads, Invoices & Projects." size="lg">
      <div className="space-y-4">
        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Type module name, client, lead, invoice no, or project..."
          leftIcon={<Search size={14} />}
        />

        <div className="space-y-3 max-h-[55vh] overflow-y-auto">
          {navMatches.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">Pages &amp; Modules</p>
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

          {clientMatches.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1"><Users size={11} /> Clients (360°)</p>
              {clientMatches.map((c) => (
                <button key={c.id} type="button" onClick={() => go(`/clients/${c.id}`)} className="w-full flex items-center justify-between px-3 py-2 rounded-sm border border-border hover:bg-surface-hover text-xs cursor-pointer">
                  <span className="font-bold text-primary">{c.companyName}</span>
                  <Badge tone="blue">{c.clientCode}</Badge>
                </button>
              ))}
            </div>
          )}

          {leadMatches.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1"><Target size={11} /> Leads</p>
              {leadMatches.map((l) => (
                <button key={l.id} type="button" onClick={() => go("/leads")} className="w-full flex items-center justify-between px-3 py-2 rounded-sm border border-border hover:bg-surface-hover text-xs cursor-pointer">
                  <span className="font-semibold">{l.businessName} ({l.leadCode})</span>
                  <Badge tone="amber">{l.status}</Badge>
                </button>
              ))}
            </div>
          )}

          {invoiceMatches.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1"><FileText size={11} /> Invoices</p>
              {invoiceMatches.map((i) => (
                <button key={i.id} type="button" onClick={() => go("/invoices")} className="w-full flex items-center justify-between px-3 py-2 rounded-sm border border-border hover:bg-surface-hover text-xs cursor-pointer">
                  <span className="font-mono font-bold">{i.invoiceNo} — {i.client?.companyName || ""}</span>
                  <span className="font-bold text-emerald-600">₹{Number(i.grandTotal).toLocaleString("en-IN")}</span>
                </button>
              ))}
            </div>
          )}

          {projectMatches.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1"><FolderKanban size={11} /> Projects</p>
              {projectMatches.map((p) => (
                <button key={p.id} type="button" onClick={() => go("/projects")} className="w-full flex items-center justify-between px-3 py-2 rounded-sm border border-border hover:bg-surface-hover text-xs cursor-pointer">
                  <span className="font-semibold">{p.title}</span>
                  <Badge tone="purple">{p.projectCode}</Badge>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppPopup>
  );
}
