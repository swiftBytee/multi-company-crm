export type UnifiedWorkSource =
  | "TASK"
  | "LEAD_FOLLOWUP"
  | "PROJECT_DEADLINE"
  | "MILESTONE"
  | "DM_DELIVERABLE"
  | "LEGAL_FILING"
  | "SUPPORT_TICKET";

export interface UnifiedWorkItem {
  uid: string;
  entityId: string;
  source: UnifiedWorkSource;
  code: string;
  title: string;
  subtitle: string;
  dueDate: string | null;
  dueTime: string | null;
  priority: string;
  status: string;
  isOverdue: boolean;
  isToday: boolean;
  isLocked: boolean;
  progressLabel: string | null;
  href: string;
  assignee: { id?: string; fullName: string; avatarUrl?: string | null } | null;
  canQuickComplete: boolean;
}

export interface UnifiedTasksFeedResponse {
  todayIso: string;
  summary: {
    total: number;
    todayCount: number;
    overdueCount: number;
    upcomingCount: number;
    noDateCount: number;
    bySource: Record<UnifiedWorkSource, number>;
  };
  items: UnifiedWorkItem[];
}

export interface TaskItem {
  id: string;
  branchId: string;
  projectId: string | null;
  engagementId: string | null;
  title: string;
  description: string | null;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "TODO" | "IN_PROGRESS" | "REVIEW" | "DONE";
  assignedToId: string | null;
  dueDate: string | null;
  completedAt: string | null;
  createdAt: string;
  branch?: { id: string; name: string; branchCode: string } | null;
  project?: { id: string; projectCode: string; title: string } | null;
  engagement?: { id: string; engagementCode: string; service?: { name: string } } | null;
  assignedTo?: { id: string; fullName: string; email?: string; avatarUrl?: string | null } | null;
  createdBy?: { id: string; fullName: string; avatarUrl?: string | null } | null;
}

export const SOURCE_META: Record<
  UnifiedWorkSource,
  { label: string; shortLabel: string; tone: "blue" | "amber" | "purple" | "emerald" | "rose" | "slate" }
> = {
  TASK: { label: "Manual / Project Task", shortLabel: "Task", tone: "blue" },
  LEAD_FOLLOWUP: { label: "Lead Follow-Up", shortLabel: "Lead Follow-Up", tone: "amber" },
  PROJECT_DEADLINE: { label: "Project Deadline", shortLabel: "Project Due", tone: "purple" },
  MILESTONE: { label: "Project Milestone", shortLabel: "Milestone", tone: "emerald" },
  DM_DELIVERABLE: { label: "DM / Retainer Deliverable", shortLabel: "DM Deliverable", tone: "blue" },
  LEGAL_FILING: { label: "Legal & Compliance Filing", shortLabel: "Legal Filing", tone: "rose" },
  SUPPORT_TICKET: { label: "Support Ticket", shortLabel: "Ticket", tone: "rose" },
};
