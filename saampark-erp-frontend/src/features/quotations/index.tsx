"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useRouter } from "next/navigation";
import { Eye, Plus, Receipt, Send } from "lucide-react";
import { toast } from "sonner";
import { DataTable } from "@/common/components/DataTable";
import { RowActions } from "@/common/components/RowActions";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Tabs } from "@/common/components/Tabs";
import { Button } from "@/common/components/ui/button";
import { useQuotations, useSendQuotationEmail } from "./hooks/useQuotations";
import type { QuotationRecord } from "./schemas/quotation.schema";
import { QuotationForm } from "./components/QuotationForm";
import { QuotationPreviewModal } from "./components/QuotationPreviewModal";

export function QuotationsIndex() {
  const router = useRouter();
  const [docType, setDocType] = React.useState("");
  const { data = [], isLoading } = useQuotations(docType);
  const sendMut = useSendQuotationEmail();
  const [formOpen, setFormOpen] = React.useState(false);
  const [previewId, setPreviewId] = React.useState<string | null>(null);

  const columns = React.useMemo<ColumnDef<QuotationRecord>[]>(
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
        cell: ({ row }) => row.original.client?.companyName || row.original.lead?.businessName || "—",
      },
      {
        accessorKey: "validUntil",
        header: "Valid Until",
        cell: ({ row }) => String(row.original.validUntil).slice(0, 10),
      },
      {
        accessorKey: "grandTotal",
        header: "Grand Total",
        cell: ({ row }) => <span className="font-bold">₹{Number(row.original.grandTotal).toLocaleString("en-IN")}</span>,
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <RowActions
            extraActions={[
              {
                label: "Preview",
                icon: <Eye size={14} className="text-primary" />,
                onClick: () => setPreviewId(row.original.id),
              },
              ...(row.original.client?.id
                ? [{
                    label: "Convert to Invoice",
                    icon: <Receipt size={14} className="text-indigo-600" />,
                    onClick: () => router.push(`/invoices?new=1&sourceType=QUOTATION&clientId=${row.original.client!.id}&quotationId=${row.original.id}`),
                  }]
                : []),
              {
                label: "Email",
                icon: <Send size={14} className="text-emerald-600" />,
                onClick: async () => {
                  try {
                    await sendMut.mutateAsync(row.original.id);
                    toast.success("Proposal emailed");
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Send failed");
                  }
                },
              },
            ]}
          />
        ),
      },
    ],
    [sendMut]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight">Quotations &amp; Estimates</h1>
          <p className="text-xs text-muted-foreground">GST &amp; Non-GST proposals with Super Admin discount approval &amp; client email acceptance links.</p>
        </div>
        <Button size="sm" onClick={() => setFormOpen(true)}><Plus size={14} /> New Quotation</Button>
      </div>

      <Tabs
        activeTab={docType}
        onChange={setDocType}
        tabs={[{ id: "", label: "All" }, { id: "QUOTATION", label: "Quotations" }, { id: "ESTIMATE", label: "Estimates" }]}
      />

      <DataTable columns={columns} data={data} isLoading={isLoading} searchPlaceholder="Search quotation no, client, lead..." />

      <QuotationForm visible={formOpen} onClose={() => setFormOpen(false)} />
      <QuotationPreviewModal id={previewId} onClose={() => setPreviewId(null)} />
    </div>
  );
}
