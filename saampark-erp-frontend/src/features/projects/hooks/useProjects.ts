"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";

export interface ProjectMilestoneItem {
  id: string;
  projectId: string;
  title: string;
  dueDate: string | null;
  isCompleted: boolean;
  completedAt: string | null;
  sortOrder: number;
}

export interface ProjectAssignmentItem {
  id: string;
  roleInProj: string | null;
  isActive: boolean;
  assignedAt: string;
  unassignedAt: string | null;
  unassignedReason: string | null;
  user?: { id: string; fullName: string; email?: string; avatarUrl?: string | null } | null;
  team?: { id: string; name: string } | null;
  unassignedBy?: { id: string; fullName: string } | null;
}

export interface DomainServerMeta {
  isComplimentary?: boolean;
  convertedFromComplimentary?: boolean;
  previousEngagementCode?: string;
  sourceProjectId?: string;
  sourceProjectCode?: string;
  sourceProjectTitle?: string;
  offerType?: string;
  title?: string;
  freeDurationMonths?: number;
  domainName?: string | null;
  registrar?: string | null;
  serverProvider?: string | null;
  serverIpOrPanel?: string | null;
  sslStatus?: string | null;
  postFreeRenewalPrice?: number;
  renewalBillingCycle?: "YEARLY" | "HALF_YEARLY" | "QUARTERLY" | "MONTHLY";
  vendorCostPaid?: number;
  notes?: string | null;
}

export interface ComplimentaryEngagementItem {
  id: string;
  engagementCode: string;
  status: string;
  unitCyclePrice: number | string;
  totalContractValue: number | string;
  serviceStartDate: string;
  serviceEndDate: string;
  domainOrServerMeta?: DomainServerMeta | null;
  service?: { name: string } | null;
}

export interface ComplimentaryOfferPayload {
  offerType: "DOMAIN" | "SERVER" | "DOMAIN_AND_SERVER" | "SSL" | "EMAIL_HOSTING" | "AMC_MAINTENANCE" | "OTHER";
  title: string;
  startDate?: string;
  durationMonths: number;
  domainName?: string | null;
  registrar?: string | null;
  serverProvider?: string | null;
  serverIpOrPanel?: string | null;
  sslStatus?: string | null;
  postFreeRenewalPrice: number;
  renewalBillingCycle: "YEARLY" | "HALF_YEARLY" | "QUARTERLY" | "MONTHLY";
  vendorCostPaid?: number;
  vendorPaymentMode?: string;
  notes?: string | null;
}

export interface ProjectRecord {
  id: string;
  projectCode: string;
  branchId: string;
  title: string;
  description: string | null;
  progressPercent: number;
  status: string;
  startDate?: string | null;
  deadlineDate: string | null;
  repoOrLiveUrl?: string | null;
  completedAt?: string | null;
  client: { id: string; clientCode?: string; companyName: string; primaryContact?: string; phone?: string; email?: string | null };
  branch?: { id: string; branchCode: string; name: string };
  engagement?: { id: string; engagementCode: string; totalContractValue: number | string; status: string } | null;
  milestones?: ProjectMilestoneItem[];
  assignments: ProjectAssignmentItem[];
  commissionAllocations?: Array<{
    id: string;
    roleLabel: string;
    payoutType?: string;
    rateValue: number | string;
    projectedAmount: number | string;
    isActive: boolean;
    unassignedReason?: string | null;
    user: { id: string; fullName: string; email?: string };
  }>;
  earnings?: Array<{
    id: string;
    roleLabel: string;
    grandTotalBasisAmount: number | string;
    rateApplied: number | string;
    earnedAmount: number | string;
    status: string;
    remarks: string | null;
    user: { id: string; fullName: string; email?: string };
    invoice?: { id: string; invoiceNo: string; status: string; balanceDue: number | string } | null;
  }>;
  complimentaryEngagements?: ComplimentaryEngagementItem[];
  tasks?: TaskRow[];
  expenses?: Array<{ id: string; expenseCode: string; title: string; amount: number | string; expenseDate: string; paymentMode: string; approvalStatus: string; category?: { name: string } | null }>;
  invoices?: Array<{
    id: string;
    invoiceNo: string;
    billingType: string;
    grandTotal: number | string;
    amountPaid: number | string;
    balanceDue: number | string;
    status: string;
    invoiceDate: string;
  }>;
  tickets?: Array<{
    id: string;
    ticketNo: string;
    subject: string;
    priority: string;
    status: string;
    createdAt: string;
  }>;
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
  description?: string | null;
  priority: string;
  status: string;
  dueDate: string | null;
  project?: { projectCode: string; title: string } | null;
  assignedTo?: { id?: string; fullName: string; email?: string; avatarUrl?: string | null } | null;
}

