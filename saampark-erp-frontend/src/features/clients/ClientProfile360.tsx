"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft, ArrowRight, BarChart3, Building2, Cake, CreditCard, DollarSign,
  Copy, ExternalLink, FileText, FolderKanban, KeyRound, Lock, Mail, MapPin, Phone, Plus,
  Printer, Receipt, Scale, Target, Ticket,
} from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { KpiCard } from "@/common/components/KpiCard";
import { DetailPageSkeleton } from "@/common/components/Skeleton";
import { ProfileNotesSection, type ProfileNoteItem } from "@/common/components/ProfileNotesSection";
import { Card, CardContent, CardHeader, CardTitle } from "@/common/components/ui/card";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { AppPopup } from "@/common/components/AppPopup";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";

interface ClientProfileData {
  client: {
    id: string; clientCode: string; companyName: string; primaryContact: string;
    designation?: string | null; proprietorName?: string | null; dateOfBirth?: string | null;
    phone: string; whatsappPhone?: string | null; email: string | null;
    gstin: string | null; pan?: string | null; billingAddress?: string | null;
    postOffice?: string | null; policeStation?: string | null; district?: string | null;
    city: string | null; state?: string | null; pincode?: string | null;
    hasPrivateLeadsAccess?: boolean;
    branch?: { name: string; branchCode: string } | null;
    subBranch?: { name: string; subBranchCode: string } | null;
    referredByUser?: { id: string; fullName: string } | null;
    externalReferrerName?: string | null;
  };
  financialSummary: { totalInvoiced: number; totalPaid: number; totalDue: number; invoiceCount: number; receiptCount: number };
  analytics?: {
    overdueDue: number;
    gstInvoiced?: number;
    nonGstInvoiced?: number;
    revenueBySource?: Array<{ source: string; amount: number }>;
    monthlyTrend: Array<{ month: string; invoiced: number; collected: number }>;
    projectsAvgProgress: number;
    deliverablesPct: number;
    deliverablesDone: number;
    deliverablesTarget: number;
    openTickets: number;
  };
  portalStatus?: { portalEnabled: boolean; hasPassword: boolean; email: string | null; loginUrl: string };
  privateLeadsAccess?: { eligible: boolean; manualGranted: boolean; maxDmMonthsPurchased: number; minDmMonths: number };
  originLeads?: Array<{
    id: string; leadCode: string; businessName: string; source: string | null;
    estimatedBudget: number | string | null; status: string; createdAt: string;
    owner?: { fullName: string } | null;
    interestedCat?: { name: string } | null;
    stageHistory: Array<{ id: string; fromStatus: string | null; toStatus: string; changedAt: string; remarks: string | null }>;
  }>;
  engagements: Array<{ id: string; engagementCode: string; status: string; serviceEndDate?: string; domainOrServerMeta?: { isComplimentary?: boolean; title?: string; domainName?: string | null } | null; service?: { name: string } }>;
  projects: Array<{ id: string; projectCode: string; title: string; status: string; progressPercent: number }>;
  quotations?: Array<{ id: string; quotationNo: string; docType: string; billingType: string; grandTotal: number | string; validUntil: string; status: string }>;
  invoices: Array<{ id: string; invoiceNo: string; billingType: string; invoiceDate?: string; dueDate?: string; grandTotal: number; amountPaid?: number; balanceDue: number; status: string }>;
  receipts?: Array<{ id: string; receiptNo: string; amount: number | string; paymentMode: string; transactionId?: string | null; paidAt: string; publicVerifyToken?: string; invoice?: { id: string; invoiceNo: string } | null; collectedBy?: { fullName: string } | null }>;
  tickets: Array<{ id: string; ticketNo: string; subject: string; status: string }>;
  legalRecords: Array<{ id: string; recordCode: string; title: string; status: string; dueOrExpiryDate: string }>;
  certificates: Array<{ id: string; certificateNo: string; certificateTitle: string; status: string; publicVerifyToken?: string }>;
  notes?: ProfileNoteItem[];
}

