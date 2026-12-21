"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Building2,
  CalendarClock,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit3,
  Mail,
  RotateCcw,
  ExternalLink,
  FileText,
  FolderKanban,
  Handshake,
  Landmark,
  Printer,
  Receipt,
  Repeat,
  Scale,
  ShieldCheck,
  SplitSquareHorizontal,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { DetailPageSkeleton } from "@/common/components/Skeleton";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Tabs } from "@/common/components/Tabs";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { useConfirm } from "@/common/hooks/useConfirm";
import { amountToIndianWords } from "@/common/utility/amountInWords";
import { printHtmlDocument } from "@/common/utility/printHtml";
import { AppPopup } from "@/common/components/AppPopup";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";
import dynamic from "next/dynamic";
import { useCancelInvoice, useInvoiceById, useReverseReceipt, useSendInvoiceEmail, useSettleInvoice } from "./hooks/useInvoices";

const InvoiceForm = dynamic(() => import("./components/InvoiceForm").then((m) => m.InvoiceForm), { ssr: false });
import { RecordReceiptModal } from "./components/RecordReceiptModal";
import { buildInvoicePrintHtml, InvoiceDocumentView } from "./components/InvoiceDocumentView";
import { analyzeInvoicePaymentPlan } from "./utils/invoiceSchedule";

