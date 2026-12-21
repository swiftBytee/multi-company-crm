import { resolveUploadUrl } from "@/common/utility/apiClient";
import { escapeHtml, printHtmlDocument } from "@/common/utility/printHtml";
import type { VerifyResult } from "../types";

function fmtDate(d?: string | null): string {
  if (!d) return "—";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d).slice(0, 10);
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function printVerificationReceipt(data: VerifyResult) {
  const logoSrc = data.issuer?.logoUrl ? resolveUploadUrl(data.issuer.logoUrl) : "";
  const stampSrc = data.issuer?.companyStampUrl ? resolveUploadUrl(data.issuer.companyStampUrl) : "";
  const verifiedColor = data.verified ? "#047857" : "#be123c";
  const verifiedBg = data.verified ? "#ecfdf5" : "#fff1f2";
  const verifiedBorder = data.verified ? "#6ee7b7" : "#fda4af";

  const extraRows: Array<[string, string]> = [];
  const det = data.details;
  if (det?.kind === "INVOICE") {
    extraRows.push(["Invoice Type", det.billingType === "GST" ? "GST Tax Invoice" : "Normal Invoice (Non-GST)"]);
    extraRows.push(["Grand Total", `₹${Number(det.grandTotal).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`]);
    extraRows.push(["Amount Paid", `₹${Number(det.amountPaid).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`]);
    extraRows.push(["Balance Due", `₹${Number(det.balanceDue).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`]);
    extraRows.push(["Invoice Status", det.status]);
    if (det.linkedRef) extraRows.push(["Linked Reference", det.linkedRef]);
  } else if (det?.kind === "CLIENT_CERTIFICATE") {
    extraRows.push(["Certificate Heading", det.certificateTitle]);
    extraRows.push(["Certified For", det.awardedForSummary]);
    extraRows.push(["Validity", det.validUntil ? `Valid until ${fmtDate(det.validUntil)}` : "Lifetime Authenticity"]);
    if (det.linkedRef) extraRows.push(["Linked Service", det.linkedRef]);
  } else if (det?.kind === "EMPLOYEE_ID_CARD") {
    extraRows.push(["Employee Code", det.employeeCode]);
    extraRows.push(["Designation", det.designationLabel]);
    if (det.departmentLabel) extraRows.push(["Department", det.departmentLabel]);
    extraRows.push(["Employment Type", det.employmentType.replaceAll("_", " ")]);
    extraRows.push(["Card Status", det.status]);
  } else if (det?.kind === "PAYMENT_RECEIPT") {
    extraRows.push(["Amount Received", `₹${Number(det.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`]);
    extraRows.push(["Payment Mode", det.paymentMode]);
    extraRows.push(["Linked Invoice", det.invoice.invoiceNo]);
    extraRows.push(["Invoice Balance", `₹${Number(det.invoice.balanceDue).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`]);
  } else if (det?.kind === "QUOTATION") {
    extraRows.push(["Proposal Total", `₹${Number(det.grandTotal).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`]);
    extraRows.push(["Valid Until", fmtDate(det.validUntil)]);
    extraRows.push(["Proposal Status", det.status]);
  } else if (det?.kind === "PAYSLIP") {
    extraRows.push(["Employee Code", det.employeeCode]);
    extraRows.push(["Pay Period", `${String(det.month).padStart(2, "0")}/${det.year}`]);
    extraRows.push(["Net Payable", `₹${Number(det.netPayable).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`]);
    extraRows.push(["Payment Status", det.paymentStatus]);
  } else if (det?.kind === "OFFICIAL_LETTER") {
    extraRows.push(["Letter Type", det.letterType.replaceAll("_", " ")]);
    extraRows.push(["Subject", det.subject]);
  } else if (det?.kind === "FNF_SETTLEMENT") {
    extraRows.push(["Employee Code", det.employeeCode]);
    extraRows.push(["Last Working Day", fmtDate(det.lastWorkingDay)]);
    extraRows.push(["Net Settlement", `₹${Number(det.netSettlementAmount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`]);
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Verification Receipt - ${escapeHtml(data.documentNumber)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.45; font-variant-numeric: tabular-nums; font-feature-settings: "zero" 0, "tnum" 1; }
  .frame { border: 2px solid #0f2347; border-radius: 6px; padding: 18px 22px; }
  .top { display: flex; justify-content: space-between; align-items: center; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 14px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand img { height: 44px; max-width: 120px; object-fit: contain; }
  .co { font-size: 15px; font-weight: 900; color: #0f2347; text-transform: uppercase; }
  .sub { font-size: 10px; color: #475569; margin-top: 2px; }
  .status { background: ${verifiedBg}; border: 1.5px solid ${verifiedBorder}; color: ${verifiedColor}; padding: 12px 16px; border-radius: 6px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; }
  .status h1 { font-size: 15px; font-weight: 900; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px; }
  .cell { border: 1px solid #e2e8f0; border-radius: 4px; padding: 8px 10px; background: #f8fafc; }
  .lbl { font-size: 9px; font-weight: 800; text-transform: uppercase; color: #64748b; }
  .val { font-size: 12px; font-weight: 800; color: #0f172a; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 14px; border: 1px solid #e2e8f0; }
  td { padding: 7px 10px; border-bottom: 1px solid #e2e8f0; }
  td.k { width: 34%; font-weight: 700; color: #475569; background: #f8fafc; }
  td.v { font-weight: 700; color: #0f172a; }
  .foot { display: flex; justify-content: space-between; align-items: flex-end; border-top: 1.5px solid #e2e8f0; padding-top: 12px; gap: 14px; }
  .qr { width: 82px; height: 82px; border: 1.5px solid #0f2347; padding: 3px; background: #fff; }
  .stamp { height: 56px; width: 56px; object-fit: contain; }
</style>
</head>
<body>
  <div class="frame">
    <div class="top">
      <div class="brand">
        ${logoSrc ? `<img src="${escapeHtml(logoSrc)}" alt="Logo" />` : ""}
        <div>
          <div class="co">${escapeHtml(data.issuer?.companyName || "Official Issuer")}</div>
          <div class="sub">${escapeHtml([data.issuer?.cin ? `CIN: ${data.issuer.cin}` : null, data.issuer?.gstin ? `GSTIN: ${data.issuer.gstin}` : null].filter(Boolean).join(" • "))}</div>
        </div>
      </div>
      <div style="text-align:right;font-size:10px;color:#475569;">
        <div><b>Verification Ref:</b> ${escapeHtml(data.audit?.verificationId || "LIVE")}</div>
        <div><b>Checked At:</b> ${escapeHtml(new Date(data.audit?.verifiedAt || Date.now()).toLocaleString("en-IN"))}</div>
      </div>
    </div>

    <div class="status">
      <div>
        <h1>${data.verified ? "✓ OFFICIAL DOCUMENT AUTHENTICITY VERIFIED" : "✕ DOCUMENT REVOKED / NOT VALID"}</h1>
        <div style="font-size:10.5px;margin-top:2px;">Registry Status: <b>${escapeHtml(data.statusLabel)}</b></div>
      </div>
      <div style="font-size:10px;font-weight:800;">Verified Scans: ${data.audit?.scanCount ?? 1}</div>
    </div>

    <div class="grid">
      <div class="cell"><div class="lbl">Document Number</div><div class="val">${escapeHtml(data.documentNumber)}</div></div>
      <div class="cell"><div class="lbl">Document Category</div><div class="val">${escapeHtml(data.docType.replaceAll("_", " "))}</div></div>
      <div class="cell"><div class="lbl">Issued To / Holder</div><div class="val">${escapeHtml(data.holderName)}</div></div>
      <div class="cell"><div class="lbl">Date of Issue</div><div class="val">${escapeHtml(fmtDate(data.issuedDate))}</div></div>
    </div>

    ${
      extraRows.length > 0
        ? `<table>${extraRows.map(([k, v]) => `<tr><td class="k">${escapeHtml(k)}</td><td class="v">${escapeHtml(v)}</td></tr>`).join("")}</table>`
        : ""
    }

    <div class="foot">
      <div style="font-size:9.5px;color:#475569;max-width:65%;">
        <div><b>Issuer Address:</b> ${escapeHtml(data.issuer?.address || "—")}</div>
        <div>${escapeHtml([data.issuer?.supportPhone, data.issuer?.supportEmail, data.issuer?.websiteUrl].filter(Boolean).join(" • "))}</div>
        <div style="margin-top:4px;color:#64748b;">This computer-generated verification certificate confirms the live status in the issuer's secure registry at the timestamp shown above.</div>
      </div>
      <div style="display:flex;align-items:center;gap:12px;">
        ${stampSrc ? `<img src="${escapeHtml(stampSrc)}" class="stamp" />` : ""}
        ${data.qrDataUrl ? `<img src="${data.qrDataUrl}" class="qr" />` : ""}
      </div>
    </div>
  </div>
</body>
</html>`;

  printHtmlDocument(html, `Verification-${data.documentNumber}`);
}
