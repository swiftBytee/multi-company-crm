"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Check, FastForward, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Textarea } from "@/common/components/ui/textarea";
import { LEAD_STAGES } from "../constants/leadFormDefaults";
import { useBulkAdvanceLeadStages, useRequestWonOtp } from "../hooks/useLeads";
import type { LeadRecord } from "../schemas/lead.schema";

export function MultiStageMoveModal({ visible, leads, onClose }: { visible: boolean; leads: LeadRecord[]; onClose: () => void; }) {
  const bulkMut = useBulkAdvanceLeadStages();
  const wonOtpMut = useRequestWonOtp();
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [selectedStages, setSelectedStages] = useState<string[]>(["CONTACTED", "QUALIFIED"]);
  const [remarks, setRemarks] = useState("");
  const [reminderDate, setReminderDate] = useState("");
  const [clientOtp, setClientOtp] = useState("");

  useEffect(() => {
    if (!visible) return;
    setSelectedLeadIds([]); setSelectedStages(["CONTACTED", "QUALIFIED"]); setRemarks(""); setReminderDate(""); setClientOtp("");
  }, [visible]);

  const toggleLead = (id: string) => setSelectedLeadIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const toggleStage = (st: string) => setSelectedStages((p) => { const next = p.includes(st) ? p.filter((x) => x !== st) : [...p, st]; return LEAD_STAGES.filter((s) => next.includes(s)); });

  const finalStage = selectedStages[selectedStages.length - 1];
  const needsWonOtp = finalStage === "WON";

  const handleSubmit = async () => {
    if (selectedLeadIds.length === 0) return toast.error("Select at least 1 lead to advance");
    if (selectedStages.length === 0) return toast.error("Pick at least 1 stage in sequence");
    if (needsWonOtp && selectedLeadIds.length > 1) return toast.error("Select only 1 lead when moving to WON (requires Client OTP)");
    if (needsWonOtp && clientOtp.trim().length !== 6) return toast.error("Enter 6-digit Client Email OTP for WON");
    try {
      const res = await bulkMut.mutateAsync({ leadIds: selectedLeadIds, stages: selectedStages, remarks: remarks.trim() || undefined, reminderDate: reminderDate || undefined, clientOtp: needsWonOtp ? clientOtp.trim() : undefined });
      toast.success(`Moved ${res.count} lead(s) through ${selectedStages.join(" → ")}`);
      onClose();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Multi-stage progression failed"); }
  };

  return (
    <AppPopup visible={visible} onClose={onClose} title="Multi-Stage Lead Progression" subtitle="Move one or more leads across multiple pipeline stages in one step — every intermediate stage is logged in Stage History." size="xl" footer={<><Button onClick={handleSubmit} isLoading={bulkMut.isPending} disabled={selectedLeadIds.length === 0 || selectedStages.length === 0}><FastForward size={14} /> Advance {selectedLeadIds.length} Lead(s) ({selectedStages.length} Stage{selectedStages.length === 1 ? "" : "s"})</Button><Button variant="secondary" onClick={onClose}>Cancel</Button></>}>
      <div className="space-y-4 text-xs">
        <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-extrabold uppercase tracking-wider text-primary">1. Select Stage Path to Advance Through</p>
            {selectedStages.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                {selectedStages.map((s, idx) => (
                  <span key={s} className="inline-flex items-center gap-1">
                    <Badge tone={s === "WON" ? "emerald" : s === "LOST" ? "rose" : "blue"}>{s.replaceAll("_", " ")}</Badge>
                    {idx < selectedStages.length - 1 && <ArrowRight size={11} className="text-muted-foreground" />}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {LEAD_STAGES.map((st) => {
              const active = selectedStages.includes(st);
              return (
                <button key={st} type="button" onClick={() => toggleStage(st)} className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors inline-flex items-center gap-1 cursor-pointer ${active ? "bg-primary text-white border-primary shadow-xs" : "bg-surface text-foreground border-border hover:border-primary/60"}`}>
                  {active && <Check size={12} />} {st.replaceAll("_", " ")}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="font-extrabold uppercase tracking-wider text-primary">2. Select Leads ({selectedLeadIds.length} Selected)</p>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" className="h-7 text-[11px]" onClick={() => setSelectedLeadIds(leads.filter((l) => !l.isLocked).map((l) => l.id))}>Select All Unlocked</Button>
              <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setSelectedLeadIds([])}>Clear</Button>
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-border/70 border border-border rounded-xl bg-surface">
            {leads.length === 0 ? <p className="p-4 text-center text-muted-foreground">No leads on current view.</p> : leads.map((l) => (
              <label key={l.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-muted/40 cursor-pointer">
                <div className="flex items-center gap-2.5 min-w-0">
                  <input type="checkbox" checked={selectedLeadIds.includes(l.id)} onChange={() => toggleLead(l.id)} className="accent-primary" />
                  <div className="min-w-0"><p className="font-bold truncate">{l.businessName} <span className="font-mono text-[10.5px] text-muted-foreground">({l.leadCode})</span></p><p className="text-[11px] text-muted-foreground">{l.primaryContact} • {l.phone}</p></div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">{l.isLocked && <Badge tone="rose">Locked</Badge>}<Badge tone="slate">{l.status.replaceAll("_", " ")}</Badge></div>
              </label>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label>Next Follow-Up Reminder Date (Optional)</Label><Input type="date" value={reminderDate} onChange={(e) => setReminderDate(e.target.value)} /></div>
          {needsWonOtp && selectedLeadIds.length === 1 && (
            <div>
              <Label required>6-Digit Client Email OTP (Required for WON)</Label>
              <div className="flex gap-1.5">
                <Input value={clientOtp} onChange={(e) => setClientOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit OTP" className="font-mono" />
                <Button type="button" size="sm" variant="secondary" isLoading={wonOtpMut.isPending} onClick={async () => { try { const r = await wonOtpMut.mutateAsync(selectedLeadIds[0]); toast.success(`OTP emailed to ${r.sentToEmail}`); } catch (e) { toast.error(e instanceof Error ? e.message : "OTP send failed"); } }}><ShieldCheck size={12} /> Send OTP</Button>
              </div>
            </div>
          )}
          <div className="sm:col-span-2"><Label>Stage Progression Remarks</Label><Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Summarize calls, visits, or negotiation outcome..." /></div>
        </div>
      </div>
    </AppPopup>
  );
}