function DonutGauge({ paid, due, overdue }: { paid: number; due: number; overdue: number }) {
  const total = Math.max(1, paid + due);
  const paidPct = Math.round((paid / total) * 100);
  const overduePct = Math.round((Math.min(overdue, due) / total) * 100);
  const upcomingPct = Math.max(0, 100 - paidPct - overduePct);
  const r = 44;
  const c = 2 * Math.PI * r;
  const paidLen = (paidPct / 100) * c;
  const overLen = (overduePct / 100) * c;
  const upLen = (upcomingPct / 100) * c;

  return (
    <div className="flex items-center gap-4">
      <div className="relative w-28 h-28 shrink-0">
        <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
          <circle cx="55" cy="55" r={r} fill="none" stroke="rgba(148,163,184,0.2)" strokeWidth="13" />
          {paidLen > 0 && <circle cx="55" cy="55" r={r} fill="none" stroke="#10b981" strokeWidth="13" strokeDasharray={`${paidLen} ${c}`} strokeDashoffset={0} />}
          {upLen > 0 && <circle cx="55" cy="55" r={r} fill="none" stroke="#f59e0b" strokeWidth="13" strokeDasharray={`${upLen} ${c}`} strokeDashoffset={-paidLen} />}
          {overLen > 0 && <circle cx="55" cy="55" r={r} fill="none" stroke="#e11d48" strokeWidth="13" strokeDasharray={`${overLen} ${c}`} strokeDashoffset={-(paidLen + upLen)} />}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-base font-black font-mono text-foreground">{paidPct}%</span>
          <span className="text-[9.5px] font-bold uppercase text-muted-foreground">Collected</span>
        </div>
      </div>
      <div className="space-y-1.5 text-xs flex-1">
        <div className="flex justify-between items-center"><span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Paid</span><strong className="font-mono text-emerald-700">₹{paid.toLocaleString("en-IN")}</strong></div>
        <div className="flex justify-between items-center"><span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Upcoming Due</span><strong className="font-mono text-rose-600">₹{Math.max(0, due - overdue).toLocaleString("en-IN")}</strong></div>
        <div className="flex justify-between items-center"><span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-rose-600" /> Overdue</span><strong className="font-mono text-rose-600">₹{overdue.toLocaleString("en-IN")}</strong></div>
      </div>
    </div>
  );
}

