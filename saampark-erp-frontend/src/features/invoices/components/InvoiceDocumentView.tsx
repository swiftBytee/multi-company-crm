"use client";

import {
  Award,
  Briefcase,
  Building2,
  CheckCircle2,
  FileText,
  Globe,
  Landmark,
  Mail,
  MapPin,
  Phone,
  User,
} from "lucide-react";
import { resolveUploadUrl } from "@/common/utility/apiClient";
import { amountToIndianWords } from "@/common/utility/amountInWords";
import { escapeHtml } from "@/common/utility/printHtml";
import {
  resolveBillingThemeConfig,
  type BillingModeThemeConfig,
  type BillingProfileFull,
} from "../constants/billingThemeDefaults";
import type { InvoiceRecord } from "../schemas/invoice.schema";

function formatDateIn(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr).slice(0, 10);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatInr(val: number | string | null | undefined): string {
  const n = Number(val || 0);
  return `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function resolveBrandHeading(bp?: Partial<BillingProfileFull> | null) {
  const entity = (bp?.billingEntityName || "").trim();
  const customMain = (bp?.brandTitle || "").trim();
  const customSub = (bp?.brandSubtitle || "").trim();
  if (customMain || customSub) {
    return { main: customMain || entity, sub: customSub };
  }
  const words = entity.split(/\s+/).filter(Boolean);
  if (words.length > 2) {
    return { main: words[0].toUpperCase(), sub: words.slice(1).join(" ").toUpperCase() };
  }
  return { main: entity.toUpperCase(), sub: "" };
}

function resolvePrimaryCategory(inv: InvoiceRecord): string {
  if (inv.primaryCategory?.name) return inv.primaryCategory.name;
  const fromItem = inv.items.find((i) => i.service?.category?.name)?.service?.category?.name;
  if (fromItem) return fromItem;
  if (inv.engagement?.service?.category?.name) return inv.engagement.service.category.name;
  if (inv.project?.engagement?.service?.category?.name) return inv.project.engagement.service.category.name;
  if (inv.legalRecord?.category?.name) return inv.legalRecord.category.name;
  if (inv.sourceType === "PROJECT") return inv.project?.title || "Project Services";
  if (inv.sourceType === "SUBSCRIPTION_DM") return inv.engagement?.service?.name || "Digital Marketing / Subscription";
  if (inv.sourceType === "LEGAL_SERVICE") return "Legal & Compliance";
  if (inv.sourceType === "QUOTATION") return "Quoted Services";
  return inv.items[0]?.service?.name || "General Services";
}

function resolveItemUnit(item: InvoiceRecord["items"][number]): string {
  if (item.unitLabel) return item.unitLabel;
  if (item.deliverableTask?.defaultUnitLabel) return item.deliverableTask.defaultUnitLabel;
  if (item.itemType === "PROJECT") return "Project";
  if (item.itemType === "LEGAL") return "Filing";
  if (item.itemType === "DIGITAL_MARKETING") return "Cycle";
  if (item.itemType === "SERVICE") return "Service";
  return "Nos";
}

function resolveStatusPill(status: string): { label: string; color: string } {
  const s = (status || "").toUpperCase();
  if (s === "PAID") return { label: "PAID", color: "#047857" };
  if (s === "PARTIALLY_PAID") return { label: "PARTIAL", color: "#b45309" };
  if (s === "CANCELLED") return { label: "CANCELLED", color: "#64748b" };
  if (s === "OVERDUE") return { label: "OVERDUE", color: "#dc2626" };
  return { label: "NOT PAID", color: "#dc2626" };
}

function extractComputedModel(inv: InvoiceRecord, themeOverride?: BillingModeThemeConfig) {
  const isGst = inv.billingType === "GST";
  const bp = inv.billingProfile;
  const theme =
    themeOverride ??
    resolveBillingThemeConfig(isGst, isGst ? bp?.gstThemeConfigJson : bp?.nonGstThemeConfigJson);

  const heading = resolveBrandHeading(bp);
  const primaryCategory = resolvePrimaryCategory(inv);
  const statusPill = resolveStatusPill(inv.status);

  const bankName = isGst ? bp?.gstBankName : bp?.nonGstBankName;
  const accHolder = isGst ? bp?.gstAccountHolderName : bp?.nonGstAccountHolderName;
  const accNo = isGst ? bp?.gstAccountNumber : bp?.nonGstAccountNumber;
  const ifsc = isGst ? bp?.gstIfscCode : bp?.nonGstIfscCode;
  const bankBranch = isGst ? bp?.gstBankBranchName : bp?.nonGstBankBranchName;
  const upiId = isGst ? bp?.gstUpiId : bp?.nonGstUpiId;
  const payQrUrl = isGst ? bp?.gstPaymentQrUrl : bp?.nonGstPaymentQrUrl;
  const termsRaw = isGst ? bp?.gstTermsAndConditions : bp?.nonGstTermsAndConditions;
  const termsLines = (termsRaw || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const splitScheduleRows =
    inv.paymentScheduleJson && inv.paymentScheduleJson.length > 0
      ? inv.paymentScheduleJson.map((s) => ({
          key: `sched-${s.installmentNo}`,
          no: s.installmentNo,
          label: s.label,
          dueDate: s.dueDate,
          amount: Number(s.amount),
          paidAmount: Number(s.paidAmount || 0),
          status: s.status,
        }))
      : (inv.installments ?? []).map((ins) => ({
          key: ins.id,
          no: ins.installmentNo,
          label: ins.label,
          dueDate: String(ins.dueDate).slice(0, 10),
          amount: Number(ins.totalAmount),
          paidAmount: Number(ins.paidAmount),
          status: ins.status,
        }));

  const nextUnpaidSplit = splitScheduleRows.find((r) => r.status !== "PAID");
  const nextDueDateStr = nextUnpaidSplit?.dueDate ? formatDateIn(nextUnpaidSplit.dueDate) : formatDateIn(inv.dueDate);

  const totalQty = inv.items.reduce((s, i) => s + Number(i.quantity || 0), 0);
  const totalTaxAmt = isGst
    ? Number(inv.cgstAmount || 0) + Number(inv.sgstAmount || 0) + Number(inv.igstAmount || 0)
    : 0;
  const taxableAfterDisc = Math.max(0, Number(inv.subtotal || 0) - Number(inv.discountAmount || 0));

  // Derive effective CGST/SGST/IGST % label cleanly
  const cgstPct = taxableAfterDisc > 0 && Number(inv.cgstAmount) > 0 ? ((Number(inv.cgstAmount) / taxableAfterDisc) * 100).toFixed(1) : "";
  const sgstPct = taxableAfterDisc > 0 && Number(inv.sgstAmount) > 0 ? ((Number(inv.sgstAmount) / taxableAfterDisc) * 100).toFixed(1) : "";
  const igstPct = taxableAfterDisc > 0 && Number(inv.igstAmount) > 0 ? ((Number(inv.igstAmount) / taxableAfterDisc) * 100).toFixed(1) : "";

  const fullProfileAddress = [
    bp?.addressLine,
    bp?.city && !bp?.addressLine?.includes(bp.city) ? bp.city : null,
    bp?.state && !bp?.addressLine?.includes(bp.state) ? bp.state : null,
    bp?.pincode && !bp?.addressLine?.includes(bp.pincode) ? bp.pincode : null,
  ]
    .filter(Boolean)
    .join(", ");

  const clientAddress = [
    inv.client?.billingAddress,
    inv.client?.city && !inv.client?.billingAddress?.includes(inv.client.city) ? inv.client.city : null,
    inv.client?.state && !inv.client?.billingAddress?.includes(inv.client.state) ? inv.client.state : null,
    inv.client?.pincode && !inv.client?.billingAddress?.includes(inv.client.pincode) ? inv.client.pincode : null,
  ]
    .filter(Boolean)
    .join(", ");

  const branchLoc = [inv.branch?.district || inv.branch?.city, inv.branch?.state].filter(Boolean).join(", ");
  const hasBankTextBlock =
    (theme.showBankDetails && Boolean(bankName || accNo || ifsc || accHolder)) ||
    (theme.showUpiIdText && Boolean(upiId));
  const hasPaymentCardContent =
    hasBankTextBlock || (theme.showPaymentQr && Boolean(payQrUrl));

  return {
    isGst,
    bp,
    theme,
    heading,
    primaryCategory,
    statusPill,
    bankName,
    accHolder,
    accNo,
    ifsc,
    bankBranch,
    upiId,
    payQrUrl,
    termsLines,
    splitScheduleRows,
    receipts: inv.receipts ?? [],
    nextDueDateStr,
    totalQty,
    totalTaxAmt,
    taxableAfterDisc,
    cgstPct,
    sgstPct,
    igstPct,
    fullProfileAddress,
    clientAddress,
    branchLoc,
    hasBankTextBlock,
    hasPaymentCardContent,
    words: amountToIndianWords(inv.grandTotal),
  };
}

// ==============================================================================
// LIVE REACT PREVIEW COMPONENT (Used in InvoicePrintModal AND Settings Live Studio)
// ==============================================================================
export function InvoiceDocumentView({
  invoice,
  themeOverride,
}: {
  invoice: InvoiceRecord;
  themeOverride?: BillingModeThemeConfig;
}) {
  const m = extractComputedModel(invoice, themeOverride);
  const { theme, bp, isGst } = m;

  const regRow1: Array<{ label: string; value: string }> = [];
  if (theme.showCin && bp?.cin) regRow1.push({ label: "CIN", value: bp.cin });
  if (theme.showGstin && bp?.gstin) regRow1.push({ label: "GSTIN", value: bp.gstin });
  if (!theme.showGstin && theme.showMsme && bp?.msmeUdyamNo) {
    regRow1.push({ label: "MSME", value: bp.msmeUdyamNo });
  }
  const showMsmeSecondRow = theme.showGstin && Boolean(bp?.gstin) && theme.showMsme && Boolean(bp?.msmeUdyamNo);

  return (
    <div className="bg-white text-slate-900 border border-slate-200 rounded-sm shadow-sm overflow-hidden text-[11.5px] leading-snug">
      <div className="p-4 sm:p-6 space-y-3.5">
        {/* 1. TOP HEADER: LOGO | BRAND & LEGAL | INVOICE BADGE */}
        <div className="grid grid-cols-1 md:grid-cols-[110px_1fr_215px] gap-4 items-center">
          {/* Logo */}
          <div className="w-[104px] h-[104px] rounded-sm border border-slate-200 bg-white flex items-center justify-center p-2 shadow-2xs mx-auto md:mx-0">
            <img
              src={bp?.invoiceLogoUrl ? resolveUploadUrl(bp.invoiceLogoUrl) : "/saampark-logo.png"}
              alt={bp?.billingEntityName || "Logo"}
              className="max-w-full max-h-full object-contain"
            />
          </div>

          {/* Center Identity & Registrations */}
          <div className="text-center space-y-1">
            <div className="inline-flex items-start justify-center gap-0.5">
              <h1 className="text-2xl sm:text-[28px] font-black tracking-[0.2em] text-slate-900 leading-none">
                {m.heading.main || "COMPANY NAME"}
              </h1>
              {bp?.trademarkSymbol && (
                <span className="text-[10px] font-extrabold border border-slate-800 rounded-full px-1 py-0 leading-tight -mt-1">
                  {bp.trademarkSymbol}
                </span>
              )}
            </div>
            {m.heading.sub && (
              <p className="text-[12px] font-extrabold tracking-[0.12em] text-slate-800 uppercase">
                {m.heading.sub}
              </p>
            )}
            {theme.showCertificationBadge && bp?.certificationBadgeText && (
              <div className="pt-0.5">
                <span
                  style={{ borderColor: theme.badgeAccentHex, color: "#92400e", backgroundColor: "#fffbeb" }}
                  className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full border text-[10px] font-extrabold tracking-wider uppercase"
                >
                  <Award size={11} style={{ color: theme.badgeAccentHex }} />
                  {bp.certificationBadgeText}
                </span>
              </div>
            )}
            {regRow1.length > 0 && (
              <p className="text-[10.5px] text-slate-600 pt-0.5 flex flex-wrap justify-center gap-x-2">
                {regRow1.map((r, i) => (
                  <span key={r.label}>
                    {i > 0 && <span className="text-slate-300 mr-2">|</span>}
                    <span>{r.label}: </span>
                    <strong className="font-mono text-slate-900">{r.value}</strong>
                  </span>
                ))}
              </p>
            )}
            {showMsmeSecondRow && (
              <p className="text-[10.5px] text-slate-600">
                MSME: <strong className="font-mono text-slate-900">{bp?.msmeUdyamNo}</strong>
              </p>
            )}
          </div>

          {/* Right Primary Invoice Pill Box */}
          <div
            style={{ backgroundColor: theme.primaryHex }}
            className="text-white rounded-sm p-3.5 space-y-1.5 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider">{theme.documentTitle}</span>
              <span
                style={{ color: m.statusPill.color }}
                className="px-2 py-0.5 rounded-full bg-white text-[9.5px] font-black uppercase tracking-wide"
              >
                {m.statusPill.label}
              </span>
            </div>
            <div className="pt-0.5">
              <p className="text-[9px] uppercase tracking-wider opacity-80">Invoice No:</p>
              <p className="font-mono text-[13px] font-black tracking-wide">{invoice.invoiceNo}</p>
            </div>
            <div className="grid grid-cols-[52px_1fr] gap-y-0.5 text-[10px] pt-1 border-t border-white/20">
              <span className="opacity-80 uppercase">Date:</span>
              <span className="font-mono font-bold">{formatDateIn(invoice.invoiceDate)}</span>
              {invoice.showDueDate !== false && Number(invoice.balanceDue) > 0 && (<><span className="opacity-80 uppercase">Due:</span><span className="font-mono font-bold">{formatDateIn(invoice.dueDate)}</span></>)}
            </div>
          </div>
        </div>

        {/* 2. OFFICE CONTACT BAR */}
        {(m.fullProfileAddress || bp?.supportPhone || bp?.supportEmail || bp?.websiteUrl) && (
          <div className="border-y border-slate-200 py-2 space-y-1 text-[10.5px] text-slate-700 text-center">
            {m.fullProfileAddress && (
              <p className="inline-flex items-center justify-center gap-1.5 flex-wrap">
                <MapPin size={12} style={{ color: theme.primaryHex }} />
                <strong>Office:</strong> {m.fullProfileAddress}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              {bp?.supportPhone && (
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Phone size={11} style={{ color: theme.primaryHex }} /> {bp.supportPhone}
                </span>
              )}
              {bp?.supportEmail && (
                <span className="inline-flex items-center gap-1">
                  <Mail size={11} style={{ color: theme.primaryHex }} /> {bp.supportEmail}
                </span>
              )}
              {bp?.websiteUrl && (
                <span className="inline-flex items-center gap-1">
                  <Globe size={11} style={{ color: theme.primaryHex }} /> {bp.websiteUrl}
                </span>
              )}
            </div>
          </div>
        )}

        {/* 3. BRANCH BANNER STRIP */}
        {theme.showBranchBanner && invoice.branch && (
          <div
            style={{ backgroundColor: "#eff6ff", borderColor: "#bfdbfe" }}
            className="border rounded-sm px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px]"
          >
            <div className="flex items-center gap-2.5">
              <img
                src={bp?.invoiceLogoUrl ? resolveUploadUrl(bp.invoiceLogoUrl) : "/saampark-logo.png"}
                alt="Branch"
                className="w-7 h-7 object-contain rounded-sm bg-white border border-blue-200 p-0.5"
              />
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-extrabold text-blue-700 uppercase">BRANCH:</span>
                  <span className="font-bold text-slate-900">{invoice.branch.name}</span>
                  <span className="px-1.5 py-0.5 rounded-sm bg-blue-100 text-blue-800 font-mono text-[9.5px] font-bold">
                    [{invoice.branch.branchCode}]
                  </span>
                  {invoice.subBranch && (
                    <span className="px-1.5 py-0.5 rounded-sm bg-indigo-100 text-indigo-800 font-mono text-[9.5px] font-bold">
                      {invoice.subBranch.name} [{invoice.subBranch.subBranchCode}]
                    </span>
                  )}
                </div>
                {(invoice.branch.phone || invoice.branch.email) && (
                  <p className="text-[10px] text-slate-600">
                    {invoice.branch.phone ? `• Branch Tel: ${invoice.branch.phone}` : ""}
                    {invoice.branch.email ? `  • ${invoice.branch.email}` : ""}
                  </p>
                )}
              </div>
            </div>
            {m.branchLoc && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-blue-200 text-[10px] font-semibold text-blue-800">
                <MapPin size={10} /> {m.branchLoc}
              </span>
            )}
          </div>
        )}

        {/* 4. BILL TO + PRIMARY CATEGORY & VERIFY QR CARDS */}
        <div className={`grid grid-cols-1 ${theme.showPrimaryCategoryCard ? "md:grid-cols-2" : ""} gap-3`}>
          {/* Bill To Card */}
          <div
            style={{ backgroundColor: theme.softBgHex, borderColor: theme.borderTintHex }}
            className="border rounded-sm p-3.5 space-y-1"
          >
            <p className="text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5" style={{ color: theme.primaryHex }}>
              <User size={12} /> BILL TO
            </p>
            <p className="text-sm font-extrabold text-slate-900">{invoice.client?.companyName || "Client"}</p>
            {(invoice.client?.primaryContact || invoice.client?.designation) && (
              <p className="text-[10.5px] text-slate-700">
                <strong>Contact:</strong> {invoice.client.primaryContact || "—"}
                {invoice.client.designation ? ` (${invoice.client.designation})` : ""}
              </p>
            )}
            {invoice.client?.proprietorName && (
              <p className="text-[10.5px] text-slate-700">
                <strong>Proprietor:</strong> {invoice.client.proprietorName}
              </p>
            )}
            {invoice.client?.phone && (
              <p className="text-[10.5px] text-slate-700 inline-flex items-center gap-1.5">
                <Phone size={10} style={{ color: theme.primaryHex }} />
                <span>Phone:</span> <strong>{invoice.client.phone}</strong>
              </p>
            )}
            {invoice.client?.email && (
              <p className="text-[10.5px] text-slate-600 flex items-center gap-1.5">
                <Mail size={10} style={{ color: theme.primaryHex }} /> {invoice.client.email}
              </p>
            )}
            {invoice.client?.dateOfBirth && (
              <p className="text-[10.5px] text-slate-600">
                <strong>DOB:</strong> {String(invoice.client.dateOfBirth).slice(0, 10)}
              </p>
            )}
            {m.clientAddress && (
              <p className="text-[10.5px] text-slate-700">
                <strong>Address:</strong> {m.clientAddress}
              </p>
            )}
            {isGst && theme.showClientGstin && invoice.client?.gstin && (
              <p className="text-[10.5px] text-slate-800 pt-0.5">
                <strong>Client GSTIN:</strong> <span className="font-mono font-bold">{invoice.client.gstin}</span>
              </p>
            )}
          </div>

          {/* Primary Category + Scan & Verify QR Card */}
          {theme.showPrimaryCategoryCard && (
            <div
              style={{ backgroundColor: theme.softBgHex, borderColor: theme.borderTintHex }}
              className="border rounded-sm p-3.5 flex items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0 flex-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5" style={{ color: theme.primaryHex }}>
                  <Briefcase size={12} /> PRIMARY CATEGORY
                </p>
                <p className="text-sm font-extrabold text-slate-900 truncate">{m.primaryCategory}</p>
                <p className="text-[10.5px] text-slate-700">
                  <strong>Scheme:</strong> {theme.schemeLabel}
                </p>
                <p className="text-[10.5px] text-slate-700 truncate">
                  <strong>Primary Category:</strong> {m.primaryCategory}
                </p>
                {theme.showQuotationRef && invoice.quotation?.quotationNo && (
                  <p className="text-[10.5px] text-slate-800">
                    <strong>Quotation Ref:</strong> <span className="font-mono font-bold">{invoice.quotation.quotationNo}</span>
                  </p>
                )}
                {invoice.branch && (
                  <p className="text-[10.5px] font-bold" style={{ color: theme.primaryHex }}>
                    Branch: {invoice.branch.name} [{invoice.branch.branchCode}]
                  </p>
                )}
              </div>

              {theme.showVerifyQr && invoice.qrDataUrl && (
                <div className="bg-white border border-slate-200 rounded-sm p-2 text-center shrink-0 shadow-2xs">
                  <img src={invoice.qrDataUrl} alt="Scan & Verify" className="w-20 h-20 mx-auto" />
                  <p className="text-[8.5px] font-extrabold uppercase tracking-wider text-slate-600 mt-1">
                    SCAN &amp; VERIFY
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 5. LINE ITEMS TABLE */}
        <div className="border rounded-sm overflow-x-auto" style={{ borderColor: theme.borderTintHex }}>
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr style={{ backgroundColor: theme.primaryHex }} className="text-white uppercase text-[10px]">
                <th className="py-2.5 px-2.5 text-center w-9">#</th>
                <th className="py-2.5 px-2.5 text-left">Service / Product Description</th>
                {isGst && theme.showHsnColumn && <th className="py-2.5 px-2 text-left">HSN/SAC</th>}
                <th className="py-2.5 px-2 text-center w-12">Qty</th>
                <th className="py-2.5 px-2 text-center w-18">Unit</th>
                <th className="py-2.5 px-2.5 text-right w-24">Unit Rate</th>
                {theme.showTaxColumn && (
                  <th className="py-2.5 px-2.5 text-right w-28">{isGst ? "GST Rate / Amt" : "Taxes"}</th>
                )}
                <th className="py-2.5 px-2.5 text-right w-28">Amount (INR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {invoice.items.map((it, idx) => {
                const rowTax = isGst
                  ? Number(it.cgstAmount || 0) + Number(it.sgstAmount || 0) + Number(it.igstAmount || 0)
                  : 0;
                return (
                  <tr key={it.id || idx} className="bg-white">
                    <td className="py-2.5 px-2.5 text-center font-mono text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 px-2.5">
                      <p className="font-bold text-slate-900">{it.description}</p>
                      {!theme.showHsnColumn && isGst && it.hsnSacCode && (
                        <p className="text-[9.5px] font-mono text-slate-500">HSN/SAC: {it.hsnSacCode}</p>
                      )}
                    </td>
                    {isGst && theme.showHsnColumn && <td className="py-2.5 px-2 font-mono text-slate-600">{it.hsnSacCode || "—"}</td>}
                    <td className="py-2.5 px-2 text-center font-mono">{it.quantity}</td>
                    <td className="py-2.5 px-2 text-center text-slate-600">{resolveItemUnit(it)}</td>
                    <td className="py-2.5 px-2.5 text-right font-mono font-semibold">{formatInr(it.unitRate)}</td>
                    {theme.showTaxColumn && (
                      <td className="py-2.5 px-2.5 text-right font-mono">
                        {isGst ? (
                          <div>
                            <p className="font-bold text-slate-800">{Number(it.gstRate)}%</p>
                            <p className="text-[9.5px] text-slate-500">({formatInr(rowTax)})</p>
                          </div>
                        ) : (
                          <span className="text-slate-400">₹0.00</span>
                        )}
                      </td>
                    )}
                    <td className="py-2.5 px-2.5 text-right font-mono font-extrabold text-slate-900">
                      {formatInr(it.totalAmount)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ backgroundColor: theme.softBgHex, color: theme.primaryHex }} className="font-extrabold border-t" >
                <td colSpan={isGst && theme.showHsnColumn ? 3 : 2} className="py-2 px-2.5 uppercase text-[10px]">
                  Subtotal Services &amp; Base Amount
                </td>
                <td className="py-2 px-2 text-center font-mono">{m.totalQty}</td>
                <td className="py-2 px-2 text-center text-[10.5px]">Items</td>
                <td className="py-2 px-2.5 text-right font-mono">{formatInr(invoice.subtotal)}</td>
                {theme.showTaxColumn && (
                  <td className="py-2 px-2.5 text-right font-mono">{formatInr(m.totalTaxAmt)}</td>
                )}
                <td className="py-2 px-2.5 text-right font-mono">{formatInr(invoice.grandTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* 6. SPLIT BILLING SCHEDULE (Dynamic — shown only if invoice has split milestones/installments) */}
        {theme.showSplitSchedule && m.splitScheduleRows.length > 0 && (
          <div className="border rounded-sm overflow-hidden" style={{ borderColor: theme.borderTintHex }}>
            <div style={{ backgroundColor: theme.softBgHex, borderColor: theme.borderTintHex }} className="px-3 py-1.5 border-b flex justify-between items-center">
              <p className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: theme.primaryHex }}>
                Split Billing / Payment Schedule ({m.splitScheduleRows.length} Milestones)
              </p>
            </div>
            <table className="w-full text-[10.5px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-2 text-left">#</th>
                  <th className="p-2 text-left">Milestone / Installment</th>
                  <th className="p-2 text-left">Due Date</th>
                  <th className="p-2 text-right">Scheduled</th>
                  <th className="p-2 text-right">Paid</th>
                  <th className="p-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {m.splitScheduleRows.map((row) => (
                  <tr key={row.key}>
                    <td className="p-2 font-mono">{row.no}</td>
                    <td className="p-2 font-semibold">{row.label}</td>
                    <td className="p-2 font-mono">{formatDateIn(row.dueDate)}</td>
                    <td className="p-2 text-right font-mono font-semibold">{formatInr(row.amount)}</td>
                    <td className="p-2 text-right font-mono text-emerald-700 font-semibold">{formatInr(row.paidAmount)}</td>
                    <td className="p-2 text-center font-bold text-[10px] uppercase">{row.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 7. RECORDED PAYMENT RECEIPTS (Dynamic — shown only when receipts exist) */}
        {theme.showReceiptsTable && m.receipts.length > 0 && (
          <div className="border border-emerald-200 rounded-sm overflow-hidden">
            <div className="px-3 py-1.5 bg-emerald-50 border-b border-emerald-200">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                Payment Receipts Recorded ({m.receipts.length})
              </p>
            </div>
            <table className="w-full text-[10.5px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-2 text-left">Receipt No</th>
                  <th className="p-2 text-left">Date</th>
                  <th className="p-2 text-left">Mode</th>
                  <th className="p-2 text-left">Ref / Notes</th>
                  <th className="p-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {m.receipts.map((r) => (
                  <tr key={r.id}>
                    <td className="p-2 font-mono font-bold">{r.receiptNo}</td>
                    <td className="p-2 font-mono">{formatDateIn(r.paidAt)}</td>
                    <td className="p-2 font-semibold">{r.paymentMode}</td>
                    <td className="p-2 text-slate-600">{[r.transactionId || r.chequeNo, r.notes].filter(Boolean).join(" • ") || "—"}</td>
                    <td className="p-2 text-right font-mono font-extrabold text-emerald-700">{formatInr(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 8. LOWER 2-COLUMN SECTION: AMOUNT IN WORDS + PAYMENT CARD | SUMMARY & GRAND TOTAL PILL */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-stretch">
          {/* Left Column */}
          <div className="flex flex-col gap-3">
            {theme.showAmountInWords && (
              <div
                style={{ backgroundColor: theme.softBgHex, borderColor: theme.borderTintHex }}
                className="border rounded-sm p-3 space-y-1"
              >
                <p className="text-[9.5px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1" style={{ color: theme.primaryHex }}>
                  <FileText size={11} /> Total Amount In Words
                </p>
                <p className="text-xs font-extrabold italic text-slate-900">{m.words}</p>
              </div>
            )}

            {m.hasPaymentCardContent && (
              <div
                style={{ backgroundColor: theme.softBgHex, borderColor: theme.borderTintHex }}
                className="border rounded-sm p-3.5 flex-1 flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-center justify-between gap-2 border-b pb-1.5" style={{ borderColor: theme.borderTintHex }}>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 text-slate-800">
                    <Landmark size={12} style={{ color: theme.primaryHex }} /> {theme.paymentSectionTitle}
                  </p>
                  {theme.showSettlementBadge && theme.settlementBadgeText && (
                    <span className="px-2 py-0.5 rounded-sm bg-emerald-100 border border-emerald-300 text-emerald-800 text-[9.5px] font-bold">
                      {theme.settlementBadgeText}
                    </span>
                  )}
                </div>

                {/* Layout adapts automatically: Side-by-side when Bank/UPI text is shown (GST), centered QR when only QR is shown (Non-GST)! */}
                {m.hasBankTextBlock ? (
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
                    {theme.showPaymentQr && m.payQrUrl && (
                      <div className="bg-white border border-slate-200 rounded-sm p-1.5 text-center shrink-0">
                        <img src={resolveUploadUrl(m.payQrUrl)} alt="Scan to Pay" className="w-24 h-24 object-contain" />
                        <p className="text-[8.5px] font-extrabold uppercase tracking-wider text-slate-600 mt-1">SCAN TO PAY</p>
                      </div>
                    )}
                    <div className="flex-1 min-w-0 space-y-1 text-[10.5px]">
                      {theme.showBankDetails && m.bankName && (
                        <div className="flex justify-between gap-2"><span className="text-slate-500">Bank:</span><strong className="text-right text-slate-900">{m.bankName}</strong></div>
                      )}
                      {theme.showBankDetails && m.accNo && (
                        <div className="flex justify-between gap-2"><span className="text-slate-500">A/C No:</span><strong className="font-mono text-right text-slate-900">{m.accNo}</strong></div>
                      )}
                      {theme.showBankDetails && m.ifsc && (
                        <div className="flex justify-between gap-2"><span className="text-slate-500">IFSC:</span><strong className="font-mono text-right text-slate-900">{m.ifsc}</strong></div>
                      )}
                      {theme.showBankDetails && m.accHolder && (
                        <div className="flex justify-between gap-2"><span className="text-slate-500">A/C Name:</span><strong className="text-right text-slate-900">{m.accHolder}</strong></div>
                      )}
                      {theme.showBankDetails && m.bankBranch && (
                        <div className="flex justify-between gap-2"><span className="text-slate-500">Branch:</span><span className="text-right text-slate-800">{m.bankBranch}</span></div>
                      )}
                      {theme.showUpiIdText && m.upiId && (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-slate-500 shrink-0">UPI ID:</span>
                          <span className="px-2 py-0.5 rounded-sm bg-indigo-50 border border-indigo-200 font-mono font-bold text-indigo-800 text-[10px] truncate">
                            {m.upiId}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  theme.showPaymentQr && m.payQrUrl && (
                    <div className="flex flex-col items-center justify-center py-2">
                      <div className="bg-white border border-slate-200 rounded-sm p-2 shadow-2xs">
                        <img src={resolveUploadUrl(m.payQrUrl)} alt="Scan to Pay" className="w-28 h-28 object-contain" />
                      </div>
                      <p className="text-[9px] font-extrabold uppercase tracking-wider text-slate-700 mt-1.5">SCAN TO PAY</p>
                    </div>
                  )
                )}

                {theme.showAcceptedMethods && theme.acceptedMethods.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t text-[9.5px]" style={{ borderColor: theme.borderTintHex }}>
                    <span className="uppercase font-bold text-slate-500">Accepted:</span>
                    <div className="flex flex-wrap gap-1">
                      {theme.acceptedMethods.map((method) => (
                        <span key={method} className="px-1.5 py-0.5 rounded-sm bg-white border border-slate-200 font-bold text-slate-700">
                          {method}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Totals & Grand Total Pill */}
          <div className="border border-slate-200 rounded-sm p-4 flex flex-col justify-between bg-slate-50/40 space-y-3">
            <div className="space-y-1.5 text-[11px]">
              <div className="flex justify-between text-slate-600">
                <span>Total Services Value</span>
                <span className="font-mono font-semibold text-slate-900">{formatInr(invoice.subtotal)}</span>
              </div>
              {Number(invoice.discountAmount || 0) > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono font-semibold">-{formatInr(invoice.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200">
                <span>{isGst ? "Taxable Base Amount" : "Base Amount"}</span>
                <span className="font-mono">{formatInr(m.taxableAfterDisc)}</span>
              </div>
              {isGst && Number(invoice.cgstAmount || 0) > 0 && (
                <>
                  <div className="flex justify-between text-slate-600">
                    <span>CGST{m.cgstPct ? ` (${m.cgstPct}%)` : ""}</span>
                    <span className="font-mono">{formatInr(invoice.cgstAmount)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>SGST{m.sgstPct ? ` (${m.sgstPct}%)` : ""}</span>
                    <span className="font-mono">{formatInr(invoice.sgstAmount)}</span>
                  </div>
                </>
              )}
              {isGst && Number(invoice.igstAmount || 0) > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>IGST{m.igstPct ? ` (${m.igstPct}%)` : ""}</span>
                  <span className="font-mono">{formatInr(invoice.igstAmount)}</span>
                </div>
              )}
            </div>

            {/* Prominent Grand Total Pill */}
            <div
              style={{ backgroundColor: theme.primaryHex }}
              className="text-white rounded-full px-4 py-2.5 flex items-center justify-between gap-2 shadow-sm"
            >
              <span className="text-[10.5px] font-extrabold uppercase tracking-wider">Grand Total (Net Payable)</span>
              <span className="font-mono text-base font-black">{formatInr(invoice.grandTotal)}</span>
            </div>

            {/* Balance Breakdown */}
            <div className="space-y-1 text-[11px] pt-1 border-t border-slate-200">
              <div className="flex justify-between font-bold text-emerald-700">
                <span>Received Amount</span>
                <span className="font-mono">{formatInr(invoice.amountPaid)}</span>
              </div>
              <div className="flex justify-between font-extrabold text-rose-600">
                <span>Current Balance (Total Due)</span>
                <span className="font-mono">{formatInr(invoice.balanceDue)}</span>
              </div>
              {invoice.showDueDate !== false && Number(invoice.balanceDue) > 0 && (<div className="flex justify-between text-slate-500 text-[10.5px]"><span>Next Due Date</span><span className="font-mono font-bold text-slate-800">{m.nextDueDateStr}</span></div>)}
            </div>
          </div>
        </div>

        {/* 9. TERMS & CONDITIONS */}
        {theme.showTerms && m.termsLines.length > 0 && (
          <div className="border border-slate-200 rounded-sm p-3.5 bg-slate-50/50 space-y-1">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800">Terms &amp; Conditions:</p>
            <div className="space-y-0.5 text-[10.5px] text-slate-600">
              {m.termsLines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          </div>
        )}

        {/* 10. CUSTOMER SIGNATURE | COMPANY STAMP | AUTHORIZED SIGNATORY */}
        {(theme.showCustomerSignature || theme.showCompanyStamp || theme.showAuthorizedSignature) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end pt-4 border-t border-slate-200">
            <div className="text-center">
              {theme.showCustomerSignature && (
                <div className="pt-10">
                  <div className="border-t border-slate-400 pt-1 mx-auto max-w-[190px]">
                    <p className="text-[10px] font-extrabold uppercase text-slate-800">Customer Signature</p>
                    <p className="text-[9.5px] text-slate-500">Accepted &amp; Confirmed</p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-center">
              {theme.showCompanyStamp && bp?.companyStampUrl && (
                <img
                  src={resolveUploadUrl(bp.companyStampUrl)}
                  alt="Company Stamp"
                  className="h-20 w-20 object-contain"
                />
              )}
            </div>

            <div className="text-center space-y-1">
              {theme.showAuthorizedSignature && (
                <>
                  <p className="text-[9.5px] font-bold uppercase text-slate-600">
                    FOR {bp?.billingEntityName || "COMPANY"}{invoice.branch ? ` (${invoice.branch.name.toUpperCase()})` : ""}
                  </p>
                  <div className="h-10 flex items-center justify-center">
                    {bp?.signatureImageUrl ? (
                      <img
                        src={resolveUploadUrl(bp.signatureImageUrl)}
                        alt="Authorized Signature"
                        className="max-h-10 max-w-[160px] object-contain"
                      />
                    ) : (
                      <p className="text-base font-extrabold text-slate-900">
                        {bp?.authorizedSignatory || "Authorized Signatory"}
                      </p>
                    )}
                  </div>
                  {bp?.digitalAuthNote && (
                    <p className="text-[9px] font-extrabold text-emerald-700 inline-flex items-center justify-center gap-0.5">
                      <CheckCircle2 size={10} /> {bp.digitalAuthNote}
                    </p>
                  )}
                  <div className="border-t border-slate-400 pt-1 mx-auto max-w-[210px]">
                    <p className="text-[10px] font-extrabold uppercase text-slate-800">
                      {bp?.authorizedSignatory || "Authorized Signatory"}
                    </p>
                    {bp?.authorizedSignatoryTitle && (
                      <p className="text-[9.5px] text-slate-500">{bp.authorizedSignatoryTitle}</p>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 11. BOTTOM FOOTER BAR */}
      {theme.showFooterBar && (
        <div
          style={{ backgroundColor: theme.primaryHex }}
          className="text-white px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[10px] font-semibold"
        >
          <span className="truncate max-w-[260px]">{m.fullProfileAddress || bp?.billingEntityName || ""}</span>
          {bp?.websiteUrl && <span className="truncate">{bp.websiteUrl.split("/")[0].trim()}</span>}
          <div className="flex items-center gap-3">
            {bp?.supportPhone && <span>Help-Line No.: {bp.supportPhone}</span>}
            <span className="px-2 py-0.5 rounded-sm bg-white/15 font-mono text-[9.5px]">Page 1 of 1</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ==============================================================================
// SELF-CONTAINED A4 PORTRAIT PRINT HTML GENERATOR (Hidden Iframe — Zero Clipping!)
// ==============================================================================
export function buildInvoicePrintHtml(
  invoice: InvoiceRecord,
  themeOverride?: BillingModeThemeConfig
): string {
  const m = extractComputedModel(invoice, themeOverride);
  const { theme, bp, isGst } = m;

  const fallbackLogo = typeof window !== "undefined" ? `${window.location.origin}/saampark-logo.png` : "/saampark-logo.png";
  const logoSrc = bp?.invoiceLogoUrl ? resolveUploadUrl(bp.invoiceLogoUrl) : fallbackLogo;
  const payQrSrc = m.payQrUrl ? resolveUploadUrl(m.payQrUrl) : "";
  const stampSrc = bp?.companyStampUrl ? resolveUploadUrl(bp.companyStampUrl) : "";
  const sigSrc = bp?.signatureImageUrl ? resolveUploadUrl(bp.signatureImageUrl) : "";

  const regRow1: Array<{ label: string; value: string }> = [];
  if (theme.showCin && bp?.cin) regRow1.push({ label: "CIN", value: bp.cin });
  if (theme.showGstin && bp?.gstin) regRow1.push({ label: "GSTIN", value: bp.gstin });
  if (!theme.showGstin && theme.showMsme && bp?.msmeUdyamNo) regRow1.push({ label: "MSME", value: bp.msmeUdyamNo });
  const showMsmeSecondRow = theme.showGstin && Boolean(bp?.gstin) && theme.showMsme && Boolean(bp?.msmeUdyamNo);

  const itemsHtml = invoice.items
    .map((it, idx) => {
      const rowTax = isGst
        ? Number(it.cgstAmount || 0) + Number(it.sgstAmount || 0) + Number(it.igstAmount || 0)
        : 0;
      const hsnSub = !theme.showHsnColumn && isGst && it.hsnSacCode
        ? `<div class="muted-mono">HSN/SAC: ${escapeHtml(it.hsnSacCode)}</div>`
        : "";
      const taxCell = theme.showTaxColumn
        ? `<td class="right mono">${
            isGst
              ? `<div><b>${Number(it.gstRate)}%</b></div><div class="muted-sm">(${formatInr(rowTax)})</div>`
              : `<span class="muted">₹0.00</span>`
          }</td>`
        : "";
      return `<tr>
        <td class="center mono muted">${idx + 1}</td>
        <td><div class="bold">${escapeHtml(it.description)}</div>${hsnSub}</td>
        ${isGst && theme.showHsnColumn ? `<td class="mono">${escapeHtml(it.hsnSacCode || "—")}</td>` : ""}
        <td class="center mono">${it.quantity}</td>
        <td class="center muted">${escapeHtml(resolveItemUnit(it))}</td>
        <td class="right mono bold">${formatInr(it.unitRate)}</td>
        ${taxCell}
        <td class="right mono bold">${formatInr(it.totalAmount)}</td>
      </tr>`;
    })
    .join("");

  const splitHtml =
    theme.showSplitSchedule && m.splitScheduleRows.length > 0
      ? `<div class="box-table">
          <div class="box-head">SPLIT BILLING / PAYMENT SCHEDULE (${m.splitScheduleRows.length} MILESTONES)</div>
          <table>
            <thead><tr class="sub-th"><th>#</th><th>Milestone / Installment</th><th>Due Date</th><th class="right">Scheduled</th><th class="right">Paid</th><th class="center">Status</th></tr></thead>
            <tbody>
              ${m.splitScheduleRows
                .map(
                  (r) => `<tr>
                    <td class="mono">${r.no}</td>
                    <td class="bold">${escapeHtml(r.label)}</td>
                    <td class="mono">${escapeHtml(formatDateIn(r.dueDate))}</td>
                    <td class="right mono bold">${formatInr(r.amount)}</td>
                    <td class="right mono green bold">${formatInr(r.paidAmount)}</td>
                    <td class="center bold">${escapeHtml(r.status)}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>`
      : "";

  const receiptsHtml =
    theme.showReceiptsTable && m.receipts.length > 0
      ? `<div class="box-table" style="border-color:#a7f3d0;">
          <div class="box-head" style="background:#ecfdf5;color:#065f46;border-color:#a7f3d0;">PAYMENT RECEIPTS RECORDED (${m.receipts.length})</div>
          <table>
            <thead><tr class="sub-th"><th>Receipt No</th><th>Date</th><th>Mode</th><th>Ref / Notes</th><th class="right">Amount</th></tr></thead>
            <tbody>
              ${m.receipts
                .map(
                  (r) => `<tr>
                    <td class="mono bold">${escapeHtml(r.receiptNo)}</td>
                    <td class="mono">${escapeHtml(formatDateIn(r.paidAt))}</td>
                    <td class="bold">${escapeHtml(r.paymentMode)}</td>
                    <td class="muted">${escapeHtml([r.transactionId || r.chequeNo, r.notes].filter(Boolean).join(" • ") || "—")}</td>
                    <td class="right mono green bold">${formatInr(r.amount)}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>`
      : "";

  const paymentBodyHtml = m.hasBankTextBlock
    ? `<div class="pay-flex">
        ${
          theme.showPaymentQr && payQrSrc
            ? `<div class="qr-box"><img src="${escapeHtml(payQrSrc)}" class="pay-qr" /><div class="qr-cap">SCAN TO PAY</div></div>`
            : ""
        }
        <div class="bank-rows">
          ${theme.showBankDetails && m.bankName ? `<div class="kv"><span>Bank:</span><b>${escapeHtml(m.bankName)}</b></div>` : ""}
          ${theme.showBankDetails && m.accNo ? `<div class="kv"><span>A/C No:</span><b class="mono">${escapeHtml(m.accNo)}</b></div>` : ""}
          ${theme.showBankDetails && m.ifsc ? `<div class="kv"><span>IFSC:</span><b class="mono">${escapeHtml(m.ifsc)}</b></div>` : ""}
          ${theme.showBankDetails && m.accHolder ? `<div class="kv"><span>A/C Name:</span><b>${escapeHtml(m.accHolder)}</b></div>` : ""}
          ${theme.showBankDetails && m.bankBranch ? `<div class="kv"><span>Branch:</span><span>${escapeHtml(m.bankBranch)}</span></div>` : ""}
          ${theme.showUpiIdText && m.upiId ? `<div class="kv" style="margin-top:4px;"><span>UPI ID:</span><span class="upi-pill">${escapeHtml(m.upiId)}</span></div>` : ""}
        </div>
      </div>`
    : theme.showPaymentQr && payQrSrc
      ? `<div class="qr-center"><div class="qr-box"><img src="${escapeHtml(payQrSrc)}" class="pay-qr-lg" /></div><div class="qr-cap">SCAN TO PAY</div></div>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(theme.documentTitle)} - ${escapeHtml(invoice.invoiceNo)}</title>
<style>
  @page { size: A4 portrait; margin: 8mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; background: #fff; font-size: 10.5px; line-height: 1.38; }
  .page { width: 100%; display: flex; flex-direction: column; min-height: 277mm; justify-content: space-between; }
  .content { display: flex; flex-direction: column; gap: 10px; }
  .mono { font-family: inherit; font-variant-numeric: tabular-nums; font-feature-settings: "zero" 0, "tnum" 1; }
  .bold { font-weight: 700; }
  .right { text-align: right; }
  .center { text-align: center; }
  .muted { color: #64748b; }
  .muted-sm { color: #64748b; font-size: 9px; }
  .muted-mono { color: #64748b; font-size: 8.5px; font-variant-numeric: tabular-nums; font-feature-settings: "zero" 0, "tnum" 1; }
  .green { color: #047857; }
  .red { color: #dc2626; }

  .hdr { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .logo-box { width: 88px; height: 88px; border: 1px solid #e2e8f0; border-radius: 10px; display: flex; align-items: center; justify-content: center; padding: 6px; flex-shrink: 0; }
  .logo-box img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .brand-mid { flex: 1; text-align: center; }
  .brand-title { font-size: 24px; font-weight: 900; letter-spacing: 0.2em; color: #0f172a; line-height: 1.05; display: inline-flex; align-items: flex-start; gap: 3px; }
  .tm { font-size: 9px; font-weight: 800; border: 1px solid #0f172a; border-radius: 99px; padding: 0 3px; margin-top: -2px; letter-spacing: 0; }
  .brand-sub { font-size: 11px; font-weight: 800; letter-spacing: 0.1em; color: #1e293b; text-transform: uppercase; margin-top: 2px; }
  .cert-pill { display: inline-block; margin-top: 4px; padding: 2px 10px; border-radius: 99px; border: 1.2px solid ${escapeHtml(theme.badgeAccentHex)}; background: #fffbeb; color: #92400e; font-size: 9px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; }
  .reg-line { font-size: 9.5px; color: #475569; margin-top: 3px; }
  .reg-line b { color: #0f172a; }

  .inv-pill { width: 195px; background: ${escapeHtml(theme.primaryHex)}; color: #fff; border-radius: 10px; padding: 10px 12px; flex-shrink: 0; }
  .inv-pill-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
  .inv-pill-title { font-size: 10px; font-weight: 900; letter-spacing: 0.06em; text-transform: uppercase; }
  .status-badge { background: #fff; color: ${escapeHtml(m.statusPill.color)}; font-size: 8.5px; font-weight: 900; padding: 2px 7px; border-radius: 99px; }
  .inv-no-lbl { font-size: 8px; opacity: 0.85; text-transform: uppercase; }
  .inv-no { font-size: 12px; font-weight: 900; margin-bottom: 6px; }
  .inv-dates { border-top: 1px solid rgba(255,255,255,0.22); padding-top: 5px; font-size: 9px; display: grid; grid-template-columns: 44px 1fr; gap: 2px; }

  .contact-bar { border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; padding: 5px 8px; text-align: center; font-size: 9.5px; color: #334155; }
  .contact-row2 { display: flex; justify-content: center; flex-wrap: wrap; gap: 14px; margin-top: 2px; }

  .branch-strip { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 6px 10px; display: flex; justify-content: space-between; align-items: center; font-size: 9.5px; }
  .branch-left { display: flex; align-items: center; gap: 8px; }
  .branch-mini-logo { width: 24px; height: 24px; object-fit: contain; background: #fff; border: 1px solid #bfdbfe; border-radius: 4px; padding: 2px; }
  .branch-code { background: #dbeafe; color: #1e40af; padding: 1px 5px; border-radius: 4px; font-weight: 800; font-size: 8.5px; }
  .branch-loc { background: #fff; border: 1px solid #bfdbfe; color: #1e40af; padding: 2px 8px; border-radius: 99px; font-weight: 700; font-size: 9px; }

  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .tint-card { background: ${escapeHtml(theme.softBgHex)}; border: 1px solid ${escapeHtml(theme.borderTintHex)}; border-radius: 10px; padding: 10px 12px; }
  .card-lbl { font-size: 9px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.06em; color: ${escapeHtml(theme.primaryHex)}; margin-bottom: 4px; }
  .card-title { font-size: 13px; font-weight: 900; color: #0f172a; margin-bottom: 3px; }
  .cat-flex { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .verify-qr-box { background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 6px; text-align: center; flex-shrink: 0; }
  .verify-qr-box img { width: 68px; height: 68px; display: block; }
  .qr-cap { font-size: 7.5px; font-weight: 900; color: #475569; letter-spacing: 0.06em; margin-top: 3px; text-align: center; }

  .items-wrap { border: 1px solid ${escapeHtml(theme.borderTintHex)}; border-radius: 10px; overflow: hidden; }
  table { width: 100%; border-collapse: collapse; }
  .items-wrap thead th { background: ${escapeHtml(theme.primaryHex)}; color: #fff; font-size: 9px; text-transform: uppercase; padding: 8px 8px; font-weight: 800; }
  .items-wrap tbody td { padding: 8px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: middle; }
  .items-wrap tfoot td { background: ${escapeHtml(theme.softBgHex)}; color: ${escapeHtml(theme.primaryHex)}; font-weight: 900; padding: 7px 8px; font-size: 9.5px; }

  .box-table { border: 1px solid ${escapeHtml(theme.borderTintHex)}; border-radius: 8px; overflow: hidden; }
  .box-head { background: ${escapeHtml(theme.softBgHex)}; color: ${escapeHtml(theme.primaryHex)}; font-size: 9px; font-weight: 900; padding: 5px 10px; border-bottom: 1px solid ${escapeHtml(theme.borderTintHex)}; }
  .box-table td, .box-table th { padding: 5px 8px; font-size: 9.5px; border-bottom: 1px solid #f1f5f9; }
  .sub-th { background: #f8fafc; color: #475569; font-size: 9px; text-align: left; }

  .lower-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; align-items: stretch; }
  .left-stack { display: flex; flex-direction: column; gap: 8px; }
  .words-text { font-size: 11px; font-weight: 800; font-style: italic; color: #0f172a; }
  .pay-hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid ${escapeHtml(theme.borderTintHex)}; padding-bottom: 5px; margin-bottom: 8px; }
  .settle-pill { background: #dcfce7; border: 1px solid #86efac; color: #166534; font-size: 8.5px; font-weight: 800; padding: 1px 6px; border-radius: 4px; }
  .pay-flex { display: flex; align-items: center; gap: 10px; }
  .qr-box { background: #fff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 5px; text-align: center; flex-shrink: 0; }
  .pay-qr { width: 78px; height: 78px; display: block; object-fit: contain; }
  .pay-qr-lg { width: 96px; height: 96px; display: block; object-fit: contain; }
  .qr-center { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 6px 0; }
  .bank-rows { flex: 1; font-size: 9.5px; }
  .kv { display: flex; justify-content: space-between; gap: 6px; margin-bottom: 3px; }
  .kv span { color: #64748b; }
  .upi-pill { background: #eef2ff; border: 1px solid #c7d2fe; color: #3730a3 !important; font-variant-numeric: tabular-nums; font-feature-settings: "zero" 0, "tnum" 1; font-weight: 800; padding: 1px 6px; border-radius: 4px; font-size: 9px; }
  .accepted-bar { border-top: 1px solid ${escapeHtml(theme.borderTintHex)}; margin-top: 8px; padding-top: 6px; display: flex; justify-content: space-between; align-items: center; font-size: 8.5px; }
  .method-chip { display: inline-block; background: #fff; border: 1px solid #cbd5e1; padding: 1px 5px; border-radius: 3px; font-weight: 800; color: #334155; margin-left: 3px; }

  .summary-card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 11px 13px; background: #f8fafc; display: flex; flex-direction: column; justify-content: space-between; gap: 8px; }
  .sum-row { display: flex; justify-content: space-between; margin-bottom: 4px; font-size: 10px; }
  .sum-base { font-weight: 800; border-top: 1px solid #e2e8f0; padding-top: 4px; }
  .grand-pill { background: ${escapeHtml(theme.primaryHex)}; color: #fff; border-radius: 99px; padding: 8px 14px; display: flex; justify-content: space-between; align-items: center; }
  .grand-lbl { font-size: 9.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.04em; }
  .grand-val { font-size: 15px; font-weight: 900; }

  .terms-box { border: 1px solid #e2e8f0; border-radius: 10px; padding: 9px 12px; background: #f8fafc; font-size: 9.5px; color: #475569; }
  .terms-box h4 { font-size: 9.5px; font-weight: 900; color: #0f172a; text-transform: uppercase; margin-bottom: 4px; }

  .sig-grid { display: grid; grid-template-columns: 1fr 110px 1fr; align-items: end; gap: 12px; padding-top: 14px; border-top: 1px solid #e2e8f0; }
  .sig-col { text-align: center; }
  .sig-line { border-top: 1px solid #64748b; padding-top: 4px; max-width: 185px; margin: 0 auto; }
  .sig-lbl { font-size: 9px; font-weight: 900; text-transform: uppercase; color: #0f172a; }
  .sig-sub { font-size: 8.5px; color: #64748b; }
  .stamp-img { width: 72px; height: 72px; object-fit: contain; margin: 0 auto; display: block; }
  .sig-img { max-height: 36px; max-width: 145px; object-fit: contain; margin: 4px auto; display: block; }
  .auth-note { font-size: 8px; font-weight: 900; color: #047857; margin-bottom: 3px; }

  .footer-bar { background: ${escapeHtml(theme.primaryHex)}; color: #fff; border-radius: 8px; padding: 7px 12px; display: flex; justify-content: space-between; align-items: center; font-size: 9px; font-weight: 700; margin-top: 10px; }
  .page-tag { background: rgba(255,255,255,0.18); padding: 1px 6px; border-radius: 4px; }
</style>
</head>
<body>
<div class="page">
  <div class="content">
    <div class="hdr">
      <div class="logo-box">${logoSrc ? `<img src="${escapeHtml(logoSrc)}" alt="Logo" />` : `<b style="color:${escapeHtml(theme.primaryHex)};font-size:16px;">${escapeHtml((m.heading.main || "CO").slice(0, 3))}</b>`}</div>
      <div class="brand-mid">
        <div class="brand-title">${escapeHtml(m.heading.main || "COMPANY NAME")}${bp?.trademarkSymbol ? `<span class="tm">${escapeHtml(bp.trademarkSymbol)}</span>` : ""}</div>
        ${m.heading.sub ? `<div class="brand-sub">${escapeHtml(m.heading.sub)}</div>` : ""}
        ${theme.showCertificationBadge && bp?.certificationBadgeText ? `<div><span class="cert-pill">${escapeHtml(bp.certificationBadgeText)}</span></div>` : ""}
        ${regRow1.length > 0 ? `<div class="reg-line">${regRow1.map((r) => `${escapeHtml(r.label)}: <b class="mono">${escapeHtml(r.value)}</b>`).join(" &nbsp;|&nbsp; ")}</div>` : ""}
        ${showMsmeSecondRow ? `<div class="reg-line">MSME: <b class="mono">${escapeHtml(bp?.msmeUdyamNo)}</b></div>` : ""}
      </div>
      <div class="inv-pill">
        <div class="inv-pill-top">
          <span class="inv-pill-title">${escapeHtml(theme.documentTitle)}</span>
          <span class="status-badge">${escapeHtml(m.statusPill.label)}</span>
        </div>
        <div class="inv-no-lbl">Invoice No:</div>
        <div class="inv-no mono">${escapeHtml(invoice.invoiceNo)}</div>
        <div class="inv-dates">
          <span>DATE:</span><b class="mono">${escapeHtml(formatDateIn(invoice.invoiceDate))}</b>
          ${invoice.showDueDate !== false && Number(invoice.balanceDue) > 0 ? `<span>DUE:</span><b class="mono">${escapeHtml(formatDateIn(invoice.dueDate))}</b>` : ""}
        </div>
      </div>
    </div>

    ${
      m.fullProfileAddress || bp?.supportPhone || bp?.supportEmail || bp?.websiteUrl
        ? `<div class="contact-bar">
            ${m.fullProfileAddress ? `<div><b>Office:</b> ${escapeHtml(m.fullProfileAddress)}</div>` : ""}
            <div class="contact-row2">
              ${bp?.supportPhone ? `<span><b>Tel:</b> ${escapeHtml(bp.supportPhone)}</span>` : ""}
              ${bp?.supportEmail ? `<span>${escapeHtml(bp.supportEmail)}</span>` : ""}
              ${bp?.websiteUrl ? `<span>${escapeHtml(bp.websiteUrl)}</span>` : ""}
            </div>
          </div>`
        : ""
    }

    ${
      theme.showBranchBanner && invoice.branch
        ? `<div class="branch-strip">
            <div class="branch-left">
              ${logoSrc ? `<img src="${escapeHtml(logoSrc)}" class="branch-mini-logo" />` : ""}
              <div>
                <div><b style="color:#1d4ed8;">BRANCH:</b> <b>${escapeHtml(invoice.branch.name)}</b> <span class="branch-code mono">[${escapeHtml(invoice.branch.branchCode)}]</span>${invoice.subBranch ? ` <span class="branch-code mono">${escapeHtml(invoice.subBranch.name)} [${escapeHtml(invoice.subBranch.subBranchCode)}]</span>` : ""}</div>
                ${invoice.branch.phone || invoice.branch.email ? `<div class="muted-sm">${invoice.branch.phone ? `• Branch Tel: ${escapeHtml(invoice.branch.phone)}` : ""}${invoice.branch.email ? ` &nbsp;• ${escapeHtml(invoice.branch.email)}` : ""}</div>` : ""}
              </div>
            </div>
            ${m.branchLoc ? `<div class="branch-loc">${escapeHtml(m.branchLoc)}</div>` : ""}
          </div>`
        : ""
    }

    <div class="two-col" style="${theme.showPrimaryCategoryCard ? "" : "grid-template-columns:1fr;"}">
      <div class="tint-card">
        <div class="card-lbl">BILL TO</div>
        <div class="card-title">${escapeHtml(invoice.client?.companyName || "Client")}</div>
        ${invoice.client?.primaryContact || invoice.client?.designation ? `<div><b>Contact:</b> ${escapeHtml(invoice.client?.primaryContact || "—")}${invoice.client?.designation ? ` (${escapeHtml(invoice.client.designation)})` : ""}</div>` : ""}
        ${invoice.client?.proprietorName ? `<div><b>Proprietor:</b> ${escapeHtml(invoice.client.proprietorName)}</div>` : ""}
        ${invoice.client?.phone ? `<div>Phone: <b>${escapeHtml(invoice.client.phone)}</b></div>` : ""}
        ${invoice.client?.email ? `<div class="muted">${escapeHtml(invoice.client.email)}</div>` : ""}
        ${invoice.client?.dateOfBirth ? `<div class="muted"><b>DOB:</b> ${escapeHtml(String(invoice.client.dateOfBirth).slice(0, 10))}</div>` : ""}
        ${m.clientAddress ? `<div><b>Address:</b> ${escapeHtml(m.clientAddress)}</div>` : ""}
        ${isGst && theme.showClientGstin && invoice.client?.gstin ? `<div style="margin-top:2px;"><b>Client GSTIN:</b> <b class="mono">${escapeHtml(invoice.client.gstin)}</b></div>` : ""}
      </div>
      ${
        theme.showPrimaryCategoryCard
          ? `<div class="tint-card cat-flex">
              <div>
                <div class="card-lbl">PRIMARY CATEGORY</div>
                <div class="card-title">${escapeHtml(m.primaryCategory)}</div>
                <div><b>Scheme:</b> ${escapeHtml(theme.schemeLabel)}</div>
                <div><b>Primary Category:</b> ${escapeHtml(m.primaryCategory)}</div>
                ${theme.showQuotationRef && invoice.quotation?.quotationNo ? `<div><b>Quotation Ref:</b> <b class="mono">${escapeHtml(invoice.quotation.quotationNo)}</b></div>` : ""}
                ${invoice.branch ? `<div style="color:${escapeHtml(theme.primaryHex)};font-weight:800;margin-top:2px;">Branch: ${escapeHtml(invoice.branch.name)} [${escapeHtml(invoice.branch.branchCode)}]</div>` : ""}
              </div>
              ${
                theme.showVerifyQr && invoice.qrDataUrl
                  ? `<div class="verify-qr-box"><img src="${invoice.qrDataUrl}" /><div class="qr-cap">SCAN &amp; VERIFY</div></div>`
                  : ""
              }
            </div>`
          : ""
      }
    </div>

    <div class="items-wrap">
      <table>
        <thead>
          <tr>
            <th class="center" style="width:28px;">#</th>
            <th style="text-align:left;">Service / Product Description</th>
            ${isGst && theme.showHsnColumn ? `<th style="text-align:left;">HSN/SAC</th>` : ""}
            <th class="center" style="width:36px;">Qty</th>
            <th class="center" style="width:52px;">Unit</th>
            <th class="right" style="width:82px;">Unit Rate</th>
            ${theme.showTaxColumn ? `<th class="right" style="width:92px;">${isGst ? "GST Rate / Amt" : "Taxes"}</th>` : ""}
            <th class="right" style="width:92px;">Amount (INR)</th>
          </tr>
        </thead>
        <tbody>${itemsHtml}</tbody>
        <tfoot>
          <tr>
            <td colspan="${isGst && theme.showHsnColumn ? 3 : 2}">SUBTOTAL SERVICES &amp; BASE AMOUNT</td>
            <td class="center mono">${m.totalQty}</td>
            <td class="center">Items</td>
            <td class="right mono">${formatInr(invoice.subtotal)}</td>
            ${theme.showTaxColumn ? `<td class="right mono">${formatInr(m.totalTaxAmt)}</td>` : ""}
            <td class="right mono">${formatInr(invoice.grandTotal)}</td>
          </tr>
        </tfoot>
      </table>
    </div>

    ${splitHtml}
    ${receiptsHtml}

    <div class="lower-grid">
      <div class="left-stack">
        ${
          theme.showAmountInWords
            ? `<div class="tint-card">
                <div class="card-lbl">TOTAL AMOUNT IN WORDS</div>
                <div class="words-text">${escapeHtml(m.words)}</div>
              </div>`
            : ""
        }
        ${
          m.hasPaymentCardContent
            ? `<div class="tint-card" style="flex:1;display:flex;flex-direction:column;justify-content:space-between;">
                <div>
                  <div class="pay-hdr">
                    <span class="card-lbl" style="margin:0;color:#0f172a;">${escapeHtml(theme.paymentSectionTitle)}</span>
                    ${theme.showSettlementBadge && theme.settlementBadgeText ? `<span class="settle-pill">${escapeHtml(theme.settlementBadgeText)}</span>` : ""}
                  </div>
                  ${paymentBodyHtml}
                </div>
                ${
                  theme.showAcceptedMethods && theme.acceptedMethods.length > 0
                    ? `<div class="accepted-bar"><span class="muted bold">ACCEPTED:</span><div>${theme.acceptedMethods.map((x) => `<span class="method-chip">${escapeHtml(x)}</span>`).join("")}</div></div>`
                    : ""
                }
              </div>`
            : ""
        }
      </div>

      <div class="summary-card">
        <div>
          <div class="sum-row"><span class="muted">Total Services Value</span><span class="mono bold">${formatInr(invoice.subtotal)}</span></div>
          ${Number(invoice.discountAmount || 0) > 0 ? `<div class="sum-row green"><span>Discount</span><span class="mono bold">-${formatInr(invoice.discountAmount)}</span></div>` : ""}
          <div class="sum-row sum-base"><span>${isGst ? "Taxable Base Amount" : "Base Amount"}</span><span class="mono">${formatInr(m.taxableAfterDisc)}</span></div>
          ${
            isGst && Number(invoice.cgstAmount || 0) > 0
              ? `<div class="sum-row muted"><span>CGST${m.cgstPct ? ` (${m.cgstPct}%)` : ""}</span><span class="mono">${formatInr(invoice.cgstAmount)}</span></div>
                 <div class="sum-row muted"><span>SGST${m.sgstPct ? ` (${m.sgstPct}%)` : ""}</span><span class="mono">${formatInr(invoice.sgstAmount)}</span></div>`
              : ""
          }
          ${isGst && Number(invoice.igstAmount || 0) > 0 ? `<div class="sum-row muted"><span>IGST${m.igstPct ? ` (${m.igstPct}%)` : ""}</span><span class="mono">${formatInr(invoice.igstAmount)}</span></div>` : ""}
        </div>

        <div class="grand-pill">
          <span class="grand-lbl">Grand Total (Net Payable)</span>
          <span class="grand-val mono">${formatInr(invoice.grandTotal)}</span>
        </div>

        <div style="border-top:1px solid #e2e8f0;padding-top:6px;">
          <div class="sum-row green bold"><span>Received Amount</span><span class="mono">${formatInr(invoice.amountPaid)}</span></div>
          <div class="sum-row red bold"><span>Current Balance (Total Due)</span><span class="mono">${formatInr(invoice.balanceDue)}</span></div>
          ${invoice.showDueDate !== false && Number(invoice.balanceDue) > 0 ? `<div class="sum-row muted" style="margin:0;"><span>Next Due Date</span><span class="mono bold" style="color:#0f172a;">${escapeHtml(m.nextDueDateStr)}</span></div>` : ""}
        </div>
      </div>
    </div>

    ${
      theme.showTerms && m.termsLines.length > 0
        ? `<div class="terms-box">
            <h4>Terms &amp; Conditions:</h4>
            ${m.termsLines.map((l) => `<div>${escapeHtml(l)}</div>`).join("")}
          </div>`
        : ""
    }

    ${
      theme.showCustomerSignature || theme.showCompanyStamp || theme.showAuthorizedSignature
        ? `<div class="sig-grid">
            <div class="sig-col">
              ${
                theme.showCustomerSignature
                  ? `<div style="padding-top:34px;"><div class="sig-line"><div class="sig-lbl">Customer Signature</div><div class="sig-sub">Accepted &amp; Confirmed</div></div></div>`
                  : ""
              }
            </div>
            <div class="sig-col">
              ${theme.showCompanyStamp && stampSrc ? `<img src="${escapeHtml(stampSrc)}" class="stamp-img" />` : ""}
            </div>
            <div class="sig-col">
              ${
                theme.showAuthorizedSignature
                  ? `<div style="font-size:8.5px;font-weight:800;color:#475569;text-transform:uppercase;">FOR ${escapeHtml(bp?.billingEntityName || "COMPANY")}${invoice.branch ? ` (${escapeHtml(invoice.branch.name.toUpperCase())})` : ""}</div>
                     ${sigSrc ? `<img src="${escapeHtml(sigSrc)}" class="sig-img" />` : `<div style="font-size:14px;font-weight:900;margin:8px 0 3px;">${escapeHtml(bp?.authorizedSignatory || "Authorized Signatory")}</div>`}
                     ${bp?.digitalAuthNote ? `<div class="auth-note">✓ ${escapeHtml(bp.digitalAuthNote)}</div>` : ""}
                     <div class="sig-line"><div class="sig-lbl">${escapeHtml(bp?.authorizedSignatory || "Authorized Signatory")}</div>${bp?.authorizedSignatoryTitle ? `<div class="sig-sub">${escapeHtml(bp.authorizedSignatoryTitle)}</div>` : ""}</div>`
                  : ""
              }
            </div>
          </div>`
        : ""
    }
  </div>

  ${
    theme.showFooterBar
      ? `<div class="footer-bar">
          <span>${escapeHtml(m.fullProfileAddress || bp?.billingEntityName || "")}</span>
          ${bp?.websiteUrl ? `<span>${escapeHtml(bp.websiteUrl.split("/")[0].trim())}</span>` : ""}
          <span>${bp?.supportPhone ? `Help-Line No.: ${escapeHtml(bp.supportPhone)} &nbsp;&nbsp;` : ""}<span class="page-tag">Page 1 of 1</span></span>
        </div>`
      : ""
  }
</div>
</body>
</html>`;
}
