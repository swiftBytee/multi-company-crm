"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/common/components/ui/button";
import { useRoles } from "./hooks/useRoles";
import { RoleTable } from "./components/RoleTable";
import { RoleForm } from "./components/RoleForm";

export function RolesIndex() {
  const [scopeFilter, setScopeFilter] = React.useState("");
  const { data = [], isLoading } = useRoles(scopeFilter ? { scope: scopeFilter } : undefined);
  const [formOpen, setFormOpen] = React.useState(false);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-foreground tracking-tight">Dynamic Roles</h1>
          <p className="text-xs text-muted-foreground">Create global or company-specific roles mapped to tenant module permissions.</p>
        </div>
        <Button size="sm" onClick={() => setFormOpen(true)}>
          <Plus size={14} /> New Role
        </Button>
      </div>

      <RoleTable
        data={data}
        isLoading={isLoading}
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
        visible={formOpen}
        mode="Add"
        record={null}
        onClose={() => setFormOpen(false)}
      />
    </div>
  );
}
