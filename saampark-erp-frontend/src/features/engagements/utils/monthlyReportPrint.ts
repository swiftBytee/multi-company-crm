import { escapeHtml, printHtmlDocument } from "@/common/utility/printHtml";
import type { EngagementRecord, ServiceCycleItem } from "../hooks/useEngagements";

export function printClientMonthlyDeliveryReport(
  eng: EngagementRecord,
  cycle: ServiceCycleItem,
  companyName = "Saampark Technology & Research Private Limited"
) {
  const deliverables = cycle.deliverables ?? [];
  const totalTarget = deliverables.reduce((s, d) => s + d.targetCount, 0);
  const totalDone = deliverables.reduce((s, d) => s + Math.min(d.completedCount, d.targetCount), 0);
  const pct = totalTarget > 0 ? Math.round((totalDone / totalTarget) * 100) : 0;

  const rowsHtml = deliverables
    .map((d, idx) => {
      const rem = Math.max(0, d.targetCount - d.completedCount);
      const links = (d.logs ?? []).map((lg) => lg.proofUrl).filter(Boolean) as string[];
      const proofCell =
        links.length > 0
          ? links
              .map(
                (u, i) =>
                  `<div style="margin-bottom:2px;"><a href="${escapeHtml(u)}" style="color:#1d4ed8;text-decoration:none;font-size:9.5px;word-break:break-all;">Proof #${i + 1}: ${escapeHtml(u)}</a></div>`
              )
              .join("")
          : `<span style="color:#94a3b8;">—</span>`;

      const statusBg = d.status === "COMPLETED" ? "#dcfce7" : d.status === "IN_PROGRESS" ? "#dbeafe" : "#f1f5f9";
      const statusClr = d.status === "COMPLETED" ? "#166534" : d.status === "IN_PROGRESS" ? "#1e40af" : "#475569";

      return `<tr>
        <td style="text-align:center;color:#64748b;">${idx + 1}</td>
        <td>
          <div style="font-weight:700;color:#0f172a;">${escapeHtml(d.title)}</div>
          ${d.assignedToUser ? `<div style="font-size:9.5px;color:#64748b;">Owner: ${escapeHtml(d.assignedToUser.fullName)}</div>` : ""}
        </td>
        <td style="text-align:center;font-weight:700;">${d.targetCount} ${escapeHtml(d.unitLabel)}</td>
        <td style="text-align:center;font-weight:800;color:#047857;">${d.completedCount}</td>
        <td style="text-align:center;font-weight:700;color:${rem > 0 ? "#dc2626" : "#64748b"};">${rem}</td>
        <td style="text-align:center;"><span style="background:${statusBg};color:${statusClr};padding:2px 7px;border-radius:3px;font-size:9px;font-weight:800;">${escapeHtml(d.status)}</span></td>
        <td>${proofCell}</td>
      </tr>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Delivery Report - ${escapeHtml(eng.client.companyName)} - ${escapeHtml(cycle.cycleLabel)}</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.45; }
  .banner { background: linear-gradient(135deg, #0f2347 0%, #1d4ed8 100%); color: #fff; padding: 18px 20px; border-radius: 6px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
  .banner h1 { font-size: 18px; font-weight: 900; letter-spacing: 0.03em; }
  .banner p { font-size: 10.5px; opacity: 0.9; margin-top: 2px; }
  .pill { background: rgba(255,255,255,0.18); padding: 4px 10px; border-radius: 4px; font-size: 10px; font-weight: 800; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
  .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; background: #f8fafc; }
  .kpi .lbl { font-size: 9px; font-weight: 800; text-transform: uppercase; color: #64748b; }
  .kpi .val { font-size: 16px; font-weight: 900; color: #0f2347; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1; }
  thead th { background: #0f2347; color: #fff; font-size: 9.5px; text-transform: uppercase; padding: 8px 8px; text-align: left; }
  tbody td { padding: 8px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  .footer { margin-top: 16px; padding-top: 10px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; font-size: 9.5px; color: #64748b; }
</style>
</head>
<body>
  <div class="banner">
    <div>
      <p style="text-transform:uppercase;font-weight:800;letter-spacing:0.12em;font-size:9.5px;color:#93c5fd;">${escapeHtml(companyName)}</p>
      <h1>Monthly Service Delivery Report</h1>
      <p>${escapeHtml(eng.client.companyName)} • ${escapeHtml(eng.service.name)}${eng.plan ? ` (${escapeHtml(eng.plan.name)})` : ""}</p>
    </div>
    <div style="text-align:right;">
      <div class="pill">${escapeHtml(cycle.cycleLabel)}</div>
      <p style="font-size:9.5px;margin-top:4px;">${escapeHtml(String(cycle.periodStart).slice(0, 10))} → ${escapeHtml(String(cycle.periodEnd).slice(0, 10))}</p>
    </div>
  </div>
  <div class="grid">
    <div class="kpi"><div class="lbl">Engagement Ref</div><div class="val" style="font-size:13px;">${escapeHtml(eng.engagementCode)}</div></div>
    <div class="kpi"><div class="lbl">Cycle Completion</div><div class="val" style="color:#047857;">${pct}%</div></div>
    <div class="kpi"><div class="lbl">Units Delivered</div><div class="val">${totalDone} / ${totalTarget}</div></div>
    <div class="kpi"><div class="lbl">Cycle Status</div><div class="val" style="font-size:13px;">${cycle.commissionVerification?.isVerified ? "VERIFIED" : "IN PROGRESS"}</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:28px;text-align:center;">#</th>
        <th>Deliverable Commitment</th>
        <th style="text-align:center;">Committed</th>
        <th style="text-align:center;">Done</th>
        <th style="text-align:center;">Left</th>
        <th style="text-align:center;">Status</th>
        <th>Live Proof Links</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="7" style="text-align:center;padding:16px;color:#64748b;">No deliverables configured in this cycle.</td></tr>'}
    </tbody>
  </table>
  <div class="footer">
    <span>Generated on ${new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</span>
    <span>Prepared by ${escapeHtml(companyName)}</span>
  </div>
</body>
</html>`;

  printHtmlDocument(html, `Delivery-Report-${eng.engagementCode}-${cycle.cycleLabel}`);
}
