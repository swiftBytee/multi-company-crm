"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, Plus, Send } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";

interface TicketRow {
  id: string;
  ticketNo: string;
  subject: string;
  description: string;
  priority: string;
  status: string;
  client: { companyName: string };
  project?: { projectCode: string; title: string } | null;
  messages: Array<{ id: string; senderType: string; senderName: string; message: string; isInternalNote: boolean; createdAt: string }>;
}

export function TicketsIndex() {
  const qc = useQueryClient();
  const user = useTenantStore((s) => s.user);
  const isClient = Boolean(user?.linkedClientId);

  const { data: tickets = [], isLoading } = useQuery({
    queryKey: ["erp-tickets"],
    queryFn: async () => (await apiClient.get<TicketRow[]>("/api/projects/tickets")).data,
  });
  const { data: clients = [] } = useQuery({
    queryKey: ["erp-clients", null], enabled: !isClient,
    queryFn: async () => (await apiClient.get<Array<{ id: string; companyName: string; clientCode: string }>>("/api/crm/clients")).data,
  });
  const { data: projects = [] } = useQuery({
    queryKey: ["erp-projects"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; projectCode: string; title: string }>>("/api/projects")).data,
  });

  const [createOpen, setCreateOpen] = React.useState(false);
  const [clientId, setClientId] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [priority, setPriority] = React.useState("HIGH");

  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [replyText, setReplyText] = React.useState("");
  const [isInternal, setIsInternal] = React.useState(false);

  const activeTicket = tickets.find((t) => t.id === activeId) ?? null;

  const raiseMut = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post<{ notifiedCount: number; unassignedBroadcast: boolean }>("/api/projects/tickets", {
          ...(isClient ? {} : { clientId }),
          projectId: projectId || null,
          subject,
          description,
          priority,
        })
      ).data,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["erp-tickets"] });
      toast.success(
        res.unassignedBroadcast
          ? `Ticket raised — Unassigned Alert broadcast to ${res.notifiedCount} staff`
          : `Ticket raised — notified ${res.notifiedCount} assigned project member(s)`
      );
      setCreateOpen(false);
      setSubject("");
      setDescription("");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const replyMut = useMutation({
    mutationFn: async () =>
      apiClient.post(`/api/projects/tickets/${activeId}/messages`, { message: replyText, isInternalNote: isInternal }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-tickets"] });
      setReplyText("");
      toast.success("Reply posted");
    },
  });

  const resolveMut = useMutation({
    mutationFn: async (id: string) => apiClient.patch(`/api/projects/tickets/${id}/status`, { status: "RESOLVED" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-tickets"] });
      toast.success("Ticket marked RESOLVED");
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><MessageSquare size={18} className="text-primary" /> Project Support Tickets</h1>
          <p className="text-xs text-muted-foreground">Project-scoped Client Portal tickets with automatic team email &amp; unassigned fallback broadcast.</p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}><Plus size={14} /> Raise Ticket</Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {isLoading ? <p className="text-xs text-muted-foreground">Loading...</p> : tickets.map((t) => (
          <div key={t.id} className="card-3d p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-mono font-bold text-primary">{t.ticketNo} {t.project ? `• ${t.project.projectCode}` : ""}</p>
                <p className="text-sm font-extrabold">{t.subject}</p>
                <p className="text-[11px] text-muted-foreground">{t.client.companyName}</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <StatusBadge status={t.status} />
                <Badge tone={t.priority === "HIGH" || t.priority === "URGENT" ? "rose" : "blue"}>{t.priority}</Badge>
              </div>
            </div>
            <p className="text-xs text-muted-foreground line-clamp-2">{t.description}</p>
            <div className="flex items-center justify-between pt-2 border-t border-border">
              <span className="text-[11px] text-muted-foreground">{t.messages.length} messages</span>
              <div className="flex gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => setActiveId(t.id)}>Open Thread</Button>
                {t.status !== "RESOLVED" && <Button size="sm" variant="success" onClick={() => resolveMut.mutate(t.id)}>Resolve</Button>}
              </div>
            </div>
          </div>
        ))}
      </div>

      <AppPopup visible={createOpen} onClose={() => setCreateOpen(false)} title="Raise Project Support Ticket" size="md" footer={<><Button onClick={() => raiseMut.mutate()} isLoading={raiseMut.isPending}>Submit Ticket</Button><Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          {!isClient && <div><Label required>Client</Label><SearchableSelect options={clients.map((c) => ({ value: c.id, label: c.companyName, badge: c.clientCode }))} value={clientId} onChange={setClientId} placeholder="Search client..." /></div>}
          <div><Label>Project (Optional — Unassigned triggers Urgent Broadcast)</Label><SearchableSelect options={projects.map((p) => ({ value: p.id, label: p.title, badge: p.projectCode }))} value={projectId} onChange={setProjectId} placeholder="Select project..." /></div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2"><Label required>Subject</Label><Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Contact form delay" /></div>
            <div><Label>Priority</Label><SearchableSelect isClearable={false} value={priority} onChange={setPriority} options={[{ value: "LOW", label: "Low" }, { value: "MEDIUM", label: "Medium" }, { value: "HIGH", label: "High" }, { value: "URGENT", label: "Urgent" }]} /></div>
          </div>
          <div><Label required>Description</Label><Textarea value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(activeTicket)} onClose={() => setActiveId(null)} title={activeTicket ? `${activeTicket.ticketNo} — ${activeTicket.subject}` : "Thread"} size="lg">
        {activeTicket && (
          <div className="space-y-4">
            <div className="p-3 bg-muted/40 border border-border rounded-sm text-xs">{activeTicket.description}</div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {activeTicket.messages.map((m) => (
                <div key={m.id} className={`p-2.5 rounded-sm border text-xs ${m.isInternalNote ? "bg-amber-50 border-amber-200 dark:bg-amber-950/30" : "bg-surface border-border"}`}>
                  <div className="flex justify-between text-[10.5px] font-bold mb-1">
                    <span>{m.senderName} ({m.senderType}){m.isInternalNote ? " • INTERNAL NOTE" : ""}</span>
                    <span className="text-muted-foreground">{new Date(m.createdAt).toLocaleString()}</span>
                  </div>
                  <p>{m.message}</p>
                </div>
              ))}
            </div>
            <div className="space-y-2 pt-2 border-t border-border">
              <Textarea value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Write reply..." />
              <div className="flex items-center justify-between">
                {!isClient ? (
                  <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                    <input type="checkbox" checked={isInternal} onChange={(e) => setIsInternal(e.target.checked)} className="accent-primary" />
                    <span>Internal staff note (hidden from Client Portal)</span>
                  </label>
                ) : <div />}
                <Button size="sm" onClick={() => replyMut.mutate()} isLoading={replyMut.isPending} disabled={!replyText.trim()}>
                  <Send size={13} /> Post Reply
                </Button>
              </div>
            </div>
          </div>
        )}
      </AppPopup>
    </div>
  );
}
