"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  FileText,
  Film,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  Plus,
  RotateCcw,
  Send,
  UserCheck,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { DataTable } from "@/common/components/DataTable";
import { RowActions } from "@/common/components/RowActions";
import { AppPopup } from "@/common/components/AppPopup";
import { MediaRecorderBar } from "@/common/components/MediaRecorderBar";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";

interface TicketMediaAttachment {
  url: string;
  fileName: string;
  mimeType: string;
  mediaType: "image" | "audio" | "video" | "file";
  sizeBytes?: number;
  expired?: boolean;
  expiredNotice?: string;
}

interface TicketMessage {
  id: string;
  senderType: string;
  senderName: string;
  message: string;
  attachmentsJson?: TicketMediaAttachment[] | null;
  isInternalNote: boolean;
  createdAt: string;
}

interface TicketRow {
  id: string;
  ticketNo: string;
  subject: string;
  description: string;
  priority: string;
  status: string;
  createdAt: string;
  client: { companyName: string };
  assignedToId?: string | null;
  assignedTo?: { id: string; fullName: string } | null;
  project?: { projectCode: string; title: string } | null;
  messages: TicketMessage[];
}

function MediaAttachmentList({
  attachments,
}: {
  attachments?: TicketMediaAttachment[] | null;
}) {
  if (!Array.isArray(attachments) || attachments.length === 0) return null;
  return (
    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
      {attachments.map((att, idx) => {
        if (att.expired || !att.url) {
          return (
            <div
              key={`exp-${idx}`}
              className="p-2 border border-dashed border-border rounded-sm bg-muted/40 text-[11px] text-muted-foreground sm:col-span-2"
            >
              <strong>{att.fileName}</strong> —{" "}
              {att.expiredNotice ||
                "Auto-deleted after 2-month server retention policy"}
            </div>
          );
        }
        const src = resolveUploadUrl(att.url);
        if (att.mediaType === "image") {
          return (
            <a
              key={`${att.url}-${idx}`}
              href={src}
              target="_blank"
              rel="noreferrer"
              className="block border border-border rounded-sm overflow-hidden bg-black/5 hover:border-primary transition-colors"
            >
              <img
                src={src}
                alt={att.fileName}
                className="w-full max-h-48 object-cover"
              />
              <p className="px-2 py-1 text-[10px] font-medium truncate text-muted-foreground">
                {att.fileName}
              </p>
            </a>
          );
        }
        if (att.mediaType === "audio") {
          return (
            <div
              key={`${att.url}-${idx}`}
              className="p-2 border border-border rounded-sm bg-muted/40 space-y-1 sm:col-span-2"
            >
              <p className="text-[10.5px] font-semibold inline-flex items-center gap-1 text-foreground">
                <Volume2 size={12} className="text-primary" /> {att.fileName}
              </p>
              <audio
                controls
                preload="metadata"
                src={src}
                className="w-full h-9"
              />
            </div>
          );
        }
        if (att.mediaType === "video") {
          return (
            <div
              key={`${att.url}-${idx}`}
              className="border border-border rounded-sm overflow-hidden bg-black sm:col-span-2"
            >
              <video
                controls
                preload="metadata"
                src={src}
                className="w-full max-h-64"
              />
              <p className="px-2 py-1 text-[10px] text-slate-200 bg-slate-900 truncate">
                {att.fileName}
              </p>
            </div>
          );
        }
        return (
          <a
            key={`${att.url}-${idx}`}
            href={src}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm border border-border bg-muted/40 text-xs font-semibold text-primary hover:underline"
          >
            <FileText size={13} /> {att.fileName}
          </a>
        );
      })}
    </div>
  );
}

