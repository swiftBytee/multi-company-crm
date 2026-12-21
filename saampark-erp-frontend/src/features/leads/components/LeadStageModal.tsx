"use client";

import * as React from "react";
import { ArrowRight, CheckCircle2, Lock, MailCheck, Unlock, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { TableSkeleton } from "@/common/components/Skeleton";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";
import { LEAD_STAGE_OPTIONS } from "../constants/leadFormDefaults";
import {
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
  const unlockMut = useUnlockLead();
  const reqUnlockMut = useRequestUnlockLead();
  const convertMut = useConvertLead();

  const [toStatus, setToStatus] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [clientOtp, setClientOtp] = React.useState("");
  const [unlockReason, setUnlockReason] = React.useState("");
  const [otpSentTo, setOtpSentTo] = React.useState("");

  React.useEffect(() => {
    if (lead) {
      setToStatus(lead.status);
      setRemarks("");
      setClientOtp("");
      setUnlockReason("");
      setOtpSentTo("");
    }
  }, [lead]);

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
    if (!lead || !toStatus) return;
    if (toStatus === "WON" && clientOtp.trim().length !== 6) {
      toast.error("Enter the 6-digit Client Email OTP to mark WON");
      return;
    }
    try {
      await stageMut.mutateAsync({
        id: lead.id,
        toStatus,
        remarks,
        clientOtp: toStatus === "WON" ? clientOtp.trim() : undefined,
      });
      toast.success(`Lead moved to ${toStatus.replaceAll("_", " ")}`);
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
      title={lead ? `Pipeline & History — ${lead.leadCode} (${lead.businessName})` : "Lead Pipeline"}
      subtitle="Full chronological stage timeline including loop-backs, Client Email OTP for WON, and conversion."
      size="lg"
    >
      {isLoading || !lead ? (
        <TableSkeleton rows={4} cols={3} />
      ) : (
        <div className="space-y-4">
          {/* Status Banner */}
          <div className="p-3 border border-border rounded-sm bg-muted/40 flex flex-wrap items-center justify-between gap-2">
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

          {/* Unlock Form if Locked (SuperAdmin/Admin unlock directly; regular staff request permission!) */}
          {lead.isLocked && (
            <div className="p-3.5 border border-rose-500/30 bg-rose-500/5 rounded-sm space-y-2.5">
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
            <div className="p-3.5 border border-border rounded-sm bg-surface space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label required>Move to Stage</Label>
                  <SearchableSelect
                    options={LEAD_STAGE_OPTIONS}
                    value={toStatus}
                    onChange={setToStatus}
                    isClearable={false}
                  />
                </div>
                {toStatus === "WON" && (
                  <div>
                    <Label required>Client Email OTP (6 Digits)</Label>
                    <div className="flex gap-1.5">
                      <Input
                        value={clientOtp}
                        onChange={(e) => setClientOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder="6-digit OTP"
                        maxLength={6}
                        className="font-mono tracking-widest"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={handleRequestOtp}
                        isLoading={requestOtpMut.isPending}
                      >
                        <MailCheck size={13} /> Send OTP
                      </Button>
                    </div>
                    {otpSentTo && (
                      <p className="text-[11px] text-emerald-600 mt-0.5">OTP emailed to {otpSentTo} (valid 10m)</p>
                    )}
                  </div>
                )}
              </div>
              <div>
                <Label>Stage Remarks</Label>
                <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Notes about this discussion / negotiation / loop-back..." />
              </div>
              <div className="flex justify-end">
                <Button size="sm" onClick={handleMoveStage} isLoading={stageMut.isPending}>
                  Update Stage <ArrowRight size={13} />
                </Button>
              </div>
            </div>
          )}

          {/* Full Chronological History */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Stage Timeline ({lead.stageHistory?.length ?? 0} transitions)
            </h3>
            <div className="border border-border rounded-sm divide-y divide-border/70 max-h-60 overflow-y-auto">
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
                    <p>{new Date(h.changedAt).toLocaleString()}</p>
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
