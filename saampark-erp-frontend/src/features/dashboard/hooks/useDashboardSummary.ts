"use client";

import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";

export interface DashboardSummaryData {
  branchesCount: number;
  clientsCount: number;
  totalLeads: number;
  leadsByStatus: Array<{ status: string; count: number }>;
  projectsCount: number;
  projectsBreakdown: {
    total: number;
    inProgress: number;
    completed: number;
    onHold: number;
    avgProgress: number;
  };
  tasksBreakdown: {
    total: number;
    open: number;
    todo: number;
    inProgress: number;
    review: number;
    done: number;
  };
  invoicesBreakdown: {
    totalCount: number;
    dueCount: number;
    fullyPaid: { count: number; amount: number };
    partiallyPaid: { count: number; amount: number };
    outstandingDue: { count: number; amount: number };
    recent: Array<{
      id: string;
      invoiceNo: string;
      billingType: string;
      clientName: string;
      grandTotal: number;
      balanceDue: number;
      status: string;
      invoiceDate: string;
    }>;
  };
  teamSummary: {
    totalEmployees: number;
    activeShiftsToday: number;
    fixedSalary: number;
    commissionBased: number;
    salesField: number;
  };
  openTickets: number;
  pendingApprovals: number;
  activeReminders: number;
  upcomingLegal: number;
  todayTasksList?: Array<{ id: string; title: string; priority: string; status: string; dueDate: string | null; project?: { id: string; projectCode: string; title: string } | null; assignedTo?: { id: string; fullName: string; avatarUrl?: string | null } | null }>;
  upcomingFollowUps?: Array<{ id: string; leadCode: string; businessName: string; primaryContact: string; phone: string; status: string; reminderDate: string | null; reminderTime: string | null; isLocked: boolean; assignedTo?: { id: string; fullName: string; avatarUrl?: string | null } | null }>;
  expiringOffers?: Array<{ id: string; engagementCode: string; serviceEndDate: string; domainOrServerMeta?: { isComplimentary?: boolean; title?: string; domainName?: string | null } | null; client: { id: string; companyName: string }; service: { name: string } }>;
  openTicketsList?: Array<{ id: string; ticketNo: string; subject: string; priority: string; status: string; client: { companyName: string }; assignedTo?: { id: string; fullName: string; avatarUrl?: string | null } | null }>;
  attendanceToday?: { present: number; wfh: number; onLeave: number; absent: number };
  monthlyTrend?: Array<{ month: string; invoiced: number; collected: number; expenses: number }>;
  financials: {
    totalInvoiced: number;
    gstInvoiced: number;
    nonGstInvoiced: number;
    totalCollected: number;
    totalReceivable: number;
    approvedExpenses: number;
    netOperatingMargin: number;
  };
}

export function useDashboardSummary(branchId?: string | null, subBranchId?: string | null, financialYear?: string) {
  return useQuery({
    queryKey: ["erp-dashboard-summary", branchId ?? "ALL", subBranchId ?? "ALL", financialYear ?? "ALL"],
    queryFn: async () =>
      (
        await apiClient.get<DashboardSummaryData>("/api/org/dashboard/summary", {
          branchId: branchId || undefined,
          subBranchId: subBranchId || undefined,
          financialYear: financialYear && financialYear !== "ALL" ? financialYear : undefined,
        })
      ).data,
  });
}
