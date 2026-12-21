"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, IdCard, Printer } from "lucide-react";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { escapeHtml, printHtmlDocument } from "@/common/utility/printHtml";
import { AppPopup } from "@/common/components/AppPopup";
import { DocumentPreviewSkeleton } from "@/common/components/Skeleton";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Button } from "@/common/components/ui/button";

interface IdCardDetail {
  id: string;
  cardNumber: string;
  versionNo: number;
  designationLabel: string;
  departmentLabel: string | null;
  holderPhotoUrl: string | null;
  bloodGroup: string | null;
  emergencyPhone: string | null;
  issuedDate: string;
  validUntil: string | null;
  status: string;
  publicVerifyToken: string;
  employee: {
    employeeCode: string;
    employmentType: string;
    user: { fullName: string; email: string; phone: string | null; avatarUrl: string | null };
    branch: { name: string; branchCode: string; city: string; state: string; phone: string | null };
  };
  issuerBrand: {
    companyName: string;
    accentColorHex: string;
    logoUrl: string | null;
    signatureImageUrl: string | null;
    authorizedSignatory: string;
    supportPhone: string | null;
    websiteUrl: string | null;
    addressLine: string | null;
  };
  verifyUrl: string;
  qrDataUrl: string;
}

function buildIdCardPrintHtml(card: IdCardDetail): string {
  const logoSrc = card.issuerBrand.logoUrl ? resolveUploadUrl(card.issuerBrand.logoUrl) : "";
  const photoSrc = card.holderPhotoUrl || card.employee.user.avatarUrl ? resolveUploadUrl(card.holderPhotoUrl || card.employee.user.avatarUrl!) : "";
  const accent = card.issuerBrand.accentColorHex || "#0f2347";
  const initials = card.employee.user.fullName.slice(0, 2).toUpperCase();

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Employee ID Card - ${escapeHtml(card.cardNumber)}</title>
<style>
  @page { size: A4 portrait; margin: 15mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #fff; color: #0f172a; font-variant-numeric: tabular-nums; font-feature-settings: "zero" 0, "tnum" 1; }
  .wrap { display: flex; gap: 18mm; justify-content: center; flex-wrap: wrap; padding-top: 10mm; }
  .card { width: 54mm; height: 85.6mm; border: 1px solid #cbd5e1; border-radius: 4mm; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; background: #fff; box-shadow: 0 2px 8px rgba(15,23,42,0.1); }
  .front-top { background: linear-gradient(135deg, #0a1128 0%, ${escapeHtml(accent)} 100%); color: #fff; padding: 4mm 3.5mm; text-align: center; }
  .front-top img { height: 9mm; max-width: 34mm; object-fit: contain; background: #fff; padding: 1mm; border-radius: 1.5mm; margin-bottom: 1.5mm; }
  .co { font-size: 7.5pt; font-weight: 900; text-transform: uppercase; letter-spacing: 0.04em; line-height: 1.2; }
  .front-body { flex: 1; padding: 3.5mm; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.5mm; }
  .photo { width: 22mm; height: 22mm; border-radius: 2.5mm; object-fit: cover; border: 1.5px solid ${escapeHtml(accent)}; }
  .photo-fb { width: 22mm; height: 22mm; border-radius: 2.5mm; background: #e2e8f0; color: #0f2347; font-weight: 900; font-size: 14pt; display: flex; align-items: center; justify-content: center; border: 1.5px solid ${escapeHtml(accent)}; }
  .name { font-size: 10.5pt; font-weight: 900; color: #0f172a; margin-top: 1mm; }
  .desig { font-size: 7.5pt; font-weight: 800; color: ${escapeHtml(accent)}; text-transform: uppercase; }
  .dept { font-size: 6.5pt; color: #64748b; }
  .meta { width: 100%; border-top: 1px solid #e2e8f0; padding-top: 2mm; margin-top: 1.5mm; font-size: 6.8pt; text-align: left; }
  .meta div { display: flex; justify-content: space-between; margin-bottom: 0.8mm; }
  .front-foot { background: #0a1128; color: #fff; font-size: 6.2pt; font-weight: 800; text-align: center; padding: 1.8mm; letter-spacing: 0.08em; text-transform: uppercase; }
  .back-body { flex: 1; padding: 4mm; display: flex; flex-direction: column; align-items: center; justify-content: space-between; text-align: center; font-size: 6.5pt; color: #334155; }
  .qr { width: 26mm; height: 26mm; border: 1.5px solid #0f2347; padding: 1mm; background: #fff; }
  .rules { text-align: left; font-size: 6pt; color: #475569; line-height: 1.35; }
</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="front-top">
        ${logoSrc ? `<img src="${escapeHtml(logoSrc)}" alt="Logo" />` : ""}
        <div class="co">${escapeHtml(card.issuerBrand.companyName)}</div>
      </div>
      <div class="front-body">
        ${photoSrc ? `<img src="${escapeHtml(photoSrc)}" class="photo" />` : `<div class="photo-fb">${escapeHtml(initials)}</div>`}
        <div class="name">${escapeHtml(card.employee.user.fullName)}</div>
        <div class="desig">${escapeHtml(card.designationLabel)}</div>
        ${card.departmentLabel ? `<div class="dept">${escapeHtml(card.departmentLabel)}</div>` : ""}
        <div class="meta">
          <div><span>Emp ID:</span><b>${escapeHtml(card.employee.employeeCode)}</b></div>
          <div><span>Card No:</span><b>${escapeHtml(card.cardNumber)}</b></div>
          <div><span>Branch:</span><b>${escapeHtml(card.employee.branch.name)}</b></div>
          ${card.bloodGroup ? `<div><span>Blood:</span><b>${escapeHtml(card.bloodGroup)}</b></div>` : ""}
        </div>
      </div>
      <div class="front-foot">${escapeHtml(card.employee.employmentType.replaceAll("_", " "))} • VERIFIED STAFF</div>
    </div>

    <div class="card">
      <div class="front-top" style="padding:2.5mm;"><div class="co">SCAN TO VERIFY IDENTITY</div></div>
      <div class="back-body">
        <img src="${card.qrDataUrl}" class="qr" />
        <div style="font-size:6.2pt;font-weight:700;color:#0f2347;">${escapeHtml(card.cardNumber)} (v${card.versionNo})</div>
        <div class="rules">
          <div>• This card is the property of ${escapeHtml(card.issuerBrand.companyName)}.</div>
          <div>• Scan QR above to confirm live employment &amp; active card validity.</div>
          ${card.emergencyPhone ? `<div>• Emergency Contact: <b>${escapeHtml(card.emergencyPhone)}</b></div>` : ""}
        </div>
        <div style="border-top:1px solid #e2e8f0;padding-top:2mm;width:100%;font-size:6pt;color:#475569;">
          <div><b>${escapeHtml(card.issuerBrand.addressLine || card.employee.branch.city)}</b></div>
          ${card.issuerBrand.supportPhone ? `<div>Tel: ${escapeHtml(card.issuerBrand.supportPhone)}</div>` : ""}
        </div>
      </div>
      <div class="front-foot">${escapeHtml(card.issuerBrand.websiteUrl || "OFFICIAL IDENTITY CARD")}</div>
    </div>
  </div>
</body>
</html>`;
}

export function IdCardPrintModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: card, isLoading } = useQuery({
    queryKey: ["doc-idcard-detail", id],
    enabled: Boolean(id),
    queryFn: async () => (await apiClient.get<IdCardDetail>(`/api/documents/id-cards/${id}`)).data,
  });

  return (
    <AppPopup
      visible={Boolean(id)}
      onClose={onClose}
      title={card ? `Employee ID Card — ${card.cardNumber}` : "ID Card Preview"}
      subtitle="CR80 Front & Back Printable Identity Card with live cryptographic QR."
      size="lg"
      footer={
        card ? (
          <>
            <Button variant="secondary" size="sm" onClick={() => window.open(`/public/verify?token=${encodeURIComponent(card.publicVerifyToken)}`, "_blank", "noopener,noreferrer")}>
              <ExternalLink size={13} /> Open Public Verify
            </Button>
            <Button size="sm" onClick={() => printHtmlDocument(buildIdCardPrintHtml(card), `IDCard-${card.cardNumber}`)}>
              <Printer size={13} /> Print Front &amp; Back PDF
            </Button>
          </>
        ) : undefined
      }
    >
      {isLoading || !card ? (
        <DocumentPreviewSkeleton />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 justify-items-center py-2">
          <div className="w-[260px] rounded-sm border border-border overflow-hidden bg-white text-slate-900 shadow-md flex flex-col justify-between">
            <div className="bg-gradient-to-r from-[#0a1128] to-blue-800 text-white p-3 text-center space-y-1">
              {card.issuerBrand.logoUrl && (
                <img src={resolveUploadUrl(card.issuerBrand.logoUrl)} alt="Logo" className="h-8 mx-auto object-contain bg-white p-1 rounded-sm" />
              )}
              <p className="text-[11px] font-black uppercase tracking-wide">{card.issuerBrand.companyName}</p>
            </div>
            <div className="p-4 text-center space-y-1.5">
              {card.holderPhotoUrl || card.employee.user.avatarUrl ? (
                <img src={resolveUploadUrl(card.holderPhotoUrl || card.employee.user.avatarUrl!)} alt={card.employee.user.fullName} className="w-20 h-20 rounded-sm object-cover mx-auto border-2 border-primary" />
              ) : (
                <div className="w-20 h-20 rounded-sm bg-slate-100 border-2 border-primary text-primary flex items-center justify-center mx-auto"><IdCard size={30} /></div>
              )}
              <p className="text-sm font-black">{card.employee.user.fullName}</p>
              <p className="text-xs font-bold text-primary uppercase">{card.designationLabel}</p>
              <div className="pt-2 border-t border-slate-200 text-[11px] space-y-0.5 text-left">
                <div className="flex justify-between"><span className="text-slate-500">Emp ID</span><strong className="font-mono">{card.employee.employeeCode}</strong></div>
                <div className="flex justify-between"><span className="text-slate-500">Card No</span><strong className="font-mono">{card.cardNumber}</strong></div>
                <div className="flex justify-between"><span className="text-slate-500">Branch</span><strong>{card.employee.branch.name}</strong></div>
                <div className="flex justify-between items-center"><span className="text-slate-500">Status</span><StatusBadge status={card.status} /></div>
              </div>
            </div>
            <div className="bg-[#0a1128] text-white text-[10px] font-extrabold text-center py-1.5 uppercase tracking-wider">
              {card.employee.employmentType.replaceAll("_", " ")} • v{card.versionNo}
            </div>
          </div>

          <div className="w-[260px] rounded-sm border border-border overflow-hidden bg-white text-slate-900 shadow-md flex flex-col justify-between">
            <div className="bg-[#0a1128] text-white p-2.5 text-center text-[11px] font-black uppercase tracking-wider">
              Scan To Verify Identity
            </div>
            <div className="p-4 flex flex-col items-center justify-between flex-1 gap-3 text-center text-xs">
              <div className="p-1.5 border-2 border-[#0a1128] rounded-sm bg-white">
                <img src={card.qrDataUrl} alt="ID QR" className="w-28 h-28" />
              </div>
              <p className="text-[10.5px] text-slate-600">
                Scan the QR code to confirm active employment and valid card status in real time.
              </p>
              <div className="w-full pt-2 border-t border-slate-200 text-[10.5px] text-slate-600">
                <p className="font-bold text-slate-900">{card.issuerBrand.addressLine || card.employee.branch.city}</p>
                {card.issuerBrand.supportPhone && <p>Helpline: {card.issuerBrand.supportPhone}</p>}
              </div>
            </div>
            <div className="bg-[#0a1128] text-white text-[10px] font-bold text-center py-1.5">
              {card.issuerBrand.websiteUrl || "Official Identity Card"}
            </div>
          </div>
        </div>
      )}
    </AppPopup>
  );
}
