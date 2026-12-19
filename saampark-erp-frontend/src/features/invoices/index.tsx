"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, CreditCard, Plus, Printer } from "lucide-react";
import { toast } from "sonner";
import { DataTable } from "@/common/components/DataTable";
import { RowActions } from "@/common/components/RowActions";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge, type BadgeTone } from "@/common/components/ui/badge";
import { Tabs } from "@/common/components/Tabs";
import { Button } from "@/common/components/ui/button";
import { useConfirm } from "@/common/hooks/useConfirm";
import { useCancelInvoice, useInvoices } from "./hooks/useInvoices";
import type { InvoiceFormValues, InvoiceRecord } from "./schemas/invoice.schema";
import { InvoiceForm, type InvoicePrefill } from "./components/InvoiceForm";
import { RecordReceiptModal } from "./components/RecordReceiptModal";
import { InvoicePrintModal } from "./components/InvoicePrintModal";

const sourceTone: Record<string, BadgeTone> = {
  PROJECT: "blue",
  SUBSCRIPTION_DM: "purple",
  QUOTATION: "emerald",
  LEGAL_SERVICE: "amber",
  DIRECT: "slate",
};

export function InvoicesIndex() {
  const router = useRouter();
  const params = useSearchParams();
  const confirm = useConfirm();
  const [filterTab, setFilterTab] = React.useState("ALL");
  const { data = [], isLoading } = useInvoices(
    filterTab === "GST"
      ? { billingType: "GST" }
      : filterTab === "NON_GST"
        ? { billingType: "NON_GST" }
        : filterTab === "REFERRED"
          ? { isReferred: true }
          : undefined
  );
  const cancelMut = useCancelInvoice();

  const [formOpen, setFormOpen] = React.useState(false);
  const [prefill, setPrefill] = React.useState<InvoicePrefill | null>(null);
  const [receiptTarget, setReceiptTarget] = React.useState<InvoiceRecord | null>(null);
  const [printId, setPrintId] = React.useState<string | null>(null);

  // Support 1-click "Generate Invoice" links from Projects, DM Subscriptions, Quotations & Legal Services!
  React.useEffect(() => {
    if (params.get("new") !== "1") return;
    setPrefill({
      sourceType: (params.get("sourceType") as InvoiceFormValues["sourceType"]) || "DIRECT",
      clientId: params.get("clientId") || undefined,
      projectId: params.get("projectId") || undefined,
      engagementId: params.get("engagementId") || undefined,
      quotationId: params.get("quotationId") || undefined,
      legalRecordId: params.get("legalRecordId") || undefined,
    });
    setFormOpen(true);
    router.replace("/invoices");
  }, [params, router]);

  const handleCancel = async (inv: InvoiceRecord) => {
    const ok = await confirm({
      title: `Cancel Invoice ${inv.invoiceNo}?`,
      message: "Cancelling voids the invoice QR and cancels linked referral commissions.",
      confirmLabel: "Cancel Invoice",
    });
    if (!ok) return;
    try {
      await cancelMut.mutateAsync({ id: inv.id, reason: "Cancelled by user" });
      toast.success("Cancellation processed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Cancel failed");
    }
  };

  const columns = React.useMemo<ColumnDef<InvoiceRecord>[]>(
    () => [
      {
        accessorKey: "invoiceNo",
        header: "Invoice",
        cell: ({ row }) => (
          <div>
            <p className="font-mono font-bold text-foreground">{row.original.invoiceNo}</p>
            <p className="text-[11px] text-muted-foreground">{row.original.billingType} • Due {String(row.original.dueDate).slice(0, 10)}</p>
          </div>
        ),
      },
      {
        id: "source",
        header: "Billed Source",
        cell: ({ row }) => {
          const r = row.original;
          const refLabel = r.project?.projectCode || r.engagement?.engagementCode || r.quotation?.quotationNo || r.legalRecord?.recordCode;
          return (
            <div className="space-y-0.5">
              <Badge tone={sourceTone[r.sourceType] ?? "slate"}>{(r.sourceType || "DIRECT").replaceAll("_", " ")}</Badge>
              {refLabel && <p className="text-[10.5px] font-mono text-muted-foreground">{refLabel}</p>}
            </div>
          );
        },
      },
      {
        id: "client",
        header: "Client",
        cell: ({ row }) => row.original.client?.companyName || "—",
      },
      {
        id: "amounts",
        header: "Total / Due",
        cell: ({ row }) => (
          <div>
            <p className="font-bold">₹{Number(row.original.grandTotal).toLocaleString("en-IN")}</p>
            <p className="text-[11px] text-rose-600">Due: ₹{Number(row.original.balanceDue).toLocaleString("en-IN")}</p>
          </div>
        ),
      },
      {
        id: "referral",
        header: "Referral",
        cell: ({ row }) =>
          row.original.isReferred ? (
            <div className="space-y-0.5">
              <p className="text-[11px] font-semibold">
                {row.original.referredByUser?.fullName || row.original.externalReferrerName || "Referred"}
              </p>
              <StatusBadge status={row.original.referralCommissionStatus} />
            </div>
          ) : (
            <Badge tone="slate">Direct</Badge>
          ),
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
              { label: "Print", icon: <Printer size={14} className="text-primary" />, onClick: () => setPrintId(row.original.id) },
              ...(Number(row.original.balanceDue) > 0 && row.original.status !== "CANCELLED"
                ? [{ label: "Receive Payment", icon: <CreditCard size={14} className="text-emerald-600" />, onClick: () => setReceiptTarget(row.original) }]
                : []),
              ...(row.original.status !== "CANCELLED"
                ? [{ label: "Cancel", icon: <Ban size={14} className="text-danger" />, onClick: () => void handleCancel(row.original) }]
                : []),
            ]}
          />
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight">Invoices (GST &amp; Non-GST)</h1>
          <p className="text-xs text-muted-foreground">Bill Projects, Digital Marketing Subscriptions/Deliverables, Quotations, Legal Services &amp; Custom items.</p>
        </div>
        <Button size="sm" onClick={() => { setPrefill(null); setFormOpen(true); }}><Plus size={14} /> Issue Invoice</Button>
      </div>

      <Tabs
        activeTab={filterTab}
        onChange={setFilterTab}
        tabs={[
          { id: "ALL", label: "All Invoices" },
          { id: "GST", label: "GST Tax Invoices" },
          { id: "NON_GST", label: "Non-GST Bills" },
          { id: "REFERRED", label: "Referred Deals" },
        ]}
      />

      <DataTable columns={columns} data={data} isLoading={isLoading} searchPlaceholder="Search invoice no, client, project..." />

      <InvoiceForm visible={formOpen} prefill={prefill} onClose={() => { setFormOpen(false); setPrefill(null); }} />
      <RecordReceiptModal invoice={receiptTarget} onClose={() => setReceiptTarget(null)} />
      <InvoicePrintModal id={printId} onClose={() => setPrintId(null)} />
    </div>
  );
}
