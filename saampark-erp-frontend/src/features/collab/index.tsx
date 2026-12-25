"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calendar, FolderArchive, MessageCircle, Plus, RotateCcw, Send, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { Tabs } from "@/common/components/Tabs";
import { PaginationBar } from "@/common/components/PaginationBar";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";

export function CollabIndex() {
  const qc = useQueryClient();
  const [tab, setTab] = useState("calendar");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");

  // Calendar event composer
  const [evTitle, setEvTitle] = useState("");
  const [evType, setEvType] = useState("MEETING");
  const [evStart, setEvStart] = useState(new Date().toISOString().slice(0, 16));
  const [evDesc, setEvDesc] = useState("");

  // Direct message composer
  const [msgToId, setMsgToId] = useState("");
  const [msgBody, setMsgBody] = useState("");

  const evTbl = useServerTableState({ defaultLimit: 15 });
  const msgTbl = useServerTableState({ defaultLimit: 15 });
  const binTbl = useServerTableState({ defaultLimit: 15 });
  const logTbl = useServerTableState({ defaultLimit: 20 });
  const noteTbl = useServerTableState({ defaultLimit: 12 });
  const fileTbl = useServerTableState({ defaultLimit: 15 });
  const { data: evRes, isFetching: fetchingEv } = usePaginatedApi<{ id: string; title: string; description: string | null; eventType: string; startAt: string }>(["collab-events"], "/api/collab/events", evTbl.queryParams);
  const { data: msgRes, isFetching: fetchingMsg } = usePaginatedApi<{ id: string; body: string; createdAt: string; sender?: { fullName: string }; receiver?: { fullName: string } }>(["collab-messages"], "/api/collab/messages", msgTbl.queryParams);
  const { data: users = [] } = useQuery({ queryKey: ["rbac-users", "all"], queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users", { all: "true" })).data });
  const { data: binRes, isFetching: fetchingBin } = usePaginatedApi<{ id: string; moduleCode: string; entityType: string; displayTitle: string; deletedAt: string; deletedBy?: { fullName: string } | null }>(["collab-bin"], "/api/collab/recycle-bin", binTbl.queryParams);
  const { data: logRes, isFetching: fetchingLog } = usePaginatedApi<{ id: string; moduleCode: string; action: string; description: string; createdAt: string; user?: { fullName: string } | null }>(["collab-logs"], "/api/collab/activity-logs", logTbl.queryParams);
  const { data: noteRes, isFetching: fetchingNote } = usePaginatedApi<{ id: string; title: string; content: string; isPinned: boolean }>(["collab-notes"], "/api/collab/notes", noteTbl.queryParams);
  const { data: fileRes, isFetching: fetchingFile } = usePaginatedApi<{ id: string; fileName: string; fileUrl: string; entityType: string; createdAt?: string; uploadedAt?: string }>(["collab-files"], "/api/collab/files", fileTbl.queryParams);
  const events = evRes?.items ?? [];
  const messages = msgRes?.items ?? [];
  const bin = binRes?.items ?? [];
  const logs = logRes?.items ?? [];
  const notes = noteRes?.items ?? [];
  const files = fileRes?.items ?? [];

  const addEventMut = useMutation({
    mutationFn: async () => apiClient.post("/api/collab/events", { title: evTitle, eventType: evType, startAt: evStart, description: evDesc || undefined }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["collab-events"] }); setEvTitle(""); setEvDesc(""); toast.success("Event added to calendar"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const sendMsgMut = useMutation({
    mutationFn: async () => apiClient.post("/api/collab/messages", { receiverId: msgToId, body: msgBody }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["collab-messages"] }); setMsgBody(""); toast.success("Direct message sent"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const restoreMut = useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/collab/recycle-bin/${id}/restore`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["collab-bin"] }); toast.success("Record restored cleanly!"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const purgeMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/collab/recycle-bin/${id}/purge`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["collab-bin"] }); toast.success("Purged from recycle bin"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Super Admin required"),
  });

  const addNoteMut = useMutation({
    mutationFn: async () => apiClient.post("/api/collab/notes", { title: noteTitle, content: noteBody, isPinned: false }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["collab-notes"] }); setNoteTitle(""); setNoteBody(""); toast.success("Note saved"); },
  });

  const uploadFile = async (file?: File | null) => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("entityType", "General");
    fd.append("entityId", "workspace");
    try {
      await apiClient.post("/api/collab/files/upload", fd);
      qc.invalidateQueries({ queryKey: ["collab-files"] });
      toast.success("File uploaded");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed"); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <FolderArchive size={18} className="text-primary" /> Collaboration Hub, Calendar, Messages &amp; Recycle Bin
          </h1>
          <p className="text-xs text-muted-foreground">Team calendar, internal direct messages, personal notes, files, activity audit &amp; soft-delete recovery.</p>
        </div>
        <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-sm bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-semibold cursor-pointer shadow-sm">
          <Upload size={13} /> Upload File
          <input type="file" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0])} />
        </label>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "calendar", label: `Team Calendar (${evRes?.meta.total ?? events.length})` },
          { id: "messages", label: `Direct Messages (${msgRes?.meta.total ?? messages.length})` },
          { id: "notes", label: `Personal Notes (${noteRes?.meta.total ?? notes.length})` },
          { id: "files", label: `Files (${fileRes?.meta.total ?? files.length})` },
          { id: "activity", label: `Activity Logs (${logRes?.meta.total ?? logs.length})` },
          { id: "recycle", label: `Recycle Bin (${binRes?.meta.total ?? bin.length})` },
        ]}
      />

      {tab === "calendar" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="card-3d p-4 space-y-2.5">
            <p className="text-xs font-extrabold inline-flex items-center gap-1.5"><Calendar size={13} className="text-primary" /> Schedule Calendar Event</p>
            <div><Label required>Event Title</Label><Input value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="Client Sprint Review" /></div>
            <div><Label>Type</Label><SearchableSelect isClearable={false} value={evType} onChange={setEvType} options={["MEETING", "FOLLOW_UP", "DEADLINE", "DEMO", "PERSONAL"].map((t) => ({ value: t, label: t }))} /></div>
            <div><Label required>Start Date &amp; Time</Label><Input type="datetime-local" value={evStart} onChange={(e) => setEvStart(e.target.value)} /></div>
            <div><Label>Description</Label><Textarea value={evDesc} onChange={(e) => setEvDesc(e.target.value)} placeholder="Agenda / meeting link..." /></div>
            <Button size="sm" onClick={() => addEventMut.mutate()} isLoading={addEventMut.isPending} disabled={!evTitle || !evStart}><Plus size={13} /> Add Event</Button>
          </div>
          <div className="lg:col-span-2 space-y-2.5">
            {events.length === 0 ? <div className="card-3d p-8 text-center text-xs text-muted-foreground">No upcoming calendar events scheduled.</div> : events.map((ev) => (
              <div key={ev.id} className="card-3d p-3.5 flex items-start justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2"><span className="font-extrabold text-sm">{ev.title}</span><Badge tone="blue">{ev.eventType}</Badge></div>
                  {ev.description && <p className="text-muted-foreground">{ev.description}</p>}
                </div>
                <span className="font-mono text-[11px] font-bold text-primary shrink-0">{new Date(ev.startAt).toLocaleString()}</span>
              </div>
            ))}
            <PaginationBar compact page={evTbl.page} limit={evTbl.limit} total={evRes?.meta.total ?? events.length} totalPages={evRes?.meta.totalPages} isFetching={fetchingEv} onPageChange={evTbl.setPage} onLimitChange={evTbl.setLimit} />
          </div>
        </div>
      )}

      {tab === "messages" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="card-3d p-4 space-y-2.5">
            <p className="text-xs font-extrabold inline-flex items-center gap-1.5"><MessageCircle size={13} className="text-primary" /> Send Internal Message</p>
            <div><Label required>Recipient</Label><SearchableSelect options={users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))} value={msgToId} onChange={setMsgToId} placeholder="Search colleague..." /></div>
            <div><Label required>Message</Label><Textarea value={msgBody} onChange={(e) => setMsgBody(e.target.value)} placeholder="Write message..." /></div>
            <Button size="sm" onClick={() => sendMsgMut.mutate()} isLoading={sendMsgMut.isPending} disabled={!msgToId || !msgBody.trim()}><Send size={13} /> Send Message</Button>
          </div>
          <div className="lg:col-span-2 space-y-2">
            {messages.length === 0 ? <div className="card-3d p-8 text-center text-xs text-muted-foreground">No direct messages yet.</div> : messages.map((m) => (
              <div key={m.id} className="card-3d p-3.5 text-xs space-y-1">
                <div className="flex justify-between items-center text-[11px]">
                  <span className="font-bold text-primary">{m.sender?.fullName || "User"} → {m.receiver?.fullName || "User"}</span>
                  <span className="font-mono text-muted-foreground">{new Date(m.createdAt).toLocaleString()}</span>
                </div>
                <p className="whitespace-pre-line text-foreground">{m.body}</p>
              </div>
            ))}
            <PaginationBar compact page={msgTbl.page} limit={msgTbl.limit} total={msgRes?.meta.total ?? messages.length} totalPages={msgRes?.meta.totalPages} isFetching={fetchingMsg} onPageChange={msgTbl.setPage} onLimitChange={msgTbl.setLimit} />
          </div>
        </div>
      )}

      {tab === "recycle" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Module</th><th className="p-2.5 text-left">Record</th><th className="p-2.5 text-left">Deleted At</th><th className="p-2.5 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {bin.length === 0 ? <tr><td colSpan={4} className="p-6 text-center text-muted-foreground">Recycle bin is empty.</td></tr> : bin.map((b) => (
                <tr key={b.id}>
                  <td className="p-2.5"><Badge tone="amber">{b.moduleCode}</Badge></td>
                  <td className="p-2.5 font-bold">{b.displayTitle}</td>
                  <td className="p-2.5 text-muted-foreground">{b.deletedBy?.fullName ? `${b.deletedBy.fullName} • ` : ""}{new Date(b.deletedAt).toLocaleString()}</td>
                  <td className="p-2.5 text-right">
                    <div className="inline-flex gap-1.5">
                      <Button size="sm" variant="success" onClick={() => restoreMut.mutate(b.id)}><RotateCcw size={12} /> Restore</Button>
                      <Button size="sm" variant="danger" onClick={() => purgeMut.mutate(b.id)}><Trash2 size={12} /> Purge</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {tab === "recycle" && (
        <PaginationBar page={binTbl.page} limit={binTbl.limit} total={binRes?.meta.total ?? bin.length} totalPages={binRes?.meta.totalPages} isFetching={fetchingBin} onPageChange={binTbl.setPage} onLimitChange={binTbl.setLimit} />
      )}

      {tab === "activity" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Time</th><th className="p-2.5 text-left">Module / Action</th><th className="p-2.5 text-left">Description</th><th className="p-2.5 text-left">User</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {logs.map((l) => (
                <tr key={l.id}><td className="p-2.5 font-mono text-[11px]">{new Date(l.createdAt).toLocaleString()}</td><td className="p-2.5"><Badge tone="blue">{l.moduleCode}</Badge> <span className="ml-1 font-semibold">{l.action}</span></td><td className="p-2.5">{l.description}</td><td className="p-2.5 text-muted-foreground">{l.user?.fullName || "System"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {tab === "activity" && (
        <PaginationBar page={logTbl.page} limit={logTbl.limit} total={logRes?.meta.total ?? logs.length} totalPages={logRes?.meta.totalPages} isFetching={fetchingLog} onPageChange={logTbl.setPage} onLimitChange={logTbl.setLimit} />
      )}

      {tab === "notes" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="card-3d p-4 space-y-2.5">
            <p className="text-xs font-extrabold">Quick Personal Note</p>
            <Input value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="Title" />
            <Textarea value={noteBody} onChange={(e) => setNoteBody(e.target.value)} placeholder="Write note..." />
            <Button size="sm" onClick={() => addNoteMut.mutate()} disabled={!noteTitle || !noteBody}><Plus size={13} /> Save Note</Button>
          </div>
          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {notes.map((n) => (
              <div key={n.id} className="card-3d p-4 space-y-1 text-xs">
                <p className="font-extrabold text-sm">{n.title}</p>
                <p className="text-muted-foreground whitespace-pre-line">{n.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}
      {tab === "notes" && (
        <PaginationBar page={noteTbl.page} limit={noteTbl.limit} total={noteRes?.meta.total ?? notes.length} totalPages={noteRes?.meta.totalPages} isFetching={fetchingNote} onPageChange={noteTbl.setPage} onLimitChange={noteTbl.setLimit} />
      )}

      {tab === "files" && (
        <div className="card-3d divide-y divide-border/70 text-xs">
          {files.length === 0 ? <p className="p-6 text-center text-muted-foreground">No files uploaded yet.</p> : files.map((f) => (
            <div key={f.id} className="p-3 flex items-center justify-between">
              <a href={resolveUploadUrl(f.fileUrl)} target="_blank" rel="noreferrer" className="font-bold text-primary hover:underline">{f.fileName}</a>
              <span className="text-muted-foreground">{f.entityType} • {new Date(f.createdAt || f.uploadedAt || Date.now()).toLocaleDateString()}</span>
            </div>
          ))}
        </div>
      )}
      {tab === "files" && (
        <PaginationBar page={fileTbl.page} limit={fileTbl.limit} total={fileRes?.meta.total ?? files.length} totalPages={fileRes?.meta.totalPages} isFetching={fetchingFile} onPageChange={fileTbl.setPage} onLimitChange={fileTbl.setLimit} />
      )}
    </div>
  );
}
