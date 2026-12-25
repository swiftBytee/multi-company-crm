"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Check, CheckCircle2, ChevronDown, ChevronUp, Layers, Lock, MailCheck, Unlock, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { TableSkeleton } from "@/common/components/Skeleton";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";
import { formatDateTimeDMY } from "@/common/utility/dateFormat";
import { useTenantStore } from "@/store/useTenantStore";
import { LEAD_STAGES } from "../constants/leadFormDefaults";
import {
  useBulkAdvanceLeadStages,
  useConvertLead,
  useLeadById,
  useRequestWonOtp,
  useRequestUnlockLead,
  useUnlockLead,
  useUpdateLeadStage,
} from "../hooks/useLeads";

export function LeadStageModal({
  leadId,
  onClose,
}: {
  leadId: string | null;
  onClose: () => void;
}) {
  const { user, activeRole } = useTenantStore();
  const isSuperAdmin = Boolean(user?.isSuperAdmin || activeRole?.slug === "super-admin");
  const isAdmin = isSuperAdmin || activeRole?.slug === "admin";
  const { data: lead, isLoading } = useLeadById(leadId);
  const requestOtpMut = useRequestWonOtp();
  const stageMut = useUpdateLeadStage();
  const bulkMut = useBulkAdvanceLeadStages();
  const unlockMut = useUnlockLead();
  const reqUnlockMut = useRequestUnlockLead();
  const convertMut = useConvertLead();

  const [stagePickerOpen, setStagePickerOpen] = useState(true);
  const [selectedStages, setSelectedStages] = useState<string[]>([]);
  const [remarks, setRemarks] = useState("");
  const [reminderDate, setReminderDate] = useState("");
  const [clientOtp, setClientOtp] = useState("");
  const [unlockReason, setUnlockReason] = useState("");
  const [otpSentTo, setOtpSentTo] = useState("");

  useEffect(() => {
    if (lead) {
      setSelectedStages([]);
      setStagePickerOpen(true);
      setRemarks("");
      setReminderDate(lead.reminderDate ? String(lead.reminderDate).slice(0, 10) : "");
      setClientOtp("");
      setUnlockReason("");
      setOtpSentTo("");
    }
  }, [lead]);

  const toggleStage = (st: string) => {
    setSelectedStages((prev) => {
      if (prev.includes(st)) return prev.filter((x) => x !== st);
      const next = [...prev, st];
      return LEAD_STAGES.filter((s) => next.includes(s));
    });
  };

  const finalStage = selectedStages[selectedStages.length - 1] || "";
  const requiresWonOtp = selectedStages.includes("WON");
  const isUpdating = stageMut.isPending || bulkMut.isPending;

  const handleRequestOtp = async () => {
    if (!lead) return;
    try {
      const res = await requestOtpMut.mutateAsync(lead.id);
      setOtpSentTo(res.sentToEmail);
      toast.success(`6-digit WON OTP emailed to ${res.sentToEmail}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send OTP");
    }
  };

  const handleMoveStage = async () => {
    if (!lead) return;
    if (selectedStages.length === 0) {
      toast.error("Click Select Stage and choose at least 1 stage");
      return;
    }
    if (requiresWonOtp && clientOtp.trim().length !== 6) {
      toast.error("Enter the 6-digit Client Email OTP to mark WON");
      return;
    }
    try {
      if (selectedStages.length === 1 && !reminderDate) {
        await stageMut.mutateAsync({
          id: lead.id,
          toStatus: selectedStages[0],
          remarks,
          clientOtp: selectedStages[0] === "WON" ? clientOtp.trim() : undefined,
        });
        toast.success(`Lead moved to ${selectedStages[0].replaceAll("_", " ")}`);
      } else {
        await bulkMut.mutateAsync({
          leadIds: [lead.id],
          stages: selectedStages,
          remarks: remarks.trim() || undefined,
          reminderDate: reminderDate || undefined,
          clientOtp: requiresWonOtp ? clientOtp.trim() : undefined,
        });
        toast.success(`Lead moved across ${selectedStages.length} stage(s) → ${finalStage.replaceAll("_", " ")}`);
      }
      setSelectedStages([]);
      setRemarks("");
      setClientOtp("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Stage update failed");
    }
  };

  const handleUnlock = async () => {
    if (!lead) return;
    try {
      await unlockMut.mutateAsync({ id: lead.id, reason: unlockReason || "Admin manual unlock" });
      toast.success("Lead unlocked");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unlock failed");
    }
  };

  const handleConvert = async () => {
    if (!lead) return;
    try {
      const client = await convertMut.mutateAsync(lead.id);
      toast.success(`Converted to Client ${client.clientCode}`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Conversion failed");
    }
  };

  return (
    <AppPopup
      visible={Boolean(leadId)}
      onClose={onClose}
      title={lead ? `Move / Update Stage — ${lead.leadCode} (${lead.businessName})` : "Lead Pipeline"}
      subtitle="Select 1 or multiple stages in sequence — every transition is recorded in Stage History."
      size="lg"
    >
      {isLoading || !lead ? (
        <TableSkeleton rows={4} cols={3} />
      ) : (
        <div className="space-y-4">
          {/* Status Banner */}
          <div className="p-3 border border-border rounded-xl bg-muted/40 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-muted-foreground">Current Stage:</span>
              <StatusBadge status={lead.status} />
              {lead.isLocked && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600">
                  <Lock size={12} /> Locked ({lead.lockedReason || "Restricted"})
                </span>
              )}
            </div>
            {!lead.convertedClientId ? (
              <Button size="sm" variant="success" onClick={handleConvert} isLoading={convertMut.isPending}>
                <UserPlus size={13} /> Convert to Client
              </Button>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600">
                <CheckCircle2 size={14} /> Already Converted to Client
              </span>
            )}
          </div>

          {/* Unlock Form if Locked */}
          {lead.isLocked && (
            <div className="p-3.5 border border-rose-500/30 bg-rose-500/5 rounded-xl space-y-2.5">
              <p className="text-xs font-bold text-rose-700 dark:text-rose-400">
                {isSuperAdmin
                  ? "Lead is locked — as Super Admin you can unlock immediately or move stage directly below."
                  : isAdmin
                    ? "Lead is locked — unlock directly as Admin."
                    : "Lead is locked (follow-up overdue) — request Admin / Super Admin unlock permission."}
              </p>
              <div className="flex flex-wrap gap-2">
                <Input
                  value={unlockReason}
                  onChange={(e) => setUnlockReason(e.target.value)}
                  placeholder="Reason / reschedule note..."
                  className="flex-1"
                />
                {isAdmin ? (
                  <Button size="sm" variant="success" onClick={handleUnlock} isLoading={unlockMut.isPending}>
                    <Unlock size={13} /> Unlock Now
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    isLoading={reqUnlockMut.isPending}
                    onClick={async () => {
                      try {
                        await reqUnlockMut.mutateAsync({ id: lead.id, reason: unlockReason.trim() || "Follow-up rescheduled — requesting unlock permission" });
                        toast.success("Unlock permission request sent to Super Admin!");
                      } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
                    }}
                  >
                    <Lock size={12} /> Request Unlock Permission
                  </Button>
                )}
              </div>
            </div>
          )}

          {(!lead.isLocked || isSuperAdmin) && (
            <div className="p-3.5 border border-border rounded-xl bg-surface space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={stagePickerOpen ? "primary" : "secondary"}
                  onClick={() => setStagePickerOpen((v) => !v)}
                >
                  <Layers size={13} />
                  Select Stage {selectedStages.length > 0 ? `(${selectedStages.length} selected)` : "(1 or Many)"}
                  {stagePickerOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </Button>
                {selectedStages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedStages([])}
                    className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear Selection
                  </button>
                )}
              </div>

              {stagePickerOpen && (
                <div className="p-3 rounded-xl bg-muted/30 border border-border space-y-2.5">
                  <p className="text-[11px] text-muted-foreground font-semibold">
                    Click 1 stage to move directly, or click multiple stages to log each step in sequence:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {LEAD_STAGES.map((st) => {
                      const active = selectedStages.includes(st);
                      const isCurrent = lead.status === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => toggleStage(st)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all inline-flex items-center gap-1 cursor-pointer ${
                            active
                              ? "bg-primary text-white border-primary shadow-xs"
                              : isCurrent
                                ? "bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border-blue-300"
                                : "bg-surface text-foreground border-border hover:border-primary/60"
                          }`}
                        >
                          {active && <Check size={12} />}
                          {st.replaceAll("_", " ")}
                          {isCurrent && !active && <span className="text-[9.5px] opacity-75">(Current)</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedStages.length > 0 && (
                <div className="p-2.5 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-muted-foreground mr-1">Path:</span>
                  <Badge tone="slate">{lead.status.replaceAll("_", " ")}</Badge>
                  {selectedStages.map((s) => (
                    <span key={s} className="inline-flex items-center gap-1">
                      <ArrowRight size={11} className="text-primary" />
                      <Badge tone={s === "WON" ? "emerald" : s === "LOST" ? "rose" : "blue"}>{s.replaceAll("_", " ")}</Badge>
                    </span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label>Next Follow-up Reminder Date (Optional)</Label>
                  <Input type="date" value={reminderDate} onChange={(e) => setReminderDate(e.target.value)} />
                </div>
                {requiresWonOtp && (
                  <div>
                    <Label required>Client Email OTP (6 Digits for WON)</Label>
                    <div className="flex gap-1.5">
                      <Input
                        value={clientOtp}
                        onChange={(e) => setClientOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder="6-digit OTP"
                        maxLength={6}
                        className="font-mono tracking-widest"
                      />
                      <Button size="sm" variant="secondary" onClick={handleRequestOtp} isLoading={requestOtpMut.isPending}>
                        <MailCheck size={13} /> Send OTP
                      </Button>
                    </div>
                    {otpSentTo && <p className="text-[11px] text-emerald-600 mt-0.5">OTP emailed to {otpSentTo} (valid 10m)</p>}
                  </div>
                )}
              </div>

              <div>
                <Label>Stage Remarks</Label>
                <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Notes about calls, visits, proposal, or negotiation..." />
              </div>

              <div className="flex justify-end">
                <Button size="sm" onClick={handleMoveStage} isLoading={isUpdating} disabled={selectedStages.length === 0}>
                  {selectedStages.length > 1 ? `Advance ${selectedStages.length} Stages` : "Update Stage"} <ArrowRight size={13} />
                </Button>
              </div>
            </div>
          )}

          {/* Full Chronological History */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Stage Timeline ({lead.stageHistory?.length ?? 0} transitions)
            </h3>
            <div className="border border-border rounded-xl divide-y divide-border/70 max-h-60 overflow-y-auto">
              {(lead.stageHistory ?? []).map((h) => (
                <div key={h.id} className="p-2.5 flex items-start justify-between gap-2 text-xs bg-surface">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-muted-foreground">{h.fromStatus || "START"}</span>
                      <ArrowRight size={11} className="text-primary" />
                      <StatusBadge status={h.toStatus} />
                      {h.durationMinutes !== null && (
                        <span className="text-[10px] text-muted-foreground">({h.durationMinutes} min in prior stage)</span>
                      )}
                    </div>
                    {h.remarks && <p className="text-[11px] text-foreground mt-1">{h.remarks}</p>}
                  </div>
                  <div className="text-right text-[10px] text-muted-foreground shrink-0">
                    <p className="font-mono">{formatDateTimeDMY(h.changedAt)}</p>
                    {h.changedBy && <p>{h.changedBy.fullName}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </AppPopup>
  );
}
