"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";

interface ConvoRow { id: string; contactPhone: string; contactName: string | null; lastMessageText: string | null; unreadCount: number; lead?: { businessName: string } | null; client?: { companyName: string } | null }
interface MsgRow { id: string; direction: "INBOUND" | "OUTBOUND"; body: string | null; deliveryStatus: string; sentAt: string }

export function WhatsappIndex() {
  const qc = useQueryClient();
  const [tab, setTab] = React.useState("inbox");
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [text, setText] = React.useState("");

  // WABA config form
  const [phoneNumberId, setPhoneNumberId] = React.useState("");
  const [wabaBusinessId, setWabaBusinessId] = React.useState("");
  const [displayPhone, setDisplayPhone] = React.useState("");
  const [accessToken, setAccessToken] = React.useState("");
  const [verifyToken, setVerifyToken] = React.useState("saampark-wa-verify-2026");
  const [retentionDays, setRetentionDays] = React.useState(90);

  const { data: convos = [] } = useQuery({ queryKey: ["wa-convos"], queryFn: async () => (await apiClient.get<ConvoRow[]>("/api/whatsapp/conversations")).data });
  const { data: messages = [] } = useQuery({
    queryKey: ["wa-msgs", activeId], enabled: Boolean(activeId),
    queryFn: async () => (await apiClient.get<MsgRow[]>(`/api/whatsapp/conversations/${activeId}/messages`)).data,
  });
  const { data: configs = [] } = useQuery({ queryKey: ["wa-configs"], queryFn: async () => (await apiClient.get<Array<{ id: string; displayPhoneNumber: string; phoneNumberId: string; chatLogRetentionDays: number }>>("/api/whatsapp/configs")).data });

  const sendMut = useMutation({
    mutationFn: async () => apiClient.post(`/api/whatsapp/conversations/${activeId}/send`, { body: text }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["wa-msgs", activeId] }); qc.invalidateQueries({ queryKey: ["wa-convos"] }); setText(""); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const saveCfgMut = useMutation({
    mutationFn: async () =>
      apiClient.put("/api/whatsapp/configs", {
        phoneNumberId, wabaBusinessId, displayPhoneNumber: displayPhone, accessToken, webhookVerifyToken: verifyToken, chatLogRetentionDays: retentionDays,
      }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["wa-configs"] }); toast.success("WABA config saved (encrypted at rest)"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><MessageCircle size={18} className="text-emerald-600" /> WhatsApp Cloud API Inbox</h1>
        <p className="text-xs text-muted-foreground">Two-way WABA conversations auto-linked to Leads &amp; Clients with configurable retention cleanup.</p>
      </div>

      <Tabs activeTab={tab} onChange={setTab} tabs={[{ id: "inbox", label: `Conversations (${convos.length})` }, { id: "config", label: `WABA Setup (${configs.length})` }]} />

      {tab === "inbox" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-h-[420px]">
          <div className="card-3d divide-y divide-border/70 overflow-y-auto max-h-[520px]">
            {convos.length === 0 ? <p className="p-6 text-xs text-muted-foreground text-center">No inbound WhatsApp conversations yet.</p> : convos.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveId(c.id)}
                className={`w-full text-left p-3 transition-colors cursor-pointer ${activeId === c.id ? "bg-blue-50 dark:bg-blue-500/15" : "hover:bg-surface-hover"}`}
              >
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold">{c.contactName || c.client?.companyName || c.lead?.businessName || c.contactPhone}</span>
                  {c.unreadCount > 0 && <Badge tone="emerald">{c.unreadCount}</Badge>}
                </div>
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">{c.lastMessageText || c.contactPhone}</p>
              </button>
            ))}
          </div>

          <div className="card-3d lg:col-span-2 flex flex-col justify-between p-4 min-h-[420px]">
            {!activeId ? (
              <p className="text-xs text-muted-foreground m-auto">Select a conversation on the left to view messages &amp; reply.</p>
            ) : (
              <>
                <div className="flex-1 space-y-2 overflow-y-auto max-h-[380px] pr-1">
                  {messages.map((m) => (
                    <div key={m.id} className={`max-w-[78%] p-2.5 rounded-sm text-xs ${m.direction === "OUTBOUND" ? "ml-auto bg-blue-600 text-white" : "bg-muted border border-border text-foreground"}`}>
                      <p>{m.body}</p>
                      <p className={`text-[10px] mt-1 ${m.direction === "OUTBOUND" ? "text-blue-100" : "text-muted-foreground"}`}>
                        {new Date(m.sentAt).toLocaleTimeString()} • {m.deliveryStatus}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 pt-3 border-t border-border mt-3">
                  <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type WhatsApp message..." onKeyDown={(e) => e.key === "Enter" && text.trim() && sendMut.mutate()} />
                  <Button size="sm" onClick={() => sendMut.mutate()} isLoading={sendMut.isPending} disabled={!text.trim()}><Send size={13} /> Send</Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {tab === "config" && (
        <div className="card-3d p-5 max-w-2xl space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><Label required>Meta Phone Number ID</Label><Input value={phoneNumberId} onChange={(e) => setPhoneNumberId(e.target.value)} /></div>
            <div><Label required>WABA Business ID</Label><Input value={wabaBusinessId} onChange={(e) => setWabaBusinessId(e.target.value)} /></div>
            <div><Label required>Display Phone Number</Label><Input value={displayPhone} onChange={(e) => setDisplayPhone(e.target.value)} placeholder="+919000000000" /></div>
            <div><Label required>Chat Log Retention (Days: 7–3650)</Label><Input type="number" min={7} max={3650} value={retentionDays} onChange={(e) => setRetentionDays(Number(e.target.value))} /></div>
            <div className="sm:col-span-2"><Label required>Permanent Graph API Access Token</Label><Input type="password" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} /></div>
            <div className="sm:col-span-2"><Label required>Webhook Verify Token</Label><Input value={verifyToken} onChange={(e) => setVerifyToken(e.target.value)} /></div>
          </div>
          <Button onClick={() => saveCfgMut.mutate()} isLoading={saveCfgMut.isPending}>Save WABA Config</Button>
        </div>
      )}
    </div>
  );
}
