"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Edit3,
  Eye,
  Plus,
  Printer,
  Receipt,
  SplitSquareHorizontal,
  Wallet,
} from "lucide-react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { DataTable } from "@/common/components/DataTable";
import { KpiCard } from "@/common/components/KpiCard";
import { RowActions } from "@/common/components/RowActions";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge, type BadgeTone } from "@/common/components/ui/badge";
import { Tabs } from "@/common/components/Tabs";
import { Button } from "@/common/components/ui/button";
import { useModulePermission, useTenantStore } from "@/store/useTenantStore";
import { useConfirm } from "@/common/hooks/useConfirm";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { useCancelInvoice, usePaginatedInvoices } from "./hooks/useInvoices";
import type { InvoiceFormValues, InvoiceRecord } from "./schemas/invoice.schema";
import type { InvoicePrefill } from "./components/InvoiceForm";
import { RecordReceiptModal } from "./components/RecordReceiptModal";
import { analyzeInvoicePaymentPlan, type InvoicePaymentPlanSummary } from "./utils/invoiceSchedule";

const InvoiceForm = dynamic(
  () => import("./components/InvoiceForm").then((m) => m.InvoiceForm),
  { ssr: false }
);
const InvoicePrintModal = dynamic(
  () => import("./components/InvoicePrintModal").then((m) => m.InvoicePrintModal),
  { ssr: false }
);

const sourceTone: Record<string, BadgeTone> = {
  PROJECT: "blue",
  SUBSCRIPTION_DM: "purple",
  QUOTATION: "emerald",
  LEGAL_SERVICE: "amber",
  DIRECT: "slate",
};

interface EnrichedInvoice extends InvoiceRecord {
  planSummary: InvoicePaymentPlanSummary;
  taxTotal: number;
}

