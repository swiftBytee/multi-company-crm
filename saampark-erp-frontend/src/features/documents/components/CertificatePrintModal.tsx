"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Award, CheckCircle2, Copy, ExternalLink, Printer, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { escapeHtml, printHtmlDocument } from "@/common/utility/printHtml";
import { AppPopup } from "@/common/components/AppPopup";
import { DocumentPreviewSkeleton } from "@/common/components/Skeleton";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Button } from "@/common/components/ui/button";

interface CertificateDetail {
  id: string;
  certificateNo: string;
  certificateTitle: string;
  recipientName: string;
  awardedForSummary: string;
  issuedDate: string;
  validUntil: string | null;
  status: string;
  publicVerifyToken: string;
  client: { id: string; clientCode: string; companyName: string; primaryContact: string; city: string | null; state: string | null };
  linkedProject?: { id: string; projectCode: string; title: string; status: string } | null;
  linkedEngagement?: { id: string; engagementCode: string; service: { name: string }; plan?: { name: string } | null } | null;
  branch?: { id: string; name: string; city: string; state: string } | null;
  issuerBrand: {
    companyName: string;
    accentColorHex: string;
    logoUrl: string | null;
    signatureImageUrl: string | null;
    companyStampUrl: string | null;
    authorizedSignatory: string;
    websiteUrl: string | null;
  };
  verifyUrl: string;
  qrDataUrl: string;
  badgeEmbedHtml: string;
}

