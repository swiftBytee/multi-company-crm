"use client";

import { Fragment, useState, type ComponentType } from "react";
import {
  ArrowDown,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Handshake,
  Info,
  Lock,
  MapPin,
  MessageCircle,
  MessageSquare,
  Pencil,
  Phone,
  PhoneCall,
  Sparkles,
  Store,
  Trash2,
  Trophy,
  Unlock,
  User,
  Wrench,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { StatusBadge } from "@/common/components/StatusBadge";
import { UserAvatar } from "@/common/components/UserAvatar";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { formatTime12Hr } from "@/common/utility/timeFormat";
import { useTenantStore } from "@/store/useTenantStore";
import type { LeadRecord } from "../schemas/lead.schema";
import { useLockLead, useUnlockLead, useUpdateLeadStage } from "../hooks/useLeads";

const KANBAN_COLUMNS: Array<{ id: string; label: string; headerBg: string; countBg: string; topBorder: string }> = [
  { id: "NEW", label: "New", headerBg: "bg-sky-50/90 dark:bg-sky-950/35 text-sky-900 dark:text-sky-200", countBg: "bg-sky-200/80 text-sky-800 dark:bg-sky-800 dark:text-sky-100", topBorder: "border-t-sky-500" },
  { id: "CONTACTED", label: "Contacted", headerBg: "bg-cyan-50/90 dark:bg-cyan-950/35 text-cyan-900 dark:text-cyan-200", countBg: "bg-cyan-200/80 text-cyan-800 dark:bg-cyan-800 dark:text-cyan-100", topBorder: "border-t-cyan-500" },
  { id: "QUALIFIED", label: "Qualified", headerBg: "bg-teal-50/90 dark:bg-teal-950/35 text-teal-900 dark:text-teal-200", countBg: "bg-teal-200/80 text-teal-800 dark:bg-teal-800 dark:text-teal-100", topBorder: "border-t-teal-500" },
  { id: "DISCUSSION", label: "Discussion", headerBg: "bg-indigo-50/90 dark:bg-indigo-950/35 text-indigo-900 dark:text-indigo-200", countBg: "bg-indigo-200/80 text-indigo-800 dark:bg-indigo-800 dark:text-indigo-100", topBorder: "border-t-indigo-500" },
  { id: "PROPOSAL_SENT", label: "Proposal Sent", headerBg: "bg-blue-50/90 dark:bg-blue-950/35 text-blue-900 dark:text-blue-200", countBg: "bg-blue-200/80 text-blue-800 dark:bg-blue-800 dark:text-blue-100", topBorder: "border-t-blue-600" },
  { id: "NEGOTIATION", label: "Negotiation", headerBg: "bg-purple-50/90 dark:bg-purple-950/35 text-purple-900 dark:text-purple-200", countBg: "bg-purple-200/80 text-purple-800 dark:bg-purple-800 dark:text-purple-100", topBorder: "border-t-purple-500" },
  { id: "STORE_VISIT", label: "Store Visit", headerBg: "bg-amber-50/90 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200", countBg: "bg-amber-200/80 text-amber-800 dark:bg-amber-800 dark:text-amber-100", topBorder: "border-t-amber-500" },
  { id: "OFFICE_VISIT", label: "Our Office Visit", headerBg: "bg-orange-50/90 dark:bg-orange-950/35 text-orange-900 dark:text-orange-200", countBg: "bg-orange-200/80 text-orange-800 dark:bg-orange-800 dark:text-orange-100", topBorder: "border-t-orange-500" },
  { id: "WON", label: "Won", headerBg: "bg-emerald-50/90 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200", countBg: "bg-emerald-200/80 text-emerald-800 dark:bg-emerald-800 dark:text-emerald-100", topBorder: "border-t-emerald-500" },
  { id: "LOST", label: "Lost", headerBg: "bg-rose-50/90 dark:bg-rose-950/35 text-rose-900 dark:text-rose-200", countBg: "bg-rose-200/80 text-rose-800 dark:bg-rose-800 dark:text-rose-100", topBorder: "border-t-rose-500" },
];

const STAGE_ICON_META: Record<string, { icon: ComponentType<{ size?: number }>; cls: string; label: string }> = {
  NEW: { icon: Sparkles, cls: "bg-sky-100 text-sky-700 border-sky-200", label: "New" },
  CONTACTED: { icon: PhoneCall, cls: "bg-cyan-100 text-cyan-700 border-cyan-200", label: "Contacted" },
  QUALIFIED: { icon: CheckCircle2, cls: "bg-teal-100 text-teal-700 border-teal-200", label: "Qualified" },
  DISCUSSION: { icon: MessageSquare, cls: "bg-indigo-100 text-indigo-700 border-indigo-200", label: "Discussion" },
  PROPOSAL_SENT: { icon: FileText, cls: "bg-blue-100 text-blue-700 border-blue-200", label: "Proposal Sent" },
  NEGOTIATION: { icon: Handshake, cls: "bg-purple-100 text-purple-700 border-purple-200", label: "Negotiation" },
  STORE_VISIT: { icon: Store, cls: "bg-amber-100 text-amber-700 border-amber-200", label: "Store Visit" },
  OFFICE_VISIT: { icon: Building2, cls: "bg-orange-100 text-orange-700 border-orange-200", label: "Our Office Visit" },
  WON: { icon: Trophy, cls: "bg-emerald-100 text-emerald-700 border-emerald-200", label: "Won" },
  LOST: { icon: XCircle, cls: "bg-rose-100 text-rose-700 border-rose-200", label: "Lost" },
};

const SPECIAL_HIGHLIGHT_STAGES: Array<{ id: string; label: string; cls: string; icon: ComponentType<{ size?: number }> }> = [
  { id: "STORE_VISIT", label: "Store Visit", cls: "bg-amber-100 text-amber-800 border-amber-300", icon: Store },
  { id: "OFFICE_VISIT", label: "Office Visit", cls: "bg-orange-100 text-orange-800 border-orange-300", icon: Building2 },
  { id: "PROPOSAL_SENT", label: "Proposal Sent", cls: "bg-blue-100 text-blue-800 border-blue-300", icon: FileText },
];

function fmtShortDate(iso?: string | null): string {
  if (!iso) return "—";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function fmtWaLink(phone?: string | null): string {
  const d = (phone || "").replace(/\D/g, "");
  const full = d.length === 10 ? `91${d}` : d;
  return `https://wa.me/${full}`;
}

export function LeadKanbanBoard({
  leads,
  stageCounts,
  onOpenStage,
  onEdit,
  onDelete,
}: {
  leads: LeadRecord[];
  stageCounts?: Record<string, number>;
  onOpenStage: (lead: LeadRecord) => void;
  onEdit: (lead: LeadRecord) => void;
  onDelete: (lead: LeadRecord) => void;
}) {
  const { user, activeRole } = useTenantStore();
  const isSuperAdmin = Boolean(user?.isSuperAdmin || activeRole?.slug === "super-admin");
  const isAdmin = isSuperAdmin || activeRole?.slug === "admin";

  const stageMut = useUpdateLeadStage();
  const unlockMut = useUnlockLead();
  const lockMut = useLockLead();

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);
  const [flowLead, setFlowLead] = useState<LeadRecord | null>(null);

  const handleDrop = async (targetStage: string) => {
    setOverStage(null);
    if (!draggedId) return;
    const lead = leads.find((l) => l.id === draggedId);
    setDraggedId(null);
    if (!lead || lead.status === targetStage) return;

    if (lead.isLocked && !isSuperAdmin) {
      toast.error("Lead is locked (follow-up exceeded). Request Admin unlock permission.");
      onOpenStage(lead);
      return;
    }
    if (targetStage === "WON") {
      toast.info("Marking WON requires Client Email OTP — opening verification modal.");
      onOpenStage(lead);
      return;
    }
    try {
      await stageMut.mutateAsync({ id: lead.id, toStatus: targetStage, remarks: `Moved via Kanban to ${targetStage}` });
      toast.success(`${lead.businessName} moved to ${targetStage.replaceAll("_", " ")}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Stage move blocked");
    }
  };

  return (
    <>
      <div className="flex gap-4 overflow-x-auto pb-4 -mx-1 px-1">
        {KANBAN_COLUMNS.map((col) => {
          const colLeads = leads.filter((l) => l.status === col.id);
          const isOver = overStage === col.id;
          return (
            <div
              key={col.id}
              onDragOver={(e) => { e.preventDefault(); setOverStage(col.id); }}
              onDragLeave={() => setOverStage(null)}
              onDrop={() => void handleDrop(col.id)}
              className={`w-[345px] shrink-0 rounded-sm border border-border border-t-[3px] ${col.topBorder} bg-muted/25 flex flex-col max-h-[76vh] transition-all ${
                isOver ? "ring-2 ring-primary/40 bg-blue-50/40 dark:bg-blue-950/20" : ""
              }`}
            >
              <div className={`px-3.5 py-2.5 border-b border-border flex items-center justify-between ${col.headerBg}`}>
                <span className="font-extrabold text-[13px] tracking-tight">{col.label}</span>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold font-mono ${col.countBg}`}>
                  {stageCounts ? (stageCounts[col.id] ?? 0) : colLeads.length}
                </span>
              </div>

              <div className="p-3 space-y-3 overflow-y-auto flex-1">
                {colLeads.length === 0 ? (
                  <div className="border border-dashed border-border rounded-sm py-9 px-3 text-center text-[11px] text-muted-foreground">
                    No leads in {col.label}
                    <div className="text-[10px] opacity-75 mt-0.5">Drag a lead card here</div>
                  </div>
                ) : (
                  colLeads.map((l) => {
                    const historySteps =
                      l.stageHistory && l.stageHistory.length > 0
                        ? l.stageHistory.map((h) => h.toStatus)
                        : [l.status];
                    const visitedSet = new Set([...historySteps, l.status]);
                    const highlights = SPECIAL_HIGHLIGHT_STAGES.filter((s) => visitedSet.has(s.id));

                    const remOverdue =
                      l.reminderDate &&
                      !["WON", "LOST"].includes(l.status) &&
                      new Date(l.reminderDate).getTime() < Date.now() - 86400000;
                    const locationStr = [l.city, l.district || l.state].filter(Boolean).join(", ") || "—";
                    const assigneeObj = l.assignedTo || l.owner || l.telecaller;
                    const phoneDisplay = [l.phone, l.secondaryPhone].filter(Boolean).join(" / ");
                    const canDrag = !l.isLocked || isSuperAdmin;

                    return (
                      <div
                        key={l.id}
                        draggable={canDrag}
                        onDragStart={() => setDraggedId(l.id)}
                        onDragEnd={() => { setDraggedId(null); setOverStage(null); }}
                        className={`p-3 rounded-sm bg-surface border shadow-xs hover:shadow-md space-y-2.5 text-xs transition-all ${
                          l.isLocked
                            ? "border-rose-400 bg-rose-50/20 dark:bg-rose-950/10 ring-1 ring-rose-200/70"
                            : "border-border hover:border-blue-300"
                        } ${canDrag ? "cursor-grab active:cursor-grabbing" : ""}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Building2 size={14} className="text-blue-600 shrink-0" />
                            <button
                              type="button"
                              onClick={() => onEdit(l)}
                              className="font-extrabold text-[13px] text-blue-600 hover:underline truncate text-left cursor-pointer"
                            >
                              {l.businessName}
                            </button>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setFlowLead(l)}
                              title="View full stage flow timeline"
                              className="w-5 h-5 rounded-full border border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 flex items-center justify-center cursor-pointer"
                            >
                              <Info size={12} />
                            </button>
                            <span className="text-[10.5px] text-muted-foreground font-medium whitespace-nowrap">
                              {fmtShortDate(l.createdAt)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          <StatusBadge status={l.status} />
                          {l.isLocked && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm bg-rose-600 text-white text-[10px] font-extrabold">
                              <Lock size={9} /> LOCKED
                            </span>
                          )}
                          {highlights.map((hl) => {
                            const HIcon = hl.icon;
                            return (
                              <span
                                key={hl.id}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm border text-[9.5px] font-extrabold ${hl.cls}`}
                              >
                                <HIcon size={9} /> {hl.label}
                              </span>
                            );
                          })}
                        </div>

                        <div className="flex items-stretch gap-2">
                          <div className={`flex-1 min-w-0 space-y-1.5 ${l.isLocked && !isAdmin ? "opacity-60 select-none" : ""}`}>
                            <div className="flex items-center gap-1.5 text-foreground">
                              <User size={13} className="text-emerald-600 shrink-0" />
                              <span className="font-bold truncate">{l.primaryContact}</span>
                            </div>

                            <div className="flex items-center gap-1.5 text-foreground">
                              <Phone size={13} className="text-blue-600 shrink-0" />
                              <span className="font-mono font-semibold text-[11px] truncate" title={phoneDisplay}>
                                {phoneDisplay}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-1.5">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <Wrench size={12} className="text-slate-400 shrink-0" />
                                <span className="text-muted-foreground truncate text-[11px]">
                                  <strong className="text-foreground">{l.interestedCat?.name || "-"}</strong>
                                </span>
                              </div>
                              {l.source && (
                                <span className="px-1.5 py-0.5 rounded-sm bg-muted border border-border text-[9.5px] font-semibold text-foreground/80 shrink-0">
                                  {l.source}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <Clock size={13} className={remOverdue ? "text-rose-600 shrink-0" : "text-amber-500 shrink-0"} />
                              <span className={`truncate text-[11px] font-bold ${remOverdue ? "text-rose-600" : "text-amber-600"}`}>
                                {l.reminderDate
                                  ? `${fmtShortDate(l.reminderDate)}${l.reminderTime ? ` ${formatTime12Hr(l.reminderTime)}` : ""}`
                                  : "No Reminder"}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 text-foreground">
                              <MapPin size={13} className="text-rose-500 shrink-0" />
                              <span className="font-semibold text-[11px] truncate">{locationStr}</span>
                            </div>

                            <div className="pt-0.5">
                              <UserAvatar name={assigneeObj?.fullName} avatarUrl={assigneeObj?.avatarUrl} size="xs" />
                            </div>
                          </div>

                          {/* Vertical Stage Flow Rail at Right Side */}
                          <button
                            type="button"
                            onClick={() => setFlowLead(l)}
                            title="Click to open full stage-changing flow popup"
                            className="w-8 shrink-0 rounded-sm bg-muted/55 border border-border hover:border-primary/60 py-1.5 px-1 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer"
                          >
                            {historySteps.slice(-4).map((st, idx) => {
                              const meta = STAGE_ICON_META[st] ?? STAGE_ICON_META.NEW;
                              const Icon = meta.icon;
                              return (
                                <Fragment key={`${l.id}-vic-${idx}`}>
                                  {idx > 0 && <ArrowDown size={8} className="text-muted-foreground" />}
                                  <span
                                    className={`w-5 h-5 rounded-full border flex items-center justify-center ${meta.cls}`}
                                    title={meta.label}
                                  >
                                    <Icon size={10} />
                                  </span>
                                </Fragment>
                              );
                            })}
                            {historySteps.length > 4 && (
                              <span className="text-[8.5px] font-extrabold text-primary leading-none mt-0.5">
                                +{historySteps.length - 4}
                              </span>
                            )}
                          </button>
                        </div>

                        <div className="pt-2 border-t border-border/70 flex items-center justify-center gap-2">
                          <a href={`tel:${l.phone}`} title={`Call ${l.phone}`} className="w-7 h-7 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-600 hover:bg-blue-100 flex items-center justify-center transition-colors">
                            <Phone size={13} />
                          </a>
                          <a href={fmtWaLink(l.whatsappPhone || l.phone)} target="_blank" rel="noreferrer" title="WhatsApp" className="w-7 h-7 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 hover:bg-emerald-100 flex items-center justify-center transition-colors">
                            <MessageCircle size={13} />
                          </a>
                          <button type="button" onClick={() => onEdit(l)} title="Edit Lead" className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 flex items-center justify-center transition-colors cursor-pointer">
                            <Pencil size={13} />
                          </button>
                          <button type="button" onClick={() => onDelete(l)} title="Delete Lead" className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-rose-100 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer">
                            <Trash2 size={13} />
                          </button>
                          {l.isLocked && isAdmin ? (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await unlockMut.mutateAsync({ id: l.id, reason: "Direct SuperAdmin/Admin unlock from Kanban" });
                                  toast.success(`Unlocked ${l.businessName}`);
                                } catch (e) { toast.error(e instanceof Error ? e.message : "Unlock failed"); }
                              }}
                              title="Unlock Lead Directly (SuperAdmin / Admin)"
                              className="px-2.5 h-7 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-700 hover:bg-emerald-100 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Unlock size={11} /> Unlock
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                if (!l.isLocked && isAdmin) {
                                  void lockMut.mutateAsync({ id: l.id, reason: "Manually locked from Kanban" }).then(() => toast.success("Lead locked"));
                                } else {
                                  onOpenStage(l);
                                }
                              }}
                              title={l.isLocked ? "Lead Locked — Click to Request Unlock" : isAdmin ? "Lock Lead" : "Move Stage"}
                              className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                                l.isLocked ? "bg-rose-100 text-rose-600 ring-1 ring-rose-300" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-100 hover:text-blue-600"
                              }`}
                            >
                              <Lock size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>

      <AppPopup
        visible={Boolean(flowLead)}
        onClose={() => setFlowLead(null)}
        title={flowLead ? `Stage Flow History — ${flowLead.businessName}` : "Stage Flow"}
        subtitle={flowLead ? `${flowLead.leadCode} • Generated ${fmtShortDate(flowLead.createdAt)} • Current: ${flowLead.status.replaceAll("_", " ")}` : ""}
        size="md"
        footer={
          flowLead ? (
            <>
              <Button size="sm" onClick={() => { const t = flowLead; setFlowLead(null); onOpenStage(t); }}>Move / Update Stage</Button>
              <Button size="sm" variant="secondary" onClick={() => setFlowLead(null)}>Close</Button>
            </>
          ) : undefined
        }
      >
        {flowLead && (
          <div className="space-y-4 text-xs">
            {flowLead.isLocked && (
              <div className="p-2.5 rounded-sm border border-rose-200 bg-rose-50 text-rose-700 font-semibold flex items-center justify-between gap-2">
                <span>Locked: {flowLead.lockedReason || "Follow-up date exceeded."}</span>
                {isAdmin && (
                  <Button
                    size="sm"
                    variant="success"
                    onClick={async () => {
                      await unlockMut.mutateAsync({ id: flowLead.id, reason: "Unlocked from Stage Flow popup" });
                      toast.success("Lead unlocked");
                      setFlowLead(null);
                    }}
                  >
                    <Unlock size={12} /> Unlock Now
                  </Button>
                )}
              </div>
            )}

            <div className="relative pl-6 space-y-3 before:content-[''] before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-border">
              {(flowLead.stageHistory && flowLead.stageHistory.length > 0
                ? flowLead.stageHistory
                : [{ id: "init", fromStatus: null, toStatus: flowLead.status, changedAt: flowLead.createdAt || new Date().toISOString(), remarks: "Lead generated", durationMinutes: null }]
              ).map((entry, idx) => {
                const meta = STAGE_ICON_META[entry.toStatus] ?? STAGE_ICON_META.NEW;
                const Icon = meta.icon;
                return (
                  <div key={entry.id || idx} className="relative">
                    <span className={`absolute -left-6 top-0.5 w-5 h-5 rounded-full border flex items-center justify-center ${meta.cls}`}>
                      <Icon size={10} />
                    </span>
                    <div className="p-2.5 rounded-sm border border-border bg-surface space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {entry.fromStatus && (
                            <>
                              <Badge tone="slate">{entry.fromStatus.replaceAll("_", " ")}</Badge>
                              <ArrowRight size={11} className="text-muted-foreground" />
                            </>
                          )}
                          <StatusBadge status={entry.toStatus} />
                        </div>
                        <span className="font-mono text-[10.5px] text-muted-foreground">
                          {new Date(entry.changedAt).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>
                      {entry.remarks && <p className="text-muted-foreground">{entry.remarks}</p>}
                      {entry.durationMinutes ? (
                        <p className="text-[10px] font-mono text-primary">Time in previous stage: {entry.durationMinutes} min</p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </AppPopup>
    </>
  );
}
