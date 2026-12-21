"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { TableRowsSkeleton } from "@/common/components/Skeleton";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";

type TriState = boolean | null;

interface OverrideRow {
  moduleCode: string;
  canView: TriState;
  canCreate: TriState;
  canEdit: TriState;
  canDelete: TriState;
  canApprove: TriState;
}

const ACTIONS: Array<{ key: keyof Omit<OverrideRow, "moduleCode">; label: string }> = [
  { key: "canView", label: "View" },
  { key: "canCreate", label: "Create" },
  { key: "canEdit", label: "Edit" },
  { key: "canDelete", label: "Delete" },
  { key: "canApprove", label: "Approve" },
];

function cycleTriState(val: TriState): TriState {
  if (val === null) return true;
  if (val === true) return false;
  return null;
}

export function UserPermissionOverridesModal({
  user,
  modules,
  onClose,
}: {
  user: { id: string; fullName: string; email: string; isSuperAdmin: boolean } | null;
  modules: string[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [query, setQuery] = React.useState("");
  const [rows, setRows] = React.useState<OverrideRow[]>([]);

  const { data: savedOverrides = [], isLoading } = useQuery({
    queryKey: ["rbac-user-overrides", user?.id],
    enabled: Boolean(user),
    queryFn: async () => (await apiClient.get<OverrideRow[]>(`/api/rbac/users/${user!.id}/permission-overrides`)).data,
  });

  React.useEffect(() => {
    if (!user || modules.length === 0) return;
    const map = new Map(savedOverrides.map((o) => [o.moduleCode, o]));
    setRows(
      modules.map((m) => {
        const ex = map.get(m);
        return {
          moduleCode: m,
          canView: ex?.canView ?? null,
          canCreate: ex?.canCreate ?? null,
          canEdit: ex?.canEdit ?? null,
          canDelete: ex?.canDelete ?? null,
          canApprove: ex?.canApprove ?? null,
        };
      })
    );
  }, [user, modules, savedOverrides]);

  const saveMut = useMutation({
    mutationFn: async (overrides: OverrideRow[]) => apiClient.put(`/api/rbac/users/${user!.id}/permission-overrides`, { overrides }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["rbac-users"] });
      qc.invalidateQueries({ queryKey: ["rbac-user-overrides", user?.id] });
      toast.success(res.message || "Custom user access saved");
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to save custom access"),
  });

  const activeOverrideCount = rows.filter((r) => ACTIONS.some((a) => r[a.key] !== null)).length;
  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.moduleCode.toLowerCase().replaceAll("_", " ").includes(q));
  }, [rows, query]);

  return (
    <AppPopup
      visible={Boolean(user)}
      onClose={onClose}
      title={user ? `Custom User Access Overrides — ${user.fullName}` : "Custom User Access"}
      subtitle="Click any pill to cycle: Inherit (Role Preset) → Grant (Force Allow) → Revoke (Force Deny)."
      size="xl"
      footer={
        <>
          <div className="mr-auto flex items-center gap-2 text-xs">
            <Badge tone={activeOverrideCount > 0 ? "purple" : "slate"}>{activeOverrideCount} Custom Override{activeOverrideCount === 1 ? "" : "s"}</Badge>
            {activeOverrideCount > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setRows((p) => p.map((r) => ({ ...r, canView: null, canCreate: null, canEdit: null, canDelete: null, canApprove: null })))}>
                <RotateCcw size={12} /> Reset All
              </Button>
            )}
          </div>
          <Button onClick={() => saveMut.mutate(rows)} isLoading={saveMut.isPending}><ShieldCheck size={13} /> Save User Access</Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="w-full sm:w-72">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter modules..." leftIcon={<Search size={13} />} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2 py-0.5 rounded-sm bg-muted border border-border text-muted-foreground font-semibold">Inherit = Role Preset</span>
            <span className="px-2 py-0.5 rounded-sm bg-emerald-50 border border-emerald-300 text-emerald-700 font-bold">Grant = Force Allow</span>
            <span className="px-2 py-0.5 rounded-sm bg-rose-50 border border-rose-300 text-rose-700 font-bold">Revoke = Force Deny</span>
          </div>
        </div>
        <div className="border border-border rounded-sm overflow-x-auto max-h-[54vh] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border sticky top-0 z-10">
              <tr>
                <th className="px-3 py-2 text-left font-bold uppercase text-[10.5px] text-muted-foreground">Module</th>
                {ACTIONS.map((a) => <th key={a.key} className="px-2 py-2 text-center font-bold uppercase text-[10.5px] text-muted-foreground">{a.label}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {isLoading ? <TableRowsSkeleton rows={6} cols={6} /> : filtered.map((row) => {
                const hasCustom = ACTIONS.some((a) => row[a.key] !== null);
                return (
                  <tr key={row.moduleCode} className={hasCustom ? "bg-purple-50/40 dark:bg-purple-950/15" : ""}>
                    <td className="px-3 py-2 font-mono font-bold text-foreground">
                      {row.moduleCode}
                      {hasCustom && <Badge tone="purple" className="ml-2">Custom</Badge>}
                    </td>
                    {ACTIONS.map((a) => {
                      const val = row[a.key];
                      const cls = val === true ? "bg-emerald-600 text-white border-emerald-600" : val === false ? "bg-rose-600 text-white border-rose-600" : "bg-surface text-muted-foreground border-border hover:border-primary";
                      return (
                        <td key={a.key} className="px-2 py-1.5 text-center">
                          <button type="button" onClick={() => setRows((p) => p.map((r) => r.moduleCode === row.moduleCode ? { ...r, [a.key]: cycleTriState(r[a.key]) } : r))} className={`px-2.5 py-1 rounded-sm border text-[10.5px] font-bold min-w-[64px] transition-colors cursor-pointer ${cls}`}>
                            {val === true ? "Grant" : val === false ? "Revoke" : "Inherit"}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </AppPopup>
  );
}