function buildCertificatePrintHtml(cert: CertificateDetail, issuedFormatted: string, validFormatted: string | null): string {
  const logoSrc = cert.issuerBrand.logoUrl ? resolveUploadUrl(cert.issuerBrand.logoUrl) : "";
  const stampSrc = cert.issuerBrand.companyStampUrl ? resolveUploadUrl(cert.issuerBrand.companyStampUrl) : "";
  const sigSrc = cert.issuerBrand.signatureImageUrl ? resolveUploadUrl(cert.issuerBrand.signatureImageUrl) : "";
  const branchLine = [cert.branch?.name, cert.branch?.city, cert.branch?.state].filter(Boolean).join(" • ");
  const clientLoc = [cert.client.city, cert.client.state].filter(Boolean).join(", ");
  const refLine = cert.linkedProject
    ? `Project Ref: ${cert.linkedProject.projectCode} — ${cert.linkedProject.title}`
    : cert.linkedEngagement
      ? `Subscription Ref: ${cert.linkedEngagement.engagementCode} — ${cert.linkedEngagement.service.name}${cert.linkedEngagement.plan ? ` (${cert.linkedEngagement.plan.name})` : ""}`
      : "";

  const statusColor = cert.status === "ACTIVE" ? "#047857" : "#be123c";
  const statusBg = cert.status === "ACTIVE" ? "#ecfdf5" : "#fff1f2";
  const statusBorder = cert.status === "ACTIVE" ? "#6ee7b7" : "#fda4af";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Certificate ${escapeHtml(cert.certificateNo)}</title>
<style>
  @page {
    size: A4 landscape;
    margin: 8mm;
  }
  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  html, body {
    width: 100%;
    height: 100%;
    background: #ffffff;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #0f172a;
  }
  .sheet {
    width: 100%;
    height: 192mm;
    background: #fffdf7;
    border: 2.5px solid #b8923a;
    padding: 5mm;
    display: flex;
  }
  .outer-navy {
    flex: 1;
    border: 3.5px solid #0f2347;
    padding: 2.5mm;
    display: flex;
  }
  .inner-gold {
    flex: 1;
    border: 1.5px solid #c9a24b;
    background: linear-gradient(180deg, #fffef9 0%, #ffffff 55%, #fbf5e6 100%);
    padding: 9mm 13mm;
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .corner {
    position: absolute;
    width: 24px;
    height: 24px;
    border-color: #c9a24b;
    border-style: solid;
  }
  .c-tl { top: 8px; left: 8px; border-width: 3px 0 0 3px; }
  .c-tr { top: 8px; right: 8px; border-width: 3px 3px 0 0; }
  .c-bl { bottom: 8px; left: 8px; border-width: 0 0 3px 3px; }
  .c-br { bottom: 8px; right: 8px; border-width: 0 3px 3px 0; }

  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1.5px solid #e5d5ad;
    padding-bottom: 12px;
  }
  .brand-left {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .logo-img {
    height: 46px;
    max-width: 140px;
    object-fit: contain;
  }
  .logo-fallback {
    width: 46px;
    height: 46px;
    background: ${escapeHtml(cert.issuerBrand.accentColorHex || "#0f2347")};
    color: #fff;
    font-weight: 900;
    font-size: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 3px;
  }
  .company-name {
    font-size: 16px;
    font-weight: 900;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #0f2347;
  }
  .branch-line {
    font-size: 11px;
    color: #475569;
    margin-top: 2px;
  }
  .cert-meta {
    text-align: right;
  }
  .meta-label {
    font-size: 9px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.14em;
    color: #9a7322;
  }
  .cert-no {
    font-family: inherit; font-variant-numeric: tabular-nums; font-feature-settings: "zero" 0, "tnum" 1;
    font-size: 13px;
    font-weight: 900;
    color: #0f2347;
    margin: 2px 0 4px;
  }
  .status-pill {
    display: inline-block;
    padding: 2px 9px;
    font-size: 9.5px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: ${statusColor};
    background: ${statusBg};
    border: 1px solid ${statusBorder};
    border-radius: 2px;
  }

  .center {
    text-align: center;
    padding: 8px 20px;
  }
  .ribbon {
    display: inline-block;
    background: #0f2347;
    color: #f5dfa1;
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    padding: 5px 16px;
    border-radius: 2px;
    margin-bottom: 12px;
  }
  .cert-title {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 28px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: #0f2347;
    margin-bottom: 10px;
  }
  .presented-to {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: #64748b;
    margin-bottom: 10px;
  }
  .recipient-box {
    border-top: 1px solid #e5d5ad;
    border-bottom: 1px solid #e5d5ad;
    background: linear-gradient(90deg, transparent 0%, #fdf8ec 50%, transparent 100%);
    padding: 10px 16px;
    margin: 0 auto 12px;
    max-width: 82%;
  }
  .recipient-name {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 30px;
    font-weight: 800;
    color: #1d4ed8;
  }
  .recipient-sub {
    font-size: 11px;
    color: #64748b;
    margin-top: 3px;
  }
  .recognition-copy {
    font-size: 12.5px;
    color: #334155;
    margin-bottom: 10px;
  }
  .service-box {
    display: inline-block;
    border: 1.5px solid #d6b76c;
    background: #fffaf0;
    padding: 10px 24px;
    border-radius: 2px;
    min-width: 55%;
  }
  .service-summary {
    font-size: 15px;
    font-weight: 800;
    color: #0f2347;
  }
  .service-ref {
    font-family: inherit; font-variant-numeric: tabular-nums; font-feature-settings: "zero" 0, "tnum" 1;
    font-size: 11px;
    color: #8a6519;
    margin-top: 4px;
  }

  .footer {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    border-top: 1.5px solid #e5d5ad;
    padding-top: 12px;
    gap: 18px;
  }
  .col-left { width: 30%; font-size: 11.5px; }
  .col-mid { width: 34%; text-align: center; }
  .col-right { width: 36%; display: flex; align-items: center; justify-content: flex-end; gap: 10px; text-align: right; }

  .date-block { margin-bottom: 8px; }
  .date-label { font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.1em; color: #64748b; }
  .date-val { font-size: 12px; font-weight: 800; color: #0f2347; margin-top: 2px; }
  .valid-val { font-size: 12px; font-weight: 800; color: #047857; margin-top: 2px; }

  .sig-row {
    height: 52px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    margin-bottom: 4px;
  }
  .stamp-img { height: 52px; width: 52px; object-fit: contain; }
  .sig-img { height: 44px; max-width: 130px; object-fit: contain; }
  .sig-line {
    border-top: 1px solid #0f2347;
    padding-top: 4px;
    max-width: 190px;
    margin: 0 auto;
  }
  .sig-name { font-size: 12px; font-weight: 800; color: #0f2347; }
  .sig-role { font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.1em; color: #64748b; }

  .qr-frame {
    padding: 4px;
    background: #fff;
    border: 2px solid #0f2347;
    border-radius: 2px;
    flex-shrink: 0;
  }
  .qr-img { width: 84px; height: 84px; display: block; }
  .qr-title { font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.08em; color: #0f2347; }
  .qr-url { font-family: inherit; font-variant-numeric: tabular-nums; font-feature-settings: "zero" 0, "tnum" 1; font-size: 8.5px; color: #64748b; word-break: break-all; max-width: 170px; margin-top: 3px; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="outer-navy">
      <div class="inner-gold">
        <div class="corner c-tl"></div>
        <div class="corner c-tr"></div>
        <div class="corner c-bl"></div>
        <div class="corner c-br"></div>

        <div class="header">
          <div class="brand-left">
            ${logoSrc
              ? `<img src="${escapeHtml(logoSrc)}" alt="Logo" class="logo-img" />`
              : `<div class="logo-fallback">${escapeHtml(cert.issuerBrand.companyName.slice(0, 2).toUpperCase())}</div>`}
            <div>
              <div class="company-name">${escapeHtml(cert.issuerBrand.companyName)}</div>
              ${branchLine ? `<div class="branch-line">${escapeHtml(branchLine)}</div>` : ""}
            </div>
          </div>
          <div class="cert-meta">
            <div class="meta-label">Certificate No.</div>
            <div class="cert-no">${escapeHtml(cert.certificateNo)}</div>
            <span class="status-pill">${escapeHtml(cert.status)}</span>
          </div>
        </div>

        <div class="center">
          <div class="ribbon">Official Delivery &amp; Authenticity Certificate</div>
          <div class="cert-title">${escapeHtml(cert.certificateTitle)}</div>
          <div class="presented-to">This is proudly certified &amp; presented to</div>

          <div class="recipient-box">
            <div class="recipient-name">${escapeHtml(cert.recipientName)}</div>
            <div class="recipient-sub">${escapeHtml([clientLoc, `Client ID: ${cert.client.clientCode}`].filter(Boolean).join(" • "))}</div>
          </div>

          <div class="recognition-copy">
            In official recognition of acquiring and deploying our verified service / product solution:
          </div>

          <div class="service-box">
            <div class="service-summary">${escapeHtml(cert.awardedForSummary)}</div>
            ${refLine ? `<div class="service-ref">${escapeHtml(refLine)}</div>` : ""}
          </div>
        </div>

        <div class="footer">
          <div class="col-left">
            <div class="date-block">
              <div class="date-label">Date of Issue</div>
              <div class="date-val">${escapeHtml(issuedFormatted)}</div>
            </div>
            <div>
              <div class="date-label">Validity</div>
              <div class="valid-val">${escapeHtml(validFormatted ? `Valid until ${validFormatted}` : "Lifetime Authenticity")}</div>
            </div>
          </div>

          <div class="col-mid">
            <div class="sig-row">
              ${stampSrc ? `<img src="${escapeHtml(stampSrc)}" alt="Stamp" class="stamp-img" />` : ""}
              ${sigSrc ? `<img src="${escapeHtml(sigSrc)}" alt="Signature" class="sig-img" />` : ""}
            </div>
            <div class="sig-line">
              <div class="sig-name">${escapeHtml(cert.issuerBrand.authorizedSignatory)}</div>
              <div class="sig-role">Authorized Signatory</div>
            </div>
          </div>

          <div class="col-right">
            <div>
              <div class="qr-title">Scan to Verify Online</div>
              <div class="qr-url">${escapeHtml(cert.verifyUrl)}</div>
            </div>
            <div class="qr-frame">
              <img src="${cert.qrDataUrl}" alt="QR Code" class="qr-img" />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function CertificatePrintModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: cert, isLoading } = useQuery({
    queryKey: ["doc-cert-detail", id],
    enabled: Boolean(id),
    queryFn: async () => (await apiClient.get<CertificateDetail>(`/api/documents/certificates/${id}`)).data,
  });

  const issuedFormatted = cert
    ? new Date(cert.issuedDate).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" })
    : "";
  const validFormatted = cert?.validUntil
    ? new Date(cert.validUntil).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" })
    : null;

  const handlePrint = () => {
    if (!cert) return;
    const html = buildCertificatePrintHtml(cert, issuedFormatted, validFormatted);
    printHtmlDocument(html, `Certificate-${cert.certificateNo}`);
  };

  return (
    <AppPopup
      visible={Boolean(id)}
      onClose={onClose}
      title={cert ? `Official Client Certificate — ${cert.certificateNo}` : "Certificate Preview"}
      subtitle="Prints as a full-page A4 Landscape decorated certificate with scannable QR verification."
      size="xl"
      footer={
        cert ? (
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => window.open(`/public/verify?token=${encodeURIComponent(cert.publicVerifyToken)}`, "_blank", "noopener,noreferrer")}
            >
              <ExternalLink size={13} /> Open Public Verify
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                navigator.clipboard?.writeText(cert.badgeEmbedHtml);
                toast.success("Website verification badge HTML copied!");
              }}
            >
              <Copy size={13} /> Copy Website Badge
            </Button>
            <Button size="sm" onClick={handlePrint}>
              <Printer size={13} /> Print A4 Landscape / Save PDF
            </Button>
          </>
        ) : undefined
      }
    >
      {isLoading || !cert ? (
        <DocumentPreviewSkeleton />
      ) : (
        <div className="bg-[#fffdf7] text-slate-900 p-4 sm:p-6 rounded-sm border-2 border-[#b8923a] shadow-lg relative overflow-hidden">
          <div className="border-[3px] border-[#0f2347] p-1.5 relative">
            <div className="border border-[#c9a24b] px-6 sm:px-10 py-8 sm:py-10 relative bg-gradient-to-b from-[#fffef9] via-[#ffffff] to-[#fbf6ea]">
              <div className="absolute top-2 left-2 w-7 h-7 border-t-[3px] border-l-[3px] border-[#c9a24b]" />
              <div className="absolute top-2 right-2 w-7 h-7 border-t-[3px] border-r-[3px] border-[#c9a24b]" />
              <div className="absolute bottom-2 left-2 w-7 h-7 border-b-[3px] border-l-[3px] border-[#c9a24b]" />
              <div className="absolute bottom-2 right-2 w-7 h-7 border-b-[3px] border-r-[3px] border-[#c9a24b]" />

              <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.04]">
                <Award size={320} className="text-[#0f2347]" />
              </div>

              <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 border-b border-[#e5d5ad] pb-4">
                <div className="flex items-center gap-3">
                  {cert.issuerBrand.logoUrl ? (
                    <img
                      src={resolveUploadUrl(cert.issuerBrand.logoUrl)}
                      alt={cert.issuerBrand.companyName}
                      className="h-12 max-w-[140px] object-contain"
                    />
                  ) : (
                    <div
                      style={{ backgroundColor: cert.issuerBrand.accentColorHex || "#0f2347" }}
                      className="w-12 h-12 rounded-sm text-white flex items-center justify-center shadow-sm"
                    >
                      <Award size={26} />
                    </div>
                  )}
                  <div>
                    <p className="text-sm sm:text-base font-black uppercase tracking-wider text-[#0f2347]">
                      {cert.issuerBrand.companyName}
                    </p>
                    <p className="text-[11px] text-slate-600 font-medium">
                      {[cert.branch?.name, cert.branch?.city, cert.branch?.state].filter(Boolean).join(" • ")}
                    </p>
                  </div>
                </div>

                <div className="text-right space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-[#9a7322]">Certificate No.</p>
                  <p className="font-mono text-xs sm:text-sm font-black text-[#0f2347]">{cert.certificateNo}</p>
                  <div><StatusBadge status={cert.status} /></div>
                </div>
              </div>

              <div className="relative z-10 text-center py-7 sm:py-9 space-y-4 max-w-2xl mx-auto">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-sm bg-[#0f2347] text-[#f5dfa1] text-[10px] font-extrabold uppercase tracking-[0.22em]">
                  <ShieldCheck size={12} /> Official Delivery &amp; Authenticity Certificate
                </div>

                <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-wide text-[#0f2347] uppercase">
                  {cert.certificateTitle}
                </h1>

                <p className="text-xs uppercase tracking-[0.2em] text-slate-500 font-semibold">
                  This is proudly certified &amp; presented to
                </p>

                <div className="py-2 border-y border-[#e5d5ad] bg-gradient-to-r from-transparent via-[#fdf8ec] to-transparent">
                  <p className="text-2xl sm:text-3xl font-serif font-extrabold text-[#1d4ed8] tracking-tight">
                    {cert.recipientName}
                  </p>
                  {(cert.client.city || cert.client.state) && (
                    <p className="text-[11px] text-slate-500 mt-0.5 font-medium">
                      {[cert.client.city, cert.client.state].filter(Boolean).join(", ")} • Client ID: {cert.client.clientCode}
                    </p>
                  )}
                </div>

                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed max-w-xl mx-auto">
                  In official recognition of acquiring and deploying our verified service / product solution:
                </p>

                <div className="inline-block px-5 py-2.5 rounded-sm border border-[#d6b76c] bg-[#fffaf0] text-center">
                  <p className="text-sm sm:text-base font-extrabold text-[#0f2347]">
                    {cert.awardedForSummary}
                  </p>
                  {(cert.linkedProject || cert.linkedEngagement) && (
                    <p className="text-[11px] font-mono text-[#8a6519] mt-0.5">
                      {cert.linkedProject
                        ? `Project Ref: ${cert.linkedProject.projectCode} — ${cert.linkedProject.title}`
                        : cert.linkedEngagement
                          ? `Subscription Ref: ${cert.linkedEngagement.engagementCode} — ${cert.linkedEngagement.service.name}${cert.linkedEngagement.plan ? ` (${cert.linkedEngagement.plan.name})` : ""}`
                          : ""}
                    </p>
                  )}
                </div>
              </div>

              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-6 items-end pt-6 border-t border-[#e5d5ad]">
                <div className="space-y-2 text-xs">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider font-bold text-slate-500">Date of Issue</p>
                    <p className="font-bold text-[#0f2347]">{issuedFormatted}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider font-bold text-slate-500">Validity</p>
                    <p className="font-bold text-emerald-700 inline-flex items-center gap-1">
                      <CheckCircle2 size={12} /> {validFormatted ? `Valid until ${validFormatted}` : "Lifetime Authenticity"}
                    </p>
                  </div>
                </div>

                <div className="text-center space-y-1.5">
                  <div className="h-14 flex items-center justify-center gap-3">
                    {cert.issuerBrand.companyStampUrl && (
                      <img
                        src={resolveUploadUrl(cert.issuerBrand.companyStampUrl)}
                        alt="Official Seal"
                        className="h-14 w-14 object-contain opacity-90"
                      />
                    )}
                    {cert.issuerBrand.signatureImageUrl && (
                      <img
                        src={resolveUploadUrl(cert.issuerBrand.signatureImageUrl)}
                        alt="Signature"
                        className="h-12 max-w-[130px] object-contain"
                      />
                    )}
                    {!cert.issuerBrand.companyStampUrl && !cert.issuerBrand.signatureImageUrl && (
                      <div className="w-12 h-12 rounded-full border-2 border-dashed border-[#c9a24b] flex items-center justify-center text-[#9a7322]">
                        <Award size={20} />
                      </div>
                    )}
                  </div>
                  <div className="border-t border-[#0f2347]/40 pt-1 mx-auto max-w-[180px]">
                    <p className="text-xs font-extrabold text-[#0f2347]">{cert.issuerBrand.authorizedSignatory}</p>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">Authorized Signatory</p>
                  </div>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-center gap-2 text-right">
                  <div className="p-1.5 bg-white border-2 border-[#0f2347] rounded-sm shadow-xs">
                    <img src={cert.qrDataUrl} alt="Verify Certificate QR" className="w-24 h-24" />
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#0f2347]">Scan to Verify Online</p>
                    <p className="text-[9px] font-mono text-slate-500 max-w-[185px] break-all">{cert.verifyUrl}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppPopup>
  );
}
