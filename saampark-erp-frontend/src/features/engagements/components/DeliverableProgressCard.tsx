"use client";

import * as React from "react";
import { CheckCircle2, Clock, ExternalLink, Link2, Plus, Send, UserCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import {
  useAssignDeliverable,
  useLogDeliverableProgress,
  type CycleDeliverableItem,
} from "../hooks/useEngagements";

interface UserOpt {
  id: string;
  fullName: string;
  email: string;
}
interface TeamOpt {
  id: string;
  name: string;
}

export function DeliverableProgressCard({
  deliverable,
  canAssign,
  users,
  teams,
  cycleVerified,
  contextBadge,
}: {
  deliverable: CycleDeliverableItem;
  canAssign: boolean;
  users: UserOpt[];
  teams: TeamOpt[];
  cycleVerified?: boolean;
  contextBadge?: React.ReactNode;
}) {
  const logMut = useLogDeliverableProgress();
  const assignMut = useAssignDeliverable();

  const [showLogComposer, setShowLogComposer] = React.useState(false);
  const [showAssignRow, setShowAssignRow] = React.useState(false);
  const [qtyAdded, setQtyAdded] = React.useState(1);
  const [proofUrl, setProofUrl] = React.useState("");
  const [minutes, setMinutes] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [selUserId, setSelUserId] = React.useState(deliverable.assignedToUserId ?? "");
  const [selTeamId, setSelTeamId] = React.useState(deliverable.assignedTeamId ?? "");

  React.useEffect(() => {
    setSelUserId(deliverable.assignedToUserId ?? "");
    setSelTeamId(deliverable.assignedTeamId ?? "");
  }, [deliverable.assignedToUserId, deliverable.assignedTeamId]);

  const pct = Math.min(100, Math.round((deliverable.completedCount / Math.max(1, deliverable.targetCount)) * 100));
  const isComplete = deliverable.completedCount >= deliverable.targetCount && deliverable.status === "COMPLETED";
  const remaining = Math.max(0, deliverable.targetCount - deliverable.completedCount);

  const handleLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (qtyAdded < 1) return toast.error("Quantity must be at least 1");
    try {
      await logMut.mutateAsync({
        id: deliverable.id,
        quantityAdded: qtyAdded,
        proofUrl: proofUrl.trim() || undefined,
        timeSpentMinutes: minutes ? Number(minutes) : undefined,
        remarks: remarks.trim() || undefined,
      });
      toast.success(`Logged +${qtyAdded} ${deliverable.unitLabel} on ${deliverable.title}`);
      setQtyAdded(1);
      setProofUrl("");
      setMinutes("");
      setRemarks("");
      setShowLogComposer(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to log progress");
    }
  };

  const handleSaveAssign = async () => {
    try {
      await assignMut.mutateAsync({
        id: deliverable.id,
        assignedToUserId: selUserId || null,
        assignedTeamId: selTeamId || null,
      });
      toast.success(`Updated assignee for ${deliverable.title}`);
      setShowAssignRow(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Assignment failed");
    }
  };

  return (
    <div className="card-3d p-4 space-y-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-extrabold text-foreground">{deliverable.title}</h3>
            <StatusBadge status={deliverable.status} />
            {contextBadge}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            {deliverable.assignedToUser ? (
              <Badge tone="blue">
                <UserCheck size={11} /> {deliverable.assignedToUser.fullName}
              </Badge>
            ) : deliverable.assignedTeam ? (
              <Badge tone="purple">
                <Users size={11} /> Team: {deliverable.assignedTeam.name}
              </Badge>
            ) : (
              <Badge tone="amber">Unassigned</Badge>
            )}
            {deliverable.dueDate && (
              <span className="inline-flex items-center gap-1 font-mono">
                <Clock size={11} /> Due {String(deliverable.dueDate).slice(0, 10)}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {canAssign && (
            <Button size="sm" variant="secondary" onClick={() => setShowAssignRow((v) => !v)}>
              <UserCheck size={12} /> {deliverable.assignedToUser || deliverable.assignedTeam ? "Reassign" : "Assign"}
            </Button>
          )}
          {!cycleVerified && (
            <Button
              size="sm"
              variant={showLogComposer ? "secondary" : "primary"}
              onClick={() => setShowLogComposer((v) => !v)}
            >
              <Plus size={12} /> {showLogComposer ? "Hide Entry" : "Add Progress & Proof"}
            </Button>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-muted-foreground">
            {isComplete ? (
              <span className="text-emerald-600 font-bold inline-flex items-center gap-1">
                <CheckCircle2 size={13} /> Target Completed ({pct}%)
              </span>
            ) : (
              <span>
                {pct}% Complete • <strong className="text-foreground">{remaining} {deliverable.unitLabel}</strong> remaining
              </span>
            )}
          </span>
          <span className="font-mono font-extrabold text-primary">
            {deliverable.completedCount} / {deliverable.targetCount} {deliverable.unitLabel}
          </span>
        </div>
        <div className="h-2.5 rounded-sm bar-groove-3d overflow-hidden">
          <div
            style={{ width: `${pct}%` }}
            className={`h-full bar-fill-3d transition-all duration-300 ${
              isComplete
                ? "bg-gradient-to-r from-emerald-500 to-teal-500"
                : "bg-gradient-to-r from-blue-500 to-indigo-600"
            }`}
          />
        </div>
      </div>

      {/* Inline Assignment Panel (Admin / SuperAdmin) */}
      {canAssign && showAssignRow && (
        <div className="p-3 rounded-sm border border-blue-200 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/20 grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2.5 items-end">
          <div>
            <Label>Assign Staff Member</Label>
            <SearchableSelect
              options={users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))}
              value={selUserId}
              onChange={setSelUserId}
              placeholder="Search employee..."
            />
          </div>
          <div>
            <Label>Or Assign Team Pod</Label>
            <SearchableSelect
              options={teams.map((t) => ({ value: t.id, label: t.name }))}
              value={selTeamId}
              onChange={setSelTeamId}
              placeholder="Optional team..."
            />
          </div>
          <Button size="sm" onClick={handleSaveAssign} isLoading={assignMut.isPending}>
            Save Assignee
          </Button>
        </div>
      )}

      {/* Inline Progress & Proof Form (Right inside the page — no modal!) */}
      {showLogComposer && !cycleVerified && (
        <form
          onSubmit={handleLogSubmit}
          className="p-3 rounded-sm border border-border bg-muted/40 space-y-2.5"
        >
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-primary">
            Log Completed Work &amp; Live Proof
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <Label required>Qty Done ({deliverable.unitLabel})</Label>
              <Input
                type="number"
                min={1}
                value={qtyAdded}
                onChange={(e) => setQtyAdded(Math.max(1, Number(e.target.value) || 1))}
              />
            </div>
            <div className="lg:col-span-2">
              <Label>Live Proof URL (Reel / Ad / Post / Report Link)</Label>
              <Input
                value={proofUrl}
                onChange={(e) => setProofUrl(e.target.value)}
                placeholder="https://instagram.com/reel/... or Drive link"
                leftIcon={<Link2 size={13} />}
              />
            </div>
            <div>
              <Label>Time Spent (mins)</Label>
              <Input
                type="number"
                min={0}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                placeholder="e.g. 45"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <Input
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Work notes / campaign summary / client feedback..."
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" size="sm" className="w-full" isLoading={logMut.isPending}>
                <Send size={12} /> Save Progress
              </Button>
            </div>
          </div>
        </form>
      )}

      {/* Chronological Proof & Work History */}
      {deliverable.logs && deliverable.logs.length > 0 && (
        <div className="pt-2 border-t border-border/70 space-y-1.5">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">
            Submitted Work &amp; Proof History ({deliverable.logs.length})
          </p>
          <div className="divide-y divide-border/50 border border-border/70 rounded-sm bg-surface max-h-48 overflow-y-auto">
            {deliverable.logs.map((lg) => (
              <div key={lg.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="emerald">+{lg.quantityAdded} {deliverable.unitLabel}</Badge>
                    <span className="font-bold text-foreground">{lg.completedBy?.fullName || "Staff"}</span>
                    {lg.timeSpentMinutes && (
                      <span className="text-[10.5px] text-muted-foreground">({lg.timeSpentMinutes} min)</span>
                    )}
                    {lg.proofUrl && (
                      <a
                        href={lg.proofUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                      >
                        View Proof <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                  {lg.remarks && <p className="text-[11px] text-muted-foreground">{lg.remarks}</p>}
                </div>
                <span className="text-[10.5px] font-mono text-muted-foreground shrink-0">
                  {new Date(lg.loggedAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
