"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Handshake, Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { PaginationBar } from "@/common/components/PaginationBar";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { StatusBadge } from "@/common/components/StatusBadge";
import { CardGridSkeleton, TableRowsSkeleton } from "@/common/components/Skeleton";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";

interface PartnerRow {
  id: string;
  partnerCode: string;
  companyOrAgencyName: string | null;
  defaultRateValue: number | string;
  defaultPayoutType: string;
  upiId: string | null;
  user: { id: string; fullName: string; email: string };
}
interface EarningPayoutRow {
  id: string;
  sourceType: string;
  roleLabel: string;
  earnedAmount: number | string;
  status: string;
  user: { fullName: string; email: string };
  kycStatus?: string;
  kycPayoutPolicy?: "SOFT_WARNING" | "HARD_BLOCK";
  project?: { projectCode: string } | null;
  invoice?: { invoiceNo: string } | null;
}
interface MyRefData {
  referredLeads: Array<{ id: string; leadCode: string; businessName: string; status: string }>;
  referredInvoices: Array<{ id: string; invoiceNo: string; grandTotal: number | string; referralCommissionAmount: number | string | null; referralCommissionStatus: string }>;
}

export function PartnersIndex() {
  const qc = useQueryClient();
  const [tab, setTab] = useState("partners");
  const [searchQ, setSearchQ] = useState("");
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState("");
  const [agency, setAgency] = useState("");
  const [rate, setRate] = useState(10);
  const [upiId, setUpiId] = useState("");

  // Disbursement modal state (supports FinancialAccount debit + UTR ref)
  const [payRow, setPayRow] = useState<EarningPayoutRow | null>(null);
  const [payAccountId, setPayAccountId] = useState("");
  const [payMode, setPayMode] = useState("UPI");
  const [payRef, setPayRef] = useState("");

  const partTbl = useServerTableState({ defaultLimit: 12 });
  const earnTbl = useServerTableState({ defaultLimit: 15 });
  const { data: partRes, isLoading: loadingPartners, isFetching: fetchingPart } = usePaginatedApi<PartnerRow>(["erp-partners"], "/api/partners", partTbl.queryParams);
  const { data: earnRes, isLoading: loadingEarnings, isFetching: fetchingEarn } = usePaginatedApi<EarningPayoutRow>(["erp-all-earnings"], "/api/partners/earnings", earnTbl.queryParams);
  const partners = partRes?.items ?? [];
  const earnings = earnRes?.items ?? [];
  const { data: myRefs } = useQuery({ queryKey: ["erp-my-referrals"], queryFn: async () => (await apiClient.get<MyRefData>("/api/partners/my-referrals")).data });
  const { data: users = [] } = useQuery({ queryKey: ["rbac-users", "all"], queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users", { all: "true" })).data });
  const { data: accounts = [] } = useQuery({ queryKey: ["erp-accounts", "all"], enabled: Boolean(payRow), queryFn: async () => (await apiClient.get<Array<{ id: string; accountName: string; accountType: string; currentBalance: number | string }>>("/api/billing/accounts", { all: "true" })).data });

  const saveMut = useMutation({
    mutationFn: async () => apiClient.post("/api/partners", { userId, companyOrAgencyName: agency || undefined, defaultRateValue: rate, upiId: upiId || undefined }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["erp-partners"] }); toast.success("Partner profile saved"); setOpen(false); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const payoutMut = useMutation({
    mutationFn: async (vars: { id: string; status: "ELIGIBLE" | "APPROVED" | "PAID"; payoutMode?: string; payoutReference?: string; financialAccountId?: string | null }) =>
      apiClient.post(`/api/partners/earnings/${vars.id}/payout`, {
        status: vars.status,
        payoutMode: vars.payoutMode,
        payoutReference: vars.payoutReference,
        financialAccountId: vars.financialAccountId || null,
      }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["erp-all-earnings"] });
      qc.invalidateQueries({ queryKey: ["erp-my-earnings"] });
      qc.invalidateQueries({ queryKey: ["erp-my-referrals"] });
      qc.invalidateQueries({ queryKey: ["erp-accounts"] });
      toast.success(`Commission marked ${vars.status}`);
      setPayRow(null);
      setPayRef("");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Super Admin required"),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Handshake size={18} className="text-primary" /> Partners, Referrals &amp; Commission Payouts</h1>
          <p className="text-xs text-muted-foreground">Manage external Partners, verify recurring referrals &amp; disburse eligible commissions cleanly with bank ledger debit.</p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}><Plus size={14} /> Add Partner Profile</Button>
      </div>

      <div className="flex justify-end">
        <Input value={tab === "partners" ? partTbl.search : earnTbl.search} onChange={(e) => { partTbl.setSearch(e.target.value); earnTbl.setSearch(e.target.value); }} placeholder="Search partner code (PRT-...), invoice no, project code, name..." className="h-8 w-80" />
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "partners", label: `Partners (${partRes?.meta.total ?? partners.length})` },
          { id: "payouts", label: `Commission Payout Queue (${earnRes?.meta.total ?? earnings.length})` },
          { id: "my-referrals", label: `My Referrals (${myRefs?.referredInvoices.length ?? 0})` },
        ]}
      />

      {tab === "partners" && (
        loadingPartners ? (
          <CardGridSkeleton count={3} cols={3} />
        ) : partners.length === 0 ? (
          <div className="card-3d p-8 text-center text-xs text-muted-foreground">No partner profiles created yet.</div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {partners.map((p) => (
                <div key={p.id} className="card-3d p-4 space-y-1.5 text-xs">
                  <div className="flex justify-between items-start"><span className="font-extrabold text-sm">{p.user.fullName}</span><Badge tone="blue">{p.partnerCode}</Badge></div>
                  <p className="text-muted-foreground">{p.companyOrAgencyName || p.user.email}</p>
                  <p className="font-semibold text-primary">Default Rate: {Number(p.defaultRateValue)} ({p.defaultPayoutType}) {p.upiId ? `• UPI: ${p.upiId}` : ""}</p>
                </div>
              ))}
            </div>
            <PaginationBar page={partTbl.page} limit={partTbl.limit} total={partRes?.meta.total ?? partners.length} totalPages={partRes?.meta.totalPages} isFetching={fetchingPart} onPageChange={partTbl.setPage} onLimitChange={partTbl.setLimit} pageSizeOptions={[6, 12, 24, 48]} />
          </div>
        )
      )}

      {tab === "payouts" && (
        <div className="space-y-3">
          {earnings.some((e) => (e.status === "ELIGIBLE" || e.status === "APPROVED") && e.kycStatus && e.kycStatus !== "VERIFIED") && (
            <div className="p-3 rounded-sm border border-amber-300 bg-amber-50/80 dark:bg-amber-950/30 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-semibold">
                <AlertTriangle size={15} className="shrink-0 text-amber-600" />
                <span>
                  Unverified KYC Warning ({earnings[0]?.kycPayoutPolicy === "SOFT_WARNING" ? "Soft Warning" : "Hard Block Active"}): Some eligible earners have unverified Team KYC.
                </span>
              </div>
              <Link href="/kyc-verification"><Button size="sm" variant="secondary">Verify KYC</Button></Link>
            </div>
          )}
          <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border">
              <tr>
                <th className="p-2.5 text-left">Earner</th>
                <th className="p-2.5 text-left">Source / Ref</th>
                <th className="p-2.5 text-right">Amount</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-right">Payout Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {loadingEarnings ? (
                <TableRowsSkeleton rows={5} cols={5} />
              ) : earnings.length === 0 ? (
                <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">No commission earnings generated yet.</td></tr>
              ) : (
                earnings.map((e) => (
                  <tr key={e.id}>
                    <td className="p-2.5"><div className="flex items-center gap-1.5"><span className="font-bold">{e.user.fullName}</span>{e.kycStatus && <Badge tone={e.kycStatus === "VERIFIED" ? "emerald" : "amber"}>KYC: {e.kycStatus.replaceAll("_", " ")}</Badge>}</div><p className="text-[11px] text-muted-foreground">{e.roleLabel}</p></td>
                    <td className="p-2.5 font-mono">{e.sourceType} {e.project?.projectCode || e.invoice?.invoiceNo || ""}</td>
                    <td className="p-2.5 text-right font-extrabold text-emerald-600">₹{Number(e.earnedAmount).toLocaleString("en-IN")}</td>
                    <td className="p-2.5 text-center"><StatusBadge status={e.status} /></td>
                    <td className="p-2.5 text-right">
                      <div className="inline-flex gap-1.5">
                        {e.status === "PENDING_ADMIN_VERIFICATION" && (
                          <Button size="sm" variant="secondary" onClick={() => payoutMut.mutate({ id: e.id, status: "ELIGIBLE" })} isLoading={payoutMut.isPending}>
                            <ShieldCheck size={12} /> Verify &amp; Mark Eligible
                          </Button>
                        )}
                        {(e.status === "ELIGIBLE" || e.status === "APPROVED") && (
                          <Button size="sm" variant="success" onClick={() => { setPayRow(e); setPayRef(`UTR-${Date.now()}`); }}>
                            <CheckCircle2 size={12} /> Disburse / Paid
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </div>
          <PaginationBar page={earnTbl.page} limit={earnTbl.limit} total={earnRes?.meta.total ?? earnings.length} totalPages={earnRes?.meta.totalPages} isFetching={fetchingEarn} onPageChange={earnTbl.setPage} onLimitChange={earnTbl.setLimit} />
        </div>
      )}

      {tab === "my-referrals" && (
        <div className="card-3d p-4 space-y-2 text-xs">
          <p className="font-bold">Invoices You Referred ({myRefs?.referredInvoices.length ?? 0})</p>
          {(myRefs?.referredInvoices ?? []).length === 0 ? (
            <p className="text-muted-foreground py-3">No referred invoices recorded for your account yet.</p>
          ) : (
            (myRefs?.referredInvoices ?? []).map((inv) => (
              <div key={inv.id} className="flex justify-between items-center border-b border-border/60 pb-1.5">
                <span className="font-mono font-semibold">{inv.invoiceNo} (₹{Number(inv.grandTotal).toLocaleString("en-IN")})</span>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-emerald-600">₹{Number(inv.referralCommissionAmount || 0).toLocaleString("en-IN")}</span>
                  <StatusBadge status={inv.referralCommissionStatus} />
                </div>
              </div>
            ))
          )}
        </div>
      )}

      <AppPopup visible={open} onClose={() => setOpen(false)} title="Save Partner / Referrer Profile" size="md" footer={<><Button onClick={() => saveMut.mutate()} isLoading={saveMut.isPending} disabled={!userId}>Save Partner</Button><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2"><Label required>User Account</Label><SearchableSelect options={users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))} value={userId} onChange={setUserId} placeholder="Search user..." /></div>
          <div><Label>Agency / Firm Name</Label><Input value={agency} onChange={(e) => setAgency(e.target.value)} /></div>
          <div><Label>Default Commission %</Label><Input type="number" value={rate} onChange={(e) => setRate(Number(e.target.value))} /></div>
          <div className="sm:col-span-2"><Label>UPI ID for Payouts</Label><Input value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="partner@okaxis" /></div>
        </div>
      </AppPopup>

      <AppPopup
        visible={Boolean(payRow)}
        onClose={() => setPayRow(null)}
        title={payRow ? `Disburse ₹${Number(payRow.earnedAmount).toLocaleString("en-IN")} to ${payRow.user.fullName}` : "Disburse Commission"}
        subtitle="Marks earning PAID and optionally debits your chosen Bank / UPI account ledger."
        size="sm"
        footer={
          <>
            <Button
              variant="success"
              isLoading={payoutMut.isPending}
              onClick={() =>
                payRow &&
                payoutMut.mutate({
                  id: payRow.id,
                  status: "PAID",
                  payoutMode: payMode,
                  payoutReference: payRef.trim() || undefined,
                  financialAccountId: payAccountId || null,
                })
              }
            >
              Confirm Payout Paid
            </Button>
            <Button variant="secondary" onClick={() => setPayRow(null)}>Cancel</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <Label>Payment Mode</Label>
            <SearchableSelect
              isClearable={false}
              value={payMode}
              onChange={setPayMode}
              options={["UPI", "NEFT", "IMPS", "BANK_TRANSFER", "CASH"].map((m) => ({ value: m, label: m }))}
            />
          </div>
          <div>
            <Label>Debit From Account (Optional)</Label>
            <SearchableSelect
              options={accounts.map((a) => ({
                value: a.id,
                label: a.accountName,
                badge: a.accountType,
                subtitle: `Balance: ₹${Number(a.currentBalance).toLocaleString("en-IN")}`,
              }))}
              value={payAccountId}
              onChange={setPayAccountId}
              placeholder="Optional: debit bank/cash ledger..."
            />
          </div>
          <div><Label>UTR / Transaction Ref</Label><Input value={payRef} onChange={(e) => setPayRef(e.target.value)} className="font-mono" /></div>
        </div>
      </AppPopup>
    </div>
  );
}
