"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Globe, Plus, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Label } from "@/common/components/ui/label";
import type { BranchRecord } from "@/features/branches/schemas/branch.schema";
import type { UserBranchAccessItem } from "@/store/useTenantStore";

interface ScopeDraftRow {
  key: string;
  branchId: string;
  subBranchId: string; // "" means ALL sub-branches under that branch
  isDefault: boolean;
}

export function UserBranchAccessModal({
  user,
  onClose,
}: {
  user: {
    id: string;
    fullName: string;
    email: string;
    isSuperAdmin: boolean;
    branchAccess?: UserBranchAccessItem[];
  } | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<ScopeDraftRow[]>([]);

  const { data: branches = [] } = useQuery({
    queryKey: ["erp-branches"],
    enabled: Boolean(user),
    queryFn: async () => (await apiClient.get<BranchRecord[]>("/api/org/branches", { all: "true" })).data,
  });

  useEffect(() => {
    if (!user) return;
    const existing = user.branchAccess ?? [];
    setRows(
      existing.map((a, idx) => ({
        key: `${a.id || idx}-${Date.now()}`,
        branchId: a.branchId,
        subBranchId: a.subBranchId ?? "",
        isDefault: a.isDefault,
      }))
    );
  }, [user]);

  const saveMut = useMutation({
    mutationFn: async (accessRows: ScopeDraftRow[]) =>
      apiClient.put(`/api/rbac/users/${user!.id}/branch-access`, {
        access: accessRows
          .filter((r) => r.branchId)
          .map((r) => ({
            branchId: r.branchId,
            subBranchId: r.subBranchId || null,
            isDefault: r.isDefault,
          })),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["rbac-users"] });
      toast.success(res.message || "User branch access updated");
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to save branch access"),
  });

  const addScopeRow = () => {
    const firstBranchId = branches[0]?.id ?? "";
    setRows((prev) => [
      ...prev,
      {
        key: `new-${Date.now()}-${Math.random()}`,
        branchId: firstBranchId,
        subBranchId: "",
        isDefault: prev.length === 0,
      },
    ]);
  };

  const setDefaultRow = (idx: number) => {
    setRows((prev) => prev.map((r, i) => ({ ...r, isDefault: i === idx })));
  };

  const branchOptions = branches.map((b) => ({
    value: b.id,
    label: `${b.branchCode} — ${b.name}`,
    badge: b.branchCode,
    subtitle: `${b.city}, ${b.state}`,
  }));

  return (
    <AppPopup
      visible={Boolean(user)}
      onClose={onClose}
      title={user ? `Branch & Sub-Branch Access — ${user.fullName}` : "Branch Access"}
      subtitle="Assign 1 or more branches/sub-branches to lock this user's data visibility and writes across the entire ERP."
      size="lg"
      footer={
        <>
          {rows.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              className="mr-auto"
              onClick={() => setRows([])}
            >
              <Globe size={13} /> Clear Restrictions (Company-Wide)
            </Button>
          )}
          <Button
            onClick={() => saveMut.mutate(rows)}
            isLoading={saveMut.isPending}
          >
            Save Branch Access
          </Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Live Scope Mode Banner */}
        <div className="p-3 rounded-sm border border-border bg-muted/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            {rows.length === 0 ? (
              <>
                <Globe size={15} className="text-emerald-600 shrink-0" />
                <div>
                  <p className="font-bold text-foreground">Company-Wide Access (Unrestricted)</p>
                  <p className="text-[11px] text-muted-foreground">
                    This user can view and switch across all branches &amp; sub-branches in this company.
                  </p>
                </div>
              </>
            ) : (
              <>
                <Building2 size={15} className="text-primary shrink-0" />
                <div>
                  <p className="font-bold text-foreground">
                    Restricted to {rows.length} Assigned Scope{rows.length === 1 ? "" : "s"}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Backend strictly blocks cross-branch reads &amp; writes; Topbar auto-locks to their Default scope on login.
                  </p>
                </div>
              </>
            )}
          </div>
          <Button size="sm" variant="secondary" onClick={addScopeRow} disabled={branches.length === 0}>
            <Plus size={13} /> Add Branch Scope
          </Button>
        </div>

        {/* Scope Rows */}
        {rows.length === 0 ? (
          <div className="p-6 border border-dashed border-border rounded-sm text-center space-y-2">
            <p className="text-xs text-muted-foreground">
              Click <strong>+ Add Branch Scope</strong> to assign this user to a specific Branch or Sub-Branch.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {rows.map((row, idx) => {
              const selectedBranch = branches.find((b) => b.id === row.branchId);
              const subOpts = [
                { value: "", label: "All Sub-Branches (Entire Branch)", badge: "ALL" },
                ...(selectedBranch?.subBranches ?? []).map((sb) => ({
                  value: sb.id,
                  label: sb.name,
                  badge: sb.subBranchCode,
                  subtitle: sb.city,
                })),
              ];
              return (
                <div
                  key={row.key}
                  className="p-3 rounded-sm border border-border bg-surface grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto_auto] gap-2.5 items-end"
                >
                  <div>
                    <Label required>Branch</Label>
                    <SearchableSelect
                      options={branchOptions}
                      value={row.branchId}
                      isClearable={false}
                      onChange={(val) =>
                        setRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, branchId: val, subBranchId: "" } : r))
                        )
                      }
                      placeholder="Select branch..."
                    />
                  </div>

                  <div>
                    <Label>Sub-Branch Scope</Label>
                    <SearchableSelect
                      options={subOpts}
                      value={row.subBranchId}
                      isClearable={false}
                      onChange={(val) =>
                        setRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, subBranchId: val } : r))
                        )
                      }
                      placeholder="All Sub-Branches"
                    />
                  </div>

                  <Button
                    size="sm"
                    variant={row.isDefault ? "success" : "secondary"}
                    onClick={() => setDefaultRow(idx)}
                    title="Set as default branch on login"
                  >
                    <Star size={12} /> {row.isDefault ? "Default" : "Set Default"}
                  </Button>

                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-danger"
                    onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                    title="Remove scope"
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              );
            })}
          </div>
        )}

        {user?.isSuperAdmin && (
          <div className="p-2.5 rounded-sm bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 text-[11px] text-purple-800 dark:text-purple-200 flex items-center gap-2">
            <Badge tone="purple">Super Admin</Badge>
            <span>Super Admins always retain company-wide unrestricted access regardless of branch assignments.</span>
          </div>
        )}
      </div>
    </AppPopup>
  );
}
