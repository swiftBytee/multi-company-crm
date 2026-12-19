"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Ban, Copy, ExternalLink, Plus } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";

export function DocumentsIndex() {
  const qc = useQueryClient();
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const [tab, setTab] = React.useState("id-cards");

  const { data: idCards = [] } = useQuery({ queryKey: ["doc-id-cards"], queryFn: async () => (await apiClient.get<Array<{ id: string; cardNumber: string; versionNo: number; status: string; publicVerifyToken: string; issuedAt: string; employee: { employeeCode: string; employmentType: string; user: { fullName: string } } }>>("/api/documents/id-cards")).data });
  const { data: certs = [] } = useQuery({ queryKey: ["doc-certs"], queryFn: async () => (await apiClient.get<Array<{ id: string; certificateNo: string; certificateTitle: string; awardedForSummary: string; status: string; publicVerifyToken: string; client: { companyName: string } }>>("/api/documents/certificates")).data });
  const { data: letters = [] } = useQuery({ queryKey: ["doc-letters"], queryFn: async () => (await apiClient.get<Array<{ id: string; letterNo: string; letterType: string; recipientName: string; subject: string; publicVerifyToken: string; issuedDate: string }>>("/api/documents/letters")).data });
  const { data: qrLogs = [] } = useQuery({ queryKey: ["doc-qr-logs"], queryFn: async () => (await apiClient.get<Array<{ id: string; scanResult: string; scannedAt: string; ipAddress: string | null; qrDocument: { docType: string; documentNumber: string; holderName: string } }>>("/api/documents/qr-logs")).data });
  const { data: employees = [] } = useQuery({ queryKey: ["hr-employees"], queryFn: async () => (await apiClient.get<Array<{ id: string; employeeCode: string; employmentType: string; user: { fullName: string } }>>("/api/hr/employees")).data });
  const { data: clients = [] } = useQuery({ queryKey: ["erp-clients", null], queryFn: async () => (await apiClient.get<Array<{ id: string; companyName: string; clientCode: string }>>("/api/crm/clients")).data });
  const { data: branches = [] } = useQuery({ queryKey: ["topbar-branches"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>("/api/org/branches")).data });

  const [modal, setModal] = React.useState<"id" | "cert" | "letter" | null>(null);
  const [empId, setEmpId] = React.useState("");
  const [allowOverride, setAllowOverride] = React.useState(false);
  const [clientId, setClientId] = React.useState("");
  const [certTitle, setCertTitle] = React.useState("Certificate of Digital Excellence");
  const [certSummary, setCertSummary] = React.useState("Custom ERP & Web Platform Launch");
  const [ltrType, setLtrType] = React.useState("OFFER_LETTER");
  const [ltrName, setLtrName] = React.useState("");
  const [ltrSubject, setLtrSubject] = React.useState("");
  const [ltrBody, setLtrBody] = React.useState("<p>Official letter content.</p>");

  const issueIdMut = useMutation({
    mutationFn: async () => apiClient.post("/api/documents/id-cards/issue", { employeeId: empId, allowNonFullTimeOverride: allowOverride }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["doc-id-cards"] }); toast.success("Employee ID card issued & QR registered"); setModal(null); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });
  const revokeIdMut = useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/documents/id-cards/${id}/revoke`, { reason: "Revoked by Admin" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["doc-id-cards"] }); toast.success("ID card & live QR revoked"); },
  });
  const issueCertMut = useMutation({
    mutationFn: async () => apiClient.post("/api/documents/certificates/issue", { clientId, certificateTitle: certTitle, awardedForSummary: certSummary }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["doc-certs"] }); toast.success("Client showcase certificate issued"); setModal(null); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });
  const issueLtrMut = useMutation({
    mutationFn: async () => apiClient.post("/api/documents/letters", { branchId: activeBranchId || branches[0]?.id, letterType: ltrType, recipientType: "EMPLOYEE", recipientId: empId || "00000000-0000-4000-8000-000000000000", recipientName: ltrName, subject: ltrSubject, bodyHtml: ltrBody }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["doc-letters"] }); toast.success("Official letter issued & QR registered"); setModal(null); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const openVerify = (token: string) => window.open(`/public/verify?token=${encodeURIComponent(token)}`, "_blank", "noopener,noreferrer");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Award size={18} className="text-primary" /> ID Cards, Showcase Certificates &amp; QR Verification</h1>
          <p className="text-xs text-muted-foreground">Full-Time employee ID cards, client showcase certificates with embeddable badges, official letters &amp; scan logs.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => setModal("letter")}><Plus size={13} /> Letter</Button>
          <Button variant="secondary" size="sm" onClick={() => setModal("cert")}><Plus size={13} /> Client Certificate</Button>
          <Button size="sm" onClick={() => setModal("id")}><Plus size={13} /> Issue ID Card</Button>
        </div>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "id-cards", label: `Employee ID Cards (${idCards.length})` },
          { id: "certs", label: `Client Certificates (${certs.length})` },
          { id: "letters", label: `Official Letters (${letters.length})` },
          { id: "logs", label: `QR Scan Audit (${qrLogs.length})` },
        ]}
      />

      {tab === "id-cards" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {idCards.map((c) => (
            <div key={c.id} className="card-3d p-4 space-y-2.5 text-xs">
              <div className="flex justify-between items-start">
                <div><p className="font-extrabold text-sm">{c.employee.user.fullName}</p><p className="font-mono text-muted-foreground">{c.cardNumber} • v{c.versionNo} • {c.employee.employmentType}</p></div>
                <StatusBadge status={c.status} />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-border">
                <Button size="sm" variant="secondary" onClick={() => openVerify(c.publicVerifyToken)}><ExternalLink size={12} /> Verify QR</Button>
                {c.status === "ACTIVE" && <Button size="sm" variant="danger" onClick={() => revokeIdMut.mutate(c.id)}><Ban size={12} /> Revoke</Button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "certs" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {certs.map((c) => (
            <div key={c.id} className="card-3d p-4 space-y-2 text-xs">
              <div className="flex justify-between items-start">
                <div><p className="font-mono font-bold text-primary">{c.certificateNo}</p><p className="font-extrabold text-sm">{c.certificateTitle}</p><p className="text-muted-foreground">{c.client.companyName} — {c.awardedForSummary}</p></div>
                <StatusBadge status={c.status} />
              </div>
              <div className="flex gap-2 pt-2 border-t border-border">
                <Button size="sm" variant="secondary" onClick={() => openVerify(c.publicVerifyToken)}><ExternalLink size={12} /> Public Verify</Button>
                <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard?.writeText(`<a href="${window.location.origin}/public/verify?token=${c.publicVerifyToken}" target="_blank">Verified by Saampark (${c.certificateNo})</a>`); toast.success("Website HTML badge copied!"); }}><Copy size={12} /> Copy Badge HTML</Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "letters" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Letter No</th><th className="p-2.5 text-left">Type / Recipient</th><th className="p-2.5 text-left">Subject</th><th className="p-2.5 text-right">Verify</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {letters.map((l) => (
                <tr key={l.id}>
                  <td className="p-2.5 font-mono font-bold">{l.letterNo}</td>
                  <td className="p-2.5"><Badge tone="blue">{l.letterType}</Badge> <span className="ml-1 font-semibold">{l.recipientName}</span></td>
                  <td className="p-2.5">{l.subject}</td>
                  <td className="p-2.5 text-right"><Button size="sm" variant="secondary" onClick={() => openVerify(l.publicVerifyToken)}>Verify QR</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "logs" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Time</th><th className="p-2.5 text-left">Document</th><th className="p-2.5 text-left">Holder</th><th className="p-2.5 text-center">Scan Result</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {qrLogs.map((l) => (
                <tr key={l.id}><td className="p-2.5 font-mono text-[11px]">{new Date(l.scannedAt).toLocaleString()}</td><td className="p-2.5 font-mono font-bold">{l.qrDocument.docType} • {l.qrDocument.documentNumber}</td><td className="p-2.5">{l.qrDocument.holderName}</td><td className="p-2.5 text-center"><Badge tone={l.scanResult === "VALID" ? "emerald" : "rose"}>{l.scanResult}</Badge></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AppPopup visible={modal === "id"} onClose={() => setModal(null)} title="Issue Full-Time Employee ID Card" size="sm" footer={<><Button onClick={() => issueIdMut.mutate()} isLoading={issueIdMut.isPending}>Issue &amp; Generate QR</Button><Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Employee (Strictly FULL_TIME by default)</Label><SearchableSelect options={employees.map((e) => ({ value: e.id, label: e.user.fullName, badge: e.employmentType, subtitle: e.employeeCode }))} value={empId} onChange={setEmpId} placeholder="Search employee..." /></div>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer"><input type="checkbox" checked={allowOverride} onChange={(e) => setAllowOverride(e.target.checked)} className="accent-primary" /><span>Explicit Admin Override for Non-Full-Time</span></label>
        </div>
      </AppPopup>

      <AppPopup visible={modal === "cert"} onClose={() => setModal(null)} title="Issue Client Showcase Certificate" size="md" footer={<><Button onClick={() => issueCertMut.mutate()} isLoading={issueCertMut.isPending}>Issue Certificate</Button><Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Client</Label><SearchableSelect options={clients.map((c) => ({ value: c.id, label: c.companyName, badge: c.clientCode }))} value={clientId} onChange={setClientId} placeholder="Search client..." /></div>
          <div><Label required>Certificate Title</Label><Input value={certTitle} onChange={(e) => setCertTitle(e.target.value)} /></div>
          <div><Label required>Awarded For Summary</Label><Input value={certSummary} onChange={(e) => setCertSummary(e.target.value)} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={modal === "letter"} onClose={() => setModal(null)} title="Issue Official Letter" size="md" footer={<><Button onClick={() => issueLtrMut.mutate()} isLoading={issueLtrMut.isPending}>Issue Letter</Button><Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label>Letter Type</Label><SearchableSelect isClearable={false} value={ltrType} onChange={setLtrType} options={["OFFER_LETTER", "APPOINTMENT_LETTER", "EXPERIENCE_LETTER", "RELIEVING_LETTER", "NOC_LETTER", "CUSTOM"].map((t) => ({ value: t, label: t.replaceAll("_", " ") }))} /></div>
          <div><Label required>Recipient Name</Label><Input value={ltrName} onChange={(e) => setLtrName(e.target.value)} /></div>
          <div><Label required>Subject</Label><Input value={ltrSubject} onChange={(e) => setLtrSubject(e.target.value)} /></div>
          <div><Label required>Body HTML</Label><Textarea value={ltrBody} onChange={(e) => setLtrBody(e.target.value)} /></div>
        </div>
      </AppPopup>
    </div>
  );
}
