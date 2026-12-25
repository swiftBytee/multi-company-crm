"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCheck, Clock, ExternalLink, GitBranch, Plus, RefreshCw, ShieldCheck, UserPlus } from "lucide-react";
import { useModulePermission, type UserBranchAccessItem } from "@/store/useTenantStore";
import { CreateUserKycModal, type ResubmitDraftUser } from "./components/CreateUserKycModal";
import { TableRowsSkeleton } from "@/common/components/Skeleton";
import { UserBranchAccessModal } from "./components/UserBranchAccessModal";
import { UserPermissionOverridesModal } from "./components/UserPermissionOverridesModal";
import { apiClient } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { PaginationBar } from "@/common/components/PaginationBar";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { AppPopup } from "@/common/components/AppPopup";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/common/components/ui/card";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Badge } from "@/common/components/ui/badge";

interface TenantUserRow {
  id: string; masterUserId?: string; fullName: string; email: string; phone?: string | null; dateOfBirth?: string | null; profileStatus?: string; isSuperAdmin: boolean; isActive?: boolean;
  branchAccess?: UserBranchAccessItem[];
  employeeProfile?: { id: string; employeeCode: string; employeeCategory: string; employmentType?: string; workMode: string; branchId: string; subBranchId?: string | null; departmentId?: string | null; designationId?: string | null; shiftId?: string | null; dateOfJoining?: string; dateOfBirth?: string | null; kycStatus?: string; kycRejectionReason?: string | null; panNumber?: string | null; aadhaarMasked?: string | null; bankName?: string | null; bankBranchName?: string | null; bankAccountHolderName?: string | null; bankIfsc?: string | null; documents?: Array<{ id: string; docType: string; title: string; fileUrl: string }>; } | null;
  partnerProfile?: { partnerCode: string } | null;
  _count?: { permissionOverrides: number };
}

interface CompanyRoleItem {
  id: string;
  name: string;
  slug: string;
  scope: "GLOBAL" | "COMPANY_SPECIFIC";
  description: string | null;
  isSystem: boolean;
}

interface PermRow {
  moduleCode: string;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canApprove: boolean;
}

const PERM_KEYS = ["canView", "canCreate", "canEdit", "canDelete", "canApprove"] as const;