export function ClientProfile360({ clientId }: { clientId: string }) {
  const qc = useQueryClient();
  const [tab, setTab] = React.useState("overview");
  const [portalOpen, setPortalOpen] = React.useState(false);
  const [portalEmail, setPortalEmail] = React.useState("");
  const [portalPass, setPortalPass] = React.useState("");
  const [portalSendMail, setPortalSendMail] = React.useState(true);
  const [issuedCreds, setIssuedCreds] = React.useState<{ email: string; password: string; loginUrl: string; emailed: boolean } | null>(null);

  const portalMut = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post<{ email: string; password: string; loginUrl: string; emailed: boolean }>(
          `/api/crm/clients/${clientId}/portal-credentials`,
          { email: portalEmail.trim() || undefined, password: portalPass.trim() || undefined, portalEnabled: true, sendEmail: portalSendMail }
        )
      ).data,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["client-360", clientId] });
      setIssuedCreds(res);
      toast.success(res.emailed ? `Portal credentials generated & emailed to ${res.email}` : "Portal credentials generated!");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to provision credentials"),
  });
  const { data, isLoading, error } = useQuery({
    queryKey: ["client-360", clientId],
    queryFn: async () => (await apiClient.get<ClientProfileData>(`/api/profiles/clients/${clientId}`)).data,
  });

  if (isLoading) return <DetailPageSkeleton />;
  if (error || !data) return <p className="text-xs text-danger p-6">{error instanceof Error ? error.message : "Client not found"}</p>;

  const c = data.client;
  const trend = data.analytics?.monthlyTrend ?? [];
  const maxBar = Math.max(1, ...trend.flatMap((t) => [t.invoiced, t.collected]));
  const fullAddr = [c.billingAddress, c.postOffice ? `PO: ${c.postOffice}` : null, c.policeStation ? `PS: ${c.policeStation}` : null, c.city, c.district, c.state, c.pincode].filter(Boolean).join(", ");

  return (
    <div className="space-y-4">
      {/* Executive Client Hero */}
      <div className="rounded-sm bg-gradient-to-r from-[#0A1128] via-[#132952] to-[#0f766e] text-white p-5 shadow-lg border border-slate-800 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <Link href="/clients" className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-200 hover:text-white">
              <ArrowLeft size={12} /> Back to Clients
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black tracking-tight">{c.companyName}</h1>
              <span className="px-2 py-0.5 rounded-sm bg-white/15 font-mono text-[11px] font-bold">{c.clientCode}</span>
              {data.privateLeadsAccess?.eligible && (
                <span className="px-2 py-0.5 rounded-sm bg-purple-400/25 border border-purple-300/40 text-purple-100 text-[11px] font-bold inline-flex items-center gap-1">
                  <Lock size={10} /> Private Leads CRM Unlocked
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-blue-100/90">
              <span><strong>{c.primaryContact}</strong>{c.designation ? ` (${c.designation})` : ""}</span>
              {c.proprietorName && <span>Prop: <strong>{c.proprietorName}</strong></span>}
              <span className="inline-flex items-center gap-1 font-mono"><Phone size={11} /> {c.phone}</span>
              {c.email && <span className="inline-flex items-center gap-1"><Mail size={11} /> {c.email}</span>}
              {c.dateOfBirth && <span className="inline-flex items-center gap-1 text-amber-200 font-semibold"><Cake size={11} /> DOB: {String(c.dateOfBirth).slice(0, 10)}</span>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 no-print">
            <Link href={`/invoices?new=1&clientId=${c.id}`}><Button size="sm" variant="success"><Receipt size={13} /> Issue Invoice</Button></Link>
            <Link href="/quotations"><Button size="sm" variant="secondary"><Plus size={13} /> Quotation</Button></Link>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setPortalEmail(c.email || "");
                setPortalPass("");
                setIssuedCreds(null);
                setPortalOpen(true);
              }}
            >
              <KeyRound size={13} className="text-amber-600" /> {data.portalStatus?.portalEnabled ? "Portal Login" : "Enable Portal Login"}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => window.print()}><Printer size={13} /> Print 360°</Button>
          </div>
        </div>

        <div className="pt-2.5 border-t border-white/15 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-blue-100/90">
          {c.branch && <span className="inline-flex items-center gap-1"><Building2 size={11} /> {c.branch.name} [{c.branch.branchCode}]{c.subBranch ? ` / ${c.subBranch.name}` : ""}</span>}
          {c.gstin && <span className="font-mono">GSTIN: <strong>{c.gstin}</strong></span>}
          {c.pan && <span className="font-mono">PAN: <strong>{c.pan}</strong></span>}
          {fullAddr && <span className="inline-flex items-center gap-1"><MapPin size={11} /> {fullAddr}</span>}
          {(c.referredByUser || c.externalReferrerName) && <span>Referred By: <strong>{c.referredByUser?.fullName || c.externalReferrerName}</strong></span>}
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard icon={DollarSign} colorClass="bg-gradient-to-br from-blue-600 to-indigo-600" value={`₹${data.financialSummary.totalInvoiced.toLocaleString("en-IN")}`} label="Total Invoiced" subtext={`GST ₹${(data.analytics?.gstInvoiced ?? 0).toLocaleString("en-IN")} • NG ₹${(data.analytics?.nonGstInvoiced ?? 0).toLocaleString("en-IN")}`} />
        <KpiCard icon={DollarSign} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={`₹${data.financialSummary.totalPaid.toLocaleString("en-IN")}`} label="Total Paid" subtext={`${data.financialSummary.receiptCount} verified receipts`} />
        <KpiCard icon={FileText} colorClass="bg-gradient-to-br from-rose-500 to-red-600" value={`₹${data.financialSummary.totalDue.toLocaleString("en-IN")}`} label="Balance Due" badgeText={data.analytics?.overdueDue ? `Overdue ₹${data.analytics.overdueDue.toLocaleString("en-IN")}` : "Current Due"} badgeTone="rose" />
        <KpiCard icon={FolderKanban} colorClass="bg-gradient-to-br from-violet-500 to-purple-600" value={data.projects.length + data.engagements.length} label="Active Engagements" subtext={`${data.projects.length} Proj • ${data.engagements.length} Retainers • ${data.legalRecords.length} Legal`} />
      </div>

      {/* Dashboard-style Diagrams & Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5"><BarChart3 size={14} className="text-primary" /> Collection Health</CardTitle></CardHeader>
          <CardContent>
            <DonutGauge paid={data.financialSummary.totalPaid} due={data.financialSummary.totalDue} overdue={data.analytics?.overdueDue ?? 0} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-xs font-extrabold uppercase tracking-wider">6-Month Billing vs Collection</CardTitle></CardHeader>
          <CardContent>
            <div className="h-32 flex items-end justify-between gap-2 pt-2">
              {trend.map((pt) => {
                const invH = Math.max(4, Math.round((pt.invoiced / maxBar) * 96));
                const colH = Math.max(4, Math.round((pt.collected / maxBar) * 96));
                return (
                  <div key={pt.month} className="flex-1 flex flex-col items-center gap-1">
                    <div className="flex items-end gap-1 h-24">
                      <div style={{ height: invH }} title={`Invoiced: ₹${pt.invoiced.toLocaleString("en-IN")}`} className="w-3 rounded-t-sm bg-blue-500/85" />
                      <div style={{ height: colH }} title={`Collected: ₹${pt.collected.toLocaleString("en-IN")}`} className="w-3 rounded-t-sm bg-emerald-500" />
                    </div>
                    <span className="text-[10px] font-mono text-muted-foreground">{pt.month}</span>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-center gap-4 text-[10px] text-muted-foreground pt-2 border-t border-border mt-2">
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 bg-blue-500 rounded-xs" /> Invoiced</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 bg-emerald-500 rounded-xs" /> Collected</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-xs font-extrabold uppercase tracking-wider">Delivery, Revenue Mix &amp; Support</CardTitle></CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="space-y-1">
              <div className="flex justify-between font-semibold"><span>Projects Avg Progress</span><span className="font-mono text-primary">{data.analytics?.projectsAvgProgress ?? 0}%</span></div>
              <div className="h-2 rounded-sm bar-groove-3d overflow-hidden"><div style={{ width: `${data.analytics?.projectsAvgProgress ?? 0}%` }} className="h-full bg-blue-600" /></div>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-semibold"><span>Retainer Deliverables</span><span className="font-mono text-emerald-600">{data.analytics?.deliverablesDone ?? 0}/{data.analytics?.deliverablesTarget ?? 0} ({data.analytics?.deliverablesPct ?? 0}%)</span></div>
              <div className="h-2 rounded-sm bar-groove-3d overflow-hidden"><div style={{ width: `${data.analytics?.deliverablesPct ?? 0}%` }} className="h-full bg-emerald-500" /></div>
            </div>
            {(data.analytics?.revenueBySource?.length ?? 0) > 0 && (
              <div className="pt-1.5 border-t border-border flex flex-wrap gap-1">
                {data.analytics!.revenueBySource!.map((rs) => (
                  <Badge key={rs.source} tone="blue">{rs.source.replaceAll("_", " ")}: ₹{rs.amount.toLocaleString("en-IN")}</Badge>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between pt-1 border-t border-border">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Ticket size={13} className="text-amber-600" /> Open Support Tickets</span>
              <Badge tone={(data.analytics?.openTickets ?? 0) > 0 ? "rose" : "emerald"}>{data.analytics?.openTickets ?? 0} Open</Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "lead", label: `Lead Origin (${data.originLeads?.length ?? 0})` },
          { id: "invoices", label: `Invoices (${data.invoices.length})` },
          { id: "receipts", label: `Receipts (${data.receipts?.length ?? 0})` },
          { id: "quotations", label: `Quotations (${data.quotations?.length ?? 0})` },
          { id: "projects", label: `Projects (${data.projects.length})` },
          { id: "legal", label: `Legal (${data.legalRecords.length})` },
          { id: "tickets", label: `Tickets (${data.tickets.length})` },
          { id: "notes", label: `Notes (${data.notes?.length ?? 0})` },
        ]}
      />

      {tab === "overview" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card><CardHeader><CardTitle>Subscriptions &amp; Retainers ({data.engagements.length})</CardTitle></CardHeader><CardContent className="space-y-2 text-xs">{data.engagements.map((e) => <Link key={e.id} href={`/engagements/${e.id}`} className="flex justify-between items-center p-2 rounded-sm border border-border/60 hover:bg-surface-hover"><div className="min-w-0"><span className="font-semibold text-primary hover:underline">{e.engagementCode} — {e.domainOrServerMeta?.title || e.service?.name}</span>{e.domainOrServerMeta?.isComplimentary && <Badge tone="emerald" className="ml-1.5">FREE TERM</Badge>}{e.serviceEndDate && <p className="text-[10px] font-mono text-muted-foreground">{e.domainOrServerMeta?.domainName ? `${e.domainOrServerMeta.domainName} • ` : ""}Exp: {String(e.serviceEndDate).slice(0, 10)}</p>}</div><StatusBadge status={e.status} /></Link>)}{data.engagements.length === 0 && <p className="text-muted-foreground">None</p>}</CardContent></Card>
          <Card><CardHeader><CardTitle className="inline-flex items-center gap-1.5"><Scale size={14} /> Issued Certificates ({data.certificates.length})</CardTitle></CardHeader><CardContent className="space-y-2 text-xs">{data.certificates.map((cert) => <div key={cert.id} className="flex justify-between items-center p-2 rounded-sm border border-border/60"><span><strong>{cert.certificateNo}</strong> — {cert.certificateTitle}</span><div className="flex items-center gap-1.5"><StatusBadge status={cert.status} />{cert.publicVerifyToken && <a href={`/public/verify?token=${cert.publicVerifyToken}`} target="_blank" rel="noreferrer" className="text-primary"><ExternalLink size={12} /></a>}</div></div>)}{data.certificates.length === 0 && <p className="text-muted-foreground">None</p>}</CardContent></Card>
        </div>
      )}

      {tab === "lead" && (
        <div className="space-y-3">
          {!data.originLeads?.length ? (
            <div className="card-3d p-8 text-center text-xs text-muted-foreground">This client was onboarded directly (no converted lead record linked).</div>
          ) : (
            data.originLeads.map((ld) => (
              <div key={ld.id} className="card-3d p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                  <div>
                    <p className="font-extrabold text-sm inline-flex items-center gap-1.5"><Target size={14} className="text-primary" /> {ld.leadCode} — {ld.businessName}</p>
                    <p className="text-[11px] text-muted-foreground">Generated {String(ld.createdAt).slice(0, 10)}{ld.source ? ` • Source: ${ld.source}` : ""}{ld.interestedCat ? ` • Service: ${ld.interestedCat.name}` : ""}{ld.owner ? ` • Owner: ${ld.owner.fullName}` : ""}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {ld.estimatedBudget && <Badge tone="blue">Est. ₹{Number(ld.estimatedBudget).toLocaleString("en-IN")}</Badge>}
                    <StatusBadge status={ld.status} />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {ld.stageHistory.map((h, idx) => (
                    <React.Fragment key={h.id}>
                      {idx > 0 && <ArrowRight size={12} className="text-muted-foreground" />}
                      <span className="px-2 py-1 rounded-sm bg-muted border border-border font-semibold text-[11px]">{h.toStatus.replaceAll("_", " ")} <span className="text-[10px] text-muted-foreground font-mono">({String(h.changedAt).slice(0, 10)})</span></span>
                    </React.Fragment>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "invoices" && (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Invoice No</th><th className="p-2.5 text-left">Type / Dates</th><th className="p-2.5 text-right">Total</th><th className="p-2.5 text-right">Paid</th><th className="p-2.5 text-right">Balance Due</th><th className="p-2.5 text-center">Status</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {data.invoices.map((i) => (
                <tr key={i.id}>
                  <td className="p-2.5 font-mono font-bold"><Link href={`/invoices/${i.id}`} className="text-primary hover:underline">{i.invoiceNo}</Link></td>
                  <td className="p-2.5">{i.billingType} • Due {i.dueDate ? String(i.dueDate).slice(0, 10) : "—"}</td>
                  <td className="p-2.5 text-right font-mono font-bold">₹{Number(i.grandTotal).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 text-right font-mono text-emerald-700 font-semibold">₹{Number(i.amountPaid ?? 0).toLocaleString("en-IN")}</td>
                  <td className={`p-2.5 text-right font-mono font-extrabold ${Number(i.balanceDue) > 0 ? "text-rose-600" : "text-emerald-600"}`}>₹{Number(i.balanceDue).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={i.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "receipts" && (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Receipt No</th><th className="p-2.5 text-left">Invoice</th><th className="p-2.5 text-left">Mode / UTR</th><th className="p-2.5 text-left">Paid Date</th><th className="p-2.5 text-right">Amount</th><th className="p-2.5 text-right">QR</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {!(data.receipts?.length) ? <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No payment receipts recorded yet.</td></tr> : data.receipts.map((rc) => (
                <tr key={rc.id}>
                  <td className="p-2.5 font-mono font-bold text-primary inline-flex items-center gap-1"><CreditCard size={12} /> {rc.receiptNo}</td>
                  <td className="p-2.5 font-mono">{rc.invoice ? <Link href={`/invoices/${rc.invoice.id}`} className="text-primary hover:underline">{rc.invoice.invoiceNo}</Link> : "—"}</td>
                  <td className="p-2.5"><Badge tone="blue">{rc.paymentMode}</Badge>{rc.transactionId ? <span className="ml-1 font-mono text-[10.5px]">{rc.transactionId}</span> : ""}</td>
                  <td className="p-2.5 font-mono">{new Date(rc.paidAt).toLocaleDateString()}</td>
                  <td className="p-2.5 text-right font-mono font-extrabold text-emerald-700">₹{Number(rc.amount).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 text-right">{rc.publicVerifyToken && <a href={`/public/verify?token=${rc.publicVerifyToken}`} target="_blank" rel="noreferrer" className="text-primary underline">Verify</a>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "quotations" && (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Quotation No</th><th className="p-2.5 text-left">Type</th><th className="p-2.5 text-left">Valid Until</th><th className="p-2.5 text-right">Total</th><th className="p-2.5 text-center">Status</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {!(data.quotations?.length) ? <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">No quotations issued yet.</td></tr> : data.quotations.map((q) => (
                <tr key={q.id}>
                  <td className="p-2.5 font-mono font-bold text-primary">{q.quotationNo}</td>
                  <td className="p-2.5">{q.docType} ({q.billingType})</td>
                  <td className="p-2.5 font-mono">{String(q.validUntil).slice(0, 10)}</td>
                  <td className="p-2.5 text-right font-mono font-bold">₹{Number(q.grandTotal).toLocaleString("en-IN")}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={q.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "projects" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {data.projects.map((p) => (
            <Link key={p.id} href={`/projects/${p.id}`}>
              <Card className="hover:border-primary/50 transition-colors cursor-pointer">
                <CardHeader><CardTitle className="text-primary">{p.projectCode} — {p.title}</CardTitle><StatusBadge status={p.status} /></CardHeader>
                <CardContent className="text-xs">Progress: <strong>{p.progressPercent}%</strong></CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {tab === "legal" && (
        <div className="space-y-2">
          {data.legalRecords.map((l) => (
            <Card key={l.id}><CardContent className="py-3 flex items-center justify-between text-xs"><div><p className="font-bold">{l.recordCode} — {l.title}</p><p className="text-rose-600 font-mono font-semibold">Due: {String(l.dueOrExpiryDate).slice(0, 10)}</p></div><StatusBadge status={l.status} /></CardContent></Card>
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

      {tab === "notes" && (
        <ProfileNotesSection targetType="CLIENT" targetId={clientId} queryKeyToInvalidate={["client-360", clientId]} notes={data.notes ?? []} />
      )}

      <AppPopup
        visible={portalOpen}
        onClose={() => setPortalOpen(false)}
        title={`Client Portal Login Credentials — ${c.companyName}`}
        subtitle="Generate or reset direct email + password login for this client's 360° Portal (/client-login)."
        size="md"
        footer={
          <>
            <Button size="sm" variant="success" isLoading={portalMut.isPending} onClick={() => portalMut.mutate()}>
              <KeyRound size={13} /> {data.portalStatus?.hasPassword ? "Reset & Issue Credentials" : "Generate Portal Login"}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setPortalOpen(false)}>Close</Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="p-2.5 rounded-sm bg-muted/50 border border-border flex items-center justify-between">
            <span>Portal Status: <strong>{data.portalStatus?.portalEnabled ? "ACTIVE" : "Not Enabled Yet"}</strong></span>
            <span className="font-mono text-primary">{data.portalStatus?.loginUrl || "/client-login"}</span>
          </div>
          <div>
            <Label required>Client Login Email</Label>
            <Input type="email" value={portalEmail} onChange={(e) => setPortalEmail(e.target.value)} placeholder="client@company.com" />
          </div>
          <div>
            <Label>Custom Password (leave blank to auto-generate strong password)</Label>
            <Input value={portalPass} onChange={(e) => setPortalPass(e.target.value)} placeholder="Auto-generated if empty..." />
          </div>
          <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
            <input type="checkbox" checked={portalSendMail} onChange={(e) => setPortalSendMail(e.target.checked)} className="accent-primary" />
            <span>Email login URL &amp; credentials directly to client</span>
          </label>

          {issuedCreds && (
            <div className="p-3 rounded-sm border border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="font-extrabold text-emerald-800 dark:text-emerald-200">Credentials Ready (Copy &amp; Share)</p>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 px-2"
                  onClick={() => {
                    void navigator.clipboard.writeText(`Portal URL: ${issuedCreds.loginUrl}\nEmail: ${issuedCreds.email}\nPassword: ${issuedCreds.password}`);
                    toast.success("Credentials copied to clipboard!");
                  }}
                >
                  <Copy size={11} /> Copy
                </Button>
              </div>
              <p className="font-mono">URL: <strong>{issuedCreds.loginUrl}</strong></p>
              <p className="font-mono">Email: <strong>{issuedCreds.email}</strong></p>
              <p className="font-mono">Password: <strong>{issuedCreds.password}</strong></p>
            </div>
          )}
        </div>
      </AppPopup>
    </div>
  );
}
