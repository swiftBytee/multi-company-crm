"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Award,
  BadgeCheck,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  FileCheck2,
  FileText,
  Fingerprint,
  Globe,
  IdCard,
  Mail,
  MapPin,
  Phone,
  Printer,
  Receipt,
  ScanLine,
  Search,
  ShieldAlert,
  ShieldCheck,
  SplitSquareHorizontal,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { amountToIndianWords } from "@/common/utility/amountInWords";
import { StatusBadge } from "@/common/components/StatusBadge";
import { DocumentPreviewSkeleton } from "@/common/components/Skeleton";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { printVerificationReceipt } from "./utils/verifyPrintHtml";
import type { VerifyDetails, VerifyResult } from "./types";

function fmtDate(d?: string | null): string {
  if (!d) return "—";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d).slice(0, 10);
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtInr(v?: number | string | null): string {
  return `₹${Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function docTypeFriendly(docType: string): string {
  const map: Record<string, string> = {
    GST_INVOICE: "GST Tax Invoice",
    NON_GST_INVOICE: "Normal Invoice (Non-GST)",
    CLIENT_CERTIFICATE: "Client Service Certificate",
    EMPLOYEE_ID_CARD: "Official Employee ID Card",
    PAYMENT_RECEIPT: "Payment Receipt",
    QUOTATION: "Commercial Quotation",
    ESTIMATE: "Project Estimate",
    PAYSLIP: "Salary Payslip",
    OFFICIAL_LETTER: "Official Company Letter",
    FNF_SETTLEMENT: "Full & Final Settlement",
    DISCIPLINARY_NOTICE: "Official Notice",
  };
  return map[docType] || docType.replaceAll("_", " ");
}

function RichDocumentDetails({ details }: { details: VerifyDetails }) {
  if (details.kind === "INVOICE") {
    const pct =
      details.grandTotal > 0
        ? Math.min(100, Math.round((details.amountPaid / details.grandTotal) * 100))
        : 0;
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-sm border border-border bg-muted/30">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Grand Total</p>
            <p className="text-lg font-black text-foreground mt-0.5 font-mono">{fmtInr(details.grandTotal)}</p>
            <p className="text-[10.5px] text-muted-foreground">
              {details.billingType === "GST" ? `Includes ₹${details.taxTotal.toLocaleString("en-IN")} GST` : "Non-GST (0% Tax)"}
            </p>
          </div>
          <div className="p-3.5 rounded-sm border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20">
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Paid ({pct}%)</p>
            <p className="text-lg font-black text-emerald-700 dark:text-emerald-300 mt-0.5 font-mono">{fmtInr(details.amountPaid)}</p>
            <p className="text-[10.5px] text-emerald-700/80 dark:text-emerald-400">
              {details.receiptCount} payment receipt{details.receiptCount === 1 ? "" : "s"} recorded
            </p>
          </div>
          <div className="p-3.5 rounded-sm border border-border bg-muted/30">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Balance Due</p>
            <p className={`text-lg font-black mt-0.5 font-mono ${details.balanceDue > 0 ? "text-rose-600" : "text-emerald-600"}`}>
              {fmtInr(details.balanceDue)}
            </p>
            <p className="text-[10.5px] text-muted-foreground">Due Date: {fmtDate(details.dueDate)}</p>
          </div>
        </div>

        {/* Payment Progress & EMI Summary */}
        <div className="p-3 rounded-sm border border-border bg-surface space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-foreground">Payment Status:</span>
              <StatusBadge status={details.status} />
              {details.scheduleSummary && (
                <Badge tone="purple">
                  <SplitSquareHorizontal size={11} /> EMI / Split Plan: {details.scheduleSummary.paidSplits}/{details.scheduleSummary.totalSplits} Paid
                </Badge>
              )}
              {details.linkedRef && <Badge tone="blue">{details.linkedRef}</Badge>}
            </div>
            <span className="text-[11px] italic text-muted-foreground">{amountToIndianWords(details.grandTotal)}</span>
          </div>
          <div className="h-2 rounded-sm bar-groove-3d overflow-hidden">
            <div
              style={{ width: `${pct}%` }}
              className={`h-full ${pct === 100 ? "bg-emerald-500" : "bg-gradient-to-r from-blue-500 to-indigo-600"}`}
            />
          </div>
        </div>

        {/* Itemized Line Summary */}
        {details.items.length > 0 && (
          <div className="border border-border rounded-sm overflow-hidden">
            <div className="px-3 py-2 bg-muted/70 border-b border-border text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Receipt size={13} className="text-primary" /> Verified Line Items ({details.items.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 border-b border-border text-[10.5px] text-muted-foreground uppercase">
                  <tr>
                    <th className="p-2.5 text-left">Item / Service</th>
                    <th className="p-2.5 text-center w-16">Qty</th>
                    {details.billingType === "GST" && <th className="p-2.5 text-right w-20">GST %</th>}
                    <th className="p-2.5 text-right w-32">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {details.items.map((it, i) => (
                    <tr key={i}>
                      <td className="p-2.5 font-semibold text-foreground">{it.description}</td>
                      <td className="p-2.5 text-center font-mono">{it.quantity}</td>
                      {details.billingType === "GST" && <td className="p-2.5 text-right font-mono">{it.gstRate}%</td>}
                      <td className="p-2.5 text-right font-mono font-bold">{fmtInr(it.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (details.kind === "CLIENT_CERTIFICATE") {
    return (
      <div className="p-4 sm:p-5 rounded-sm border-2 border-amber-300/80 dark:border-amber-700/60 bg-gradient-to-br from-amber-50/60 via-white to-blue-50/40 dark:from-amber-950/20 dark:via-slate-900 dark:to-blue-950/20 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-sm bg-amber-500/15 border border-amber-400/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Award size={22} />
            </div>
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-amber-700 dark:text-amber-400">
                Certified Product / Service Credential
              </p>
              <h3 className="text-base font-extrabold text-foreground">{details.certificateTitle}</h3>
            </div>
          </div>
          <StatusBadge status={details.status} />
        </div>

        <div className="p-3.5 rounded-sm bg-surface border border-border space-y-1.5 text-xs">
          <p className="text-[10.5px] uppercase font-bold text-muted-foreground">Awarded &amp; Certified For</p>
          <p className="text-sm font-extrabold text-foreground">{details.awardedForSummary}</p>
          {details.linkedRef && (
            <p className="text-xs font-mono font-semibold text-primary">{details.linkedRef}</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-2.5 rounded-sm bg-surface border border-border">
            <p className="text-[10px] uppercase font-bold text-muted-foreground">Recipient Organization</p>
            <p className="font-bold text-foreground mt-0.5">{details.recipientName}</p>
            {details.client && (details.client.city || details.client.state) && (
              <p className="text-[11px] text-muted-foreground">
                {[details.client.city, details.client.state].filter(Boolean).join(", ")}
              </p>
            )}
          </div>
          <div className="p-2.5 rounded-sm bg-surface border border-border">
            <p className="text-[10px] uppercase font-bold text-muted-foreground">Certificate Validity</p>
            <p className="font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 inline-flex items-center gap-1">
              <CheckCircle2 size={13} />
              {details.validUntil ? `Valid until ${fmtDate(details.validUntil)}` : "Lifetime Authenticity"}
            </p>
            {details.revokedReason && (
              <p className="text-[11px] text-rose-600 font-semibold mt-0.5">Revoked: {details.revokedReason}</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (details.kind === "EMPLOYEE_ID_CARD") {
    return (
      <div className="p-4 sm:p-5 rounded-sm border border-blue-200 dark:border-blue-800/60 bg-gradient-to-br from-blue-50/60 via-white to-indigo-50/40 dark:from-blue-950/20 dark:via-slate-900 dark:to-indigo-950/20 flex flex-col sm:flex-row items-center sm:items-start gap-4">
        {details.photoUrl ? (
          <img
            src={resolveUploadUrl(details.photoUrl)}
            alt={details.designationLabel}
            className="w-24 h-24 rounded-sm object-cover border-2 border-primary/30 shadow-sm shrink-0 bg-white"
          />
        ) : (
          <div className="w-24 h-24 rounded-sm bg-primary/10 border border-primary/30 text-primary flex items-center justify-center shrink-0">
            <IdCard size={36} />
          </div>
        )}
        <div className="flex-1 min-w-0 space-y-2.5 w-full">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-primary">
                Authorized Personnel Identity • Card v{details.versionNo}
              </p>
              <p className="text-base font-extrabold text-foreground">{details.designationLabel}</p>
              {details.departmentLabel && <p className="text-xs text-muted-foreground">{details.departmentLabel}</p>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <StatusBadge status={details.status} />
              <Badge tone="blue">{details.employmentType.replaceAll("_", " ")}</Badge>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-2 rounded-sm bg-surface border border-border">
              <p className="text-[10px] text-muted-foreground uppercase font-bold">Employee ID</p>
              <p className="font-mono font-bold">{details.employeeCode}</p>
            </div>
            <div className="p-2 rounded-sm bg-surface border border-border">
              <p className="text-[10px] text-muted-foreground uppercase font-bold">Work Status</p>
              <p className="font-bold text-emerald-700 dark:text-emerald-400">{details.employmentStatus}</p>
            </div>
            <div className="p-2 rounded-sm bg-surface border border-border">
              <p className="text-[10px] text-muted-foreground uppercase font-bold">Branch</p>
              <p className="font-semibold truncate">{details.workBranch?.name || "Head Office"}</p>
            </div>
          </div>
          {details.revokedReason && (
            <p className="text-xs font-semibold text-rose-600">Revocation Reason: {details.revokedReason}</p>
          )}
        </div>
      </div>
    );
  }

  if (details.kind === "PAYMENT_RECEIPT") {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="p-4 rounded-sm border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-1">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
            <CreditCard size={12} /> Verified Payment Received
          </p>
          <p className="text-2xl font-black font-mono text-emerald-700 dark:text-emerald-300">{fmtInr(details.amount)}</p>
          <p className="text-muted-foreground">
            Mode: <strong className="text-foreground">{details.paymentMode}</strong> • Paid {fmtDate(details.paidAt)}
          </p>
          {details.transactionId && (
            <p className="font-mono text-[11px] text-foreground">Ref / UTR: {details.transactionId}</p>
          )}
        </div>
        <div className="p-4 rounded-sm border border-border bg-surface space-y-1.5">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">Against Invoice</p>
          <p className="text-sm font-mono font-extrabold text-primary">{details.invoice.invoiceNo}</p>
          <div className="flex justify-between"><span>Invoice Total</span><span className="font-mono font-bold">{fmtInr(details.invoice.grandTotal)}</span></div>
          <div className="flex justify-between"><span>Total Paid</span><span className="font-mono font-bold text-emerald-600">{fmtInr(details.invoice.amountPaid)}</span></div>
          <div className="flex justify-between"><span>Remaining Balance</span><span className="font-mono font-bold text-rose-600">{fmtInr(details.invoice.balanceDue)}</span></div>
        </div>
      </div>
    );
  }

  if (details.kind === "QUOTATION") {
    return (
      <div className="p-4 rounded-sm border border-border bg-muted/25 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge tone="blue">{details.docType} ({details.billingType})</Badge>
            <StatusBadge status={details.status} />
          </div>
          <p className="text-lg font-black font-mono text-foreground">{fmtInr(details.grandTotal)}</p>
          <p className="text-muted-foreground">
            {details.itemCount} line item{details.itemCount === 1 ? "" : "s"} • Valid until <strong>{fmtDate(details.validUntil)}</strong>
          </p>
        </div>
        {details.publicActionToken && (
          <a href={`/proposals/${encodeURIComponent(details.publicActionToken)}`}>
            <Button size="sm">
              <ExternalLink size={13} /> Open Proposal Review Page
            </Button>
          </a>
        )}
      </div>
    );
  }

  if (details.kind === "PAYSLIP") {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3 rounded-sm border border-border bg-surface"><p className="text-[10px] uppercase font-bold text-muted-foreground">Employee ID</p><p className="font-mono font-bold mt-0.5">{details.employeeCode}</p>{details.designation && <p className="text-[10.5px] text-muted-foreground">{details.designation}</p>}</div>
        <div className="p-3 rounded-sm border border-border bg-surface"><p className="text-[10px] uppercase font-bold text-muted-foreground">Pay Period</p><p className="font-mono font-bold mt-0.5">{String(details.month).padStart(2, "0")} / {details.year}</p><p className="text-[10.5px] text-muted-foreground">{details.presentDays}/{details.workingDays} days</p></div>
        <div className="p-3 rounded-sm border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20"><p className="text-[10px] uppercase font-bold text-emerald-700">Net Payable</p><p className="font-mono text-sm font-black text-emerald-700 mt-0.5">{fmtInr(details.netPayable)}</p></div>
        <div className="p-3 rounded-sm border border-border bg-surface"><p className="text-[10px] uppercase font-bold text-muted-foreground">Disbursement</p><div className="mt-1"><StatusBadge status={details.paymentStatus} /></div></div>
      </div>
    );
  }

  if (details.kind === "OFFICIAL_LETTER") {
    return (
      <div className="p-4 rounded-sm border border-border bg-muted/25 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <Badge tone="blue">{details.letterType.replaceAll("_", " ")}</Badge>
          <StatusBadge status={details.status} />
        </div>
        <p className="text-sm font-extrabold text-foreground">{details.subject}</p>
        <p className="text-muted-foreground">Issued to <strong>{details.recipientName}</strong> on {fmtDate(details.issuedDate)}</p>
      </div>
    );
  }

  if (details.kind === "FNF_SETTLEMENT") {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="p-3 rounded-sm border border-border bg-surface"><p className="text-[10px] uppercase font-bold text-muted-foreground">Employee ID</p><p className="font-mono font-bold mt-0.5">{details.employeeCode}</p></div>
        <div className="p-3 rounded-sm border border-border bg-surface"><p className="text-[10px] uppercase font-bold text-muted-foreground">Last Working Day</p><p className="font-mono font-bold mt-0.5">{fmtDate(details.lastWorkingDay)}</p></div>
        <div className="p-3 rounded-sm border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20"><p className="text-[10px] uppercase font-bold text-emerald-700">Net Settlement</p><p className="font-mono font-black text-emerald-700 mt-0.5">{fmtInr(details.netSettlementAmount)}</p></div>
      </div>
    );
  }

  return null;
}

export function PublicVerifyIndex() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") || "";
  const id = params.get("id") || "";
  const type = params.get("type") || "";
  const hasQuery = Boolean(token || id);

  const [lookupInput, setLookupInput] = React.useState(id || token || "");
  const [showLookupBar, setShowLookupBar] = React.useState(!hasQuery);

  const [state, setState] = React.useState<{ loading: boolean; data: VerifyResult | null; error: string }>({
    loading: hasQuery,
    data: null,
    error: "",
  });

  React.useEffect(() => {
    setLookupInput(id || token || "");
    if (!token && !id) {
      setState({ loading: false, data: null, error: "" });
      setShowLookupBar(true);
      return;
    }
    setState({ loading: true, data: null, error: "" });
    apiClient
      .get<VerifyResult>("/api/documents/public/verify", { token, id, type }, { skipAuth: true })
      .then((res) => {
        setState({ loading: false, data: res.data, error: "" });
        setShowLookupBar(false);
      })
      .catch((err) =>
        setState({
          loading: false,
          data: null,
          error: err instanceof Error ? err.message : "Document not found or QR code is invalid.",
        })
      );
  }, [token, id, type]);

  const handleManualVerify = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lookupInput.trim();
    if (!cleaned) return toast.error("Enter a Document Number or Verification Token");
    const looksLikeUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleaned);
    if (looksLikeUuid) {
      router.push(`/public/verify?token=${encodeURIComponent(cleaned)}`);
    } else {
      router.push(`/public/verify?id=${encodeURIComponent(cleaned)}`);
    }
  };

  const data = state.data;
  const issuer = data?.issuer;

  return (
    <div className="min-h-screen bg-background relative overflow-x-hidden flex flex-col">
      {/* Subtle Ambient Background */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute -top-36 left-[15%] w-[460px] h-[460px] rounded-full bg-blue-500/10 blur-[130px]" />
        <div className="absolute bottom-0 right-[10%] w-[420px] h-[420px] rounded-full bg-emerald-500/10 blur-[130px]" />
      </div>

      {/* Top Public Trust Portal Header */}
      <header className="relative z-10 border-b border-border bg-surface/95 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {issuer?.logoUrl ? (
              <img
                src={resolveUploadUrl(issuer.logoUrl)}
                alt={issuer.companyName}
                className="h-10 max-w-[120px] object-contain"
              />
            ) : (
              <div className="w-10 h-10 rounded-sm bg-gradient-to-br from-[#0A1128] to-blue-700 text-white flex items-center justify-center shrink-0 shadow-sm">
                <ShieldCheck size={20} />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-black uppercase tracking-wide text-foreground truncate">
                  {issuer?.companyName || "Official Document Verification Portal"}
                </p>
                {issuer?.certificationBadgeText && (
                  <Badge tone="amber" className="hidden sm:inline-flex">{issuer.certificationBadgeText}</Badge>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Live Cryptographic QR &amp; Document Authenticity Registry
              </p>
            </div>
          </div>

          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowLookupBar((v) => !v)}
          >
            <Search size={13} /> {showLookupBar ? "Hide Lookup" : "Verify Another"}
          </Button>
        </div>

        {/* Manual Verification Lookup Drawer */}
        {showLookupBar && (
          <div className="border-t border-border bg-muted/40">
            <form
              onSubmit={handleManualVerify}
              className="max-w-4xl mx-auto px-4 py-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
            >
              <div className="flex-1">
                <Input
                  value={lookupInput}
                  onChange={(e) => setLookupInput(e.target.value)}
                  placeholder="Enter Document No. (e.g. INV-2026-27-0001, CERT-..., EMP-...) or QR Token..."
                  leftIcon={<ScanLine size={14} />}
                />
              </div>
              <Button type="submit" size="sm">
                <ShieldCheck size={13} /> Verify Now
              </Button>
            </form>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 max-w-4xl w-full mx-auto px-4 py-6 sm:py-8">
        {state.loading ? (
          <DocumentPreviewSkeleton />
        ) : !hasQuery && !data ? (
          /* Clean Landing State when visited directly without ?token= */
          <div className="card-3d p-8 sm:p-10 text-center space-y-4 max-w-xl mx-auto my-6">
            <div className="w-14 h-14 rounded-sm bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-primary flex items-center justify-center mx-auto">
              <FileCheck2 size={28} />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-extrabold text-foreground">Verify Official Document Authenticity</h1>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Scan the QR code printed on any official Invoice, Client Service Certificate, Employee ID Card, Payment Receipt, Quotation, Payslip, or Letter — or enter its Document Number above to check its live status.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {["Tax Invoices", "Client Certificates", "Employee ID Cards", "Payment Receipts", "Quotations", "Payslips", "Official Letters"].map((tag) => (
                <Badge key={tag} tone="slate">{tag}</Badge>
              ))}
            </div>
          </div>
        ) : state.error || !data ? (
          /* Invalid / Not Found Card */
          <div className="card-3d overflow-hidden max-w-xl mx-auto my-6">
            <div className="bg-gradient-to-r from-rose-600 to-red-700 text-white p-5 flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-sm bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <ShieldAlert size={26} />
              </div>
              <div>
                <p className="text-[10.5px] font-extrabold uppercase tracking-widest text-rose-100">Registry Alert</p>
                <h1 className="text-lg font-black">Document Verification Failed</h1>
              </div>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <p className="text-foreground font-semibold">{state.error}</p>
              <p className="text-muted-foreground">
                Please double-check the document number or re-scan the original QR code. If you believe this document was tampered with or forged, contact the issuing organization directly.
              </p>
              <div className="flex justify-end">
                <Button size="sm" variant="secondary" onClick={() => setShowLookupBar(true)}>
                  <Search size={13} /> Try Another Document No.
                </Button>
              </div>
            </div>
          </div>
        ) : (
          /* Verified / Revoked Pro Credential Card */
          <div className="space-y-5">
            <div className="card-3d overflow-hidden">
              {/* Authoritative Hero Status Banner */}
              <div
                className={`p-5 sm:p-6 text-white ${
                  data.verified
                    ? "bg-gradient-to-r from-[#064e3b] via-[#047857] to-[#0f766e]"
                    : "bg-gradient-to-r from-[#881337] via-[#be123c] to-[#b91c1c]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-13 h-13 rounded-sm bg-white/15 border border-white/25 flex items-center justify-center shrink-0 shadow-sm">
                      {data.verified ? <BadgeCheck size={30} /> : <ShieldAlert size={30} />}
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-sm bg-white/20 text-[10px] font-extrabold uppercase tracking-widest">
                          {docTypeFriendly(data.docType)}
                        </span>
                        <span className="px-2 py-0.5 rounded-sm bg-black/20 font-mono text-[10.5px] font-bold">
                          {data.documentNumber}
                        </span>
                      </div>
                      <h1 className="text-lg sm:text-2xl font-black tracking-tight">
                        {data.verified ? "Authentic Official Document Verified" : "Document Revoked or Invalid"}
                      </h1>
                      <p className="text-xs text-white/90 font-medium">
                        Live Registry Status: <strong>{data.statusLabel}</strong>
                      </p>
                    </div>
                  </div>

                  {/* Live Audit Pill */}
                  {data.audit && (
                    <div className="bg-black/20 border border-white/15 rounded-sm px-3.5 py-2.5 text-[11px] space-y-0.5 min-w-[190px]">
                      <p className="inline-flex items-center gap-1.5 font-mono font-bold">
                        <Fingerprint size={12} /> Ref: {data.audit.verificationId}
                      </p>
                      <p className="inline-flex items-center gap-1.5 text-white/85">
                        <Clock size={11} /> {new Date(data.audit.verifiedAt).toLocaleString("en-IN")}
                      </p>
                      <p className="text-[10px] text-white/75">
                        Total Verified Scans: <strong>{data.audit.scanCount}</strong>
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Core Verified Identity Strip */}
              <div className="p-5 sm:p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-sm border border-border bg-muted/30">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1">
                      <FileText size={11} /> Document No.
                    </p>
                    <p className="font-mono font-extrabold text-sm text-primary mt-0.5">{data.documentNumber}</p>
                  </div>
                  <div className="p-3 rounded-sm border border-border bg-muted/30">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1">
                      <User size={11} /> Issued To / Holder
                    </p>
                    <p className="font-extrabold text-sm text-foreground mt-0.5 truncate">{data.holderName}</p>
                  </div>
                  <div className="p-3 rounded-sm border border-border bg-muted/30">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1">
                      <Calendar size={11} /> Date of Issue
                    </p>
                    <p className="font-bold text-sm text-foreground mt-0.5">{fmtDate(data.issuedDate)}</p>
                  </div>
                  <div className="p-3 rounded-sm border border-border bg-muted/30">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1">
                      <Building2 size={11} /> Issuing Branch
                    </p>
                    <p className="font-bold text-sm text-foreground mt-0.5 truncate">
                      {issuer?.branch ? `${issuer.branch.name} [${issuer.branch.branchCode}]` : "Head Office"}
                    </p>
                  </div>
                </div>

                {/* Rich Type-Specific Verified Payload */}
                {data.details && <RichDocumentDetails details={data.details} />}

                {/* Issuer Trust, Seal & Action Bar */}
                <div className="pt-4 border-t border-border grid grid-cols-1 md:grid-cols-[1fr_auto] gap-4 items-center">
                  <div className="flex items-start gap-3 text-xs">
                    {issuer?.companyStampUrl && (
                      <img
                        src={resolveUploadUrl(issuer.companyStampUrl)}
                        alt="Official Seal"
                        className="w-16 h-16 object-contain shrink-0"
                      />
                    )}
                    <div className="space-y-1 min-w-0">
                      <p className="font-extrabold text-foreground uppercase tracking-wide text-[11.5px]">
                        Issued &amp; Authenticated By {issuer?.companyName || "Verified Organization"}
                      </p>
                      {(issuer?.cin || issuer?.gstin || issuer?.msmeUdyamNo) && (
                        <p className="text-[11px] text-muted-foreground font-mono">
                          {[
                            issuer.cin ? `CIN: ${issuer.cin}` : null,
                            issuer.gstin ? `GSTIN: ${issuer.gstin}` : null,
                            issuer.msmeUdyamNo ? `MSME: ${issuer.msmeUdyamNo}` : null,
                          ]
                            .filter(Boolean)
                            .join(" • ")}
                        </p>
                      )}
                      {issuer?.address && (
                        <p className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
                          <MapPin size={11} className="shrink-0 text-primary" /> {issuer.address}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                        {issuer?.supportPhone && (
                          <span className="inline-flex items-center gap-1"><Phone size={11} className="text-primary" /> {issuer.supportPhone}</span>
                        )}
                        {issuer?.supportEmail && (
                          <span className="inline-flex items-center gap-1"><Mail size={11} className="text-primary" /> {issuer.supportEmail}</span>
                        )}
                        {issuer?.websiteUrl && (
                          <span className="inline-flex items-center gap-1"><Globe size={11} className="text-primary" /> {issuer.websiteUrl}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 md:justify-end">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const url = data.verifyUrl || window.location.href;
                        navigator.clipboard?.writeText(url);
                        toast.success("Verification URL copied!");
                      }}
                    >
                      <Copy size={13} /> Copy Link
                    </Button>
                    <Button size="sm" onClick={() => printVerificationReceipt(data)}>
                      <Printer size={13} /> Print Verification PDF
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            {/* Security Disclaimer Footer */}
            <p className="text-center text-[11px] text-muted-foreground">
              Verification results are served live from the issuer&apos;s encrypted database registry. Always confirm the browser address bar matches the issuer&apos;s official domain.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
