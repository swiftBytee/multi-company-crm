"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { StatusBadge } from "@/common/components/StatusBadge";
import { TableRowsSkeleton } from "@/common/components/Skeleton";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";

interface ApprovalReq {
  id: string;
  actionCode: string;
  entityType: string;
  requestSummary: string;
  status: string;
  requestedAt: string;
  requestedBy: { fullName: string; email: string };
}
interface ApprovalRule {
  id: string;
  actionCode: string;
  label: string;
  requiresSuperAdmin: boolean;
  thresholdAmount: number | string | null;
  isActive: boolean;
}

export function ApprovalsIndex() {
  const qc = useQueryClient();
  const [tab, setTab] = React.useState("queue");

  const { data: requests = [], isLoading } = useQuery({
    queryKey: ["erp-approval-reqs"],
    queryFn: async () => (await apiClient.get<ApprovalReq[]>("/api/approvals/requests")).data,
  });
  const { data: rules = [] } = useQuery({
    queryKey: ["erp-approval-rules"],
    queryFn: async () => (await apiClient.get<ApprovalRule[]>("/api/approvals/rules")).data,
  });

  const decideMut = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: "APPROVED" | "REJECTED" }) =>
      apiClient.post(`/api/approvals/requests/${id}/decision`, { decision, reviewerRemarks: `${decision} via Super Admin Queue` }),
    onSuccess: () => {
      // Refresh every downstream module that an approval decision cascades into
      [
        "erp-approval-reqs",
        "erp-quotations",
        "erp-invoices",
        "erp-expenses",
        "hr-payroll-runs",
        "hr-advances",
        "erp-leads",
        "erp-dashboard-summary",
        "topbar-alert-counts",
      ].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast.success("Decision applied & cascaded across linked modules");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Super Admin required"),
  });

  const toggleRuleMut = useMutation({
    mutationFn: async (rule: ApprovalRule) => apiClient.patch(`/api/approvals/rules/${rule.id}`, { isActive: !rule.isActive }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["erp-approval-rules"] }); toast.success("Approval rule updated"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Super Admin required"),
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
          <ShieldCheck size={18} className="text-primary" /> Super Admin Approval Queue
        </h1>
        <p className="text-xs text-muted-foreground">
          Approve or reject high-discount quotations, expense claims, invoice cancellations, salary advances &amp; payroll runs.
        </p>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "queue", label: `Requests (${requests.length})` },
          { id: "rules", label: `Configurable Rules (${rules.length})` },
        ]}
      />

      {tab === "queue" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border">
              <tr>
                <th className="p-2.5 text-left">Action</th>
                <th className="p-2.5 text-left">Entity</th>
                <th className="p-2.5 text-left">Summary</th>
                <th className="p-2.5 text-left">Requested By</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {isLoading ? (
                <TableRowsSkeleton rows={5} cols={6} />
              ) : requests.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">No approval requests in queue.</td></tr>
              ) : (
                requests.map((r) => (
                  <tr key={r.id}>
                    <td className="p-2.5"><Badge tone="purple">{r.actionCode}</Badge></td>
                    <td className="p-2.5 font-mono text-[11px] text-muted-foreground">{r.entityType}</td>
                    <td className="p-2.5 font-semibold">{r.requestSummary}</td>
                    <td className="p-2.5">
                      <p className="font-semibold">{r.requestedBy.fullName}</p>
                      <p className="text-[10.5px] font-mono text-muted-foreground">{new Date(r.requestedAt).toLocaleString()}</p>
                    </td>
                    <td className="p-2.5 text-center"><StatusBadge status={r.status} /></td>
                    <td className="p-2.5 text-right">
                      {r.status === "PENDING" && (
                        <div className="inline-flex gap-1.5">
                          <Button size="sm" variant="success" onClick={() => decideMut.mutate({ id: r.id, decision: "APPROVED" })} isLoading={decideMut.isPending}>
                            <Check size={12} /> Approve
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => decideMut.mutate({ id: r.id, decision: "REJECTED" })} isLoading={decideMut.isPending}>
                            <X size={12} /> Reject
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === "rules" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {rules.map((r) => (
            <div key={r.id} className="card-3d p-4 flex items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-bold text-sm">{r.label}</p>
                <p className="font-mono text-[11px] text-muted-foreground">{r.actionCode} {r.thresholdAmount ? `• Threshold: ${r.thresholdAmount}` : ""}</p>
              </div>
              <Button size="sm" variant={r.isActive ? "success" : "secondary"} onClick={() => toggleRuleMut.mutate(r)}>
                {r.isActive ? "Active" : "Disabled"}
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
