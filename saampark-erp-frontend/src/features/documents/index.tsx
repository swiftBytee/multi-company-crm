"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Ban, Copy, ExternalLink, Pencil, Plus, Printer } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { DataTable } from "@/common/components/DataTable";
import { PaginationBar } from "@/common/components/PaginationBar";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { RowActions } from "@/common/components/RowActions";
import { Tabs } from "@/common/components/Tabs";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect, type SearchableOption } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";
import { useConfirm } from "@/common/hooks/useConfirm";
import { useTenantStore } from "@/store/useTenantStore";
import { useBillableSources } from "@/features/invoices/hooks/useInvoices";
import dynamic from "next/dynamic";

const CertificatePrintModal = dynamic(
  () => import("./components/CertificatePrintModal").then((m) => m.CertificatePrintModal),
  { ssr: false }
);
const IdCardPrintModal = dynamic(
  () => import("./components/IdCardPrintModal").then((m) => m.IdCardPrintModal),
  { ssr: false }
);
const IdCardStudioModal = dynamic(
  () => import("./components/IdCardStudioModal").then((m) => m.IdCardStudioModal),
  { ssr: false }
);
const LetterPrintModal = dynamic(
  () => import("./components/LetterPrintModal").then((m) => m.LetterPrintModal),
  { ssr: false }
);

interface ClientCertRow {
  id: string;
  certificateNo: string;
  certificateTitle: string;
  recipientName: string;
  awardedForSummary: string;
  issuedDate: string;
  validUntil: string | null;
  status: string;
  publicVerifyToken: string;
  client: { id: string; clientCode?: string; companyName: string };
  linkedProject?: { id: string; projectCode: string; title: string } | null;
  linkedEngagement?: { id: string; engagementCode: string; service: { name: string }; plan?: { name: string } | null } | null;
}

