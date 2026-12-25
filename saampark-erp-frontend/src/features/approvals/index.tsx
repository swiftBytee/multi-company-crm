"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink, Eye, FileText, Landmark, ShieldCheck, UserCheck, X } from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { formatDateDMY, formatDateTimeDMY } from "@/common/utility/dateFormat";
import { AppPopup } from "@/common/components/AppPopup";
import { Tabs } from "@/common/components/Tabs";
import { PaginationBar } from "@/common/components/PaginationBar";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { StatusBadge } from "@/common/components/StatusBadge";
import { TableRowsSkeleton } from "@/common/components/Skeleton";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Label } from "@/common/components/ui/label";
import { Textarea } from "@/common/components/ui/textarea";
import { useTenantStore } from "@/store/useTenantStore";

interface ApprovalReq { id: string; actionCode: string; entityType: string; entityId: string; requestSummary: string; status: string; reviewerRemarks?: string | null; requestedAt: string; requestedBy: { fullName: string; email: string }; }
interface ApprovalDetail extends ApprovalReq {
  payloadSnapshot?: Record<string, unknown> | null;
  onboardingUser?: {
    id: string; fullName: string; email: string; phone?: string | null; dateOfBirth?: string | null;
    employeeProfile?: {
      employeeCode: string; employeeCategory: string; workMode: string; dateOfJoining: string;
      panNumber?: string | null; aadhaarMasked?: string | null; bankName?: string | null; bankBranchName?: string | null; bankAccountHolderName?: string | null; bankAccountNo?: string | null; bankIfsc?: string | null;
      branch?: { branchCode: string; name: string } | null;
      documents: Array<{ id: string; docType: string; title: string; docNumberMasked?: string | null; fileUrl: string }>;
    } | null;
  } | null;
}
interface ApprovalRule { id: string; actionCode: string; label: string; requiresSuperAdmin: boolean; thresholdAmount: number | string | null; isActive: boolean; }

