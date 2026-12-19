"use client";

import * as React from "react";
import { Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/common/components/ui/button";
import { useConfirm } from "@/common/hooks/useConfirm";
import type { OperationMode } from "@/common/constants/types";
import { useSelectContext } from "@/features/auth/hooks/useGroupAuth";
import { useCompanies, useProvisionCompanyDb, useTestCompanyDb } from "./hooks/useCompanies";
import type { CompanyRecord } from "./schemas/company.schema";
import { CompanyTable } from "./components/CompanyTable";
import { CompanyForm } from "./components/CompanyForm";

export function CompaniesIndex() {
  const confirm = useConfirm();
  const { data = [], isLoading, refetch } = useCompanies();
  const provisionMutation = useProvisionCompanyDb();
  const testDbMutation = useTestCompanyDb();
  const selectContextMutation = useSelectContext();

  const [formState, setFormState] = React.useState<{
    visible: boolean;
    mode: OperationMode;
    record: CompanyRecord | null;
  }>({ visible: false, mode: "Add", record: null });

  const handleProvision = async (row: CompanyRecord) => {
    const ok = await confirm({
      title: `Provision DB for ${row.code}`,
      message: `Create MySQL database '${row.dbName}' (if missing) and push the ERP Prisma schema?`,
      confirmLabel: "Provision Now",
      destructive: false,
    });
    if (!ok) return;
    try {
      await provisionMutation.mutateAsync(row.id);
      toast.success(`Tenant database '${row.dbName}' provisioned`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "DB provision failed");
    }
  };

  const handleTestDb = async (row: CompanyRecord) => {
    try {
      const res = await testDbMutation.mutateAsync(row.id);
      toast.success(`Connected cleanly to '${res.dbName}'`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "DB connection failed");
    }
  };

  const handleLaunchSso = async (row: CompanyRecord) => {
    try {
      const res = await selectContextMutation.mutateAsync({
        companyId: row.id,
        targetDomain: row.primaryDomain,
      });
      if (res.redirectUrl) {
        window.open(res.redirectUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "SSO launch failed");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-foreground tracking-tight">Companies &amp; Tenants</h1>
          <p className="text-xs text-muted-foreground">Manage isolated databases, custom domains, branding &amp; modules.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => refetch()}>
            <RefreshCw size={14} /> Refresh
          </Button>
          <Button size="sm" onClick={() => setFormState({ visible: true, mode: "Add", record: null })}>
            <Plus size={14} /> Register Company
          </Button>
        </div>
      </div>

      <CompanyTable
        data={data}
        isLoading={isLoading}
        onView={(record) => setFormState({ visible: true, mode: "View", record })}
        onEdit={(record) => setFormState({ visible: true, mode: "Edit", record })}
        onProvision={handleProvision}
        onTestDb={handleTestDb}
        onLaunchSso={handleLaunchSso}
      />

      <CompanyForm
        visible={formState.visible}
        mode={formState.mode}
        record={formState.record}
        onClose={() => setFormState({ visible: false, mode: "Add", record: null })}
      />
    </div>
  );
}
