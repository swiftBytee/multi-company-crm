"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Printer } from "lucide-react";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { escapeHtml, printHtmlDocument } from "@/common/utility/printHtml";
import { AppPopup } from "@/common/components/AppPopup";
import { DocumentPreviewSkeleton } from "@/common/components/Skeleton";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";

interface LetterDetail {
  id: string;
  letterNo: string;
  letterType: string;
  recipientName: string;
  subject: string;
  bodyHtml: string;
  issuedDate: string;
  status: string;
  publicVerifyToken: string;
  issuerBrand: {
    companyName: string;
    cin: string | null;
    gstin: string | null;
    addressLine: string | null;
    supportPhone: string | null;
    supportEmail: string | null;
    websiteUrl: string | null;
    logoUrl: string | null;
    signatureImageUrl: string | null;
    companyStampUrl: string | null;
    authorizedSignatory: string;
    authorizedSignatoryTitle: string;
  };
  verifyUrl: string;
  qrDataUrl: string;
}

function buildLetterPrintHtml(ltr: LetterDetail): string {
  const logoSrc = ltr.issuerBrand.logoUrl ? resolveUploadUrl(ltr.issuerBrand.logoUrl) : "";
  const stampSrc = ltr.issuerBrand.companyStampUrl ? resolveUploadUrl(ltr.issuerBrand.companyStampUrl) : "";
  const sigSrc = ltr.issuerBrand.signatureImageUrl ? resolveUploadUrl(ltr.issuerBrand.signatureImageUrl) : "";
  const issuedStr = new Date(ltr.issuedDate).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(ltr.letterNo)} - ${escapeHtml(ltr.subject)}</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; font-size: 11pt; line-height: 1.55; font-variant-numeric: tabular-nums; font-feature-settings: "zero" 0, "tnum" 1; }
  .sheet { min-height: 265mm; display: flex; flex-direction: column; justify-content: space-between; }
  .head { display: flex; justify-content: space-between; align-items: center; border-bottom: 2.5px solid #0f2347; padding-bottom: 10px; margin-bottom: 18px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand img { height: 48px; max-width: 130px; object-fit: contain; }
  .co { font-size: 14pt; font-weight: 900; color: #0f2347; text-transform: uppercase; }
  .sub { font-size: 8.5pt; color: #475569; margin-top: 2px; }
  .meta { display: flex; justify-content: space-between; font-size: 9.5pt; margin-bottom: 16px; color: #334155; }
  .subj { background: #f1f5f9; border-left: 3.5px solid #0f2347; padding: 8px 12px; font-weight: 800; margin-bottom: 16px; }
  .body { font-size: 10.5pt; color: #1e293b; min-height: 110mm; }
  .body p { margin-bottom: 10px; }
  .sig-row { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 24px; padding-top: 14px; border-top: 1px solid #e2e8f0; }
  .sig-box img.stamp { height: 58px; width: 58px; object-fit: contain; margin-right: 10px; }
  .sig-box img.sig { height: 42px; max-width: 140px; object-fit: contain; }
  .qr { width: 74px; height: 74px; border: 1.5px solid #0f2347; padding: 3px; }
  .foot { margin-top: 16px; padding-top: 8px; border-top: 2px solid #0f2347; text-align: center; font-size: 8.5pt; color: #475569; }
</style>
</head>
<body>
<div class="sheet">
  <div>
    <div class="head">
      <div class="brand">
        ${logoSrc ? `<img src="${escapeHtml(logoSrc)}" alt="Logo" />` : ""}
        <div>
          <div class="co">${escapeHtml(ltr.issuerBrand.companyName)}</div>
          <div class="sub">${escapeHtml([ltr.issuerBrand.cin ? `CIN: ${ltr.issuerBrand.cin}` : null, ltr.issuerBrand.gstin ? `GSTIN: ${ltr.issuerBrand.gstin}` : null].filter(Boolean).join(" • "))}</div>
        </div>
      </div>
      <div style="text-align:right;font-size:8.5pt;color:#475569;">
        <div style="font-weight:800;color:#0f2347;">${escapeHtml(ltr.letterType.replaceAll("_", " "))}</div>
        <div>Ref: <b>${escapeHtml(ltr.letterNo)}</b></div>
      </div>
    </div>

    <div class="meta">
      <div><b>To:</b> ${escapeHtml(ltr.recipientName)}</div>
      <div><b>Date:</b> ${escapeHtml(issuedStr)}</div>
    </div>

    <div class="subj">Subject: ${escapeHtml(ltr.subject)}</div>

    <div class="body">${ltr.bodyHtml}</div>
  </div>

  <div>
    <div class="sig-row">
      <div class="sig-box">
        <div style="display:flex;align-items:center;margin-bottom:6px;">
          ${stampSrc ? `<img src="${escapeHtml(stampSrc)}" class="stamp" />` : ""}
          ${sigSrc ? `<img src="${escapeHtml(sigSrc)}" class="sig" />` : ""}
        </div>
        <div style="font-weight:800;font-size:10pt;color:#0f2347;">${escapeHtml(ltr.issuerBrand.authorizedSignatory)}</div>
        <div style="font-size:8.5pt;color:#64748b;">${escapeHtml(ltr.issuerBrand.authorizedSignatoryTitle)} • ${escapeHtml(ltr.issuerBrand.companyName)}</div>
      </div>
      <div style="text-align:right;">
        <img src="${ltr.qrDataUrl}" class="qr" />
        <div style="font-size:7.5pt;font-weight:800;color:#0f2347;margin-top:2px;">SCAN TO VERIFY</div>
      </div>
    </div>

    <div class="foot">
      ${escapeHtml([ltr.issuerBrand.addressLine, ltr.issuerBrand.supportPhone, ltr.issuerBrand.supportEmail, ltr.issuerBrand.websiteUrl].filter(Boolean).join(" • "))}
    </div>
  </div>
</div>
</body>
</html>`;
}

export function LetterPrintModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: ltr, isLoading } = useQuery({
    queryKey: ["doc-letter-detail", id],
    enabled: Boolean(id),
    queryFn: async () => (await apiClient.get<LetterDetail>(`/api/documents/letters/${id}`)).data,
  });

  return (
    <AppPopup
      visible={Boolean(id)}
      onClose={onClose}
      title={ltr ? `Official Letterhead — ${ltr.letterNo}` : "Official Letter Preview"}
      subtitle="Branded A4 Letterhead with Authorized Signatory, Seal & Cryptographic Verification QR."
      size="xl"
      footer={
        ltr ? (
          <>
            <Button variant="secondary" size="sm" onClick={() => window.open(`/public/verify?token=${encodeURIComponent(ltr.publicVerifyToken)}`, "_blank", "noopener,noreferrer")}>
              <ExternalLink size={13} /> Open Public Verify
            </Button>
            <Button size="sm" onClick={() => printHtmlDocument(buildLetterPrintHtml(ltr), `Letter-${ltr.letterNo}`)}>
              <Printer size={13} /> Print A4 Letterhead PDF
            </Button>
          </>
        ) : undefined
      }
    >
      {isLoading || !ltr ? (
        <DocumentPreviewSkeleton />
      ) : (
        <div className="bg-white text-slate-900 border border-slate-200 rounded-sm p-6 sm:p-8 space-y-5 text-xs">
          <div className="flex flex-wrap justify-between items-center gap-3 border-b-2 border-[#0f2347] pb-3">
            <div className="flex items-center gap-3">
              {ltr.issuerBrand.logoUrl && <img src={resolveUploadUrl(ltr.issuerBrand.logoUrl)} alt="Logo" className="h-11 object-contain" />}
              <div>
                <p className="text-base font-black uppercase text-[#0f2347]">{ltr.issuerBrand.companyName}</p>
                <p className="text-[10.5px] text-slate-600">{[ltr.issuerBrand.cin ? `CIN: ${ltr.issuerBrand.cin}` : null, ltr.issuerBrand.gstin ? `GSTIN: ${ltr.issuerBrand.gstin}` : null].filter(Boolean).join(" • ")}</p>
              </div>
            </div>
            <div className="text-right">
              <Badge tone="blue">{ltr.letterType.replaceAll("_", " ")}</Badge>
              <p className="font-mono font-bold text-[#0f2347] mt-1">{ltr.letterNo}</p>
            </div>
          </div>

          <div className="flex justify-between text-xs">
            <span><strong>To:</strong> {ltr.recipientName}</span>
            <span><strong>Date:</strong> {new Date(ltr.issuedDate).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" })}</span>
          </div>

          <div className="p-2.5 bg-slate-100 border-l-4 border-[#0f2347] font-extrabold text-sm">
            Subject: {ltr.subject}
          </div>

          <div className="prose prose-sm max-w-none text-slate-800" dangerouslySetInnerHTML={{ __html: ltr.bodyHtml }} />

          <div className="pt-4 border-t border-slate-200 flex flex-wrap justify-between items-end gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-3">
                {ltr.issuerBrand.companyStampUrl && <img src={resolveUploadUrl(ltr.issuerBrand.companyStampUrl)} alt="Stamp" className="h-14 w-14 object-contain" />}
                {ltr.issuerBrand.signatureImageUrl && <img src={resolveUploadUrl(ltr.issuerBrand.signatureImageUrl)} alt="Signature" className="h-10 object-contain" />}
              </div>
              <p className="font-extrabold text-[#0f2347]">{ltr.issuerBrand.authorizedSignatory}</p>
              <p className="text-[10.5px] text-slate-500">{ltr.issuerBrand.authorizedSignatoryTitle}</p>
            </div>
            <div className="text-right">
              <img src={ltr.qrDataUrl} alt="Letter QR" className="w-20 h-20 border-2 border-[#0f2347] p-1 bg-white ml-auto" />
              <p className="text-[9.5px] font-bold text-[#0f2347] mt-1">SCAN TO VERIFY</p>
            </div>
          </div>
        </div>
      )}
    </AppPopup>
  );
}
