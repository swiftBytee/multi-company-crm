"use client";

import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";

export interface GstSummaryReport {
  totals: {
    invoiceCount: number;
    gstCount: number;
    nonGstCount: number;
    taxableSubtotal: number;
    totalDiscount: number;
    cgstTotal: number;
    sgstTotal: number;
    igstTotal: number;
    totalTax: number;
    gstGrandTotal: number;
    nonGstGrandTotal: number;
    grandTotal: number;
  };
  register: Array<{
    id: string;
    invoiceNo: string;
    invoiceDate: string;
    billingType: string;
    sourceType: string;
    branch: string;
    clientName: string;
    clientGstin: string;
    placeOfSupply: string;
    subtotal: number;
    discount: number;
    cgst: number;
    sgst: number;
    igst: number;
    grandTotal: number;
    amountPaid: number;
    balanceDue: number;
    status: string;
  }>;
}

export interface ReceivablesAgingReport {
  buckets: { current: number; days1To30: number; days31To60: number; days61To90: number; days90Plus: number; totalDue: number };
  rows: Array<{
    id: string;
    invoiceNo: string;
    billingType: string;
    clientId: string;
    clientCode: string;
    clientName: string;
    phone: string;
    dueDate: string;
    daysOverdue: number;
    bucket: string;
    grandTotal: number;
    amountPaid: number;
    balanceDue: number;
  }>;
}

export interface SalesFunnelReport {
  summary: {
    totalLeads: number;
    wonCount: number;
    lostCount: number;
    convertedCount: number;
    lockedCount: number;
    winRatePercent: number;
    totalFieldVisits: number;
    positiveVisits: number;
  };
  byStage: Array<{ status: string; count: number; estimatedValue: number }>;
  bySource: Array<{ source: string; count: number; wonCount: number }>;
}

export interface CommissionsPayoutReport {
  summary: { pendingCompletion: number; awaitingPayment: number; eligible: number; approved: number; paid: number; forfeitedOrCancelled: number };
  byUser: Array<{ userId: string; fullName: string; email: string; eligible: number; paid: number; awaiting: number; totalCount: number }>;
  entries: Array<{ id: string; userName: string; sourceType: string; roleLabel: string; ref: string; basisAmount: number; rateApplied: number; earnedAmount: number; status: string; createdAt: string }>;
}

export interface AttendanceMonthlyReport {
  month: number;
  year: number;
  employeeCount: number;
  rows: Array<{
    employeeId: string;
    employeeCode: string;
    fullName: string;
    branch: string;
    category: string;
    workMode: string;
    present: number;
    wfh: number;
    late: number;
    halfDay: number;
    leave: number;
    absent: number;
    totalLoggedDays: number;
  }>;
}

export function useGstReport(params: { from?: string; to?: string; branchId?: string | null; financialYear?: string }) {
  return useQuery({
    queryKey: ["report-gst", params],
    queryFn: async () =>
      (await apiClient.get<GstSummaryReport>("/api/reports/gst-summary", { from: params.from, to: params.to, branchId: params.branchId || undefined, financialYear: params.financialYear && params.financialYear !== "ALL" ? params.financialYear : undefined })).data,
  });
}

export function useAgingReport(branchId?: string | null) {
  return useQuery({
    queryKey: ["report-aging", branchId],
    queryFn: async () =>
      (await apiClient.get<ReceivablesAgingReport>("/api/reports/receivables-aging", { branchId: branchId || undefined })).data,
  });
}

export function useSalesFunnelReport(params: { from?: string; to?: string; branchId?: string | null; financialYear?: string }) {
  return useQuery({
    queryKey: ["report-funnel", params],
    queryFn: async () =>
      (await apiClient.get<SalesFunnelReport>("/api/reports/sales-funnel", { from: params.from, to: params.to, branchId: params.branchId || undefined, financialYear: params.financialYear && params.financialYear !== "ALL" ? params.financialYear : undefined })).data,
  });
}

export function useCommissionsReport(params: { from?: string; to?: string }) {
  return useQuery({
    queryKey: ["report-commissions", params],
    queryFn: async () =>
      (await apiClient.get<CommissionsPayoutReport>("/api/reports/commissions-payout", { from: params.from, to: params.to })).data,
  });
}

export function useAttendanceMonthlyReport(params: { month: number; year: number; branchId?: string | null }) {
  return useQuery({
    queryKey: ["report-attendance", params],
    queryFn: async () =>
      (await apiClient.get<AttendanceMonthlyReport>("/api/reports/attendance-monthly", { month: params.month, year: params.year, branchId: params.branchId || undefined })).data,
  });
}
