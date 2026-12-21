"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pin, Plus, StickyNote } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Textarea } from "@/common/components/ui/textarea";

export interface ProfileNoteItem {
  id: string;
  note: string;
  visibility: string;
  isPinned: boolean;
  createdAt: string;
  author?: { fullName: string } | null;
}

export function ProfileNotesSection({
  targetType,
  targetId,
  queryKeyToInvalidate,
  notes,
}: {
  targetType: "CLIENT" | "USER";
  targetId: string;
  queryKeyToInvalidate: unknown[];
  notes: ProfileNoteItem[];
}) {
  const qc = useQueryClient();
  const [noteText, setNoteText] = React.useState("");
  const [visibility, setVisibility] = React.useState<"ADMIN_ONLY" | "VISIBLE_TO_SUBJECT">("ADMIN_ONLY");
  const [isPinned, setIsPinned] = React.useState(false);

  const addMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/profiles/notes", {
        targetType,
        targetId,
        note: noteText.trim(),
        visibility,
        isPinned,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeyToInvalidate });
      setNoteText("");
      setIsPinned(false);
      toast.success("Timeline note added");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to save note"),
  });

  return (
    <div className="space-y-4">
      <div className="card-3d p-4 space-y-2.5">
        <p className="text-xs font-extrabold inline-flex items-center gap-1.5 text-foreground">
          <StickyNote size={14} className="text-primary" /> Add 360° Timeline Note
        </p>
        <Textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Log call summary, escalation note, or account preference..." />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <select value={visibility} onChange={(e) => setVisibility(e.target.value as "ADMIN_ONLY" | "VISIBLE_TO_SUBJECT")} className="inputField h-8 w-48">
              <option value="ADMIN_ONLY">Internal Admin Only</option>
              <option value="VISIBLE_TO_SUBJECT">Visible to Subject / Portal</option>
            </select>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={isPinned} onChange={(e) => setIsPinned(e.target.checked)} className="accent-primary" />
              <span>Pin to top</span>
            </label>
          </div>
          <Button size="sm" onClick={() => addMut.mutate()} isLoading={addMut.isPending} disabled={noteText.trim().length < 2}>
            <Plus size={13} /> Save Note
          </Button>
        </div>
      </div>

      {notes.length === 0 ? (
        <div className="card-3d p-8 text-center text-xs text-muted-foreground">No timeline notes recorded yet.</div>
      ) : (
        <div className="space-y-2.5">
          {notes.map((n) => (
            <div key={n.id} className="card-3d p-3.5 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {n.isPinned && <Badge tone="amber"><Pin size={10} /> Pinned</Badge>}
                  <span className="font-bold text-foreground">{n.author?.fullName || "Staff"}</span>
                  <Badge tone={n.visibility === "ADMIN_ONLY" ? "slate" : "blue"}>{n.visibility.replaceAll("_", " ")}</Badge>
                </div>
                <span className="font-mono text-[10.5px] text-muted-foreground">{new Date(n.createdAt).toLocaleString()}</span>
              </div>
              <p className="text-foreground/90 whitespace-pre-line">{n.note}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
