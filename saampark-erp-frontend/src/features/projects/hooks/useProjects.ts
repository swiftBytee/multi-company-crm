"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";

export interface ProjectRecord {
  id: string;
  projectCode: string;
  title: string;
  description: string | null;
  progressPercent: number;
  status: string;
  deadlineDate: string | null;
  client: { id: string; companyName: string };
  assignments: Array<{ id: string; roleInProj: string | null; user?: { id: string; fullName: string } | null; team?: { id: string; name: string } | null }>;
  commissionAllocations?: Array<{ id: string; roleLabel: string; rateValue: number | string; projectedAmount: number | string; isActive: boolean; user: { id: string; fullName: string } }>;
}

export interface EarningRow {
  id: string;
  sourceType: string;
  roleLabel: string;
  grandTotalBasisAmount: number | string;
  rateApplied: number | string;
  earnedAmount: number | string;
  status: string;
  project?: { projectCode: string; title: string } | null;
  invoice?: { invoiceNo: string; balanceDue: number | string } | null;
}

export interface TaskRow {
  id: string;
  title: string;
  priority: string;
  status: string;
  dueDate: string | null;
  project?: { projectCode: string; title: string } | null;
  assignedTo?: { fullName: string } | null;
}

export function useProjects() {
  return useQuery({ queryKey: ["erp-projects"], queryFn: async () => (await apiClient.get<ProjectRecord[]>("/api/projects")).data });
}
export function useMyEarnings() {
  return useQuery({ queryKey: ["erp-my-earnings"], queryFn: async () => (await apiClient.get<EarningRow[]>("/api/projects/my-earnings")).data });
}
export function useTasks() {
  return useQuery({ queryKey: ["erp-tasks"], queryFn: async () => (await apiClient.get<TaskRow[]>("/api/projects/tasks")).data });
}

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiClient.post("/api/projects", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["erp-projects"] }),
  });
}
export function useAssignProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ projectId, body }: { projectId: string; body: Record<string, unknown> }) =>
      apiClient.post(`/api/projects/${projectId}/assign`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["erp-projects"] }),
  });
}
export function useUnassignProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ assignmentId, reason }: { assignmentId: string; reason: string }) =>
      apiClient.post(`/api/projects/assignments/${assignmentId}/unassign`, { reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-my-earnings"] });
    },
  });
}
export function useSetupProjectCommissions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ projectId, body }: { projectId: string; body: Record<string, unknown> }) =>
      apiClient.post(`/api/projects/${projectId}/commissions`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-my-earnings"] });
    },
  });
}
export function useUpdateProjectStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status, progressPercent }: { id: string; status: string; progressPercent?: number }) =>
      apiClient.patch(`/api/projects/${id}/status`, { status, progressPercent }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-my-earnings"] });
    },
  });
}
export function useCreateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiClient.post("/api/projects/tasks", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["erp-tasks"] }),
  });
}
export function useUpdateTaskStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => apiClient.patch(`/api/projects/tasks/${id}/status`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["erp-tasks"] }),
  });
}