export function DocumentsIndex() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const [tab, setTab] = useState("certs");
  const [printCertId, setPrintCertId] = useState<string | null>(null);
  const [printIdCardId, setPrintIdCardId] = useState<string | null>(null);
  const [idStudioOpen, setIdStudioOpen] = useState(false);
  const [editIdCardId, setEditIdCardId] = useState<string | null>(null);
  const [printLetterId, setPrintLetterId] = useState<string | null>(null);

  const certTbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "issuedDate" });
  const idTbl = useServerTableState({ defaultLimit: 12 });
  const letterTbl = useServerTableState({ defaultLimit: 15 });
  const qrTbl = useServerTableState({ defaultLimit: 15 });
  const { data: idCardsRes, isFetching: fetchingIds } = usePaginatedApi<{ id: string; cardNumber: string; versionNo: number; status: string; publicVerifyToken: string; issuedAt: string; employee: { employeeCode: string; employmentType: string; user: { fullName: string } } }>(["doc-id-cards"], "/api/documents/id-cards", idTbl.queryParams);
  const { data: certsRes, isLoading: loadingCerts, isFetching: fetchingCerts } = usePaginatedApi<ClientCertRow>(["doc-certs"], "/api/documents/certificates", certTbl.queryParams);
  const { data: lettersRes, isFetching: fetchingLetters } = usePaginatedApi<{ id: string; letterNo: string; letterType: string; recipientName: string; subject: string; publicVerifyToken: string; issuedDate: string }>(["doc-letters"], "/api/documents/letters", letterTbl.queryParams);
  const { data: qrLogsRes, isFetching: fetchingQr } = usePaginatedApi<{ id: string; scanResult: string; scannedAt: string; ipAddress: string | null; qrDocument: { docType: string; documentNumber: string; holderName: string } }>(["doc-qr-logs"], "/api/documents/qr-logs", qrTbl.queryParams);
  const idCards = idCardsRes?.items ?? [];
  const certs = certsRes?.items ?? [];
  const letters = lettersRes?.items ?? [];
  const qrLogs = qrLogsRes?.items ?? [];
  const { data: employees = [] } = useQuery({ queryKey: ["hr-employees", "all"], queryFn: async () => (await apiClient.get<Array<{ id: string; employeeCode: string; employmentType: string; user: { fullName: string } }>>("/api/hr/employees", { all: "true" })).data });
  const { data: clients = [] } = useQuery({ queryKey: ["erp-clients", "all"], queryFn: async () => (await apiClient.get<Array<{ id: string; companyName: string; clientCode: string }>>("/api/crm/clients", { all: "true" })).data });
  const { data: branches = [] } = useQuery({ queryKey: ["topbar-branches", "all"], queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>("/api/org/branches", { all: "true" })).data });

  const [modal, setModal] = useState<"id" | "cert" | "letter" | null>(null);
  const [empId, setEmpId] = useState("");
  const [allowOverride, setAllowOverride] = useState(false);

  // Real Client Purchase Certificate form state
  const [clientId, setClientId] = useState("");
  const [selectedPurchaseKey, setSelectedPurchaseKey] = useState("");
  const [projectId, setProjectId] = useState("");
  const [engagementId, setEngagementId] = useState("");
  const [certTitle, setCertTitle] = useState("Certificate of Service & Product Delivery");
  const [certSummary, setCertSummary] = useState("");
  const [certValidUntil, setCertValidUntil] = useState("");

  const [ltrType, setLtrType] = useState("OFFER_LETTER");
  const [ltrName, setLtrName] = useState("");
  const [ltrSubject, setLtrSubject] = useState("");
  const [ltrBody, setLtrBody] = useState("<p>Official letter content.</p>");

  const { data: clientPurchases } = useBillableSources(modal === "cert" && clientId ? clientId : null);

  const purchasedOptions = useMemo<SearchableOption[]>(() => {
    if (!clientPurchases) return [];
    const projs: SearchableOption[] = clientPurchases.projects.map((p) => ({
      value: `PRJ:${p.id}`,
      label: p.title,
      badge: `Project ${p.projectCode}`,
      subtitle: `Status: ${p.status}`,
    }));
    const engs: SearchableOption[] = clientPurchases.engagements.map((e) => ({
      value: `ENG:${e.id}`,
      label: `${e.service.name}${e.plan ? ` — ${e.plan.name}` : ""}`,
      badge: `Sub ${e.engagementCode}`,
      subtitle: `${e.billingType} Subscription`,
    }));
    const legals: SearchableOption[] = clientPurchases.legalRecords.map((l) => ({
      value: `LGL:${l.id}`,
      label: l.title,
      badge: `Legal ${l.recordCode}`,
      subtitle: `${l.category.name} • ${l.status}`,
    }));
    return [...projs, ...engs, ...legals];
  }, [clientPurchases]);

  const handleSelectPurchase = (val: string) => {
    setSelectedPurchaseKey(val);
    setProjectId("");
    setEngagementId("");
    if (!val || !clientPurchases) return;
    if (val.startsWith("PRJ:")) {
      const id = val.slice(4);
      const p = clientPurchases.projects.find((x) => x.id === id);
      if (p) {
        setProjectId(p.id);
        setCertTitle("Certificate of Project Delivery & Authenticity");
        setCertSummary(`${p.title} (${p.projectCode})`);
      }
    } else if (val.startsWith("ENG:")) {
      const id = val.slice(4);
      const e = clientPurchases.engagements.find((x) => x.id === id);
      if (e) {
        setEngagementId(e.id);
        setCertTitle("Certificate of Active Service & Partnership");
        setCertSummary(`${e.service.name}${e.plan ? ` — ${e.plan.name}` : ""} (${e.engagementCode})`);
      }
    } else if (val.startsWith("LGL:")) {
      const id = val.slice(4);
      const l = clientPurchases.legalRecords.find((x) => x.id === id);
      if (l) {
        setCertTitle("Certificate of Compliance & Filing Completion");
        setCertSummary(`${l.title} — ${l.category.name} (${l.recordCode})`);
      }
    }
  };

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
    mutationFn: async () =>
      (
        await apiClient.post<{ id: string }>("/api/documents/certificates/issue", {
          clientId,
          projectId: projectId || null,
          engagementId: engagementId || null,
          certificateTitle: certTitle.trim(),
          awardedForSummary: certSummary.trim(),
          validUntil: certValidUntil || null,
        })
      ).data,
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["doc-certs"] });
      toast.success("Official client certificate issued with live QR!");
      setModal(null);
      setClientId("");
      setSelectedPurchaseKey("");
      setProjectId("");
      setEngagementId("");
      setCertSummary("");
      setCertValidUntil("");
      if (created?.id) setPrintCertId(created.id);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });
  const revokeCertMut = useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/documents/certificates/${id}/revoke`, { reason: "Revoked by Admin" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["doc-certs"] }); toast.success("Certificate revoked"); },
  });
  const issueLtrMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/documents/letters", {
        branchId: activeBranchId || branches[0]?.id,
        letterType: ltrType,
        recipientType: "EMPLOYEE",
        recipientId: empId || "00000000-0000-4000-8000-000000000000",
        recipientName: ltrName,
        subject: ltrSubject,
        bodyHtml: ltrBody,
      }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["doc-letters"] }); toast.success("Official letter issued & QR registered"); setModal(null); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const openVerify = (token: string) => window.open(`/public/verify?token=${encodeURIComponent(token)}`, "_blank", "noopener,noreferrer");

  const certColumns = useMemo<ColumnDef<ClientCertRow>[]>(
    () => [
      {
        accessorKey: "certificateNo",
        header: "Certificate",
        cell: ({ row }) => (
          <div>
            <p className="font-mono font-bold text-primary">{row.original.certificateNo}</p>
            <p className="text-[11px] font-semibold text-foreground">{row.original.certificateTitle}</p>
          </div>
        ),
      },
      {
        id: "client",
        header: "Client",
        cell: ({ row }) => (
          <div>
            <p className="font-bold">{row.original.client.companyName}</p>
            {row.original.client.clientCode && <p className="text-[10.5px] font-mono text-muted-foreground">{row.original.client.clientCode}</p>}
          </div>
        ),
      },
      {
        id: "purchased",
        header: "Purchased Service / Product",
        cell: ({ row }) => (
          <div className="space-y-0.5 max-w-xs">
            <p className="font-semibold text-foreground">{row.original.awardedForSummary}</p>
            {row.original.linkedProject && <Badge tone="blue">Project {row.original.linkedProject.projectCode}</Badge>}
            {row.original.linkedEngagement && <Badge tone="purple">Sub {row.original.linkedEngagement.engagementCode}</Badge>}
          </div>
        ),
      },
      {
        accessorKey: "issuedDate",
        header: "Issued / Valid Until",
        cell: ({ row }) => (
          <div className="font-mono text-[11px]">
            <p>{String(row.original.issuedDate).slice(0, 10)}</p>
            <p className="text-muted-foreground">{row.original.validUntil ? `Until ${String(row.original.validUntil).slice(0, 10)}` : "Lifetime"}</p>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <RowActions
            extraActions={[
              {
                label: "Print",
                title: "Open Decorated Printable Certificate + QR",
                icon: <Printer size={14} className="text-primary" />,
                onClick: () => setPrintCertId(row.original.id),
              },
              {
                label: "Verify",
                title: "Open Public QR Verification Page",
                icon: <ExternalLink size={14} className="text-emerald-600" />,
                onClick: () => openVerify(row.original.publicVerifyToken),
              },
              {
                label: "Badge",
                title: "Copy Website Verification Badge HTML",
                icon: <Copy size={13} className="text-indigo-600" />,
                onClick: () => {
                  navigator.clipboard?.writeText(
                    `<a href="${window.location.origin}/public/verify?token=${row.original.publicVerifyToken}" target="_blank">Verified by Saampark (${row.original.certificateNo})</a>`
                  );
                  toast.success("Website HTML badge copied!");
                },
              },
              ...(row.original.status === "ACTIVE"
                ? [
                    {
                      label: "Revoke",
                      title: "Revoke Certificate",
                      icon: <Ban size={13} className="text-danger" />,
                      onClick: async () => {
                        const ok = await confirm({
                          title: `Revoke Certificate ${row.original.certificateNo}?`,
                          message: "Scanning the QR code will immediately display REVOKED.",
                          confirmLabel: "Revoke",
                        });
                        if (ok) revokeCertMut.mutate(row.original.id);
                      },
                    },
                  ]
                : []),
            ]}
          />
        ),
      },
    ],
    [confirm, revokeCertMut]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <Award size={18} className="text-primary" /> ID Cards, Client Certificates &amp; QR Verification
          </h1>
          <p className="text-xs text-muted-foreground">
            Issue decorated, printable QR-verified certificates for client-purchased products &amp; services, Full-Time ID cards, and official letters.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => setModal("letter")}><Plus size={13} /> Letter</Button>
          <Button variant="secondary" size="sm" onClick={() => { setEditIdCardId(null); setIdStudioOpen(true); }}><Plus size={13} /> Employee ID Card</Button>
          <Button size="sm" onClick={() => setModal("cert")}><Plus size={13} /> Issue Client Certificate</Button>
        </div>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "certs", label: `Client Service Certificates (${certsRes?.meta.total ?? certs.length})` },
          { id: "id-cards", label: `Employee ID Cards (${idCardsRes?.meta.total ?? idCards.length})` },
          { id: "letters", label: `Official Letters (${lettersRes?.meta.total ?? letters.length})` },
          { id: "logs", label: `QR Scan Audit (${qrLogsRes?.meta.total ?? qrLogs.length})` },
        ]}
      />

      {tab === "certs" && (
        <DataTable
          columns={certColumns}
          data={certs}
          isLoading={loadingCerts}
          serverPagination={certTbl.bindServerPagination(certsRes?.meta, fetchingCerts)}
          searchPlaceholder="Search certificate no, client, purchased service..."
        />
      )}

      {tab === "id-cards" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {idCards.map((c) => (
            <div key={c.id} className="card-3d p-4 space-y-2.5 text-xs">
              <div className="flex justify-between items-start">
                <div><p className="font-extrabold text-sm">{c.employee.user.fullName}</p><p className="font-mono text-muted-foreground">{c.cardNumber} • v{c.versionNo} • {c.employee.employmentType}</p></div>
                <StatusBadge status={c.status} />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-border">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Button size="sm" onClick={() => setPrintIdCardId(c.id)}><Printer size={12} /> Print ID</Button>
                  <Button size="sm" variant="secondary" onClick={() => { setEditIdCardId(c.id); setIdStudioOpen(true); }}><Pencil size={12} /> Edit</Button>
                  <Button size="sm" variant="secondary" onClick={() => openVerify(c.publicVerifyToken)}><ExternalLink size={12} /> Verify</Button>
                </div>
                {c.status === "ACTIVE" && <Button size="sm" variant="danger" onClick={() => revokeIdMut.mutate(c.id)}><Ban size={12} /> Revoke</Button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "id-cards" && (
        <PaginationBar page={idTbl.page} limit={idTbl.limit} total={idCardsRes?.meta.total ?? idCards.length} totalPages={idCardsRes?.meta.totalPages} isFetching={fetchingIds} onPageChange={idTbl.setPage} onLimitChange={idTbl.setLimit} pageSizeOptions={[6, 12, 24, 48]} />
      )}

      {tab === "letters" && (
        <div className="space-y-3">
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Letter No</th><th className="p-2.5 text-left">Type / Recipient</th><th className="p-2.5 text-left">Subject</th><th className="p-2.5 text-right">Verify</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {letters.map((l) => (
                <tr key={l.id}>
                  <td className="p-2.5 font-mono font-bold">{l.letterNo}</td>
                  <td className="p-2.5"><Badge tone="blue">{l.letterType}</Badge> <span className="ml-1 font-semibold">{l.recipientName}</span></td>
                  <td className="p-2.5">{l.subject}</td>
                  <td className="p-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button size="sm" onClick={() => setPrintLetterId(l.id)}><Printer size={12} /> Print</Button>
                      <Button size="sm" variant="secondary" onClick={() => openVerify(l.publicVerifyToken)}>Verify QR</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PaginationBar page={letterTbl.page} limit={letterTbl.limit} total={lettersRes?.meta.total ?? letters.length} totalPages={lettersRes?.meta.totalPages} isFetching={fetchingLetters} onPageChange={letterTbl.setPage} onLimitChange={letterTbl.setLimit} />
        </div>
      )}

      {tab === "logs" && (
        <div className="space-y-3">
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
        <PaginationBar page={qrTbl.page} limit={qrTbl.limit} total={qrLogsRes?.meta.total ?? qrLogs.length} totalPages={qrLogsRes?.meta.totalPages} isFetching={fetchingQr} onPageChange={qrTbl.setPage} onLimitChange={qrTbl.setLimit} />
        </div>
      )}

      <AppPopup visible={modal === "id"} onClose={() => setModal(null)} title="Issue Full-Time Employee ID Card" size="sm" footer={<><Button onClick={() => issueIdMut.mutate()} isLoading={issueIdMut.isPending}>Issue &amp; Generate QR</Button><Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Employee (Strictly FULL_TIME by default)</Label><SearchableSelect options={employees.map((e) => ({ value: e.id, label: e.user.fullName, badge: e.employmentType, subtitle: e.employeeCode }))} value={empId} onChange={setEmpId} placeholder="Search employee..." /></div>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer"><input type="checkbox" checked={allowOverride} onChange={(e) => setAllowOverride(e.target.checked)} className="accent-primary" /><span>Explicit Admin Override for Non-Full-Time</span></label>
        </div>
      </AppPopup>

      <AppPopup
        visible={modal === "cert"}
        onClose={() => setModal(null)}
        title="Issue Client Service / Product Certificate"
        subtitle="Select the client and the exact Project, Subscription, or Service they bought from us — opens directly into the decorated printable view."
        size="lg"
        footer={
          <>
            <Button
              onClick={() => issueCertMut.mutate()}
              isLoading={issueCertMut.isPending}
              disabled={!clientId || certTitle.trim().length < 3 || certSummary.trim().length < 5}
            >
              Issue &amp; Open Printable Certificate
            </Button>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label required>Client</Label>
              <SearchableSelect
                options={clients.map((c) => ({ value: c.id, label: c.companyName, badge: c.clientCode }))}
                value={clientId}
                onChange={(val) => {
                  setClientId(val);
                  setSelectedPurchaseKey("");
                  setProjectId("");
                  setEngagementId("");
                }}
                placeholder="Search client..."
              />
            </div>
            <div>
              <Label>Purchased Project / Service / Subscription</Label>
              <SearchableSelect
                options={purchasedOptions}
                value={selectedPurchaseKey}
                isDisabled={!clientId}
                onChange={handleSelectPurchase}
                placeholder={clientId ? "Select what client bought from us..." : "Select client first..."}
                emptyText="No linked projects/subscriptions yet — type service below"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Label required>Certificate Heading</Label>
              <Input value={certTitle} onChange={(e) => setCertTitle(e.target.value)} placeholder="Certificate of Service & Product Delivery" />
            </div>
            <div>
              <Label>Valid Until (Optional — Blank = Lifetime)</Label>
              <Input type="date" value={certValidUntil} onChange={(e) => setCertValidUntil(e.target.value)} />
            </div>
          </div>

          <div>
            <Label required>Purchased Product / Service Description (Printed on Certificate)</Label>
            <Textarea
              value={certSummary}
              onChange={(e) => setCertSummary(e.target.value)}
              placeholder="e.g. Custom Multi-Branch ERP Software & E-Commerce Website (PRJ-2026-27-0001)"
            />
          </div>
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

      <CertificatePrintModal id={printCertId} onClose={() => setPrintCertId(null)} />
      <IdCardPrintModal
        id={printIdCardId}
        onClose={() => setPrintIdCardId(null)}
        onEdit={(id) => {
          setEditIdCardId(id);
          setIdStudioOpen(true);
        }}
      />
      <IdCardStudioModal
        visible={idStudioOpen}
        editCardId={editIdCardId}
        employees={employees}
        onClose={() => {
          setIdStudioOpen(false);
          setEditIdCardId(null);
        }}
        onSuccess={(id) => setPrintIdCardId(id)}
      />
      <LetterPrintModal id={printLetterId} onClose={() => setPrintLetterId(null)} />
    </div>
  );
}