function formatInr(val: number | string | null | undefined) {
  return `₹${Number(val || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function InvoiceDetailPage({ invoiceId }: { invoiceId: string }) {
  const confirm = useConfirm();
  const [tab, setTab] = React.useState("overview");
  const { data: inv, isLoading, error } = useInvoiceById(invoiceId);
  const { user } = useTenantStore();
  const isSuperAdmin = Boolean(user?.isSuperAdmin);
  const cancelMut = useCancelInvoice();
  const sendMailMut = useSendInvoiceEmail();
  const reverseMut = useReverseReceipt();
  const settleMut = useSettleInvoice();
  const [settleOpen, setSettleOpen] = React.useState(false);
  const [settleAction, setSettleAction] = React.useState<"SEND_REMINDER" | "EXTEND_DUE_DATE" | "SETTLE_DISCOUNT">("SEND_REMINDER");
  const [settleNewDue, setSettleNewDue] = React.useState("");
  const [settleWaive, setSettleWaive] = React.useState(0);
  const [settleNotes, setSettleNotes] = React.useState("");

  const [emailOpen, setEmailOpen] = React.useState(false);
  const [emailTo, setEmailTo] = React.useState("");
  const [emailMsg, setEmailMsg] = React.useState("");

  const [editOpen, setEditOpen] = React.useState(false);

  const [revReceipt, setRevReceipt] = React.useState<{ id: string; receiptNo: string; amount: number } | null>(null);
  const [revReason, setRevReason] = React.useState("");

  const [payState, setPayState] = React.useState<{
    open: boolean;
    amount?: number | null;
    notes?: string | null;
  }>({ open: false });

  if (isLoading) return <DetailPageSkeleton />;
  if (error || !inv) {
    return (
      <div className="card-3d p-8 text-center space-y-2">
        <p className="text-sm font-bold text-danger">{error instanceof Error ? error.message : "Invoice not found"}</p>
        <Link href="/invoices"><Button size="sm" variant="secondary">Back to Invoices</Button></Link>
      </div>
    );
  }

  const isGst = inv.billingType === "GST";
  const plan = analyzeInvoicePaymentPlan(inv);
  const grandTotal = Number(inv.grandTotal || 0);
  const amountPaid = Number(inv.amountPaid || 0);
  const balanceDue = Number(inv.balanceDue || 0);
  const subtotal = Number(inv.subtotal || 0);
  const discount = Number(inv.discountAmount || 0);
  const taxableBase = Math.max(0, subtotal - discount);
  const cgst = Number(inv.cgstAmount || 0);
  const sgst = Number(inv.sgstAmount || 0);
  const igst = Number(inv.igstAmount || 0);
  const totalTax = isGst ? cgst + sgst + igst : 0;
  const roundOff = Number(inv.roundOffAmount || 0);
  const receipts = inv.receipts ?? [];
  const accountTxns = inv.accountTransactions ?? [];
  const txnByReceiptId = new Map(accountTxns.map((t) => [t.referenceId, t]));
  const canPay = balanceDue > 0 && inv.status !== "CANCELLED";

  const handlePrint = () => {
    printHtmlDocument(buildInvoicePrintHtml(inv), `Invoice-${inv.invoiceNo}`);
  };

  const handleCancel = async () => {
    const ok = await confirm({
      title: `Cancel Invoice ${inv.invoiceNo}?`,
      message: "This voids the live verification QR, releases unpaid installments, and cancels linked referral commissions.",
      confirmLabel: "Cancel Invoice",
    });
    if (!ok) return;
    try {
      await cancelMut.mutateAsync({ id: inv.id, reason: "Cancelled from Invoice Detail page" });
      toast.success("Invoice cancellation processed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Cancellation failed");
    }
  };

  const engagementInstallments = inv.engagement?.installments ?? [];

  return (
    <div className="space-y-5">
      {/* =================================================================== */}
      {/* EXECUTIVE HERO HEADER                                               */}
      {/* =================================================================== */}
      <div className="rounded-sm bg-gradient-to-r from-[#0A1128] via-[#132952] to-[#006d77] text-white p-5 shadow-lg border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <Link href="/invoices" className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-200 hover:text-white">
              <ArrowLeft size={12} /> Back to Invoices
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black font-mono tracking-tight">{inv.invoiceNo}</h1>
              <span className="px-2 py-0.5 rounded-sm bg-white/15 text-[11px] font-bold">
                {isGst ? "GST Tax Invoice" : "Normal Invoice (Non-GST)"}
              </span>
              <span className="px-2 py-0.5 rounded-sm bg-purple-400/25 border border-purple-300/40 text-purple-100 text-[11px] font-bold">
                {plan.planLabel}
              </span>
              <StatusBadge status={inv.status} />
            </div>
            <p className="text-xs text-blue-100/90">
              Client:{" "}
              {inv.client ? (
                <Link href={`/clients/${inv.client.id}`} className="font-bold text-white underline">
                  {inv.client.companyName}
                </Link>
              ) : "—"}
              {" • "}Issued <strong>{String(inv.invoiceDate).slice(0, 10)}</strong>
              {" • "}Due <strong>{String(inv.dueDate).slice(0, 10)}</strong>
              {inv.branch ? ` • ${inv.branch.name} [${inv.branch.branchCode}]` : ""}
              {inv.subBranch ? ` / ${inv.subBranch.name}` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canPay && (
              <Button
                size="sm"
                variant="success"
                onClick={() =>
                  setPayState({
                    open: true,
                    amount: plan.nextDueSplit ? plan.nextDueSplit.remaining : balanceDue,
                    notes: plan.nextDueSplit ? `Payment for ${plan.nextDueSplit.label}` : "",
                  })
                }
              >
                <CreditCard size={13} />
                {plan.nextDueSplit
                  ? `Pay Next EMI (₹${plan.nextDueSplit.remaining.toLocaleString("en-IN")})`
                  : "Receive Payment"}
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => { setEmailTo(inv.client?.email || ""); setEmailMsg(""); setEmailOpen(true); }}>
              <Mail size={13} /> Email Client
            </Button>
            {inv.status !== "CANCELLED" && amountPaid === 0 && (
              <Button size="sm" variant="secondary" onClick={() => setEditOpen(true)}>
                <Edit3 size={13} /> Full Edit Invoice
              </Button>
            )}
            {canPay && (
              <Button
                size="sm"
                variant={plan.isInvoiceOverdue ? "danger" : "secondary"}
                onClick={() => {
                  setSettleAction(plan.isInvoiceOverdue ? "SEND_REMINDER" : "EXTEND_DUE_DATE");
                  setSettleNewDue(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
                  setSettleWaive(balanceDue);
                  setSettleNotes("");
                  setSettleOpen(true);
                }}
              >
                <AlertTriangle size={13} /> {plan.isInvoiceOverdue ? "Overdue / Settle" : "Settlement Actions"}
              </Button>
            )}
            {!inv.quotation && (
              <Link href={`/quotations?fromInvoice=${inv.id}`}>
                <Button size="sm" variant="secondary"><FileText size={13} /> Issue Quotation</Button>
              </Link>
            )}
            <Button size="sm" variant="secondary" onClick={handlePrint}>
              <Printer size={13} /> Print A4 PDF
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => window.open(`/public/verify?token=${encodeURIComponent(inv.publicVerifyToken)}`, "_blank", "noopener,noreferrer")}
            >
              <ExternalLink size={13} /> Verify QR
            </Button>
            {inv.status !== "CANCELLED" && (
              <Button size="sm" variant="danger" onClick={handleCancel} isLoading={cancelMut.isPending}>
                <Ban size={13} /> Cancel
              </Button>
            )}
          </div>
        </div>

        {/* Collection Progress Bar + 4 Summary Pillars */}
        <div className="pt-3 border-t border-white/15 grid grid-cols-2 lg:grid-cols-5 gap-3 items-center text-xs">
          <div>
            <p className="text-[10px] uppercase text-blue-200 font-semibold">Grand Total</p>
            <p className="text-base font-black font-mono">{formatInr(grandTotal)}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase text-emerald-200 font-semibold">Received ({plan.collectionPct}%)</p>
            <p className="text-base font-black font-mono text-emerald-300">{formatInr(amountPaid)}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase text-rose-200 font-semibold">Total Balance Due</p>
            <p className="text-base font-black font-mono text-rose-200">{formatInr(balanceDue)}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase text-amber-200 font-semibold">Due Now / Upcoming</p>
            <p className="font-mono font-bold text-[12px]">
              Now: <span className={plan.overdueAmountNow > 0 ? "text-rose-200" : "text-emerald-200"}>₹{plan.overdueAmountNow.toLocaleString("en-IN")}</span>
              {" • "}Later: ₹{plan.futureScheduledAmount.toLocaleString("en-IN")}
            </p>
          </div>
          <div className="col-span-2 lg:col-span-1 space-y-1">
            <div className="flex justify-between text-[10px] font-bold">
              <span>{plan.isEmiOrSplit ? `${plan.paidSplits}/${plan.totalSplits} EMIs Paid` : "Payment Progress"}</span>
              <span className="font-mono">{plan.collectionPct}%</span>
            </div>
            <div className="h-2 rounded-sm bg-white/15 overflow-hidden">
              <div
                style={{ width: `${plan.collectionPct}%` }}
                className="h-full bg-gradient-to-r from-emerald-400 to-teal-300"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Clear Human-Readable Payment Explanation Banner for EMI / Partial Bills */}
      {inv.status !== "CANCELLED" && balanceDue > 0 && (
        <div
          className={`p-3.5 rounded-sm border flex flex-wrap items-center justify-between gap-3 text-xs ${
            plan.overdueAmountNow > 0
              ? "bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/30 dark:border-rose-800 dark:text-rose-200"
              : "bg-blue-50 border-blue-200 text-blue-900 dark:bg-blue-950/30 dark:border-blue-800 dark:text-blue-200"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {plan.overdueAmountNow > 0 ? (
              <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <CalendarClock size={16} className="text-blue-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              {plan.isEmiOrSplit ? (
                <>
                  <p className="font-extrabold">
                    EMI / Split Plan Explanation: {plan.paidSplits} of {plan.totalSplits} milestones paid ({plan.unpaidSplits} remaining)
                  </p>
                  <p className="text-[11px] opacity-90">
                    Total Balance Due is <strong>{formatInr(balanceDue)}</strong> —{" "}
                    <strong>{formatInr(plan.overdueAmountNow)}</strong> is due immediately{" "}
                    {plan.nextDueSplit ? `(Next: ${plan.nextDueSplit.label} — ${formatInr(plan.nextDueSplit.remaining)} on ${plan.nextDueSplit.dueDate})` : ""}
                    {plan.futureScheduledAmount > 0 ? ` and ${formatInr(plan.futureScheduledAmount)} is scheduled across upcoming EMI dates.` : "."}
                  </p>
                </>
              ) : (
                <>
                  <p className="font-extrabold">
                    One-Time Full Payment Bill — {formatInr(balanceDue)} remaining
                  </p>
                  <p className="text-[11px] opacity-90">
                    Due Date: <strong>{String(inv.dueDate).slice(0, 10)}</strong>
                    {plan.isInvoiceOverdue && plan.invoiceDaysUntilDue !== null
                      ? ` (${Math.abs(plan.invoiceDaysUntilDue)} days overdue)`
                      : plan.invoiceDaysUntilDue !== null
                        ? ` (Due in ${plan.invoiceDaysUntilDue} days)`
                        : ""}
                    . Partial or split-mode payments can still be recorded anytime.
                  </p>
                </>
              )}
            </div>
          </div>
          {plan.isEmiOrSplit && (
            <Button size="sm" variant="secondary" onClick={() => setTab("schedule")}>
              <SplitSquareHorizontal size={13} /> View All {plan.totalSplits} EMIs
            </Button>
          )}
        </div>
      )}

      {/* 5 Rich Explanation Tabs */}
      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview & Full Explanation" },
          { id: "schedule", label: `EMI & Payment Schedule (${plan.totalSplits || engagementInstallments.length})` },
          { id: "items", label: `Line Items (${inv.items.length})` },
          { id: "receipts", label: `Receipts & Ledger (${receipts.length})` },
          { id: "document", label: "Live Printable Invoice" },
        ]}
      />

      {/* =================================================================== */}
      {/* TAB 1: OVERVIEW & FULL RUPEE-BY-RUPEE EXPLANATION                   */}
      {/* =================================================================== */}
      {tab === "overview" && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {/* Left 2 Columns: Rupee-by-Rupee Calculation + Linked Commercial Context + Referral */}
          <div className="xl:col-span-2 space-y-4">
            <div className="card-3d p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <h2 className="text-sm font-extrabold inline-flex items-center gap-1.5">
                  <FileText size={15} className="text-primary" /> Financial &amp; Tax Calculation Breakdown
                </h2>
                <Badge tone={isGst ? "blue" : "slate"}>
                  {isGst ? `GST (${inv.placeOfSupplyStateCode ? `POS ${inv.placeOfSupplyStateCode}` : "Taxable"})` : "Non-GST (0% Tax)"}
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1.5 p-3 rounded-sm bg-muted/30 border border-border">
                  <div className="flex justify-between"><span className="text-muted-foreground">Gross Services / Items Subtotal</span><span className="font-mono font-semibold">{formatInr(subtotal)}</span></div>
                  <div className="flex justify-between text-emerald-700"><span>Discount {inv.discountType ? `(${inv.discountType})` : ""}</span><span className="font-mono font-semibold">-{formatInr(discount)}</span></div>
                  <div className="flex justify-between font-bold border-t border-border pt-1.5"><span>{isGst ? "Taxable Base Value" : "Net Base Value"}</span><span className="font-mono">{formatInr(taxableBase)}</span></div>
                  {isGst && cgst > 0 && <div className="flex justify-between text-muted-foreground"><span>CGST (Intra-State)</span><span className="font-mono">{formatInr(cgst)}</span></div>}
                  {isGst && sgst > 0 && <div className="flex justify-between text-muted-foreground"><span>SGST (Intra-State)</span><span className="font-mono">{formatInr(sgst)}</span></div>}
                  {isGst && igst > 0 && <div className="flex justify-between text-muted-foreground"><span>IGST (Inter-State)</span><span className="font-mono">{formatInr(igst)}</span></div>}
                  {isGst && <div className="flex justify-between font-semibold text-blue-700"><span>Total GST Charged</span><span className="font-mono">{formatInr(totalTax)}</span></div>}
                  {roundOff !== 0 && <div className="flex justify-between text-muted-foreground"><span>Round Off</span><span className="font-mono">{formatInr(roundOff)}</span></div>}
                  <div className="flex justify-between text-sm font-black text-foreground border-t border-border pt-2"><span>Grand Total (Net Payable)</span><span className="font-mono text-primary">{formatInr(grandTotal)}</span></div>
                </div>

                <div className="space-y-2.5 flex flex-col justify-between">
                  <div className="p-3 rounded-sm bg-muted/30 border border-border space-y-1.5">
                    <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-muted-foreground">Collection &amp; Balance</p>
                    <div className="flex justify-between font-bold text-emerald-700"><span>Total Paid ({receipts.length} receipt{receipts.length === 1 ? "" : "s"})</span><span className="font-mono">{formatInr(amountPaid)}</span></div>
                    <div className="flex justify-between font-extrabold text-rose-600"><span>Total Balance Due</span><span className="font-mono">{formatInr(balanceDue)}</span></div>
                    <div className="flex justify-between text-muted-foreground border-t border-border pt-1.5"><span>Due Immediately (Overdue / Today)</span><span className="font-mono font-bold text-foreground">{formatInr(plan.overdueAmountNow)}</span></div>
                    <div className="flex justify-between text-muted-foreground"><span>Future Scheduled EMIs</span><span className="font-mono font-bold text-foreground">{formatInr(plan.futureScheduledAmount)}</span></div>
                  </div>
                  <div className="p-3 rounded-sm bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800/60">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-primary">Amount In Words</p>
                    <p className="font-bold italic text-foreground mt-0.5">{amountToIndianWords(grandTotal)}</p>
                  </div>
                </div>
              </div>

              {inv.notes && (
                <div className="p-3 rounded-sm bg-muted/40 border border-border text-xs">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground mb-0.5">Invoice Notes</p>
                  <p className="whitespace-pre-line">{inv.notes}</p>
                </div>
              )}
            </div>

            {/* Linked Commercial & Delivery Entities */}
            <div className="card-3d p-4 space-y-3">
              <h2 className="text-sm font-extrabold">Linked Delivery &amp; Commercial Records</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {inv.client && (
                  <Link href={`/clients/${inv.client.id}`} className="p-3 rounded-sm border border-border hover:border-primary/60 bg-surface flex items-start gap-2.5 transition-colors">
                    <User size={16} className="text-primary shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase font-bold text-muted-foreground">Client Profile 360°</p>
                      <p className="font-extrabold text-primary truncate">{inv.client.companyName}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {[inv.client.clientCode, inv.client.phone, inv.client.gstin ? `GSTIN ${inv.client.gstin}` : null].filter(Boolean).join(" • ")}
                      </p>
                    </div>
                  </Link>
                )}

                {inv.project && (
                  <Link href={`/projects/${inv.project.id}`} className="p-3 rounded-sm border border-border hover:border-primary/60 bg-surface flex items-start gap-2.5 transition-colors">
                    <FolderKanban size={16} className="text-blue-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase font-bold text-muted-foreground">Linked Project Workspace</p>
                      <p className="font-extrabold text-primary truncate">{inv.project.projectCode} — {inv.project.title}</p>
                      <p className="text-[11px] text-muted-foreground">Full payment unlocks project commission eligibility</p>
                    </div>
                  </Link>
                )}

                {inv.engagement && (
                  <Link href={`/engagements/${inv.engagement.id}`} className="p-3 rounded-sm border border-border hover:border-primary/60 bg-surface flex items-start gap-2.5 transition-colors">
                    <Repeat size={16} className="text-purple-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase font-bold text-muted-foreground">Linked Subscription / Retainer</p>
                      <p className="font-extrabold text-primary truncate">
                        {inv.engagement.engagementCode} — {inv.engagement.service?.name || "Subscription"}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {inv.engagement.plan?.name ? `${inv.engagement.plan.name} • ` : ""}
                        {inv.engagement.totalServiceCycles || 1} cycles • {inv.engagement.scheduleMode?.replaceAll("_", " ") || "Recurring"}
                      </p>
                    </div>
                  </Link>
                )}

                {inv.legalRecord && (
                  <Link href="/legal-services" className="p-3 rounded-sm border border-border hover:border-primary/60 bg-surface flex items-start gap-2.5 transition-colors">
                    <Scale size={16} className="text-amber-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase font-bold text-muted-foreground">Linked Legal / Compliance Filing</p>
                      <p className="font-extrabold text-foreground truncate">{inv.legalRecord.recordCode} — {inv.legalRecord.title}</p>
                      <p className="text-[11px] text-muted-foreground">{inv.legalRecord.category?.name || "Legal Service"}</p>
                    </div>
                  </Link>
                )}

                {inv.quotation && (
                  <Link href="/quotations" className="p-3 rounded-sm border border-border hover:border-primary/60 bg-surface flex items-start gap-2.5 transition-colors">
                    <Receipt size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase font-bold text-muted-foreground">Converted From Quotation</p>
                      <p className="font-extrabold font-mono text-foreground">{inv.quotation.quotationNo}</p>
                    </div>
                  </Link>
                )}

                <div className="p-3 rounded-sm border border-border bg-muted/20 flex items-start gap-2.5">
                  <Building2 size={16} className="text-slate-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase font-bold text-muted-foreground">Billing Branch &amp; Design Profile</p>
                    <p className="font-bold text-foreground truncate">
                      {inv.branch?.name || "HQ"} {inv.subBranch ? `/ ${inv.subBranch.name}` : ""}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      Profile: {inv.billingProfile?.profileName || "Default"}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Referral & Commission Explanation Card */}
            {inv.isReferred && (
              <div className="card-3d p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-extrabold inline-flex items-center gap-1.5">
                    <Handshake size={15} className="text-primary" /> Referral Commission Details
                  </h2>
                  <StatusBadge status={inv.referralCommissionStatus} />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-sm bg-muted/30 border border-border">
                  <div><p className="text-[10px] uppercase text-muted-foreground font-bold">Referrer</p><p className="font-bold">{inv.referredByUser?.fullName || inv.externalReferrerName || "External"}</p></div>
                  <div><p className="text-[10px] uppercase text-muted-foreground font-bold">Scope / Basis</p><p className="font-semibold">{inv.referralScope?.replaceAll("_", " ") || "First Invoice"} • {inv.referralBasis || "GRAND_TOTAL"}</p></div>
                  <div><p className="text-[10px] uppercase text-muted-foreground font-bold">Rate</p><p className="font-mono font-bold">{Number(inv.referralCommissionRate || 0)} {inv.referralCommissionType === "FIXED_AMOUNT" ? "₹ Flat" : "%"}</p></div>
                  <div><p className="text-[10px] uppercase text-muted-foreground font-bold">Commission Amt</p><p className="font-mono font-extrabold text-emerald-600">{formatInr(inv.referralCommissionAmount)}</p></div>
                </div>
                {(inv.referralEarnings?.length ?? 0) > 0 && (
                  <div className="divide-y divide-border/60 border border-border rounded-sm">
                    {inv.referralEarnings!.map((er) => (
                      <div key={er.id} className="p-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-bold">{er.user.fullName} ({er.roleLabel})</p>
                          <p className="text-[10.5px] text-muted-foreground">{er.payoutReference ? `Ref: ${er.payoutReference}` : er.remarks || "Linked ledger row"}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-emerald-600">{formatInr(er.earnedAmount)}</span>
                          <StatusBadge status={er.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Live QR Verification + Quick Next EMI Card */}
          <div className="space-y-4">
            {plan.nextDueSplit && canPay && (
              <div className="card-3d p-4 space-y-2.5 border-blue-200 dark:border-blue-800/60">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-primary">Next Due EMI</p>
                  <Badge tone={plan.nextDueSplit.isOverdue ? "rose" : "amber"}>
                    {plan.nextDueSplit.isOverdue ? "Overdue" : `Due ${plan.nextDueSplit.dueDate}`}
                  </Badge>
                </div>
                <p className="text-sm font-extrabold text-foreground">{plan.nextDueSplit.label}</p>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Scheduled: {formatInr(plan.nextDueSplit.amount)}</span>
                  <span className="font-mono font-extrabold text-rose-600">Rem: {formatInr(plan.nextDueSplit.remaining)}</span>
                </div>
                <Button
                  size="sm"
                  variant="success"
                  className="w-full"
                  onClick={() =>
                    setPayState({
                      open: true,
                      amount: plan.nextDueSplit!.remaining,
                      notes: `Payment for ${plan.nextDueSplit!.label}`,
                    })
                  }
                >
                  <CreditCard size={13} /> Collect {formatInr(plan.nextDueSplit.remaining)} Now
                </Button>
              </div>
            )}

            <div className="card-3d p-4 space-y-3 text-center">
              <p className="text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 text-foreground">
                <ShieldCheck size={14} className="text-emerald-600" /> Public QR Verification
              </p>
              {inv.qrDataUrl && (
                <div className="inline-block p-2 bg-white border border-border rounded-sm">
                  <img src={inv.qrDataUrl} alt="Invoice Verify QR" className="w-32 h-32 mx-auto" />
                </div>
              )}
              {inv.verifyUrl && (
                <p className="text-[10px] font-mono text-muted-foreground break-all">{inv.verifyUrl}</p>
              )}
              <div className="flex gap-2 justify-center">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const url = inv.verifyUrl || `${window.location.origin}/public/verify?token=${inv.publicVerifyToken}`;
                    navigator.clipboard?.writeText(url);
                    toast.success("Verification link copied!");
                  }}
                >
                  <Copy size={12} /> Copy Link
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => window.open(`/public/verify?token=${encodeURIComponent(inv.publicVerifyToken)}`, "_blank", "noopener,noreferrer")}
                >
                  <ExternalLink size={12} /> Open
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: FULL EMI & SPLIT PAYMENT SCHEDULE                            */}
      {/* =================================================================== */}
      {tab === "schedule" && (
        <div className="space-y-4">
          <div className="card-3d overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold">Invoice EMI &amp; Split Billing Schedule</h2>
                <p className="text-[11px] text-muted-foreground">
                  Receipts automatically allocate sequentially across milestones — click &quot;Pay This EMI&quot; on any unpaid row to pre-fill its exact balance.
                </p>
              </div>
              <Badge tone="purple">{plan.paidSplits} / {plan.totalSplits} Cleared</Badge>
            </div>

            {plan.rows.length === 0 ? (
              <div className="p-8 text-center space-y-2 text-xs text-muted-foreground">
                <p>This invoice was issued as a <strong>One-Time Full Payment</strong> bill (Due {String(inv.dueDate).slice(0, 10)}).</p>
                {canPay && (
                  <Button size="sm" variant="success" onClick={() => setPayState({ open: true, amount: balanceDue, notes: "" })}>
                    <CreditCard size={13} /> Record Payment ({formatInr(balanceDue)})
                  </Button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted border-b border-border">
                    <tr>
                      <th className="p-2.5 text-center w-10">#</th>
                      <th className="p-2.5 text-left">Milestone / EMI Label</th>
                      <th className="p-2.5 text-left">Due Date &amp; Countdown</th>
                      <th className="p-2.5 text-right">Scheduled Amt</th>
                      <th className="p-2.5 text-right">Paid</th>
                      <th className="p-2.5 text-right">Remaining</th>
                      <th className="p-2.5 text-center">Status</th>
                      <th className="p-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {plan.rows.map((row) => (
                      <tr key={row.key} className={row.isOverdue ? "bg-rose-50/40 dark:bg-rose-950/15" : ""}>
                        <td className="p-2.5 text-center font-mono font-bold text-muted-foreground">{row.no}</td>
                        <td className="p-2.5">
                          <p className="font-bold text-foreground">{row.label}</p>
                          {row.notes && <p className="text-[10.5px] text-muted-foreground">{row.notes}</p>}
                        </td>
                        <td className="p-2.5">
                          <p className="font-mono font-semibold">{row.dueDate || "—"}</p>
                          {row.status === "PAID" ? (
                            <span className="text-[10px] text-emerald-600 font-bold inline-flex items-center gap-0.5"><CheckCircle2 size={10} /> Paid</span>
                          ) : row.isOverdue && row.daysUntil !== null ? (
                            <Badge tone="rose">Overdue {Math.abs(row.daysUntil)}d</Badge>
                          ) : row.isDueToday ? (
                            <Badge tone="amber">Due Today</Badge>
                          ) : row.daysUntil !== null ? (
                            <span className="text-[10.5px] text-muted-foreground">In {row.daysUntil}d</span>
                          ) : null}
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold">{formatInr(row.amount)}</td>
                        <td className="p-2.5 text-right font-mono font-semibold text-emerald-600">{formatInr(row.paidAmount)}</td>
                        <td className="p-2.5 text-right font-mono font-extrabold text-rose-600">{formatInr(row.remaining)}</td>
                        <td className="p-2.5 text-center"><StatusBadge status={row.status} /></td>
                        <td className="p-2.5 text-right">
                          {canPay && row.remaining > 0.01 && (
                            <Button
                              size="sm"
                              variant="success"
                              onClick={() =>
                                setPayState({
                                  open: true,
                                  amount: row.remaining,
                                  notes: `Payment for ${row.label}`,
                                })
                              }
                            >
                              <CreditCard size={12} /> Pay This EMI
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* If linked to a Subscription with additional contract installments across multiple invoices, display full contract schedule */}
          {engagementInstallments.length > 0 && plan.planKind !== "SUBSCRIPTION_INSTALLMENT" && (
            <div className="card-3d overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold">
                    Parent Subscription Contract Schedule ({inv.engagement?.engagementCode})
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Full multi-month installment schedule across the linked subscription contract.
                  </p>
                </div>
                <Link href={`/engagements/${inv.engagement!.id}`}>
                  <Button size="sm" variant="secondary">Open Subscription</Button>
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted border-b border-border">
                    <tr><th className="p-2.5 text-left">#</th><th className="p-2.5 text-left">Installment</th><th className="p-2.5 text-left">Due Date</th><th className="p-2.5 text-right">Paid / Total</th><th className="p-2.5 text-center">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {engagementInstallments.map((ins) => (
                      <tr key={ins.id} className={ins.invoiceId === inv.id ? "bg-blue-50/50 dark:bg-blue-950/20" : ""}>
                        <td className="p-2.5 font-mono">{ins.installmentNo}</td>
                        <td className="p-2.5 font-bold">
                          {ins.label}
                          {ins.invoiceId === inv.id && <Badge tone="blue" className="ml-2">This Invoice</Badge>}
                        </td>
                        <td className="p-2.5 font-mono">{String(ins.dueDate).slice(0, 10)}</td>
                        <td className="p-2.5 text-right font-mono">{formatInr(ins.paidAmount)} / {formatInr(ins.totalAmount)}</td>
                        <td className="p-2.5 text-center"><StatusBadge status={ins.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: FULL ITEMIZED LINE BREAKDOWN                                 */}
      {/* =================================================================== */}
      {tab === "items" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border">
              <tr>
                <th className="p-2.5 text-center">#</th>
                <th className="p-2.5 text-left">Description &amp; Category</th>
                <th className="p-2.5 text-left">HSN/SAC</th>
                <th className="p-2.5 text-right">Qty</th>
                <th className="p-2.5 text-right">Unit Rate</th>
                <th className="p-2.5 text-right">Discount</th>
                <th className="p-2.5 text-right">Taxable</th>
                {isGst && <th className="p-2.5 text-right">GST % / Tax</th>}
                <th className="p-2.5 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {inv.items.map((it, idx) => {
                const rowTax = isGst ? Number(it.cgstAmount || 0) + Number(it.sgstAmount || 0) + Number(it.igstAmount || 0) : 0;
                return (
                  <tr key={it.id}>
                    <td className="p-2.5 text-center font-mono text-muted-foreground">{idx + 1}</td>
                    <td className="p-2.5">
                      <p className="font-bold text-foreground">{it.description}</p>
                      <div className="flex flex-wrap gap-1 mt-0.5">
                        {it.itemType && <Badge tone="slate">{it.itemType}</Badge>}
                        {it.service?.category?.name && <Badge tone="blue">{it.service.category.name}</Badge>}
                      </div>
                    </td>
                    <td className="p-2.5 font-mono">{it.hsnSacCode || "—"}</td>
                    <td className="p-2.5 text-right font-mono">{it.quantity}</td>
                    <td className="p-2.5 text-right font-mono">{formatInr(it.unitRate)}</td>
                    <td className="p-2.5 text-right font-mono text-emerald-700">{Number(it.discountAmount || 0) > 0 ? `-${formatInr(it.discountAmount)}` : "—"}</td>
                    <td className="p-2.5 text-right font-mono font-semibold">{formatInr(it.taxableAmount)}</td>
                    {isGst && (
                      <td className="p-2.5 text-right font-mono">
                        <p className="font-bold">{Number(it.gstRate)}%</p>
                        <p className="text-[10px] text-muted-foreground">{formatInr(rowTax)}</p>
                      </td>
                    )}
                    <td className="p-2.5 text-right font-mono font-extrabold text-primary">{formatInr(it.totalAmount)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: PAYMENT RECEIPTS & ACCOUNT LEDGER AUDIT TRAIL                */}
      {/* =================================================================== */}
      {tab === "receipts" && (
        <div className="card-3d overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold inline-flex items-center gap-1.5">
              <Landmark size={15} className="text-emerald-600" /> Recorded Receipts &amp; Credited Accounts ({receipts.length})
            </h2>
            {canPay && (
              <Button size="sm" variant="success" onClick={() => setPayState({ open: true, amount: plan.nextDueSplit ? plan.nextDueSplit.remaining : balanceDue, notes: plan.nextDueSplit ? `Payment for ${plan.nextDueSplit.label}` : "" })}>
                <CreditCard size={13} /> Record New Receipt
              </Button>
            )}
          </div>
          {receipts.length === 0 ? (
            <p className="p-8 text-center text-xs text-muted-foreground">No payments received against this invoice yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted border-b border-border">
                  <tr>
                    <th className="p-2.5 text-left">Receipt No</th>
                    <th className="p-2.5 text-left">Paid Date</th>
                    <th className="p-2.5 text-left">Mode &amp; Account Credited</th>
                    <th className="p-2.5 text-left">Ref / Notes</th>
                    <th className="p-2.5 text-left">Collected By</th>
                    <th className="p-2.5 text-right">Amount</th>
                    <th className="p-2.5 text-right">QR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {receipts.map((rc) => {
                    const accTxn = txnByReceiptId.get(rc.id);
                    return (
                      <tr key={rc.id}>
                        <td className="p-2.5 font-mono font-bold text-primary">{rc.receiptNo}</td>
                        <td className="p-2.5 font-mono">{new Date(rc.paidAt).toLocaleString()}</td>
                        <td className="p-2.5">
                          <Badge tone="blue">{rc.paymentMode}</Badge>
                          {accTxn?.account && (
                            <p className="text-[10.5px] text-muted-foreground mt-0.5">
                              Credited: <strong>{accTxn.account.accountName}</strong> ({accTxn.account.accountType})
                            </p>
                          )}
                        </td>
                        <td className="p-2.5 text-muted-foreground">
                          {[rc.transactionId || rc.chequeNo, rc.bankName, rc.notes].filter(Boolean).join(" • ") || "—"}
                        </td>
                        <td className="p-2.5 font-semibold">{rc.collectedBy?.fullName || "Staff"}</td>
                        <td className="p-2.5 text-right font-mono font-extrabold text-emerald-600">{formatInr(rc.amount)}</td>
                        <td className="p-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {rc.publicVerifyToken && (
                              <Button size="sm" variant="secondary" onClick={() => window.open(`/public/verify?token=${encodeURIComponent(rc.publicVerifyToken!)}`, "_blank", "noopener,noreferrer")}>
                                <ExternalLink size={12} /> Verify
                              </Button>
                            )}
                            {isSuperAdmin && inv.status !== "CANCELLED" && (
                              <Button size="sm" variant="danger" title="Reverse / Void mistaken receipt" onClick={() => { setRevReceipt({ id: rc.id, receiptNo: rc.receiptNo, amount: Number(rc.amount) }); setRevReason(""); }}>
                                <RotateCcw size={12} /> Reverse
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 5: LIVE PRINTABLE DOCUMENT VIEW                                 */}
      {/* =================================================================== */}
      {tab === "document" && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button size="sm" onClick={handlePrint}>
              <Printer size={13} /> Print A4 / Save PDF
            </Button>
          </div>
          <InvoiceDocumentView invoice={inv} />
        </div>
      )}

      <RecordReceiptModal
        invoice={payState.open ? inv : null}
        prefillAmount={payState.amount ?? null}
        prefillNotes={payState.notes ?? null}
        onClose={() => setPayState({ open: false })}
      />

      <AppPopup visible={emailOpen} onClose={() => setEmailOpen(false)} title={`Email Invoice — ${inv.invoiceNo}`} size="sm" footer={<><Button size="sm" isLoading={sendMailMut.isPending} disabled={!emailTo.includes("@")} onClick={async () => { try { await sendMailMut.mutateAsync({ id: inv.id, toEmail: emailTo, customMessage: emailMsg }); toast.success(`Invoice emailed to ${emailTo}`); setEmailOpen(false); } catch (e) { toast.error(e instanceof Error ? e.message : "Email failed"); } }}><Mail size={13} /> Send Invoice Email</Button><Button size="sm" variant="secondary" onClick={() => setEmailOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Recipient Email</Label><Input type="email" value={emailTo} onChange={(e) => setEmailTo(e.target.value)} placeholder="client@company.com" /></div>
          <div><Label>Optional Note</Label><Textarea value={emailMsg} onChange={(e) => setEmailMsg(e.target.value)} placeholder="Add a short cover note..." /></div>
        </div>
      </AppPopup>

      <InvoiceForm visible={editOpen} editId={inv.id} onClose={() => setEditOpen(false)} />

      <AppPopup
        visible={settleOpen}
        onClose={() => setSettleOpen(false)}
        title={`Overdue & Settlement Actions — ${inv.invoiceNo}`}
        subtitle={`Balance Due: ₹${balanceDue.toLocaleString("en-IN")} • Due Date: ${String(inv.dueDate).slice(0, 10)}`}
        size="md"
        footer={
          <>
            <Button
              size="sm"
              variant={settleAction === "SETTLE_DISCOUNT" ? "success" : "primary"}
              isLoading={settleMut.isPending}
              onClick={async () => {
                try {
                  await settleMut.mutateAsync({
                    id: inv.id,
                    action: settleAction,
                    settlementDiscountAmount: settleAction === "SETTLE_DISCOUNT" ? settleWaive : undefined,
                    newDueDate: settleAction === "EXTEND_DUE_DATE" ? settleNewDue : undefined,
                    notes: settleNotes || undefined,
                  });
                  toast.success(
                    settleAction === "SEND_REMINDER"
                      ? "Overdue reminder dispatched (Email & WhatsApp)!"
                      : settleAction === "EXTEND_DUE_DATE"
                        ? "Due date extended & reminders synced!"
                        : "Settlement waiver applied!"
                  );
                  setSettleOpen(false);
                } catch (e) { toast.error(e instanceof Error ? e.message : "Settlement action failed"); }
              }}
            >
              Confirm Action
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setSettleOpen(false)}>Cancel</Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: "SEND_REMINDER" as const, label: "Send Overdue Reminder" },
              { id: "EXTEND_DUE_DATE" as const, label: "Extend Due Date" },
              { id: "SETTLE_DISCOUNT" as const, label: "Waive / Settle Balance" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSettleAction(opt.id)}
                className={`p-2 rounded-sm border font-bold text-center cursor-pointer ${
                  settleAction === opt.id ? "bg-primary text-white border-primary" : "bg-surface border-border hover:border-primary/60"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {settleAction === "EXTEND_DUE_DATE" && (
            <div><Label required>New Due Date</Label><Input type="date" value={settleNewDue} onChange={(e) => setSettleNewDue(e.target.value)} /></div>
          )}
          {settleAction === "SETTLE_DISCOUNT" && (
            <div><Label required>Settlement Discount / Waiver Amount (₹)</Label><Input type="number" step="0.01" min={1} max={balanceDue} value={settleWaive} onChange={(e) => setSettleWaive(Number(e.target.value))} /></div>
          )}
          <div><Label>Remarks / Settlement Note</Label><Textarea value={settleNotes} onChange={(e) => setSettleNotes(e.target.value)} placeholder="Approved by management / client promised payment..." /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(revReceipt)} onClose={() => setRevReceipt(null)} title={revReceipt ? `Reverse Receipt ${revReceipt.receiptNo} (₹${revReceipt.amount.toLocaleString("en-IN")})` : "Reverse Receipt"} subtitle="Re-opens invoice balance, reverses credited bank/cash account ledger, and marks receipt QR reversed." size="sm" footer={<><Button size="sm" variant="danger" isLoading={reverseMut.isPending} disabled={revReason.trim().length < 3} onClick={async () => { if (!revReceipt) return; try { await reverseMut.mutateAsync({ receiptId: revReceipt.id, reason: revReason.trim() }); toast.success(`Reversed ${revReceipt.receiptNo}`); setRevReceipt(null); } catch (e) { toast.error(e instanceof Error ? e.message : "Reversal failed"); } }}>Confirm Reversal</Button><Button size="sm" variant="secondary" onClick={() => setRevReceipt(null)}>Cancel</Button></>}>
        <div><Label required>Reason for Reversal (min 3 chars)</Label><Input value={revReason} onChange={(e) => setRevReason(e.target.value)} placeholder="Wrong bank account / duplicate entry" /></div>
      </AppPopup>
    </div>
  );
}