export function ApprovalsIndex() {
  const qc = useQueryClient();
  const user = useTenantStore((s) => s.user);
  const isSuperAdmin = Boolean(user?.isSuperAdmin);
  const [tab, setTab] = useState("queue");
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [remarks, setRemarks] = useState("");

  const reqTbl = useServerTableState({ defaultLimit: 15 });
  const ruleTbl = useServerTableState({ defaultLimit: 20 });
  const { data: reqRes, isLoading, isFetching: fetchingReq } = usePaginatedApi<ApprovalReq>(["erp-approval-reqs"], "/api/approvals/requests", reqTbl.queryParams);
  const { data: ruleRes, isFetching: fetchingRule } = usePaginatedApi<ApprovalRule>(["erp-approval-rules"], "/api/approvals/rules", ruleTbl.queryParams);
  const requests = reqRes?.items ?? [];
  const rules = ruleRes?.items ?? [];

  const { data: detail, isLoading: loadingDetail } = useQuery({
    queryKey: ["erp-approval-detail", inspectId],
    enabled: Boolean(inspectId),
    queryFn: async () => (await apiClient.get<ApprovalDetail>(`/api/approvals/requests/${inspectId}`)).data,
  });

  const decideMut = useMutation({
    mutationFn: async ({ id, decision, reviewerRemarks }: { id: string; decision: "APPROVED" | "REJECTED"; reviewerRemarks?: string }) =>
      apiClient.post(`/api/approvals/requests/${id}/decision`, { decision, reviewerRemarks: reviewerRemarks?.trim() || `${decision} via Super Admin Queue` }),
    onSuccess: () => {
      ["erp-approval-reqs", "erp-approval-detail", "rbac-users", "hr-employees", "profiles-users-directory", "kyc-review-queue", "erp-quotations", "erp-invoices", "erp-expenses", "hr-payroll-runs", "hr-advances", "erp-leads", "erp-dashboard-summary", "topbar-alert-counts"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast.success("Decision applied & cascaded across linked modules");
      setInspectId(null); setRemarks("");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Super Admin required"),
  });

  const toggleRuleMut = useMutation({
    mutationFn: async (rule: ApprovalRule) => apiClient.patch(`/api/approvals/rules/${rule.id}`, { isActive: !rule.isActive }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["erp-approval-rules"] }); toast.success("Approval rule updated"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Super Admin required"),
  });

  const snap = (detail?.payloadSnapshot ?? {}) as Record<string, string | undefined>;
  const emp = detail?.onboardingUser?.employeeProfile;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><ShieldCheck size={18} className="text-primary" /> Super Admin Approval Queue</h1>
        <p className="text-xs text-muted-foreground">Inspect &amp; approve user KYC onboarding, quotations, expenses, cancellations &amp; payroll runs.</p>
      </div>
      <Tabs activeTab={tab} onChange={setTab} tabs={[{ id: "queue", label: `Requests (${reqRes?.meta.total ?? requests.length})` }, { id: "rules", label: `Configurable Rules (${ruleRes?.meta.total ?? rules.length})` }]} />

      {tab === "queue" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border">
              <tr><th className="p-2.5 text-left">Action</th><th className="p-2.5 text-left">Entity</th><th className="p-2.5 text-left">Summary</th><th className="p-2.5 text-left">Requested By</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Decision</th></tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {isLoading ? <TableRowsSkeleton rows={5} cols={6} /> : requests.length === 0 ? <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">No approval requests in queue.</td></tr> : requests.map((r) => (
                <tr key={r.id}>
                  <td className="p-2.5"><Badge tone={r.actionCode === "USER_CREATE" ? "blue" : "purple"}>{r.actionCode}</Badge></td>
                  <td className="p-2.5 font-mono text-[11px] text-muted-foreground">{r.entityType}</td>
                  <td className="p-2.5 font-semibold">{r.requestSummary}</td>
                  <td className="p-2.5"><p className="font-semibold">{r.requestedBy.fullName}</p><p className="text-[10.5px] font-mono text-muted-foreground">{formatDateTimeDMY(r.requestedAt)}</p></td>
                  <td className="p-2.5 text-center"><StatusBadge status={r.status} /></td>
                  <td className="p-2.5 text-right">
                    <div className="inline-flex gap-1.5">
                      {r.actionCode === "USER_CREATE" && <Button size="sm" variant="secondary" onClick={() => { setRemarks(""); setInspectId(r.id); }}><Eye size={12} /> Inspect KYC</Button>}
                      {r.status === "PENDING" && isSuperAdmin && r.actionCode !== "USER_CREATE" && (
                        <>
                          <Button size="sm" variant="success" onClick={() => decideMut.mutate({ id: r.id, decision: "APPROVED" })} isLoading={decideMut.isPending}><Check size={12} /> Approve</Button>
                          <Button size="sm" variant="danger" onClick={() => decideMut.mutate({ id: r.id, decision: "REJECTED" })} isLoading={decideMut.isPending}><X size={12} /> Reject</Button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {tab === "queue" && <PaginationBar page={reqTbl.page} limit={reqTbl.limit} total={reqRes?.meta.total ?? requests.length} totalPages={reqRes?.meta.totalPages} isFetching={fetchingReq} onPageChange={reqTbl.setPage} onLimitChange={reqTbl.setLimit} />}

      {tab === "rules" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {rules.map((r) => (
            <div key={r.id} className="card-3d p-4 flex items-center justify-between gap-2 text-xs">
              <div><p className="font-bold text-sm">{r.label}</p><p className="font-mono text-[11px] text-muted-foreground">{r.actionCode} {r.thresholdAmount ? `• Threshold: ${r.thresholdAmount}` : ""}</p></div>
              <Button size="sm" variant={r.isActive ? "success" : "secondary"} onClick={() => toggleRuleMut.mutate(r)}>{r.isActive ? "Active" : "Disabled"}</Button>
            </div>
          ))}
        </div>
      )}
      {tab === "rules" && <PaginationBar page={ruleTbl.page} limit={ruleTbl.limit} total={ruleRes?.meta.total ?? rules.length} totalPages={ruleRes?.meta.totalPages} isFetching={fetchingRule} onPageChange={ruleTbl.setPage} onLimitChange={ruleTbl.setLimit} />}

      <AppPopup visible={Boolean(inspectId)} onClose={() => { setInspectId(null); setRemarks(""); }} title="Inspect User Onboarding & KYC Documents" subtitle={detail ? `Requested by ${detail.requestedBy.fullName} (${detail.requestedBy.email})` : "Loading..."} size="lg" footer={
        detail?.status === "PENDING" && isSuperAdmin ? (
          <>
            <Button variant="success" isLoading={decideMut.isPending} onClick={() => decideMut.mutate({ id: detail.id, decision: "APPROVED", reviewerRemarks: remarks || "KYC verified & user activated" })}><UserCheck size={14} /> Approve KYC &amp; Activate Login</Button>
            <Button variant="danger" isLoading={decideMut.isPending} onClick={() => { if (!remarks.trim()) return toast.error("Enter rejection remarks"); decideMut.mutate({ id: detail.id, decision: "REJECTED", reviewerRemarks: remarks }); }}><X size={14} /> Reject</Button>
            <Button variant="secondary" onClick={() => { setInspectId(null); setRemarks(""); }}>Close</Button>
          </>
        ) : <Button variant="secondary" onClick={() => { setInspectId(null); setRemarks(""); }}>Close</Button>
      }>
        {loadingDetail || !detail ? <p className="text-xs text-muted-foreground py-6 text-center">Loading...</p> : (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-muted/30 border border-border">
              <div><p className="text-[10.5px] text-muted-foreground">Full Name</p><p className="font-bold">{detail.onboardingUser?.fullName || snap.fullName}</p></div>
              <div><p className="text-[10.5px] text-muted-foreground">Email / Phone / DOB</p><p className="font-mono font-semibold">{detail.onboardingUser?.email || snap.email} • {detail.onboardingUser?.phone || snap.phone}{snap.dateOfBirth ? ` • DOB ${formatDateDMY(snap.dateOfBirth)}` : ""}</p></div>
              <div><p className="text-[10.5px] text-muted-foreground">Requested Role</p><Badge tone="purple">{snap.roleName || snap.roleSlug}</Badge></div>
              <div><p className="text-[10.5px] text-muted-foreground">Branch</p><p className="font-semibold">{snap.branchName || emp?.branch?.name || "—"}</p></div>
            </div>
            <div className="p-3 rounded-xl bg-muted/30 border border-border space-y-2">
              <p className="font-extrabold text-primary inline-flex items-center gap-1.5"><Landmark size={13} /> KYC &amp; Bank Details</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div><p className="text-[10.5px] text-muted-foreground">PAN</p><p className="font-mono font-bold">{emp?.panNumber || snap.panNumber || "—"}</p></div>
                <div><p className="text-[10.5px] text-muted-foreground">Aadhaar</p><p className="font-mono font-bold">{emp?.aadhaarMasked || snap.aadhaarMasked || "—"}</p></div>
                <div><p className="text-[10.5px] text-muted-foreground">IFSC</p><p className="font-mono font-bold">{emp?.bankIfsc || snap.bankIfsc || "—"}</p></div>
                <div><p className="text-[10.5px] text-muted-foreground">Bank</p><p className="font-semibold">{emp?.bankName || snap.bankName || "—"}</p></div>
                <div><p className="text-[10.5px] text-muted-foreground">Holder</p><p className="font-semibold">{emp?.bankAccountHolderName || snap.bankAccountHolderName || "—"}</p></div>
                <div><p className="text-[10.5px] text-muted-foreground">Account No</p><p className="font-mono font-bold">{emp?.bankAccountNo || snap.bankAccountNoMasked || "—"}</p></div>
              </div>
            </div>
            <div className="space-y-2">
              <p className="font-extrabold text-primary inline-flex items-center gap-1.5"><FileText size={13} /> KYC Proofs</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(emp?.documents ?? []).map((doc) => (
                  <a key={doc.id} href={resolveUploadUrl(doc.fileUrl)} target="_blank" rel="noreferrer" className="p-2.5 rounded-xl border border-border bg-surface hover:border-primary flex items-center justify-between gap-2">
                    <div className="min-w-0"><p className="font-bold truncate">{doc.title}</p><p className="text-[10.5px] font-mono text-muted-foreground">{doc.docType}</p></div>
                    <span className="inline-flex items-center gap-1 text-primary font-bold shrink-0">View <ExternalLink size={12} /></span>
                  </a>
                ))}
              </div>
            </div>
            {detail.status === "PENDING" && isSuperAdmin && (
              <div><Label>Reviewer Remarks (Required if Rejecting)</Label><Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional approval note or rejection reason..." /></div>
            )}
          </div>
        )}
      </AppPopup>
    </div>
  );
}
