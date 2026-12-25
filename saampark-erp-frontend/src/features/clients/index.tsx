"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/common/components/ui/button";
import { useConfirm } from "@/common/hooks/useConfirm";
import type { OperationMode } from "@/common/constants/types";
import { useTenantStore } from "@/store/useTenantStore";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { useDeleteClient, usePaginatedClients } from "./hooks/useClients";
import type { ClientRecord } from "./schemas/client.schema";
import { ClientTable } from "./components/ClientTable";
import { ClientForm } from "./components/ClientForm";

export function ClientsIndex() {
  const confirm = useConfirm();
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const tbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "createdAt" });
  const { data: res, isLoading, isFetching } = usePaginatedClients({ ...tbl.queryParams, branchId: activeBranchId || undefined });
  const data = res?.items ?? [];
  const deleteMut = useDeleteClient();

  const [formState, setFormState] = useState<{
    visible: boolean;
    mode: OperationMode;
    record: ClientRecord | null;
  }>({ visible: false, mode: "Add", record: null });

  const handleDelete = async (client: ClientRecord) => {
    const ok = await confirm({
      title: `Move '${client.companyName}' to Recycle Bin?`,
      message: "Soft-deleted clients can be restored anytime from the Recycle Bin.",
      confirmLabel: "Move to Bin",
    });
    if (!ok) return;
    try {
      await deleteMut.mutateAsync(client.id);
      toast.success("Client moved to Recycle Bin");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight">Clients (360° Directory)</h1>
          <p className="text-xs text-muted-foreground">Click any client name to open their full 360° financial, project &amp; compliance profile.</p>
        </div>
        <Button size="sm" onClick={() => setFormState({ visible: true, mode: "Add", record: null })}>
          <Plus size={14} /> Add Client
        </Button>
      </div>

      <ClientTable
        data={data}
        isLoading={isLoading}
        serverPagination={tbl.bindServerPagination(res?.meta, isFetching)}
        onEdit={(record) => setFormState({ visible: true, mode: "Edit", record })}
        onDelete={handleDelete}
      />

      <ClientForm
        visible={formState.visible}
        mode={formState.mode}
        record={formState.record}
        onClose={() => setFormState({ visible: false, mode: "Add", record: null })}
      />
    </div>
  );
}
