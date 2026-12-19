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

export function useDashboardSummary(branchId?: string | null) {
  return useQuery({
    queryKey: ["erp-dashboard-summary", branchId],
    queryFn: async () =>
      (
        await apiClient.get<DashboardSummaryData>("/api/org/dashboard/summary", {
          branchId: branchId || undefined,
        })
      ).data,
  });
}
