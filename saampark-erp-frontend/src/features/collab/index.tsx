"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderArchive, Plus, RotateCcw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";

export function CollabIndex() {
  const qc = useQueryClient();
  const [tab, setTab] = React.useState("recycle");
  const [noteTitle, setNoteTitle] = React.useState("");
  const [noteBody, setNoteBody] = React.useState("");

  const { data: bin = [] } = useQuery({ queryKey: ["collab-bin"], queryFn: async () => (await apiClient.get<Array<{ id: string; moduleCode: string; entityType: string; displayTitle: string; deletedAt: string; deletedBy: { fullName: string } }>>("/api/collab/recycle-bin")).data });
  const { data: logs = [] } = useQuery({ queryKey: ["collab-logs"], queryFn: async () => (await apiClient.get<Array<{ id: string; moduleCode: string; action: string; description: string; createdAt: string; user?: { fullName: string } | null }>>("/api/collab/activity-logs", { limit: 50 })).data });
  const { data: notes = [] } = useQuery({ queryKey: ["collab-notes"], queryFn: async () => (await apiClient.get<Array<{ id: string; title: string; content: string; isPinned: boolean }>>("/api/collab/notes")).data });
  const { data: files = [] } = useQuery({ queryKey: ["collab-files"], queryFn: async () => (await apiClient.get<Array<{ id: string; fileName: string; fileUrl: string; entityType: string; uploadedAt: string }>>("/api/collab/files")).data });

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
      toast.success("File uploaded to /uploads/attachments/");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><FolderArchive size={18} className="text-primary" /> Collaboration, Files, Activity &amp; Recycle Bin</h1>
          <p className="text-xs text-muted-foreground">Restore soft-deleted records, inspect full activity audit logs, manage personal notes &amp; file uploads.</p>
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
          { id: "recycle", label: `Recycle Bin (${bin.length})` },
          { id: "activity", label: `Activity Logs (${logs.length})` },
          { id: "notes", label: `Personal Notes (${notes.length})` },
          { id: "files", label: `Files (${files.length})` },
        ]}
      />

      {tab === "recycle" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Module</th><th className="p-2.5 text-left">Record</th><th className="p-2.5 text-left">Deleted By</th><th className="p-2.5 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {bin.length === 0 ? <tr><td colSpan={4} className="p-6 text-center text-muted-foreground">Recycle bin is empty.</td></tr> : bin.map((b) => (
                <tr key={b.id}>
                  <td className="p-2.5"><Badge tone="amber">{b.moduleCode}</Badge></td>
                  <td className="p-2.5 font-bold">{b.displayTitle}</td>
                  <td className="p-2.5 text-muted-foreground">{b.deletedBy.fullName} • {new Date(b.deletedAt).toLocaleString()}</td>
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

      {tab === "files" && (
        <div className="card-3d divide-y divide-border/70 text-xs">
          {files.length === 0 ? <p className="p-6 text-center text-muted-foreground">No files uploaded yet.</p> : files.map((f) => (
            <div key={f.id} className="p-3 flex items-center justify-between">
              <a href={resolveUploadUrl(f.fileUrl)} target="_blank" rel="noreferrer" className="font-bold text-primary hover:underline">{f.fileName}</a>
              <span className="text-muted-foreground">{f.entityType} • {new Date(f.uploadedAt).toLocaleDateString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