function SelectedFilesStrip({
  files,
  onRemove,
}: {
  files: File[];
  onRemove: (idx: number) => void;
}) {
  if (files.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {files.map((f, idx) => {
        const icon = f.type.startsWith("image/") ? (
          <ImageIcon size={11} className="text-blue-600" />
        ) : f.type.startsWith("audio/") ? (
          <Volume2 size={11} className="text-emerald-600" />
        ) : f.type.startsWith("video/") ? (
          <Film size={11} className="text-purple-600" />
        ) : (
          <Paperclip size={11} />
        );
        return (
          <span
            key={`${f.name}-${idx}`}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-sm border border-border bg-muted/50 text-[11px] font-semibold"
          >
            {icon}
            <span className="max-w-[160px] truncate">{f.name}</span>
            <button
              type="button"
              onClick={() => onRemove(idx)}
              className="text-muted-foreground hover:text-danger cursor-pointer"
            >
              <X size={11} />
            </button>
          </span>
        );
      })}
    </div>
  );
}

export function TicketsIndex() {
  const qc = useQueryClient();
  const user = useTenantStore((s) => s.user);
  const isClient = Boolean(user?.linkedClientId);

  const { data: staffUsers = [] } = useQuery({
    queryKey: ["rbac-users"],
    enabled: !isClient,
    queryFn: async () =>
      (
        await apiClient.get<
          Array<{ id: string; fullName: string; email: string }>
        >("/api/rbac/users")
      ).data,
  });

  const assignTicketMut = useMutation({
    mutationFn: async ({
      id,
      assignedToId,
    }: {
      id: string;
      assignedToId: string | null;
    }) =>
      apiClient.patch(`/api/projects/tickets/${id}/assign`, { assignedToId }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["erp-tickets"] });
      toast.success(res.message || "Ticket assignment updated");
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "Assign failed"),
  });

  const reopenMut = useMutation({
    mutationFn: async (id: string) =>
      apiClient.post(`/api/projects/tickets/${id}/reopen`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-tickets"] });
      toast.success("Ticket reopened");
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "Reopen failed"),
  });

  const { data: tickets = [], isLoading } = useQuery({
    queryKey: ["erp-tickets"],
    queryFn: async () =>
      (await apiClient.get<TicketRow[]>("/api/projects/tickets")).data,
  });
  const { data: clients = [] } = useQuery({
    queryKey: ["erp-clients", null],
    enabled: !isClient,
    queryFn: async () =>
      (
        await apiClient.get<
          Array<{ id: string; companyName: string; clientCode: string }>
        >("/api/crm/clients")
      ).data,
  });
  const { data: projects = [] } = useQuery({
    queryKey: ["erp-projects"],
    queryFn: async () =>
      (
        await apiClient.get<
          Array<{ id: string; projectCode: string; title: string }>
        >("/api/projects")
      ).data,
  });

  // Create Ticket state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [clientId, setClientId] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [priority, setPriority] = React.useState("HIGH");
  const [createFiles, setCreateFiles] = React.useState<File[]>([]);

  // Reply Thread state
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [replyText, setReplyText] = React.useState("");
  const [replyFiles, setReplyFiles] = React.useState<File[]>([]);
  const [isInternal, setIsInternal] = React.useState(false);

  const activeTicket = tickets.find((t) => t.id === activeId) ?? null;

  const raiseMut = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      if (!isClient && clientId) fd.append("clientId", clientId);
      if (projectId) fd.append("projectId", projectId);
      fd.append("subject", subject.trim());
      fd.append("description", description.trim());
      fd.append("priority", priority);
      for (const f of createFiles) fd.append("attachments", f);
      return (
        await apiClient.post<{
          notifiedCount: number;
          unassignedBroadcast: boolean;
          attachmentsCount?: number;
        }>("/api/projects/tickets", fd)
      ).data;
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["erp-tickets"] });
      toast.success(
        res.unassignedBroadcast
          ? `Ticket raised — Unassigned Alert broadcast to ${res.notifiedCount} staff`
          : `Ticket raised — notified ${res.notifiedCount} assigned member(s)`,
      );
      setCreateOpen(false);
      setSubject("");
      setDescription("");
      setCreateFiles([]);
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "Failed to raise ticket"),
  });

  const replyMut = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append("message", replyText.trim());
      fd.append("isInternalNote", String(isInternal));
      for (const f of replyFiles) fd.append("attachments", f);
      return apiClient.post(`/api/projects/tickets/${activeId}/messages`, fd);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-tickets"] });
      setReplyText("");
      setReplyFiles([]);
      toast.success("Reply posted");
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "Reply failed"),
  });

  const resolveMut = useMutation({
    mutationFn: async (id: string) =>
      apiClient.patch(`/api/projects/tickets/${id}/status`, {
        status: "RESOLVED",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-tickets"] });
      toast.success("Ticket marked RESOLVED");
    },
  });

  const columns = React.useMemo<ColumnDef<TicketRow>[]>(
    () => [
      {
        accessorKey: "ticketNo",
        header: "Ticket",
        cell: ({ row }) => (
          <div>
            <button
              type="button"
              onClick={() => setActiveId(row.original.id)}
              className="font-mono font-bold text-primary hover:underline cursor-pointer"
            >
              {row.original.ticketNo}
            </button>
            <p className="font-bold text-foreground">{row.original.subject}</p>
          </div>
        ),
      },
      {
        id: "client",
        header: "Client & Project",
        cell: ({ row }) => (
          <div>
            <p className="font-semibold">{row.original.client.companyName}</p>
            <p className="text-[11px] text-muted-foreground">
              {row.original.project
                ? `${row.original.project.projectCode} — ${row.original.project.title}`
                : "General / Unlinked"}
            </p>
          </div>
        ),
      },
      {
        id: "media",
        header: "Thread & Media",
        cell: ({ row }) => {
          const mediaCount = row.original.messages.reduce(
            (sum, m) =>
              sum +
              (Array.isArray(m.attachmentsJson) ? m.attachmentsJson.length : 0),
            0,
          );
          return (
            <div className="flex flex-wrap gap-1">
              <Badge tone="slate">{row.original.messages.length} msgs</Badge>
              {mediaCount > 0 && (
                <Badge tone="purple">
                  <Paperclip size={10} /> {mediaCount} media
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "priority",
        header: "Priority",
        cell: ({ row }) => (
          <Badge
            tone={
              row.original.priority === "HIGH" ||
              row.original.priority === "URGENT"
                ? "rose"
                : "blue"
            }
          >
            {row.original.priority}
          </Badge>
        ),
      },
      {
        accessorKey: "status",
        header: "Status & Escalation",
        cell: ({ row }) => {
          const escalated =
            !row.original.assignedToId &&
            row.original.messages.some(
              (m) => m.senderName === "System Escalation",
            );
          return (
            <div className="space-y-1">
              <StatusBadge status={row.original.status} />
              {escalated && (
                <Badge tone="amber" className="block w-fit text-[10px]">
                  Dev Exited — Reassign
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <RowActions
            extraActions={[
              {
                label: "Open Thread",
                icon: <MessageSquare size={13} className="text-primary" />,
                onClick: () => setActiveId(row.original.id),
              },
              ...(row.original.status !== "RESOLVED" &&
              row.original.status !== "CLOSED"
                ? [
                    {
                      label: "Resolve",
                      icon: (
                        <CheckCircle2 size={13} className="text-emerald-600" />
                      ),
                      onClick: () => resolveMut.mutate(row.original.id),
                    },
                  ]
                : [
                    {
                      label: "Reopen",
                      icon: <RotateCcw size={13} className="text-amber-600" />,
                      onClick: () => reopenMut.mutate(row.original.id),
                    },
                  ]),
            ]}
          />
        ),
      },
    ],
    [resolveMut],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <MessageSquare size={18} className="text-primary" /> Support Tickets
            (Text, Image, Audio &amp; Video)
          </h1>
          <p className="text-xs text-muted-foreground">
            Project-scoped support tickets supporting screenshots, voice notes,
            audio clips, screen-recording videos &amp; team alerts.
          </p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus size={14} /> Raise Ticket
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={tickets}
        isLoading={isLoading}
        searchPlaceholder="Search ticket no, subject, client..."
      />

      {/* Raise Ticket Modal with Image / Audio / Video / Voice Recorder */}
      <AppPopup
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Raise Support Ticket"
        subtitle="Attach screenshots, audio/voice recordings, screen videos, or PDFs (up to 6 files)."
        size="lg"
        footer={
          <>
            <Button
              onClick={() => raiseMut.mutate()}
              isLoading={raiseMut.isPending}
              disabled={
                (!isClient && !clientId) ||
                subject.trim().length < 3 ||
                description.trim().length < 3
              }
            >
              Submit Ticket
            </Button>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!isClient && (
              <div>
                <Label required>Client</Label>
                <SearchableSelect
                  options={clients.map((c) => ({
                    value: c.id,
                    label: c.companyName,
                    badge: c.clientCode,
                  }))}
                  value={clientId}
                  onChange={setClientId}
                  placeholder="Search client..."
                />
              </div>
            )}
            <div>
              <Label>
                Project (Optional — Unassigned triggers Urgent Broadcast)
              </Label>
              <SearchableSelect
                options={projects.map((p) => ({
                  value: p.id,
                  label: p.title,
                  badge: p.projectCode,
                }))}
                value={projectId}
                onChange={setProjectId}
                placeholder="Select project..."
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Label required>Subject</Label>
              <Input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Checkout button issue on mobile"
              />
            </div>
            <div>
              <Label>Priority</Label>
              <SearchableSelect
                isClearable={false}
                value={priority}
                onChange={setPriority}
                options={[
                  { value: "LOW", label: "Low" },
                  { value: "MEDIUM", label: "Medium" },
                  { value: "HIGH", label: "High" },
                  { value: "URGENT", label: "Urgent" },
                ]}
              />
            </div>
          </div>

          <div>
            <Label required>Description</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the issue clearly..."
            />
          </div>

          <div className="space-y-2 p-3 border border-dashed border-border rounded-sm bg-muted/25">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-sm border border-border bg-surface hover:bg-surface-hover text-xs font-semibold cursor-pointer">
                <Paperclip size={13} className="text-primary" /> Attach Image /
                Audio / Video
                <input
                  type="file"
                  multiple
                  accept="image/*,audio/*,video/*,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const picked = Array.from(e.target.files ?? []);
                    if (picked.length)
                      setCreateFiles((prev) =>
                        [...prev, ...picked].slice(0, 6),
                      );
                    e.target.value = "";
                  }}
                />
              </label>
              <div className="px-3 py-2 rounded-sm border border-amber-300 bg-amber-50/80 dark:bg-amber-950/30 text-[11px] font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <span>Retention Policy:</span>
                <span className="font-normal">
                  All uploaded ticket files, images, videos &amp; voice notes
                  are stored on the server for{" "}
                  <strong>2 months (60 days)</strong> only and then
                  automatically deleted. Please download important proofs before
                  expiry.
                </span>
              </div>

              <span className="text-[10.5px] text-muted-foreground">
                Supports PNG/JPG/WebP, MP3/WAV/WebM Audio, MP4/WebM Screen Video
                &amp; PDF (max 50MB)
              </span>
            </div>
            <MediaRecorderBar
              onRecorded={(file) =>
                setCreateFiles((prev) => [...prev, file].slice(0, 6))
              }
            />
            <SelectedFilesStrip
              files={createFiles}
              onRemove={(i) =>
                setCreateFiles((prev) => prev.filter((_, idx) => idx !== i))
              }
            />
          </div>
        </div>
      </AppPopup>

      {/* Ticket Thread Modal with Rich Media Playback + Media Reply Composer */}
      <AppPopup
        visible={Boolean(activeTicket)}
        onClose={() => setActiveId(null)}
        title={
          activeTicket
            ? `${activeTicket.ticketNo} — ${activeTicket.subject}`
            : "Ticket Thread"
        }
        subtitle={
          activeTicket
            ? `${activeTicket.client.companyName}${activeTicket.project ? ` • ${activeTicket.project.projectCode}` : ""}`
            : ""
        }
        size="xl"
      >
        {activeTicket && (
          <div className="space-y-4">
            <div className="p-3 bg-muted/40 border border-border rounded-sm text-xs flex flex-wrap justify-between gap-2">
              <p className="flex-1 whitespace-pre-line">
                {activeTicket.description}
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!isClient && (
                  <div className="w-48">
                    <SearchableSelect
                      value={activeTicket.assignedToId || ""}
                      onChange={(val) =>
                        assignTicketMut.mutate({
                          id: activeTicket.id,
                          assignedToId: val || null,
                        })
                      }
                      placeholder="Assign owner..."
                      options={staffUsers.map((u) => ({
                        value: u.id,
                        label: u.fullName,
                        subtitle: u.email,
                      }))}
                    />
                  </div>
                )}
                {activeTicket.assignedTo && (
                  <Badge tone="blue">
                    <UserCheck size={11} /> {activeTicket.assignedTo.fullName}
                  </Badge>
                )}
                <StatusBadge status={activeTicket.status} />
                {activeTicket.status !== "RESOLVED" &&
                activeTicket.status !== "CLOSED" ? (
                  <Button
                    size="sm"
                    variant="success"
                    onClick={() => resolveMut.mutate(activeTicket.id)}
                  >
                    Resolve
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => reopenMut.mutate(activeTicket.id)}
                    isLoading={reopenMut.isPending}
                  >
                    <RotateCcw size={12} /> Reopen
                  </Button>
                )}
              </div>
            </div>

            <div className="px-3 py-2 rounded-sm border border-amber-300 bg-amber-50/80 dark:bg-amber-950/30 text-[11px] font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <span>Retention Policy:</span>
              <span className="font-normal">
                All uploaded ticket files, images, videos &amp; voice notes are
                stored on the server for <strong>2 months (60 days)</strong>{" "}
                only and then automatically deleted. Please download important
                proofs before expiry.
              </span>
            </div>

            <div className="space-y-2.5 max-h-[45vh] overflow-y-auto pr-1">
              {activeTicket.messages.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4">
                  No replies yet — post a message or media attachment below.
                </p>
              ) : (
                activeTicket.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-sm border text-xs ${
                      m.isInternalNote
                        ? "bg-amber-50 border-amber-200 dark:bg-amber-950/30"
                        : "bg-surface border-border"
                    }`}
                  >
                    <div className="flex justify-between text-[10.5px] font-bold mb-1">
                      <span>
                        {m.senderName} ({m.senderType})
                        {m.isInternalNote ? " • INTERNAL NOTE" : ""}
                      </span>
                      <span className="text-muted-foreground">
                        {new Date(m.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="whitespace-pre-line">{m.message}</p>
                    <MediaAttachmentList attachments={m.attachmentsJson} />
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2.5 pt-3 border-t border-border">
              <Textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write reply or explain the attached screenshot/audio/video..."
              />
              <SelectedFilesStrip
                files={replyFiles}
                onRemove={(i) =>
                  setReplyFiles((prev) => prev.filter((_, idx) => idx !== i))
                }
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-sm border border-border bg-surface hover:bg-surface-hover text-xs font-semibold cursor-pointer">
                    <Paperclip size={13} className="text-primary" /> Attach
                    Media
                    <input
                      type="file"
                      multiple
                      accept="image/*,audio/*,video/*,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        const picked = Array.from(e.target.files ?? []);
                        if (picked.length)
                          setReplyFiles((prev) =>
                            [...prev, ...picked].slice(0, 6),
                          );
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <MediaRecorderBar
                    compact
                    onRecorded={(file) =>
                      setReplyFiles((prev) => [...prev, file].slice(0, 6))
                    }
                  />
                  {!isClient && (
                    <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer ml-1">
                      <input
                        type="checkbox"
                        checked={isInternal}
                        onChange={(e) => setIsInternal(e.target.checked)}
                        className="accent-primary"
                      />
                      <span>Internal note</span>
                    </label>
                  )}
                </div>

                <Button
                  size="sm"
                  onClick={() => replyMut.mutate()}
                  isLoading={replyMut.isPending}
                  disabled={!replyText.trim() && replyFiles.length === 0}
                >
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
