"use client";

import * as React from "react";
import {
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Paperclip,
  Play,
  Plus,
  Send,
  Trash2,
  Undo2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { resolveUploadUrl } from "@/common/utility/apiClient";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useConfirm } from "@/common/hooks/useConfirm";
import { useTenantStore } from "@/store/useTenantStore";
import {
  useAssignDeliverable,
  useDeleteDeliverable,
  useDeleteDeliverableLog,
  useLogDeliverableProgress,
  useUpdateDeliverable,
  type CycleDeliverableItem,
  type DeliverableProofFile,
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

function ProofAttachmentGallery({ files }: { files?: DeliverableProofFile[] | null }) {
  if (!Array.isArray(files) || files.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {files.map((att, idx) => {
        const src = resolveUploadUrl(att.url);
        if (att.mediaType === "image") {
          return (
            <a
              key={`${att.url}-${idx}`}
              href={src}
              target="_blank"
              rel="noreferrer"
              className="block w-28 border border-border rounded-sm overflow-hidden hover:border-primary transition-colors bg-surface"
            >
              <img src={src} alt={att.fileName} className="w-full h-18 object-cover" />
              <p className="px-1.5 py-0.5 text-[9.5px] truncate text-muted-foreground">{att.fileName}</p>
            </a>
          );
        }
        if (att.mediaType === "video") {
          return (
            <div key={`${att.url}-${idx}`} className="w-56 border border-border rounded-sm overflow-hidden bg-black">
              <video controls preload="metadata" src={src} className="w-full max-h-32" />
              <p className="px-1.5 py-0.5 text-[9.5px] text-slate-200 truncate">{att.fileName}</p>
            </div>
          );
        }
        return (
          <a
            key={`${att.url}-${idx}`}
            href={src}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-sm border border-border bg-muted/40 text-[11px] font-semibold text-primary hover:underline"
          >
            <FileText size={12} /> {att.fileName}
          </a>
        );
      })}
    </div>
  );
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
  const confirm = useConfirm();
  const currentUser = useTenantStore((s) => s.user);
  const logMut = useLogDeliverableProgress();
  const deleteLogMut = useDeleteDeliverableLog();
  const assignMut = useAssignDeliverable();
  const updateMut = useUpdateDeliverable();
  const deleteDelMut = useDeleteDeliverable();

  const [showLogComposer, setShowLogComposer] = React.useState(false);
  const [showAssignRow, setShowAssignRow] = React.useState(false);
  const [showEditRow, setShowEditRow] = React.useState(false);

  // Progress log fields
  const [qtyAdded, setQtyAdded] = React.useState(1);
  const [proofUrl, setProofUrl] = React.useState("");
  const [minutes, setMinutes] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [proofFiles, setProofFiles] = React.useState<File[]>([]);

  // Assign fields
  const [selUserId, setSelUserId] = React.useState(deliverable.assignedToUserId ?? "");
  const [selTeamId, setSelTeamId] = React.useState(deliverable.assignedTeamId ?? "");

  // Admin edit commitment fields
  const [editTitle, setEditTitle] = React.useState(deliverable.title);
  const [editTarget, setEditTarget] = React.useState(deliverable.targetCount);
  const [editUnit, setEditUnit] = React.useState(deliverable.unitLabel);
  const [editDue, setEditDue] = React.useState(deliverable.dueDate ? String(deliverable.dueDate).slice(0, 10) : "");
  const [editInstr, setEditInstr] = React.useState(deliverable.instructions ?? "");

  React.useEffect(() => {
    setSelUserId(deliverable.assignedToUserId ?? "");
    setSelTeamId(deliverable.assignedTeamId ?? "");
    setEditTitle(deliverable.title);
    setEditTarget(deliverable.targetCount);
    setEditUnit(deliverable.unitLabel);
    setEditDue(deliverable.dueDate ? String(deliverable.dueDate).slice(0, 10) : "");
    setEditInstr(deliverable.instructions ?? "");
  }, [deliverable]);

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
        proofFiles,
      });
      toast.success(`Logged +${qtyAdded} ${deliverable.unitLabel} on ${deliverable.title}`);
      setQtyAdded(1);
      setProofUrl("");
      setMinutes("");
      setRemarks("");
      setProofFiles([]);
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

  const handleSaveEdit = async () => {
    try {
      await updateMut.mutateAsync({
        id: deliverable.id,
        body: {
          title: editTitle.trim(),
          targetCount: Math.max(1, Number(editTarget) || 1),
          unitLabel: editUnit.trim() || "Nos",
          dueDate: editDue || null,
          instructions: editInstr.trim() || null,
        },
      });
      toast.success("Deliverable commitment updated");
      setShowEditRow(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  };

  return (
    <div id={`deliverable-${deliverable.id}`} className="card-3d p-4 space-y-3">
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
          {deliverable.instructions && (
            <p className="text-[11.5px] text-muted-foreground bg-muted/40 border border-border/70 px-2.5 py-1 rounded-sm mt-1">
              <strong>Brief:</strong> {deliverable.instructions}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {!cycleVerified && deliverable.status === "PENDING" && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => updateMut.mutate({ id: deliverable.id, body: { status: "IN_PROGRESS" } })}
              isLoading={updateMut.isPending}
            >
              <Play size={11} className="text-blue-600" /> Start Working
            </Button>
          )}
          {canAssign && !cycleVerified && (
            <>
              <Button size="sm" variant="secondary" onClick={() => { setShowEditRow((v) => !v); setShowAssignRow(false); }}>
                <Edit3 size={12} /> Edit
              </Button>
              <Button size="sm" variant="secondary" onClick={() => { setShowAssignRow((v) => !v); setShowEditRow(false); }}>
                <UserCheck size={12} /> {deliverable.assignedToUser || deliverable.assignedTeam ? "Reassign" : "Assign"}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="text-danger h-8 w-8"
                title="Delete deliverable commitment"
                onClick={async () => {
                  const ok = await confirm({
                    title: `Remove '${deliverable.title}'?`,
                    message: "This removes this deliverable and its logs from this cycle.",
                    confirmLabel: "Remove",
                  });
                  if (ok) deleteDelMut.mutate(deliverable.id);
                }}
              >
                <Trash2 size={13} />
              </Button>
            </>
          )}
          {!cycleVerified && (
            <Button
              size="sm"
              variant={showLogComposer ? "secondary" : "primary"}
              onClick={() => setShowLogComposer((v) => !v)}
            >
              <Plus size={12} /> {showLogComposer ? "Hide Entry" : "Update Progress & Proof"}
            </Button>
          )}
        </div>
      </div>

      {/* Visual Progress Bar + Slot Pills (shows e.g. #1 Done, #2 Done, #3 Pending for small targets <= 15!) */}
      <div className="space-y-1.5">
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
        {deliverable.targetCount <= 15 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {Array.from({ length: deliverable.targetCount }).map((_, idx) => {
              const done = idx < deliverable.completedCount;
              return (
                <span
                  key={idx}
                  className={`px-2 py-0.5 rounded-sm text-[10px] font-bold border ${
                    done
                      ? "bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-700 dark:text-emerald-300"
                      : "bg-muted/50 border-border text-muted-foreground"
                  }`}
                >
                  #{idx + 1} {done ? "Done" : "Pending"}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Inline Admin Edit Commitment Panel */}
      {canAssign && showEditRow && !cycleVerified && (
        <div className="p-3 rounded-sm border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-2.5">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
            Edit Deliverable Commitment
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 items-end">
            <div className="lg:col-span-2"><Label>Title</Label><Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} /></div>
            <div><Label>Target Qty</Label><Input type="number" min={1} value={editTarget} onChange={(e) => setEditTarget(Number(e.target.value))} /></div>
            <div><Label>Unit</Label><Input value={editUnit} onChange={(e) => setEditUnit(e.target.value)} /></div>
            <div><Label>Due Date</Label><Input type="date" value={editDue} onChange={(e) => setEditDue(e.target.value)} /></div>
            <div className="sm:col-span-2 lg:col-span-4"><Label>Instructions / Creative Brief</Label><Input value={editInstr} onChange={(e) => setEditInstr(e.target.value)} placeholder="Hashtags, CTA, brand guidelines..." /></div>
            <Button size="sm" onClick={handleSaveEdit} isLoading={updateMut.isPending}>Save Changes</Button>
          </div>
        </div>
      )}

      {/* Inline Assignment Panel */}
      {canAssign && showAssignRow && !cycleVerified && (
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

      {/* Inline Progress + Proof Upload Form (Images, Videos, PDFs + Live Link!) */}
      {showLogComposer && !cycleVerified && (
        <form onSubmit={handleLogSubmit} className="p-3 rounded-sm border border-border bg-muted/40 space-y-2.5">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-primary">
            Submit Completed Work &amp; Proof (URL + Screenshots / Video / PDF)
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
              <Label>Live Proof URL (Instagram Reel / YouTube Short / Ad Link)</Label>
              <Input
                value={proofUrl}
                onChange={(e) => setProofUrl(e.target.value)}
                placeholder="https://instagram.com/reel/... or youtube.com/shorts/..."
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

            <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-sm border border-border bg-surface hover:bg-surface-hover text-xs font-semibold cursor-pointer">
                <Paperclip size={13} className="text-primary" /> Upload Proof Screenshot / Video / PDF
                <input
                  type="file"
                  multiple
                  accept="image/*,video/*,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const picked = Array.from(e.target.files ?? []);
                    if (picked.length) setProofFiles((prev) => [...prev, ...picked].slice(0, 5));
                    e.target.value = "";
                  }}
                />
              </label>
              {proofFiles.map((f, idx) => (
                <span key={`${f.name}-${idx}`} className="inline-flex items-center gap-1 px-2 py-1 rounded-sm border border-border bg-surface text-[11px] font-semibold">
                  {f.type.startsWith("image/") ? <ImageIcon size={11} className="text-blue-600" /> : f.type.startsWith("video/") ? <Film size={11} className="text-purple-600" /> : <FileText size={11} />}
                  <span className="max-w-[140px] truncate">{f.name}</span>
                  <button type="button" onClick={() => setProofFiles((prev) => prev.filter((_, i) => i !== idx))} className="text-muted-foreground hover:text-danger cursor-pointer">
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <Input
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Work notes / caption / campaign KPI summary / client feedback..."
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
          <div className="divide-y divide-border/50 border border-border/70 rounded-sm bg-surface max-h-72 overflow-y-auto">
            {deliverable.logs.map((lg) => {
              const canUndo =
                !cycleVerified &&
                (canAssign || (currentUser?.id && (lg.completedBy?.id === currentUser.id || lg.completedByUserId === currentUser.id)));
              return (
                <div key={lg.id} className="px-3 py-2.5 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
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
                          Live Link <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10.5px] font-mono text-muted-foreground">
                        {new Date(lg.loggedAt).toLocaleString()}
                      </span>
                      {canUndo && (
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await confirm({
                              title: `Undo +${lg.quantityAdded} ${deliverable.unitLabel} log?`,
                              message: "Completed count will be decremented accordingly.",
                              confirmLabel: "Undo Log",
                            });
                            if (ok) deleteLogMut.mutate(lg.id);
                          }}
                          className="p-1 rounded-sm text-muted-foreground hover:text-danger hover:bg-surface-hover cursor-pointer"
                          title="Undo / Remove this log"
                        >
                          <Undo2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                  {lg.remarks && <p className="text-[11px] text-muted-foreground">{lg.remarks}</p>}
                  <ProofAttachmentGallery files={lg.proofAttachmentsJson} />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
