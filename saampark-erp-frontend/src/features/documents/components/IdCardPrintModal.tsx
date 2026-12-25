"use client";

import { useQuery } from "@tanstack/react-query";
import { ExternalLink, IdCard, Pencil, Printer } from "lucide-react";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { escapeHtml, printHtmlDocument } from "@/common/utility/printHtml";
import { AppPopup } from "@/common/components/AppPopup";
import { DocumentPreviewSkeleton } from "@/common/components/Skeleton";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Button } from "@/common/components/ui/button";

interface CustomField {
  label: string;
  value: string;
  side: "FRONT" | "BACK";
}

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
  designTemplate?: {
    id: string;
    cardOrientation: "VERTICAL" | "HORIZONTAL";
    accentColorHex: string;
    frontThemeJson?: Record<string, unknown> | null;
    backThemeJson?: Record<string, unknown> | null;
  } | null;
  verifyUrl: string;
  qrDataUrl: string;
}

function resolveCardTheme(card: IdCardDetail) {
  const ft = (card.designTemplate?.frontThemeJson ?? {}) as Record<string, unknown>;
  const bt = (card.designTemplate?.backThemeJson ?? {}) as Record<string, unknown>;
  const customFields = Array.isArray(bt.customFields) ? (bt.customFields as CustomField[]) : [];

  return {
    isHorizontal: card.designTemplate?.cardOrientation === "HORIZONTAL",
    accent: card.designTemplate?.accentColorHex || card.issuerBrand.accentColorHex || "#0f2347",
    headerTitle: typeof ft.headerTitle === "string" && ft.headerTitle ? ft.headerTitle : card.issuerBrand.companyName,
    headerSubtitle: typeof ft.headerSubtitle === "string" ? ft.headerSubtitle : "",
    footerNote:
      typeof ft.footerNote === "string" && ft.footerNote
        ? ft.footerNote
        : `${card.employee.employmentType.replaceAll("_", " ")} • VERIFIED STAFF`,
    logoUrl:
      typeof ft.customLogoUrl === "string" && ft.customLogoUrl
        ? ft.customLogoUrl
        : card.issuerBrand.logoUrl || "",
    signatureImageUrl:
      typeof ft.signatureImageUrl === "string" && ft.signatureImageUrl
        ? ft.signatureImageUrl
        : card.issuerBrand.signatureImageUrl || "",
    authorizedSignatory:
      typeof ft.authorizedSignatory === "string" && ft.authorizedSignatory
        ? ft.authorizedSignatory
        : card.issuerBrand.authorizedSignatory || "",
    showBloodGroup: typeof ft.showBloodGroup === "boolean" ? ft.showBloodGroup : true,
    showDepartment: typeof ft.showDepartment === "boolean" ? ft.showDepartment : true,
    showValidUntil: typeof ft.showValidUntil === "boolean" ? ft.showValidUntil : true,
    showQrCode: typeof bt.showQrCode === "boolean" ? bt.showQrCode : true,
    backInstructions:
      typeof bt.backInstructions === "string" && bt.backInstructions
        ? bt.backInstructions
        : `This card is the property of ${card.issuerBrand.companyName}. Scan QR above to confirm live employment & active card validity.`,
    backAddress:
      typeof bt.backAddress === "string" && bt.backAddress
        ? bt.backAddress
        : card.issuerBrand.addressLine || card.employee.branch.city,
    emergencyHelpline:
      typeof bt.emergencyHelpline === "string" && bt.emergencyHelpline
        ? bt.emergencyHelpline
        : card.issuerBrand.supportPhone || "",
    frontCustom: customFields.filter((f) => f.side === "FRONT" && (f.label || f.value)),
    backCustom: customFields.filter((f) => f.side === "BACK" && (f.label || f.value)),
  };
}

