"use client";

import { Download } from "lucide-react";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { downloadCsv } from "@/common/utility/csvExport";
import type { AttendanceMonthlyReport } from "../hooks/useReports";

export function AttendanceReportTab({ data }: { data?: AttendanceMonthlyReport }) {
  const rows = data?.rows ?? [];

  return (
    <div className="card-3d overflow-hidden">
      <div className="px-4 py-3 border-b border-border flex items-center justify-between">
        <h2 className="text-sm font-extrabold">
          Monthly Attendance Summary — {data?.month}/{data?.year} ({rows.length} Active Staff)
        </h2>
        <Button
          size="sm"
          variant="secondary"
          disabled={rows.length === 0}
          onClick={() =>
            downloadCsv(
              `saampark-attendance-${data?.year}-${data?.month}.csv`,
              [
                { key: "employeeCode", label: "Code" },
                { key: "fullName", label: "Employee" },
                { key: "branch", label: "Branch" },
                { key: "category", label: "Category" },
                { key: "present", label: "Present" },
                { key: "wfh", label: "WFH" },
                { key: "late", label: "Late" },
                { key: "leave", label: "Leave" },
                { key: "absent", label: "Absent" },
                { key: "totalLoggedDays", label: "Total Logged" },
              ],
              rows
            )
          }
        >
          <Download size={13} /> Export CSV
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted border-b border-border">
            <tr><th className="p-2.5 text-left">Employee</th><th className="p-2.5 text-left">Category</th><th className="p-2.5 text-center">Present</th><th className="p-2.5 text-center">WFH</th><th className="p-2.5 text-center">Late</th><th className="p-2.5 text-center">Leave</th><th className="p-2.5 text-center">Absent</th><th className="p-2.5 text-right">Total Logged</th></tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {rows.map((r) => (
              <tr key={r.employeeId}>
                <td className="p-2.5"><p className="font-bold">{r.fullName}</p><p className="text-[10.5px] font-mono text-muted-foreground">{r.employeeCode} • {r.branch}</p></td>
                <td className="p-2.5"><Badge tone="blue">{r.category}</Badge></td>
                <td className="p-2.5 text-center font-bold text-emerald-600">{r.present}</td>
                <td className="p-2.5 text-center font-bold text-blue-600">{r.wfh}</td>
                <td className="p-2.5 text-center font-bold text-amber-600">{r.late}</td>
                <td className="p-2.5 text-center">{r.leave}</td>
                <td className="p-2.5 text-center text-rose-600">{r.absent}</td>
                <td className="p-2.5 text-right font-extrabold">{r.totalLoggedDays}d</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
