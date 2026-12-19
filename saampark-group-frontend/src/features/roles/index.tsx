"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/common/components/ui/button";
import { useConfirm } from "@/common/hooks/useConfirm";
import type { OperationMode } from "@/common/constants/types";
import { useDeleteRole, useRoles } from "./hooks/useRoles";
import type { RoleRecord } from "./schemas/role.schema";
import { RoleTable } from "./components/RoleTable";
import { RoleForm } from "./components/RoleForm";

export function RolesIndex() {
  const confirm = useConfirm();
  const [scopeFilter, setScopeFilter] = React.useState("");
  const { data = [], isLoading } = useRoles(scopeFilter ? { scope: scopeFilter } : undefined);
  const deleteMutation = useDeleteRole();

  const [formState, setFormState] = React.useState<{
    visible: boolean;
    mode: OperationMode;
    record: RoleRecord | null;
  }>({ visible: false, mode: "Add", record: null });

  const handleDelete = async (role: RoleRecord) => {
    const ok = await confirm({
      title: `Delete Role '${role.name}'`,
      message: "Users currently assigned this role will lose access to it in the tenant picker.",
      confirmLabel: "Delete Role",
    });
    if (!ok) return;
    try {
      await deleteMutation.mutateAsync(role.id);
      toast.success("Role deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-foreground tracking-tight">Dynamic Roles</h1>
          <p className="text-xs text-muted-foreground">Create global or company-specific roles mapped to tenant module permissions.</p>
        </div>
        <Button size="sm" onClick={() => setFormState({ visible: true, mode: "Add", record: null })}>
          <Plus size={14} /> New Role
        </Button>
      </div>

      <RoleTable
        data={data}
        isLoading={isLoading}
        onEdit={(record) => setFormState({ visible: true, mode: "Edit", record })}
        onDelete={handleDelete}
        toolbarRight={
          <select
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value)}
            className="inputField w-44"
          >
            <option value="">All Scopes</option>
            <option value="GLOBAL">Global Only</option>
            <option value="COMPANY_SPECIFIC">Company-Specific</option>
          </select>
        }
      />

      <RoleForm
        visible={formState.visible}
        mode={formState.mode}
        record={formState.record}
        onClose={() => setFormState({ visible: false, mode: "Add", record: null })}
      />
    </div>
  );
}
