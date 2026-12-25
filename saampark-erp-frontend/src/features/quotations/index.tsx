"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { useRouter, useSearchParams } from "next/navigation";
import { Edit3, Eye, Plus, Receipt, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DataTable } from "@/common/components/DataTable";
import { RowActions } from "@/common/components/RowActions";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Tabs } from "@/common/components/Tabs";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { useConfirm } from "@/common/hooks/useConfirm";
import { useModulePermission, useTenantStore } from "@/store/useTenantStore";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { useDeleteQuotation, usePaginatedQuotations, useSendQuotationEmail } from "./hooks/useQuotations";
import type { QuotationRecord } from "./schemas/quotation.schema";
import { QuotationForm } from "./components/QuotationForm";
import { QuotationPreviewModal } from "./components/QuotationPreviewModal";

export function QuotationsIndex() {
  const perm = useModulePermission("QUOTATIONS");
  const confirm = useConfirm();
  const router = useRouter();
  const params = useSearchParams();
  const [docType, setDocType] = useState("");
  const activeFinancialYear = useTenantStore((s) => s.activeFinancialYear);
  const tbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "createdAt" });
  const { data: res, isLoading, isFetching } = usePaginatedQuotations({
    ...tbl.queryParams,
    docType: docType || undefined,
    financialYear: activeFinancialYear && activeFinancialYear !== "ALL" ? activeFinancialYear : undefined,
  });
  const data = res?.items ?? [];
  const sendMut = useSendQuotationEmail();
  const deleteMut = useDeleteQuotation();

  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [fromInvoiceId, setFromInvoiceId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);

  useEffect(() => {
    const invId = params.get("fromInvoice");
    if (!invId) return;
    setEditId(null);
    setFromInvoiceId(invId);
    setFormOpen(true);
    router.replace("/quotations");
  }, [params, router]);

  const handleDelete = useCallback(
    async (q: QuotationRecord) => {
      const ok = await confirm({
        title: `Move ${q.quotationNo} to Recycle Bin?`,
        message: "You can restore this quotation later from Collaboration → Recycle Bin.",
        confirmLabel: "Move to Bin",
      });
      if (!ok) return;
      try {
        await deleteMut.mutateAsync(q.id);
        toast.success(`${q.quotationNo} moved to Recycle Bin`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Delete failed");
      }
    },
    [confirm, deleteMut]
  );

  const columns = useMemo<ColumnDef<QuotationRecord>[]>(
    () => [
      {
        accessorKey: "quotationNo",
        header: "Document",
        cell: ({ row }) => (
          <div>
            <p className="font-mono font-bold text-foreground">{row.original.quotationNo}</p>
            <p className="text-[11px] text-muted-foreground">{row.original.docType} • {row.original.billingType}</p>
          </div>
        ),
      },
      {
        id: "party",
        header: "Client / Lead",
        cell: ({ row }) => (
          <div>
            <p className="font-semibold">{row.original.client?.companyName || row.original.lead?.businessName || "—"}</p>
            {(row.original.invoices?.length ?? 0) > 0 && (
              <div className="flex flex-wrap gap-1 mt-0.5">
                {row.original.invoices!.map((inv) => (
                  <Link key={inv.id} href={`/invoices/${inv.id}`}>
                    <Badge tone="blue" className="text-[10px]">Inv: {inv.invoiceNo}</Badge>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ),
      },
      { accessorKey: "validUntil", header: "Valid Until", cell: ({ row }) => <span className="font-mono">{String(row.original.validUntil).slice(0, 10)}</span> },
      { accessorKey: "grandTotal", header: "Grand Total", cell: ({ row }) => <span className="font-mono font-bold">₹{Number(row.original.grandTotal).toLocaleString("en-IN")}</span> },
      { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => {
          const q = row.original;
          return (
            <RowActions
              extraActions={[
                { label: "Preview", icon: <Eye size={14} className="text-primary" />, onClick: () => setPreviewId(q.id) },
                ...(perm.canEdit
                  ? [{ label: "Edit / Revise", icon: <Edit3 size={14} className="text-amber-600" />, onClick: () => { setFromInvoiceId(null); setEditId(q.id); setFormOpen(true); } }]
                  : []),
                ...(q.client?.id
                  ? [{ label: "Convert to Invoice", icon: <Receipt size={14} className="text-indigo-600" />, onClick: () => router.push(`/invoices?new=1&sourceType=QUOTATION&clientId=${q.client!.id}&quotationId=${q.id}`) }]
                  : []),
                {
                  label: "Email",
                  icon: <Send size={14} className="text-emerald-600" />,
                  onClick: async () => {
                    try { await sendMut.mutateAsync(q.id); toast.success("Proposal emailed"); }
                    catch (err) { toast.error(err instanceof Error ? err.message : "Send failed"); }
                  },
                },
                ...(perm.canDelete
                  ? [{ label: "Delete", icon: <Trash2 size={14} className="text-danger" />, onClick: () => void handleDelete(q) }]
                  : []),
              ]}
            />
          );
        },
      },
    ],
    [sendMut, router, perm.canEdit, perm.canDelete, handleDelete]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight">Quotations &amp; Estimates</h1>
          <p className="text-xs text-muted-foreground">GST &amp; Non-GST proposals with revision editing, invoice back-linking, auto-expiry &amp; client acceptance links.</p>
        </div>
        {perm.canCreate && (
          <Button size="sm" onClick={() => { setEditId(null); setFromInvoiceId(null); setFormOpen(true); }}>
            <Plus size={14} /> New Quotation
          </Button>
        )}
      </div>

      <Tabs activeTab={docType} onChange={(v) => { setDocType(v); tbl.setPage(1); }} tabs={[{ id: "", label: "All" }, { id: "QUOTATION", label: "Quotations" }, { id: "ESTIMATE", label: "Estimates" }]} />
      <DataTable columns={columns} data={data} isLoading={isLoading} serverPagination={tbl.bindServerPagination(res?.meta, isFetching)} searchPlaceholder="Search quotation no, client, lead..." />

      <QuotationForm visible={formOpen} editId={editId} fromInvoiceId={fromInvoiceId} onClose={() => { setFormOpen(false); setEditId(null); setFromInvoiceId(null); }} />
      <QuotationPreviewModal id={previewId} onClose={() => setPreviewId(null)} />
    </div>
  );
}