export function InvoicesIndex() {
  const perm = useModulePermission("INVOICES");
  const router = useRouter();
  const params = useSearchParams();
  const confirm = useConfirm();
  const [filterTab, setFilterTab] = useState("ALL");

  const activeFinancialYear = useTenantStore((s) => s.activeFinancialYear);
  const tbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "createdAt" });
  const { data: res, isLoading, isFetching } = usePaginatedInvoices({
    ...tbl.queryParams,
    filterTab: filterTab !== "ALL" ? filterTab : undefined,
    financialYear: activeFinancialYear && activeFinancialYear !== "ALL" ? activeFinancialYear : undefined,
  });
  const data = res?.items ?? [];
  const serverSummary = res?.meta.summary;
  const cancelMut = useCancelInvoice();

  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [prefill, setPrefill] = useState<InvoicePrefill | null>(null);
  const [receiptState, setReceiptState] = useState<{
    invoice: InvoiceRecord;
    amount?: number | null;
    notes?: string | null;
  } | null>(null);
  const [printId, setPrintId] = useState<string | null>(null);

  useEffect(() => {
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

  const enriched = useMemo<EnrichedInvoice[]>(
    () =>
      data.map((inv) => ({
        ...inv,
        planSummary: analyzeInvoicePaymentPlan(inv),
        taxTotal:
          inv.billingType === "GST"
            ? Number(inv.cgstAmount || 0) + Number(inv.sgstAmount || 0) + Number(inv.igstAmount || 0)
            : 0,
      })),
    [data]
  );

  const activeInvoices = useMemo(() => enriched.filter((i) => i.status !== "CANCELLED"), [enriched]);
  const totalInvoiced = serverSummary?.totalInvoiced ?? Math.round(activeInvoices.reduce((s, i) => s + Number(i.grandTotal || 0), 0));
  const totalCollected = serverSummary?.totalCollected ?? Math.round(activeInvoices.reduce((s, i) => s + Number(i.amountPaid || 0), 0));
  const totalReceivable = serverSummary?.totalReceivable ?? Math.round(activeInvoices.reduce((s, i) => s + Number(i.balanceDue || 0), 0));
  const overdueDueNowTotal = serverSummary?.overdueDueNowTotal ?? Math.round(activeInvoices.reduce((s, i) => s + i.planSummary.overdueAmountNow, 0));
  const futureEmiTotal = serverSummary?.futureEmiTotal ?? Math.round(activeInvoices.reduce((s, i) => s + i.planSummary.futureScheduledAmount, 0));
  const emiInvoices = useMemo(() => enriched.filter((i) => i.planSummary.isEmiOrSplit), [enriched]);
  const overdueInvoices = useMemo(() => activeInvoices.filter((i) => i.planSummary.isInvoiceOverdue), [activeInvoices]);
  const allCount = serverSummary?.allCount ?? res?.meta.total ?? enriched.length;
  const emiCount = serverSummary?.emiCount ?? emiInvoices.length;
  const overdueCount = serverSummary?.overdueCount ?? overdueInvoices.length;
  const gstCount = serverSummary?.gstCount ?? enriched.filter((i) => i.billingType === "GST").length;
  const nonGstCount = serverSummary?.nonGstCount ?? enriched.filter((i) => i.billingType === "NON_GST").length;
  const referredCount = serverSummary?.referredCount ?? enriched.filter((i) => i.isReferred).length;
  const overallColPct = totalInvoiced > 0 ? Math.round((totalCollected / totalInvoiced) * 100) : 0;
  const displayedRows = enriched;

  const handleCancel = useCallback(
    async (inv: InvoiceRecord) => {
      const ok = await confirm({
        title: `Cancel Invoice ${inv.invoiceNo}?`,
        message: "Cancelling voids the invoice QR, releases unpaid installments, and cancels linked referral commissions.",
        confirmLabel: "Cancel Invoice",
      });
      if (!ok) return;
      try {
        await cancelMut.mutateAsync({ id: inv.id, reason: "Cancelled by user" });
        toast.success("Cancellation processed");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Cancel failed");
      }
    },
    [confirm, cancelMut]
  );

  const columns = useMemo<ColumnDef<EnrichedInvoice>[]>(
    () => [
      {
        accessorKey: "invoiceNo",
        header: "Invoice & Dates",
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-[155px]">
              <Link
                href={`/invoices/${r.id}`}
                className="font-mono font-extrabold text-primary hover:underline block"
              >
                {r.invoiceNo}
              </Link>
              <div className="flex flex-wrap items-center gap-1 mt-0.5">
                <Badge tone={r.billingType === "GST" ? "blue" : "slate"}>{r.billingType === "GST" ? "GST" : "Non-GST"}</Badge>
                {r.branch && <span className="text-[10px] font-mono text-muted-foreground">{r.branch.branchCode}</span>}
              </div>
              <p className="text-[10.5px] text-muted-foreground mt-0.5 font-mono">
                Issued {String(r.invoiceDate).slice(0, 10)}
              </p>
            </div>
          );
        },
      },
      {
        id: "client",
        header: "Client & Billed Source",
        cell: ({ row }) => {
          const r = row.original;
          const refHref = r.project
            ? `/projects/${r.project.id}`
            : r.engagement
              ? `/engagements/${r.engagement.id}`
              : null;
          const refLabel =
            r.project?.projectCode ||
            r.engagement?.engagementCode ||
            r.quotation?.quotationNo ||
            r.legalRecord?.recordCode;

          return (
            <div className="min-w-[180px] space-y-0.5">
              {r.client ? (
                <Link href={`/clients/${r.client.id}`} className="font-bold text-foreground hover:text-primary hover:underline block">
                  {r.client.companyName}
                </Link>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
              <div className="flex flex-wrap items-center gap-1">
                <Badge tone={sourceTone[r.sourceType] ?? "slate"}>{(r.sourceType || "DIRECT").replaceAll("_", " ")}</Badge>
                {refLabel &&
                  (refHref ? (
                    <Link href={refHref} className="text-[10.5px] font-mono font-semibold text-primary hover:underline">
                      {refLabel}
                    </Link>
                  ) : (
                    <span className="text-[10.5px] font-mono text-muted-foreground">{refLabel}</span>
                  ))}
                <span className="text-[10px] text-muted-foreground">• {r.items?.length ?? 0} item{(r.items?.length ?? 0) === 1 ? "" : "s"}</span>
              </div>
            </div>
          );
        },
      },
      {
        id: "paymentPlan",
        header: "Payment Plan & EMI Progress",
        cell: ({ row }) => {
          const r = row.original;
          const ps = r.planSummary;

          if (ps.isEmiOrSplit) {
            const next = ps.nextDueSplit;
            const splitPct = ps.totalSplits > 0 ? Math.round((ps.paidSplits / ps.totalSplits) * 100) : 0;
            return (
              <div className="min-w-[205px] space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <Badge tone="purple">
                    <SplitSquareHorizontal size={10} /> {ps.paidSplits}/{ps.totalSplits} EMIs Paid
                  </Badge>
                  {ps.overdueSplits > 0 && (
                    <Badge tone="rose">{ps.overdueSplits} Overdue</Badge>
                  )}
                </div>
                <div className="h-1.5 rounded-sm bar-groove-3d overflow-hidden">
                  <div
                    style={{ width: `${splitPct}%` }}
                    className={`h-full ${splitPct === 100 ? "bg-emerald-500" : "bg-gradient-to-r from-violet-500 to-blue-600"}`}
                  />
                </div>
                {next ? (
                  <p className={`text-[10.5px] font-semibold ${next.isOverdue ? "text-rose-600" : "text-muted-foreground"}`}>
                    Next: <span className="font-mono font-bold text-foreground">₹{next.remaining.toLocaleString("en-IN")}</span>{" "}
                    on <span className="font-mono">{next.dueDate || "—"}</span>
                    {next.isOverdue && next.daysUntil !== null ? ` (${Math.abs(next.daysUntil)}d late)` : ""}
                  </p>
                ) : (
                  <p className="text-[10.5px] text-emerald-600 font-bold inline-flex items-center gap-1">
                    <CheckCircle2 size={11} /> All {ps.totalSplits} EMIs Cleared
                  </p>
                )}
              </div>
            );
          }

          return (
            <div className="min-w-[140px] space-y-0.5">
              <Badge tone="slate">One-Time Full</Badge>
              <p className={`text-[10.5px] font-mono ${ps.isInvoiceOverdue ? "text-rose-600 font-bold" : "text-muted-foreground"}`}>
                Due {String(r.dueDate).slice(0, 10)}
                {ps.isInvoiceOverdue && ps.invoiceDaysUntilDue !== null ? ` (${Math.abs(ps.invoiceDaysUntilDue)}d late)` : ""}
              </p>
            </div>
          );
        },
      },
      {
        id: "financials",
        header: "Grand Total / Paid / Due",
        cell: ({ row }) => {
          const r = row.original;
          const ps = r.planSummary;
          const due = Number(r.balanceDue || 0);
          return (
            <div className="min-w-[180px] space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-extrabold text-foreground">
                  ₹{Number(r.grandTotal).toLocaleString("en-IN")}
                </span>
                <span className="text-[10px] font-mono text-muted-foreground">
                  {r.billingType === "GST" ? `(Tax ₹${r.taxTotal.toLocaleString("en-IN")})` : "(0% Tax)"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold font-mono">
                  Paid: ₹{Number(r.amountPaid).toLocaleString("en-IN")} ({ps.collectionPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className={`font-mono font-bold ${due > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                  {due > 0 ? `Bal Due: ₹${due.toLocaleString("en-IN")}` : "₹0 Due"}
                </span>
                {(r.receipts?.length ?? 0) > 0 && (
                  <span className="text-[10px] text-muted-foreground">{r.receipts?.length} rcpt</span>
                )}
              </div>
            </div>
          );
        },
      },
      {
        id: "statusRef",
        header: "Status & Referral",
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="space-y-1">
              <StatusBadge status={r.status} />
              <div>
                {r.isReferred ? (
                  <Badge tone="amber" className="text-[10px]">
                    Ref: {r.referredByUser?.fullName || r.externalReferrerName || "Partner"}
                  </Badge>
                ) : (
                  <span className="text-[10px] text-muted-foreground">Direct Sale</span>
                )}
              </div>
            </div>
          );
        },
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => {
          const r = row.original;
          const next = r.planSummary.nextDueSplit;
          const canPay = Number(r.balanceDue) > 0 && r.status !== "CANCELLED";
          return (
            <RowActions
              extraActions={[
                {
                  label: "Details",
                  title: "Open Full Invoice Breakdown, EMI Schedule & Receipts",
                  icon: <Eye size={14} className="text-primary" />,
                  onClick: () => router.push(`/invoices/${r.id}`),
                },
                ...(perm.canEdit && Number(r.amountPaid || 0) === 0 && r.status !== "CANCELLED"
                  ? [
                      {
                        label: "Edit Invoice",
                        title: "Full edit (available before any payment is recorded)",
                        icon: <Edit3 size={14} className="text-amber-600" />,
                        onClick: () => { setPrefill(null); setEditId(r.id); setFormOpen(true); },
                      },
                    ]
                  : []),
                ...(canPay
                  ? [
                      {
                        label: next ? "Pay EMI" : "Receive Pay",
                        title: next
                          ? `Pay ${next.label} (₹${next.remaining.toLocaleString("en-IN")})`
                          : "Record full or partial payment",
                        icon: <CreditCard size={14} className="text-emerald-600" />,
                        onClick: () =>
                          setReceiptState({
                            invoice: r,
                            amount: next ? next.remaining : Number(r.balanceDue),
                            notes: next ? `Payment for ${next.label}` : "",
                          }),
                      },
                    ]
                  : []),
                {
                  label: "Print",
                  title: "Preview & Print A4 PDF",
                  icon: <Printer size={14} className="text-indigo-600" />,
                  onClick: () => setPrintId(r.id),
                },
                ...(r.status !== "CANCELLED"
                  ? [
                      {
                        label: "Cancel",
                        icon: <Ban size={14} className="text-danger" />,
                        onClick: () => void handleCancel(r),
                      },
                    ]
                  : []),
              ]}
            />
          );
        },
      },
    ],
    [router, handleCancel]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <Receipt size={18} className="text-primary" /> Invoices, EMI Plans &amp; Collections
          </h1>
          <p className="text-xs text-muted-foreground">
            Track GST &amp; Non-GST invoices, EMI/split installment schedules, overdue dues, receipts &amp; linked delivery records.
          </p>
        </div>
        {perm.canCreate && (
          <Button size="sm" onClick={() => { setEditId(null); setPrefill(null); setFormOpen(true); }}>
            <Plus size={14} /> Issue Invoice
          </Button>
        )}
      </div>

      {/* Overdue Alert Banner */}
      {overdueInvoices.length > 0 && (
        <div className="p-3 rounded-sm border border-rose-200 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle size={15} className="text-rose-600 shrink-0" />
            <span>
              <strong>{overdueInvoices.length} Overdue Invoice{overdueInvoices.length === 1 ? "" : "s"}</strong>{" "}
              with <strong>₹{overdueDueNowTotal.toLocaleString("en-IN")}</strong> immediately past due
              {futureEmiTotal > 0 ? ` (plus ₹${futureEmiTotal.toLocaleString("en-IN")} scheduled in upcoming EMIs)` : ""}.
            </span>
          </div>
          <Button size="sm" variant="danger" onClick={() => setFilterTab("OVERDUE")}>
            View Overdue <ArrowRight size={12} />
          </Button>
        </div>
      )}

      {/* Executive 4-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          icon={Receipt}
          colorClass="bg-gradient-to-br from-blue-500 to-indigo-600"
          value={`₹${totalInvoiced.toLocaleString("en-IN")}`}
          label="Total Invoiced"
          badgeText={`${gstCount} GST • ${nonGstCount} Non-GST`}
          badgeTone="blue"
        />
        <KpiCard
          icon={Wallet}
          colorClass="bg-gradient-to-br from-emerald-500 to-teal-600"
          value={`₹${totalCollected.toLocaleString("en-IN")}`}
          label="Total Collected"
          badgeText={`${overallColPct}% Recovery Rate`}
          badgeTone="emerald"
        />
        <KpiCard
          icon={CalendarClock}
          colorClass={overdueDueNowTotal > 0 ? "bg-gradient-to-br from-rose-500 to-pink-600" : "bg-gradient-to-br from-amber-500 to-orange-600"}
          value={`₹${totalReceivable.toLocaleString("en-IN")}`}
          label="Total Receivable"
          badgeText={overdueDueNowTotal > 0 ? `Due Now: ₹${overdueDueNowTotal.toLocaleString("en-IN")}` : `Upcoming: ₹${futureEmiTotal.toLocaleString("en-IN")}`}
          badgeTone={overdueDueNowTotal > 0 ? "rose" : "amber"}
        />
        <KpiCard
          icon={SplitSquareHorizontal}
          colorClass="bg-gradient-to-br from-violet-500 to-purple-600"
          value={emiCount}
          label="EMI / Split Invoices"
          badgeText={`${emiCount} Split Plans`}
          badgeTone="purple"
        />
      </div>

      <Tabs
        activeTab={filterTab}
        onChange={(v) => { setFilterTab(v); tbl.setPage(1); }}
        tabs={[
          { id: "ALL", label: `All (${allCount})` },
          { id: "EMI", label: `EMI / Split Plans (${emiCount})` },
          { id: "OVERDUE", label: `Overdue (${overdueCount})` },
          { id: "GST", label: `GST (${gstCount})` },
          { id: "NON_GST", label: `Non-GST (${nonGstCount})` },
          { id: "REFERRED", label: `Referred (${referredCount})` },
        ]}
      />

      <DataTable
        columns={columns}
        data={displayedRows}
        isLoading={isLoading}
        serverPagination={tbl.bindServerPagination(res?.meta, isFetching)}
        exportFilename={`invoices-${activeFinancialYear.replace("/", "-")}.csv`}
        quickFilters={[
          { id: "status", label: "Statuses", options: ["UNPAID", "PARTIALLY_PAID", "OVERDUE", "PAID", "CANCELLED"].map((s) => ({ value: s, label: s.replaceAll("_", " ") })) },
          { id: "sourceType", label: "Sources", options: ["DIRECT", "PROJECT", "SUBSCRIPTION_DM", "QUOTATION", "LEGAL_SERVICE"].map((s) => ({ value: s, label: s.replaceAll("_", " ") })) },
          { id: "paymentPlan", label: "Payment Plans", options: [{ value: "EMI", label: "EMI / Split Plans" }, { value: "FULL", label: "One-Time Full" }] },
        ]}
        searchPlaceholder="Search invoice no, client, project, EMI status..."
      />

      <InvoiceForm visible={formOpen} editId={editId} prefill={prefill} onClose={() => { setFormOpen(false); setEditId(null); setPrefill(null); }} />
      <RecordReceiptModal
        invoice={receiptState?.invoice ?? null}
        prefillAmount={receiptState?.amount ?? null}
        prefillNotes={receiptState?.notes ?? null}
        onClose={() => setReceiptState(null)}
      />
      <InvoicePrintModal id={printId} onClose={() => setPrintId(null)} />
    </div>
  );
}
