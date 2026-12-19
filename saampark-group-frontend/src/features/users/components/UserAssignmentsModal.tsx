"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { Button } from "@/common/components/ui/button";
import { Badge } from "@/common/components/ui/badge";
import { Label } from "@/common/components/ui/label";
import { useCompanies } from "@/features/companies/hooks/useCompanies";
import { useRoles } from "@/features/roles/hooks/useRoles";
import type { GlobalUserRecord } from "../schemas/user.schema";
import { useAssignUserRole, useRemoveUserRole } from "../hooks/useUsers";

export function UserAssignmentsModal({
  visible,
  user,
  onClose,
}: {
  visible: boolean;
  user: GlobalUserRecord | null;
  onClose: () => void;
}) {
  const { data: companies = [] } = useCompanies();
  const [companyId, setCompanyId] = React.useState("");
  const [roleId, setRoleId] = React.useState("");
  const [isDefault, setIsDefault] = React.useState(false);

  const { data: roles = [], isFetching: loadingRoles } = useRoles(companyId ? { companyId } : undefined);
  const assignMutation = useAssignUserRole();
  const removeMutation = useRemoveUserRole();

  const companyOptions = React.useMemo(
    () => companies.map((c) => ({ value: c.id, label: c.name, badge: c.code, subtitle: c.primaryDomain })),
    [companies]
  );
  const roleOptions = React.useMemo(
    () => roles.map((r) => ({ value: r.id, label: r.name, badge: r.scope === "GLOBAL" ? "GLOBAL" : r.company?.code || "SCOPED", subtitle: r.slug })),
    [roles]
  );

  const handleAssign = async () => {
    if (!user || !companyId || !roleId) {
      toast.error("Select both a company and a role");
      return;
    }
    try {
      await assignMutation.mutateAsync({ userId: user.id, companyId, roleId, isDefault });
      toast.success("Role assigned");
      setRoleId("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to assign role");
    }
  };

  const handleRemove = async (assignmentId: string) => {
    try {
      await removeMutation.mutateAsync(assignmentId);
      toast.success("Assignment revoked");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to revoke");
    }
  };

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title={`Company & Role Access — ${user?.fullName || ""}`}
      subtitle="Assigning 2+ roles in one company automatically shows the Role Picker popup on login."
      size="md"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 border border-border rounded-sm bg-muted/40">
          <div>
            <Label required>Company</Label>
            <SearchableSelect
              options={companyOptions}
              value={companyId}
              onChange={(val) => { setCompanyId(val); setRoleId(""); }}
              placeholder="Search company..."
            />
          </div>
          <div>
            <Label required>Role</Label>
            <SearchableSelect
              options={roleOptions}
              value={roleId}
              onChange={setRoleId}
              isLoading={loadingRoles}
              placeholder="Search role..."
            />
          </div>
          <div className="sm:col-span-2 flex items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="accent-primary" />
              <span>Mark as default</span>
            </label>
            <Button size="sm" onClick={handleAssign} isLoading={assignMutation.isPending}>
              <Plus size={14} /> Assign Role
            </Button>
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-bold text-foreground">Current Assignments ({user?.companyRoles.length ?? 0})</p>
          {user?.companyRoles.length === 0 ? (
            <p className="text-xs text-muted-foreground py-3 text-center">No company roles assigned yet.</p>
          ) : (
            user?.companyRoles.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-2 p-2.5 border border-border rounded-sm bg-surface">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge tone="blue">{a.company.code}</Badge>
                  <span className="text-xs font-semibold text-foreground">{a.role.name}</span>
                  {a.isDefault && <Badge tone="emerald">Default</Badge>}
                </div>
                <Button variant="ghost" size="icon" className="text-danger" onClick={() => handleRemove(a.id)}>
                  <Trash2 size={14} />
                </Button>
              </div>
            ))
          )}
        </div>
      </div>
    </AppPopup>
  );
}
