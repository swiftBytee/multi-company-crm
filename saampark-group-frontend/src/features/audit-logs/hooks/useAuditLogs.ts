"use client";

import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";

export interface GroupAuditRecord {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  description: string;
  ipAddress: string | null;
  createdAt: string;
  user?: { id: string; fullName: string; email: string } | null;
}

export function useGroupAuditLogs(filters?: { action?: string; entityType?: string; limit?: number }) {
  return useQuery({
    queryKey: ["group-audit-logs", filters],
    queryFn: async () =>
      (await apiClient.get<GroupAuditRecord[]>("/api/audit-logs", { limit: 100, ...filters })).data,
  });
}
