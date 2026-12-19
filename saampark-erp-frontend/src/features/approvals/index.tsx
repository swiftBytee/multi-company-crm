"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";

interface ApprovalReq { id: string; actionCode: string; entityType: string; requestSummary: string; amount: number | string | null; status: string; createdAt: string; requestedBy: { fullName: string; email: string } }
interface ApprovalRule { id: string; actionCode: string; label: string; requiresSuperAdmin: boolean; thresholdAmount: number | string | null; isActive: boolean }

export function ApprovalsIndex() {
  const qc = useQueryClient();
  const [tab, setTab] = React.useState("queue");

  const { data: requests = [], isLoading } = useQuery({ queryKey: ["erp-approval-reqs"], queryFn: async () => (await apiClient.get<ApprovalReq[]>("/api/approvals/requests")).data });
  const { data: rules = [] } = useQuery({ queryKey: ["erp-approval-rules"], queryFn: async () => (await apiClient.get<ApprovalRule[]>("/api/approvals/rules")).data });

  const decideMut = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: "APPROVED" | "REJECTED" }) =>
      apiClient.post(`/api/approvals/requests/${id}/decision`, { decision, reviewerRemarks: `${decision} via Super Admin Queue` }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["erp-approval-reqs"] }); toast.success("Decision applied & cascaded"); },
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
        <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><ShieldCheck size={18} className="text-primary" /> Super Admin Approval Queue</h1>
        <p className="text-xs text-muted-foreground">Approve or reject high-discount quotations, expense claims, invoice cancellations &amp; payroll runs.</p>
      </div>

      <Tabs activeTab={tab} onChange={setTab} tabs={[{ id: "queue", label: `Requests (${requests.length})` }, { id: "rules", label: `Configurable Rules (${rules.length})` }]} />

      {tab === "queue" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Action</th><th className="p-2.5 text-left">Summary</th><th className="p-2.5 text-left">Requested By</th><th className="p-2.5 text-right">Amount</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Decision</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {isLoading ? <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">Loading...</td></tr> : requests.map((r) => (
                <tr key={r.id}>
                  <td className="p-2.5"><Badge tone="purple">{r.actionCode}</Badge></td>
                  <td className="p-2.5 font-semibold">{r.requestSummary}</td>
                  <td className="p-2.5">{r.requestedBy.fullName}</td>
                  <td className="p-2.5 text-right font-mono">{r.amount ? `₹${Number(r.amount).toLocaleString("en-IN")}` : "—"}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={r.status} /></td>
                  <td className="p-2.5 text-right">
                    {r.status === "PENDING" && (
                      <div className="inline-flex gap-1.5">
                        <Button size="sm" variant="success" onClick={() => decideMut.mutate({ id: r.id, decision: "APPROVED" })}><Check size={12} /> Approve</Button>
                        <Button size="sm" variant="danger" onClick={() => decideMut.mutate({ id: r.id, decision: "REJECTED" })}><X size={12} /> Reject</Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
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