export function useProjects(financialYear?: string) {
  return useQuery({
    queryKey: ["erp-projects", financialYear],
    queryFn: async () => (await apiClient.get<ProjectRecord[]>("/api/projects", { financialYear: financialYear && financialYear !== "ALL" ? financialYear : undefined })).data,
  });
}
export function useProjectById(id: string | null) {
  return useQuery({
    queryKey: ["erp-project-detail", id],
    enabled: Boolean(id),
    queryFn: async () => (await apiClient.get<ProjectRecord>(`/api/projects/${id}`)).data,
  });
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
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-project-detail", vars.projectId] });
    },
  });
}
export function useUnassignProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ assignmentId, reason }: { assignmentId: string; reason: string }) =>
      apiClient.post(`/api/projects/assignments/${assignmentId}/unassign`, { reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-project-detail"] });
      qc.invalidateQueries({ queryKey: ["erp-my-earnings"] });
    },
  });
}
export function useSetupProjectCommissions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ projectId, body }: { projectId: string; body: Record<string, unknown> }) =>
      apiClient.post(`/api/projects/${projectId}/commissions`, body),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-project-detail", vars.projectId] });
      qc.invalidateQueries({ queryKey: ["erp-my-earnings"] });
    },
  });
}
export function useUpdateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: { title?: string; description?: string | null; deadlineDate?: string | null; repoOrLiveUrl?: string | null } }) =>
      apiClient.patch(`/api/projects/${id}`, body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["erp-projects"] }); qc.invalidateQueries({ queryKey: ["erp-project-detail"] }); },
  });
}

export function useDeleteProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/projects/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["erp-projects"] }),
  });
}

export function useCompleteProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      handoverDate,
      repoOrLiveUrl,
      handoverNotes,
      complimentaryOffers,
    }: {
      id: string;
      handoverDate?: string;
      repoOrLiveUrl?: string | null;
      handoverNotes?: string | null;
      complimentaryOffers: ComplimentaryOfferPayload[];
    }) =>
      (
        await apiClient.post<{ project: ProjectRecord; complimentaryEngagements: ComplimentaryEngagementItem[] }>(
          `/api/projects/${id}/complete`,
          { handoverDate, repoOrLiveUrl, handoverNotes, complimentaryOffers }
        )
      ).data,
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-project-detail", vars.id] });
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-reminders"] });
      qc.invalidateQueries({ queryKey: ["erp-expenses"] });
      qc.invalidateQueries({ queryKey: ["erp-my-earnings"] });
    },
  });
}

export function useAddProjectComplimentaryOffers() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      offers,
    }: {
      id: string;
      offers: ComplimentaryOfferPayload[];
    }) => (await apiClient.post<ComplimentaryEngagementItem[]>(`/api/projects/${id}/complimentary-offers`, { offers })).data,
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-project-detail", vars.id] });
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-reminders"] });
      qc.invalidateQueries({ queryKey: ["erp-expenses"] });
    },
  });
}

export function useUpdateProjectStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status, progressPercent, repoOrLiveUrl }: { id: string; status: string; progressPercent?: number; repoOrLiveUrl?: string | null }) =>
      apiClient.patch(`/api/projects/${id}/status`, { status, progressPercent, repoOrLiveUrl }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-project-detail", vars.id] });
      qc.invalidateQueries({ queryKey: ["erp-my-earnings"] });
    },
  });
}
export function useAddMilestone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ projectId, title, dueDate }: { projectId: string; title: string; dueDate?: string | null }) =>
      apiClient.post(`/api/projects/${projectId}/milestones`, { title, dueDate: dueDate || null }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-project-detail", vars.projectId] });
    },
  });
}
export function useToggleMilestone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ milestoneId, isCompleted }: { milestoneId: string; isCompleted: boolean }) =>
      apiClient.patch(`/api/projects/milestones/${milestoneId}`, { isCompleted }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-project-detail"] });
    },
  });
}
export function useDeleteMilestone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (milestoneId: string) => apiClient.delete(`/api/projects/milestones/${milestoneId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-project-detail"] });
    },
  });
}
export function useCreateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiClient.post("/api/projects/tasks", body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-tasks"] });
      qc.invalidateQueries({ queryKey: ["erp-project-detail"] });
    },
  });
}
export function useUpdateTaskStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => apiClient.patch(`/api/projects/tasks/${id}/status`, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-tasks"] });
      qc.invalidateQueries({ queryKey: ["erp-project-detail"] });
    },
  });
}
