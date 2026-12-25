"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCircle2, Clock, History, Mail, Plus, Send } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { DataTable } from "@/common/components/DataTable";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { KpiCard } from "@/common/components/KpiCard";
import { RowActions } from "@/common/components/RowActions";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { TableRowsSkeleton } from "@/common/components/Skeleton";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";

interface ReminderRow {
  id: string;
  reminderType: string;
  title: string;
  targetDate: string;
  totalSentCount: number;
  failedCount: number;
  emailSentCount: number;
  whatsappSentCount: number;
  status: string;
}

interface DispatchLogRow {
  id: string;
  channel: string;
  recipientAddress: string;
  triggerKind: string;
  status: string;
  errorMessage: string | null;
  sentAt: string;
}

export function RemindersIndex() {
  const qc = useQueryClient();
  const tbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "targetDate", defaultSortOrder: "asc" });
  const { data: remRes, isLoading, isFetching } = usePaginatedApi<ReminderRow, { totalAll: number; activeCount: number; totalSent: number; failedTotal: number }>(
    ["erp-reminders"], "/api/reminders", tbl.queryParams
  );
  const data = remRes?.items ?? [];
  const remSummary = remRes?.meta.summary;

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [remType, setRemType] = useState("CUSTOM");
  const [targetDate, setTargetDate] = useState(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  const [isPersonal, setIsPersonal] = useState(true);

  const [sendTarget, setSendTarget] = useState<ReminderRow | null>(null);
  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");

  const [logsId, setLogsId] = useState<string | null>(null);
  const { data: logs = [], isLoading: loadingLogs } = useQuery({
    queryKey: ["erp-reminder-logs", logsId],
    enabled: Boolean(logsId),
    queryFn: async () => (await apiClient.get<DispatchLogRow[]>(`/api/reminders/${logsId}/logs`)).data,
  });

  const createMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/reminders", { reminderType: remType, title, targetDate, channels: ["EMAIL", "IN_APP"], isPersonal }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-reminders"] });
      toast.success("Custom reminder created");
      setCreateOpen(false);
      setTitle("");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const sendNowMut = useMutation({
    mutationFn: async () =>
      apiClient.post(`/api/reminders/${sendTarget!.id}/send-now`, {
        channel: "EMAIL",
        recipientAddress: recipient,
        subject: subject || `Reminder: ${sendTarget!.title}`,
        message: message || `Follow-up reminder regarding ${sendTarget!.title}`,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-reminders"] });
      toast.success("Manual reminder dispatched & sent count incremented!");
      setSendTarget(null);
      setRecipient("");
      setMessage("");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Dispatch failed"),
  });

  const statusMut = useMutation({
    mutationFn: async ({ id, status, snoozedUntil }: { id: string; status: string; snoozedUntil?: string }) =>
      apiClient.patch(`/api/reminders/${id}/status`, { status, snoozedUntil }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["erp-reminders"] });
      toast.success(`Reminder marked ${vars.status}`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const activeCount = data.filter((r) => r.status === "ACTIVE").length;
  const totalSent = data.reduce((s, r) => s + r.totalSentCount, 0);
  const failedTotal = data.reduce((s, r) => s + r.failedCount, 0);

  const columns = useMemo<ColumnDef<ReminderRow>[]>(
    () => [
      { accessorKey: "title", header: "Reminder", cell: ({ row }) => <div><p className="font-bold">{row.original.title}</p><p className="text-[11px] text-muted-foreground">{row.original.reminderType}</p></div> },
      { accessorKey: "targetDate", header: "Target Date", cell: ({ row }) => <span className="font-mono font-semibold">{String(row.original.targetDate).slice(0, 10)}</span> },
      {
        id: "counts",
        header: "Sent Counts",
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            <Badge tone="emerald">Total: {row.original.totalSentCount}</Badge>
            <Badge tone="blue">Email: {row.original.emailSentCount}</Badge>
            {row.original.failedCount > 0 && <Badge tone="rose">Failed: {row.original.failedCount}</Badge>}
          </div>
        ),
      },
      { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <RowActions
              extraActions={[
                { label: "Send Now", icon: <Send size={13} className="text-primary" />, onClick: () => { setSendTarget(r); setSubject(`Reminder: ${r.title}`); setMessage(`Reminder for ${r.title} (Target: ${String(r.targetDate).slice(0, 10)})`); } },
                { label: "Logs", icon: <History size={13} className="text-indigo-600" />, onClick: () => setLogsId(r.id) },
                ...(r.status === "ACTIVE"
                  ? [
                      { label: "Snooze 3d", icon: <Clock size={13} className="text-amber-600" />, onClick: () => statusMut.mutate({ id: r.id, status: "SNOOZED", snoozedUntil: new Date(Date.now() + 3 * 86400000).toISOString() }) },
                      { label: "Done", icon: <CheckCircle2 size={13} className="text-emerald-600" />, onClick: () => statusMut.mutate({ id: r.id, status: "ACKNOWLEDGED" }) },
                    ]
                  : []),
              ]}
            />
          );
        },
      },
    ],
    [statusMut]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Bell size={18} className="text-primary" /> Reminder Engine &amp; Sent Counts</h1>
          <p className="text-xs text-muted-foreground">Create custom reminders, dispatch manual follow-ups, snooze/acknowledge &amp; inspect per-channel dispatch logs.</p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}><Plus size={14} /> New Custom Reminder</Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <KpiCard icon={Bell} colorClass="bg-gradient-to-br from-blue-500 to-indigo-600" value={remSummary?.activeCount ?? activeCount} label="Active Trackers" badgeText={`${remSummary?.totalAll ?? remRes?.meta.total ?? data.length} Total`} badgeTone="blue" />
        <KpiCard icon={Mail} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={remSummary?.totalSent ?? totalSent} label="Total Dispatches Sent" badgeText="Email / WhatsApp" badgeTone="emerald" />
        <KpiCard icon={Clock} colorClass={(remSummary?.failedTotal ?? failedTotal) > 0 ? "bg-gradient-to-br from-rose-500 to-pink-600" : "bg-gradient-to-br from-amber-500 to-orange-600"} value={remSummary?.failedTotal ?? failedTotal} label="Failed Dispatches" badgeText={(remSummary?.failedTotal ?? failedTotal) > 0 ? "Check SMTP" : "Healthy"} badgeTone={(remSummary?.failedTotal ?? failedTotal) > 0 ? "rose" : "emerald"} />
      </div>

      <DataTable columns={columns} data={data} isLoading={isLoading} serverPagination={tbl.bindServerPagination(remRes?.meta, isFetching)} searchPlaceholder="Search reminders..." />

      <AppPopup visible={createOpen} onClose={() => setCreateOpen(false)} title="Create Custom Reminder" size="md" footer={<><Button onClick={() => createMut.mutate()} isLoading={createMut.isPending} disabled={!title}>Save Reminder</Button><Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Follow up on annual renewal contract" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Category</Label><SearchableSelect isClearable={false} value={remType} onChange={setRemType} options={["CUSTOM", "LEAD_FOLLOWUP", "INVOICE_DUE", "LEGAL_COMPLIANCE_EXPIRY", "RECURRING_EXPENSE_BILL"].map((t) => ({ value: t, label: t.replaceAll("_", " ") }))} /></div>
            <div><Label required>Target Date</Label><Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} /></div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer"><input type="checkbox" checked={isPersonal} onChange={(e) => setIsPersonal(e.target.checked)} className="accent-primary" /><span>Private personal reminder (only visible to me)</span></label>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(sendTarget)} onClose={() => setSendTarget(null)} title={`Send Manual Reminder — ${sendTarget?.title || ""}`} size="md" footer={<><Button onClick={() => sendNowMut.mutate()} isLoading={sendNowMut.isPending} disabled={!recipient}><Send size={13} /> Dispatch Now</Button><Button variant="secondary" onClick={() => setSendTarget(null)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Recipient Email</Label><Input type="email" value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="client@example.com" /></div>
          <div><Label required>Subject</Label><Input value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
          <div><Label required>Message</Label><Textarea value={message} onChange={(e) => setMessage(e.target.value)} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(logsId)} onClose={() => setLogsId(null)} title="Reminder Dispatch Audit Logs" size="lg">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2 text-left">Time</th><th className="p-2 text-left">Channel</th><th className="p-2 text-left">Recipient</th><th className="p-2 text-left">Trigger</th><th className="p-2 text-center">Status</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {loadingLogs ? <TableRowsSkeleton rows={4} cols={5} /> : logs.length === 0 ? <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">No dispatches logged yet.</td></tr> : logs.map((l) => (
                <tr key={l.id}>
                  <td className="p-2 font-mono text-[11px]">{new Date(l.sentAt).toLocaleString()}</td>
                  <td className="p-2 font-bold">{l.channel}</td>
                  <td className="p-2">{l.recipientAddress}</td>
                  <td className="p-2 text-muted-foreground">{l.triggerKind}</td>
                  <td className="p-2 text-center"><Badge tone={l.status === "SENT" ? "emerald" : "rose"}>{l.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AppPopup>
    </div>
  );
}