function buildIdCardPrintHtml(card: IdCardDetail): string {
  const t = resolveCardTheme(card);
  const logoSrc = t.logoUrl ? resolveUploadUrl(t.logoUrl) : "";
  const photoSrc =
    card.holderPhotoUrl || card.employee.user.avatarUrl
      ? resolveUploadUrl(card.holderPhotoUrl || card.employee.user.avatarUrl!)
      : "";
  const sigSrc = t.signatureImageUrl ? resolveUploadUrl(t.signatureImageUrl) : "";
  const initials = card.employee.user.fullName.slice(0, 2).toUpperCase();
  const validStr = card.validUntil ? String(card.validUntil).slice(0, 10) : "";

  const cardWidth = t.isHorizontal ? "85.6mm" : "54mm";
  const cardHeight = t.isHorizontal ? "54mm" : "85.6mm";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Employee ID Card - ${escapeHtml(card.cardNumber)}</title>
<style>
  @page { size: A4 portrait; margin: 15mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #fff; color: #0f172a; font-variant-numeric: tabular-nums; font-feature-settings: "zero" 0, "tnum" 1; }
  .wrap { display: flex; gap: 14mm; justify-content: center; flex-wrap: wrap; padding-top: 10mm; }
  .card { width: ${cardWidth}; height: ${cardHeight}; border: 1px solid #cbd5e1; border-radius: 3.5mm; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; background: #fff; box-shadow: 0 2px 8px rgba(15,23,42,0.1); }
  .front-top { background: linear-gradient(135deg, #0a1128 0%, ${escapeHtml(t.accent)} 100%); color: #fff; padding: ${t.isHorizontal ? "2.5mm 3.5mm" : "3.5mm 3mm"}; text-align: ${t.isHorizontal ? "left" : "center"}; display: flex; align-items: center; justify-content: ${t.isHorizontal ? "space-between" : "center"}; flex-direction: ${t.isHorizontal ? "row" : "column"}; gap: 1.5mm; }
  .front-top img { height: ${t.isHorizontal ? "6.5mm" : "8mm"}; max-width: 30mm; object-fit: contain; background: #fff; padding: 0.8mm; border-radius: 1.2mm; }
  .co { font-size: ${t.isHorizontal ? "7pt" : "7.5pt"}; font-weight: 900; text-transform: uppercase; letter-spacing: 0.04em; line-height: 1.15; }
  .sub { font-size: 5.5pt; letter-spacing: 0.08em; opacity: 0.85; text-transform: uppercase; }
  .front-body { flex: 1; padding: ${t.isHorizontal ? "2.5mm 3.5mm" : "3mm"}; text-align: ${t.isHorizontal ? "left" : "center"}; display: flex; flex-direction: ${t.isHorizontal ? "row" : "column"}; align-items: center; justify-content: center; gap: ${t.isHorizontal ? "3mm" : "1.2mm"}; }
  .photo { width: ${t.isHorizontal ? "18mm" : "20mm"}; height: ${t.isHorizontal ? "21mm" : "20mm"}; border-radius: 2.2mm; object-fit: cover; border: 1.5px solid ${escapeHtml(t.accent)}; flex-shrink: 0; }
  .photo-fb { width: ${t.isHorizontal ? "18mm" : "20mm"}; height: ${t.isHorizontal ? "21mm" : "20mm"}; border-radius: 2.2mm; background: #e2e8f0; color: #0f2347; font-weight: 900; font-size: 13pt; display: flex; align-items: center; justify-content: center; border: 1.5px solid ${escapeHtml(t.accent)}; flex-shrink: 0; }
  .info { flex: 1; width: 100%; min-width: 0; }
  .name { font-size: ${t.isHorizontal ? "9.5pt" : "10pt"}; font-weight: 900; color: #0f172a; }
  .desig { font-size: 7pt; font-weight: 800; color: ${escapeHtml(t.accent)}; text-transform: uppercase; }
  .dept { font-size: 6pt; color: #64748b; }
  .meta { width: 100%; border-top: 1px solid #e2e8f0; padding-top: 1.2mm; margin-top: 1.2mm; font-size: 6.2pt; text-align: left; }
  .meta div { display: flex; justify-content: space-between; margin-bottom: 0.6mm; gap: 2mm; }
  .sig { display: flex; flex-direction: column; align-items: flex-end; margin-top: 1mm; }
  .sig img { height: 4.5mm; object-fit: contain; }
  .sig span { font-size: 5.2pt; color: #475569; border-top: 0.5px solid #94a3b8; padding: 0.3mm 1mm 0; }
  .front-foot { background: #0a1128; color: #fff; font-size: 5.8pt; font-weight: 800; text-align: center; padding: 1.4mm; letter-spacing: 0.06em; text-transform: uppercase; }
  .back-body { flex: 1; padding: 3mm; display: flex; flex-direction: ${t.isHorizontal ? "row" : "column"}; align-items: center; justify-content: space-between; text-align: ${t.isHorizontal ? "left" : "center"}; font-size: 6pt; color: #334155; gap: 2.5mm; }
  .qr { width: ${t.isHorizontal ? "22mm" : "24mm"}; height: ${t.isHorizontal ? "22mm" : "24mm"}; border: 1.5px solid #0f2347; padding: 1mm; background: #fff; flex-shrink: 0; }
  .rules { text-align: left; font-size: 5.8pt; color: #475569; line-height: 1.3; width: 100%; }
</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="front-top">
        ${logoSrc ? `<img src="${escapeHtml(logoSrc)}" alt="Logo" />` : ""}
        <div>
          <div class="co">${escapeHtml(t.headerTitle)}</div>
          ${t.headerSubtitle ? `<div class="sub">${escapeHtml(t.headerSubtitle)}</div>` : ""}
        </div>
      </div>
      <div class="front-body">
        ${photoSrc ? `<img src="${escapeHtml(photoSrc)}" class="photo" />` : `<div class="photo-fb">${escapeHtml(initials)}</div>`}
        <div class="info">
          <div class="name">${escapeHtml(card.employee.user.fullName)}</div>
          <div class="desig">${escapeHtml(card.designationLabel)}</div>
          ${t.showDepartment && card.departmentLabel ? `<div class="dept">${escapeHtml(card.departmentLabel)}</div>` : ""}
          <div class="meta">
            <div><span>Emp ID:</span><b>${escapeHtml(card.employee.employeeCode)}</b></div>
            <div><span>Card No:</span><b>${escapeHtml(card.cardNumber)}</b></div>
            <div><span>Branch:</span><b>${escapeHtml(card.employee.branch.name)}</b></div>
            ${t.showBloodGroup && card.bloodGroup ? `<div><span>Blood:</span><b>${escapeHtml(card.bloodGroup)}</b></div>` : ""}
            ${t.showValidUntil && validStr ? `<div><span>Valid Till:</span><b>${escapeHtml(validStr)}</b></div>` : ""}
            ${t.frontCustom.map((cf) => `<div><span>${escapeHtml(cf.label)}:</span><b>${escapeHtml(cf.value)}</b></div>`).join("")}
          </div>
          ${sigSrc || t.authorizedSignatory ? `<div class="sig">${sigSrc ? `<img src="${escapeHtml(sigSrc)}" />` : ""}<span>${escapeHtml(t.authorizedSignatory)}</span></div>` : ""}
        </div>
      </div>
      <div class="front-foot">${escapeHtml(t.footerNote)}</div>
    </div>

    <div class="card">
      <div class="front-top" style="padding:2mm;justify-content:center;"><div class="co">SCAN TO VERIFY IDENTITY</div></div>
      <div class="back-body">
        ${t.showQrCode ? `<img src="${card.qrDataUrl}" class="qr" />` : ""}
        <div style="flex:1;width:100%;display:flex;flex-direction:column;justify-content:space-between;gap:1.5mm;">
          <div style="font-size:6pt;font-weight:700;color:#0f2347;">${escapeHtml(card.cardNumber)} (v${card.versionNo})</div>
          <div class="rules">
            <div>${escapeHtml(t.backInstructions)}</div>
            ${card.emergencyPhone ? `<div style="margin-top:0.8mm;">Emergency Contact: <b>${escapeHtml(card.emergencyPhone)}</b></div>` : ""}
          </div>
          ${t.backCustom.length ? `<div class="meta">${t.backCustom.map((cf) => `<div><span>${escapeHtml(cf.label)}:</span><b>${escapeHtml(cf.value)}</b></div>`).join("")}</div>` : ""}
          <div style="border-top:1px solid #e2e8f0;padding-top:1.5mm;width:100%;font-size:5.8pt;color:#475569;">
            <div><b>${escapeHtml(t.backAddress)}</b></div>
            ${t.emergencyHelpline ? `<div>Tel: ${escapeHtml(t.emergencyHelpline)}</div>` : ""}
          </div>
        </div>
      </div>
      <div class="front-foot">${escapeHtml(card.issuerBrand.websiteUrl || "OFFICIAL IDENTITY CARD")}</div>
    </div>
  </div>
</body>
</html>`;
}

export function IdCardPrintModal({
  id,
  onClose,
  onEdit,
}: {
  id: string | null;
  onClose: () => void;
  onEdit?: (id: string) => void;
}) {
  const { data: card, isLoading } = useQuery({
    queryKey: ["doc-idcard-detail", id],
    enabled: Boolean(id),
    queryFn: async () => (await apiClient.get<IdCardDetail>(`/api/documents/id-cards/${id}`)).data,
  });

  const theme = card ? resolveCardTheme(card) : null;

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
            {onEdit && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const cid = card.id;
                  onClose();
                  onEdit(cid);
                }}
              >
                <Pencil size={13} /> Edit Design &amp; Details
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => window.open(`/public/verify?token=${encodeURIComponent(card.publicVerifyToken)}`, "_blank", "noopener,noreferrer")}
            >
              <ExternalLink size={13} /> Open Public Verify
            </Button>
            <Button size="sm" onClick={() => printHtmlDocument(buildIdCardPrintHtml(card), `IDCard-${card.cardNumber}`)}>
              <Printer size={13} /> Print Front &amp; Back PDF
            </Button>
          </>
        ) : undefined
      }
    >
      {isLoading || !card || !theme ? (
        <DocumentPreviewSkeleton />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 justify-items-center py-2">
          {/* FRONT */}
          <div
            className={`${theme.isHorizontal ? "w-[330px]" : "w-[260px]"} rounded-xl border border-border overflow-hidden bg-white text-slate-900 shadow-md flex flex-col justify-between`}
          >
            <div
              className="text-white p-3"
              style={{ background: `linear-gradient(135deg, #0a1128 0%, ${theme.accent} 100%)` }}
            >
              <div className={`flex items-center ${theme.isHorizontal ? "justify-between text-left gap-2" : "flex-col text-center gap-1"}`}>
                {theme.logoUrl && (
                  <img src={resolveUploadUrl(theme.logoUrl)} alt="Logo" className="h-8 object-contain bg-white p-1 rounded-sm" />
                )}
                <div>
                  <p className="text-[11px] font-black uppercase tracking-wide">{theme.headerTitle}</p>
                  {theme.headerSubtitle && <p className="text-[9px] uppercase tracking-widest opacity-85">{theme.headerSubtitle}</p>}
                </div>
              </div>
            </div>
            <div className={`p-4 flex ${theme.isHorizontal ? "flex-row items-center gap-3 text-left" : "flex-col items-center text-center gap-1.5"}`}>
              {card.holderPhotoUrl || card.employee.user.avatarUrl ? (
                <img
                  src={resolveUploadUrl(card.holderPhotoUrl || card.employee.user.avatarUrl!)}
                  alt={card.employee.user.fullName}
                  className="w-20 h-20 rounded-sm object-cover shrink-0 border-2"
                  style={{ borderColor: theme.accent }}
                />
              ) : (
                <div
                  className="w-20 h-20 rounded-sm bg-slate-100 border-2 flex items-center justify-center shrink-0"
                  style={{ borderColor: theme.accent, color: theme.accent }}
                >
                  <IdCard size={30} />
                </div>
              )}
              <div className="flex-1 min-w-0 w-full space-y-1">
                <p className="text-sm font-black truncate">{card.employee.user.fullName}</p>
                <p className="text-xs font-bold uppercase truncate" style={{ color: theme.accent }}>{card.designationLabel}</p>
                {theme.showDepartment && card.departmentLabel && (
                  <p className="text-[11px] text-slate-500 truncate">{card.departmentLabel}</p>
                )}
                <div className="pt-2 border-t border-slate-200 text-[11px] space-y-0.5 text-left">
                  <div className="flex justify-between"><span className="text-slate-500">Emp ID</span><strong className="font-mono">{card.employee.employeeCode}</strong></div>
                  <div className="flex justify-between"><span className="text-slate-500">Card No</span><strong className="font-mono">{card.cardNumber}</strong></div>
                  <div className="flex justify-between"><span className="text-slate-500">Branch</span><strong>{card.employee.branch.name}</strong></div>
                  {theme.showBloodGroup && card.bloodGroup && (
                    <div className="flex justify-between"><span className="text-slate-500">Blood</span><strong>{card.bloodGroup}</strong></div>
                  )}
                  {theme.showValidUntil && card.validUntil && (
                    <div className="flex justify-between"><span className="text-slate-500">Valid Till</span><strong>{String(card.validUntil).slice(0, 10)}</strong></div>
                  )}
                  {theme.frontCustom.map((cf, i) => (
                    <div key={i} className="flex justify-between gap-2">
                      <span className="text-slate-500 truncate">{cf.label}</span>
                      <strong className="truncate">{cf.value}</strong>
                    </div>
                  ))}
                  <div className="flex justify-between items-center"><span className="text-slate-500">Status</span><StatusBadge status={card.status} /></div>
                </div>
                {(theme.signatureImageUrl || theme.authorizedSignatory) && (
                  <div className="pt-1 flex flex-col items-end">
                    {theme.signatureImageUrl && <img src={resolveUploadUrl(theme.signatureImageUrl)} alt="Signature" className="h-5 object-contain" />}
                    <span className="text-[9px] text-slate-500 border-t border-slate-300 px-1">{theme.authorizedSignatory}</span>
                  </div>
                )}
              </div>
            </div>
            <div className="bg-[#0a1128] text-white text-[10px] font-extrabold text-center py-1.5 uppercase tracking-wider">
              {theme.footerNote} • v{card.versionNo}
            </div>
          </div>

          {/* BACK */}
          <div
            className={`${theme.isHorizontal ? "w-[330px]" : "w-[260px]"} rounded-xl border border-border overflow-hidden bg-white text-slate-900 shadow-md flex flex-col justify-between`}
          >
            <div
              className="text-white p-2.5 text-center text-[11px] font-black uppercase tracking-wider"
              style={{ background: `linear-gradient(135deg, #0a1128 0%, ${theme.accent} 100%)` }}
            >
              Scan To Verify Identity
            </div>
            <div className={`p-4 flex ${theme.isHorizontal ? "flex-row items-center gap-3 text-left" : "flex-col items-center justify-between text-center gap-3"} flex-1 text-xs`}>
              {theme.showQrCode && (
                <div className="p-1.5 border-2 border-[#0a1128] rounded-sm bg-white shrink-0">
                  <img src={card.qrDataUrl} alt="ID QR" className="w-24 h-24" />
                </div>
              )}
              <div className="flex-1 space-y-2 w-full">
                <p className="text-[10.5px] text-slate-600">{theme.backInstructions}</p>
                {card.emergencyPhone && (
                  <p className="text-[10.5px] text-slate-700">Emergency: <strong>{card.emergencyPhone}</strong></p>
                )}
                {theme.backCustom.length > 0 && (
                  <div className="pt-1 border-t border-slate-200 text-[10.5px] space-y-0.5 text-left">
                    {theme.backCustom.map((cf, i) => (
                      <div key={i} className="flex justify-between gap-2">
                        <span className="text-slate-500">{cf.label}</span>
                        <strong>{cf.value}</strong>
                      </div>
                    ))}
                  </div>
                )}
                <div className="w-full pt-2 border-t border-slate-200 text-[10.5px] text-slate-600">
                  <p className="font-bold text-slate-900">{theme.backAddress}</p>
                  {theme.emergencyHelpline && <p>Helpline: {theme.emergencyHelpline}</p>}
                </div>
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