export function RbacIndex() {
  const qc = useQueryClient();
  const usersPerm = useModulePermission("USERS");
  const [tab, setTab] = useState("matrix");
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [resubmitDraft, setResubmitDraft] = useState<ResubmitDraftUser | null>(null);
  const syncGroupUsersMut = useMutation({
    mutationFn: async () => apiClient.post<{ synced: number }>("/api/rbac/users/sync", {}),
    onSuccess: (res) => { qc.invalidateQueries({ queryKey: ["rbac-users"] }); qc.invalidateQueries({ queryKey: ["profiles-users-directory"] }); toast.success(res.message || "Users synced from Group"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Sync failed"),
  });
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [matrix, setMatrix] = useState<PermRow[]>([]);
  const [loadingMatrix, setLoadingMatrix] = useState(false);

  // Team create modal state
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [teamDesc, setTeamDesc] = useState("");
  const [teamMemberIds, setTeamMemberIds] = useState<string[]>([]);
  const [teamLeadId, setTeamLeadId] = useState("");
  const [branchAccessUser, setBranchAccessUser] = useState<TenantUserRow | null>(null);
  const [overrideUser, setOverrideUser] = useState<TenantUserRow | null>(null);
  const [presetSlug, setPresetSlug] = useState("");

  const { data: presets = [] } = useQuery({
    queryKey: ["rbac-presets"],
    queryFn: async () => (await apiClient.get<Array<{ slug: string; label: string; description: string; activeModuleCount: number }>>("/api/rbac/presets")).data,
  });

  const { data: modules = [] } = useQuery({
    queryKey: ["rbac-modules"],
    queryFn: async () => (await apiClient.get<string[]>("/api/rbac/modules")).data,
  });
  const { data: roles = [], isLoading: loadingRoles } = useQuery({
    queryKey: ["rbac-company-roles"],
    queryFn: async () => (await apiClient.get<CompanyRoleItem[]>("/api/rbac/roles")).data,
  });
  const usersTbl = useServerTableState({ defaultLimit: 15 });
  const teamsTbl = useServerTableState({ defaultLimit: 12 });
  const { data: usersRes, isFetching: fetchingUsers } = usePaginatedApi<TenantUserRow>(["rbac-users"], "/api/rbac/users", usersTbl.queryParams);
  const { data: allUsers = [] } = useQuery({ queryKey: ["rbac-users", "all"], queryFn: async () => (await apiClient.get<TenantUserRow[]>("/api/rbac/users", { all: "true" })).data });
  const { data: teamsRes, isFetching: fetchingTeams } = usePaginatedApi<{ id: string; name: string; description?: string | null; members: Array<{ isLead: boolean; user: { id: string; fullName: string } }> }>(["rbac-teams"], "/api/rbac/teams", teamsTbl.queryParams);
  const users = usersRes?.items ?? [];
  const teams = teamsRes?.items ?? [];

  const roleOptions = useMemo(
    () =>
      roles.map((r) => ({
        value: r.id,
        label: r.name,
        badge: r.scope === "GLOBAL" ? "GLOBAL" : "COMPANY",
        subtitle: r.description || r.slug,
        searchKeywords: `${r.slug} ${r.scope}`,
      })),
    [roles]
  );

  const selectedRole = roles.find((r) => r.id === selectedRoleId) ?? null;

  // Auto-load permissions immediately whenever the user picks a role from the searchable dropdown
  useEffect(() => {
    if (!selectedRoleId || modules.length === 0) {
      setMatrix([]);
      return;
    }
    let cancelled = false;
    setLoadingMatrix(true);
    apiClient
      .get<PermRow[]>(`/api/rbac/permissions/${selectedRoleId}`)
      .then((res) => {
        if (cancelled) return;
        const map = new Map(res.data.map((p) => [p.moduleCode, p]));
        setMatrix(
          modules.map(
            (m) =>
              map.get(m) ?? {
                moduleCode: m,
                canView: false,
                canCreate: false,
                canEdit: false,
                canDelete: false,
                canApprove: false,
              }
          )
        );
      })
      .catch((err) => {
        if (!cancelled) toast.error(err instanceof Error ? err.message : "Failed to load role permissions");
      })
      .finally(() => {
        if (!cancelled) setLoadingMatrix(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRoleId, modules]);

  const saveMut = useMutation({
    mutationFn: async () => apiClient.put(`/api/rbac/permissions/${selectedRoleId}`, { permissions: matrix }),
    onSuccess: () => toast.success(`Permissions saved for ${selectedRole?.name || "role"}`),
    onError: (err) => toast.error(err instanceof Error ? err.message : "Save failed"),
  });

  const applyPresetMut = useMutation({
    mutationFn: async (slug: string) => (await apiClient.post<PermRow[]>(`/api/rbac/permissions/${selectedRoleId}/apply-preset`, { roleSlug: slug })).data,
    onSuccess: (savedRows) => {
      const map = new Map(savedRows.map((p) => [p.moduleCode, p]));
      setMatrix(modules.map((m) => { const ex = map.get(m); return { moduleCode: m, canView: ex?.canView ?? false, canCreate: ex?.canCreate ?? false, canEdit: ex?.canEdit ?? false, canDelete: ex?.canDelete ?? false, canApprove: ex?.canApprove ?? false }; }));
      toast.success("Fixed role preset applied & saved cleanly");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to apply preset"),
  });

  const createTeamMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/rbac/teams", {
        name: teamName.trim(),
        description: teamDesc.trim() || undefined,
        memberIds: teamMemberIds,
        leadUserId: teamLeadId || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rbac-teams"] });
      toast.success("Team pod created");
      setTeamModalOpen(false);
      setTeamName("");
      setTeamDesc("");
      setTeamMemberIds([]);
      setTeamLeadId("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to create team"),
  });

  const toggleCell = (idx: number, key: (typeof PERM_KEYS)[number]) => {
    setMatrix((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const nextVal = !row[key];
        // Enabling create/edit/delete/approve automatically grants canView
        return { ...row, [key]: nextVal, ...(nextVal && key !== "canView" ? { canView: true } : {}) };
      })
    );
  };

  const toggleAllColumn = (key: (typeof PERM_KEYS)[number]) => {
    const allChecked = matrix.every((r) => r[key]);
    setMatrix((prev) => prev.map((r) => ({ ...r, [key]: !allChecked })));
  };

  const toggleAllRow = (idx: number) => {
    const row = matrix[idx];
    const allChecked = PERM_KEYS.every((k) => row[k]);
    setMatrix((prev) =>
      prev.map((r, i) =>
        i === idx
          ? {
              ...r,
              canView: !allChecked,
              canCreate: !allChecked,
              canEdit: !allChecked,
              canDelete: !allChecked,
              canApprove: !allChecked,
            }
          : r
      )
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
          <ShieldCheck size={18} className="text-primary" /> Roles, Users &amp; Teams
        </h1>
        <p className="text-xs text-muted-foreground">
          Pick any dynamic role from the searchable dropdown to configure module permissions, inspect 360° user profiles, or manage delivery teams.
        </p>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "matrix", label: "Role Permission Matrix" },
          { id: "users", label: `Tenant Users (${usersRes?.meta.total ?? users.length})` },
          { id: "teams", label: `Teams (${teamsRes?.meta.total ?? teams.length})` },
        ]}
      />

      {tab === "matrix" && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-end justify-between gap-3 w-full">
              <div className="w-full sm:w-96">
                <Label required>Select Role (Live from Group Control Plane)</Label>
                <SearchableSelect
                  options={roleOptions}
                  value={selectedRoleId}
                  onChange={setSelectedRoleId}
                  isLoading={loadingRoles}
                  placeholder="Search and pick a role (e.g. Developer, Sales Executive)..."
                  searchPlaceholder="Filter roles by name, slug, or scope..."
                />
              </div>
              {selectedRole && (
                <div className="flex flex-wrap items-end gap-2">
                  <Badge tone={selectedRole.scope === "GLOBAL" ? "blue" : "purple"}>{selectedRole.scope}</Badge>
                  <div className="w-56">
                    <SearchableSelect
                      options={presets.map((p) => ({ value: p.slug, label: p.label, badge: `${p.activeModuleCount} mods`, subtitle: p.description }))}
                      value={presetSlug || selectedRole.slug}
                      onChange={setPresetSlug}
                      placeholder="Pick fixed role preset..."
                    />
                  </div>
                  <Button size="sm" variant="secondary" isLoading={applyPresetMut.isPending} onClick={() => applyPresetMut.mutate(presetSlug || selectedRole.slug)}>
                    <CheckCheck size={13} /> Apply Preset
                  </Button>
                  <Button size="sm" onClick={() => saveMut.mutate()} isLoading={saveMut.isPending}>Save Matrix</Button>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            {!selectedRoleId ? (
              <p className="text-xs text-muted-foreground p-8 text-center">
                Choose a role above to load and customize its module permissions.
              </p>
            ) : loadingMatrix ? (
              <table className="w-full text-xs"><tbody><TableRowsSkeleton rows={8} cols={6} /></tbody></table>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-muted border-b border-border">
                  <tr>
                    <th className="px-3 py-2.5 text-left font-bold uppercase text-[11px] text-muted-foreground">Module</th>
                    {PERM_KEYS.map((k) => (
                      <th key={k} className="px-3 py-2.5 text-center font-bold uppercase text-[11px] text-muted-foreground">
                        <button
                          type="button"
                          onClick={() => toggleAllColumn(k)}
                          className="hover:text-primary cursor-pointer underline-offset-2 hover:underline"
                          title={`Toggle all ${k.replace("can", "")}`}
                        >
                          {k.replace("can", "")}
                        </button>
                      </th>
                    ))}
                    <th className="px-3 py-2.5 text-center font-bold uppercase text-[11px] text-muted-foreground">All</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {matrix.map((row, idx) => {
                    const rowAll = PERM_KEYS.every((k) => row[k]);
                    return (
                      <tr key={row.moduleCode} className="hover:bg-primary/[0.03]">
                        <td className="px-3 py-2 font-mono text-[11px] font-semibold text-foreground">
                          {row.moduleCode.replaceAll("_", " ")}
                        </td>
                        {PERM_KEYS.map((k) => (
                          <td key={k} className="px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={row[k]}
                              onChange={() => toggleCell(idx, k)}
                              className="accent-primary cursor-pointer"
                            />
                          </td>
                        ))}
                        <td className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={rowAll}
                            onChange={() => toggleAllRow(idx)}
                            className="accent-primary cursor-pointer"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "users" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">Company-scoped users with mandatory KYC, branch name + code scope, and Group sync.</p>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => syncGroupUsersMut.mutate()} isLoading={syncGroupUsersMut.isPending}><RefreshCw size={13} /> Sync from Group</Button>
              {usersPerm.canCreate && <Button size="sm" onClick={() => { setResubmitDraft(null); setCreateUserOpen(true); }}><UserPlus size={14} /> Create User &amp; KYC</Button>}
            </div>
          </div>
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border">
              <tr>
                <th className="px-3 py-2.5 text-left font-bold uppercase text-[11px] text-muted-foreground">User</th>
                <th className="px-3 py-2.5 text-left font-bold uppercase text-[11px] text-muted-foreground">Profile Tags</th>
                <th className="px-3 py-2.5 text-left font-bold uppercase text-[11px] text-muted-foreground">Branch / Sub-Branch Scope</th>
                <th className="px-3 py-2.5 text-right font-bold uppercase text-[11px] text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {users.map((u) => {
                const access = u.branchAccess ?? [];
                return (
                  <tr key={u.id} className="hover:bg-primary/[0.03]">
                    <td className="px-3 py-2.5">
                      <p className="font-bold">{u.fullName}</p>
                      <p className="text-[11px] text-muted-foreground">{u.email}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {u.masterUserId?.startsWith("pending:") && u.employeeProfile?.kycStatus === "REJECTED" && <Badge tone="rose">Rejected — Resubmit</Badge>}
                        {u.masterUserId?.startsWith("pending:") && u.employeeProfile?.kycStatus !== "REJECTED" && <Badge tone="amber"><Clock size={10} /> Pending Approval</Badge>}
                        {u.profileStatus && u.profileStatus !== "ACTIVE" && !u.masterUserId?.startsWith("pending:") && <Badge tone="amber">{u.profileStatus.replaceAll("_", " ")}</Badge>}
                        {u.isSuperAdmin && <Badge tone="purple">Super Admin</Badge>}
                        {u.employeeProfile && <Badge tone="blue">{u.employeeProfile.employeeCategory}</Badge>}
                        {u.employeeProfile?.kycStatus === "VERIFIED" && <Badge tone="emerald">KYC Verified</Badge>}
                        {u.partnerProfile && <Badge tone="emerald">Partner {u.partnerProfile.partnerCode}</Badge>}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {u.isSuperAdmin || access.length === 0 ? (
                          <Badge tone="emerald">Company-Wide (All Branches)</Badge>
                        ) : (
                          access.map((a) => (
                            <Badge key={a.id} tone={a.subBranch ? "purple" : "blue"}>
                              {a.branch ? `${a.branch.branchCode} — ${a.branch.name}` : "Branch"}
                              {a.subBranch ? ` → ${a.subBranch.subBranchCode} — ${a.subBranch.name}` : " (All)"}
                              {a.isDefault ? " ★" : ""}
                            </Badge>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {u.masterUserId?.startsWith("pending:") && u.employeeProfile?.kycStatus === "REJECTED" && usersPerm.canCreate && (
                          <Button size="sm" onClick={() => { setResubmitDraft(u); setCreateUserOpen(true); }}><RefreshCw size={12} /> Fix &amp; Resubmit</Button>
                        )}
                        {!u.isSuperAdmin && !u.masterUserId?.startsWith("pending:") && (
                          <>
                            <Button variant="secondary" size="sm" onClick={() => setOverrideUser(u)}>
                              <ShieldCheck size={12} /> Custom Access
                              {u._count?.permissionOverrides ? <Badge tone="purple" className="ml-1">{u._count.permissionOverrides}</Badge> : null}
                            </Button>
                            <Button variant="secondary" size="sm" onClick={() => setBranchAccessUser(u)}>
                              <GitBranch size={12} /> Branch Access
                            </Button>
                          </>
                        )}
                        <Link href={`/users/${u.id}`}>
                          <Button variant="secondary" size="sm"><ExternalLink size={12} /> 360° Profile</Button>
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <PaginationBar page={usersTbl.page} limit={usersTbl.limit} total={usersRes?.meta.total ?? users.length} totalPages={usersRes?.meta.totalPages} isFetching={fetchingUsers} onPageChange={usersTbl.setPage} onLimitChange={usersTbl.setLimit} />
        </div>
      )}

      {tab === "teams" && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setTeamModalOpen(true)}><Plus size={14} /> Create Team Pod</Button>
          </div>
          {teams.length === 0 ? (
            <Card><CardContent className="py-8 text-center text-xs text-muted-foreground">No delivery teams created yet.</CardContent></Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {teams.map((t) => (
                <Card key={t.id}>
                  <CardHeader>
                    <div>
                      <CardTitle>{t.name}</CardTitle>
                      {t.description && <CardDescription>{t.description}</CardDescription>}
                    </div>
                    <Badge tone="blue">{t.members.length} members</Badge>
                  </CardHeader>
                  <CardContent className="flex flex-wrap gap-1.5 text-xs">
                    {t.members.map((m) => (
                      <Badge key={m.user.id} tone={m.isLead ? "emerald" : "slate"}>
                        {m.user.fullName}{m.isLead ? " (Lead)" : ""}
                      </Badge>
                    ))}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      <AppPopup
        visible={teamModalOpen}
        onClose={() => setTeamModalOpen(false)}
        title="Create Team Pod"
        size="md"
        footer={
          <>
            <Button onClick={() => createTeamMut.mutate()} isLoading={createTeamMut.isPending} disabled={!teamName.trim()}>
              Save Team
            </Button>
            <Button variant="secondary" onClick={() => setTeamModalOpen(false)}>Cancel</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div><Label required>Team Name</Label><Input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Full-Stack Alpha Pod" /></div>
          <div><Label>Description</Label><Input value={teamDesc} onChange={(e) => setTeamDesc(e.target.value)} placeholder="Web & mobile delivery squad" /></div>
          <div>
            <Label>Select Members</Label>
            <div className="border border-border rounded-sm max-h-40 overflow-y-auto divide-y divide-border/50">
              {users.map((u) => {
                const checked = teamMemberIds.includes(u.id);
                return (
                  <label key={u.id} className="flex items-center justify-between px-2.5 py-1.5 text-xs hover:bg-surface-hover cursor-pointer">
                    <span className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setTeamMemberIds((prev) =>
                            checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                          )
                        }
                        className="accent-primary"
                      />
                      <span className="font-medium">{u.fullName}</span>
                    </span>
                    <span className="text-[11px] text-muted-foreground">{u.email}</span>
                  </label>
                );
              })}
            </div>
          </div>
          {teamMemberIds.length > 0 && (
            <div>
              <Label>Team Lead</Label>
              <SearchableSelect
                options={users.filter((u) => teamMemberIds.includes(u.id)).map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))}
                value={teamLeadId}
                onChange={setTeamLeadId}
                placeholder="Optional team lead..."
              />
            </div>
          )}
        </div>
      </AppPopup>

      <UserBranchAccessModal user={branchAccessUser} onClose={() => setBranchAccessUser(null)} />
      <UserPermissionOverridesModal user={overrideUser} modules={modules} onClose={() => setOverrideUser(null)} />
      <CreateUserKycModal visible={createUserOpen} resubmitUser={resubmitDraft} onClose={() => { setCreateUserOpen(false); setResubmitDraft(null); }} />
    </div>
  );
}
