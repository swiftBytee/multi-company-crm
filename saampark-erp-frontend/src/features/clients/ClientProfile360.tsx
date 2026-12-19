"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, DollarSign, FileText, FolderKanban, Scale } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { KpiCard } from "@/common/components/KpiCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/common/components/ui/card";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Button } from "@/common/components/ui/button";

interface ClientProfileData {
  client: { id: string; clientCode: string; companyName: string; primaryContact: string; phone: string; email: string | null; gstin: string | null; city: string | null };
  financialSummary: { totalInvoiced: number; totalPaid: number; totalDue: number; invoiceCount: number; receiptCount: number };
  engagements: Array<{ id: string; engagementCode: string; status: string; service?: { name: string } }>;
  projects: Array<{ id: string; projectCode: string; title: string; status: string; progressPercent: number }>;
  invoices: Array<{ id: string; invoiceNo: string; billingType: string; grandTotal: number; balanceDue: number; status: string }>;
  tickets: Array<{ id: string; ticketNo: string; subject: string; status: string }>;
  legalRecords: Array<{ id: string; recordCode: string; title: string; status: string; dueOrExpiryDate: string }>;
  certificates: Array<{ id: string; certificateNo: string; certificateTitle: string; status: string }>;
}

export function ClientProfile360({ clientId }: { clientId: string }) {
  const [tab, setTab] = React.useState("overview");
  const { data, isLoading, error } = useQuery({
    queryKey: ["client-360", clientId],
    queryFn: async () => (await apiClient.get<ClientProfileData>(`/api/profiles/clients/${clientId}`)).data,
  });

  if (isLoading) return <p className="text-xs text-muted-foreground p-6">Loading 360° client profile...</p>;
  if (error || !data) return <p className="text-xs text-danger p-6">{error instanceof Error ? error.message : "Client not found"}</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/clients" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary mb-1">
            <ArrowLeft size={13} /> Back to Clients
          </Link>
          <h1 className="text-lg font-extrabold tracking-tight">{data.client.companyName}</h1>
          <p className="text-xs text-muted-foreground">{data.client.clientCode} • {data.client.primaryContact} • {data.client.phone} {data.client.email ? `• ${data.client.email}` : ""}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => window.print()}>Print Summary</Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard icon={DollarSign} colorClass="bg-gradient-to-br from-blue-600 to-indigo-600" value={`₹${data.financialSummary.totalInvoiced.toLocaleString("en-IN")}`} label="Total Invoiced" subtext={`${data.financialSummary.invoiceCount} invoices`} />
        <KpiCard icon={DollarSign} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={`₹${data.financialSummary.totalPaid.toLocaleString("en-IN")}`} label="Total Paid" subtext={`${data.financialSummary.receiptCount} receipts`} />
        <KpiCard icon={FileText} colorClass="bg-gradient-to-br from-rose-500 to-red-600" value={`₹${data.financialSummary.totalDue.toLocaleString("en-IN")}`} label="Balance Due" />
        <KpiCard icon={FolderKanban} colorClass="bg-gradient-to-br from-violet-500 to-purple-600" value={data.projects.length} label="Projects" subtext={`${data.legalRecords.length} legal services`} />
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "invoices", label: `Invoices (${data.invoices.length})` },
          { id: "projects", label: `Projects (${data.projects.length})` },
          { id: "legal", label: `Legal Services (${data.legalRecords.length})` },
          { id: "tickets", label: `Tickets (${data.tickets.length})` },
        ]}
      />

      {tab === "overview" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card><CardHeader><CardTitle>Subscriptions ({data.engagements.length})</CardTitle></CardHeader><CardContent className="space-y-2 text-xs">{data.engagements.map((e) => <Link key={e.id} href={`/engagements/${e.id}`} className="flex justify-between items-center p-1.5 rounded-sm hover:bg-surface-hover"><span className="font-semibold text-primary hover:underline">{e.engagementCode} — {e.service?.name}</span><StatusBadge status={e.status} /></Link>)}{data.engagements.length === 0 && <p className="text-muted-foreground">None</p>}</CardContent></Card>
          <Card><CardHeader><CardTitle className="inline-flex items-center gap-1.5"><Scale size={14} /> Certificates ({data.certificates.length})</CardTitle></CardHeader><CardContent className="space-y-2 text-xs">{data.certificates.map((c) => <div key={c.id} className="flex justify-between"><span>{c.certificateNo} — {c.certificateTitle}</span><StatusBadge status={c.status} /></div>)}{data.certificates.length === 0 && <p className="text-muted-foreground">None</p>}</CardContent></Card>
        </div>
      )}

      {tab === "invoices" && (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Invoice No</th><th className="p-2.5 text-left">Type</th><th className="p-2.5 text-right">Total</th><th className="p-2.5 text-right">Due</th><th className="p-2.5 text-center">Status</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {data.invoices.map((i) => <tr key={i.id}><td className="p-2.5 font-mono font-semibold">{i.invoiceNo}</td><td className="p-2.5">{i.billingType}</td><td className="p-2.5 text-right">₹{Number(i.grandTotal).toLocaleString("en-IN")}</td><td className="p-2.5 text-right">₹{Number(i.balanceDue).toLocaleString("en-IN")}</td><td className="p-2.5 text-center"><StatusBadge status={i.status} /></td></tr>)}
            </tbody>
          </table>
        </div>
      )}

      {tab === "projects" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {data.projects.map((p) => (
            <Card key={p.id}><CardHeader><CardTitle>{p.projectCode} — {p.title}</CardTitle><StatusBadge status={p.status} /></CardHeader><CardContent className="text-xs">Progress: <strong>{p.progressPercent}%</strong></CardContent></Card>
          ))}
        </div>
      )}

      {tab === "legal" && (
        <div className="space-y-2">
          {data.legalRecords.map((l) => (
            <Card key={l.id}><CardContent className="py-3 flex items-center justify-between text-xs"><div><p className="font-bold">{l.recordCode} — {l.title}</p><p className="text-muted-foreground">Due: {String(l.dueOrExpiryDate).slice(0, 10)}</p></div><StatusBadge status={l.status} /></CardContent></Card>
          ))}
        </div>
      )}

      {tab === "tickets" && (
        <div className="space-y-2">
          {data.tickets.map((t) => (
            <Card key={t.id}><CardContent className="py-3 flex items-center justify-between text-xs"><span className="font-semibold">{t.ticketNo} — {t.subject}</span><StatusBadge status={t.status} /></CardContent></Card>
          ))}
        </div>
      )}
    </div>
  );
}
