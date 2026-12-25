"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { SectionHeading } from "@/common/components/SectionHeading";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Textarea } from "@/common/components/ui/textarea";
import {
  DELIVERY_TARGET_META,
  type FulfillmentArtifact,
  type PublicOrderRow,
  type ServiceDeliveryTarget,
} from "../types";

interface ConfirmResult {
  orderNo: string;
  status: string;
  client: { id: string; clientCode: string; companyName: string };
  invoice: { id: string; invoiceNo: string; status: string; balanceDue: string };
  receipt: { id: string; receiptNo: string; verifyUrl: string | null } | null;
  provisioned: FulfillmentArtifact[];
  clientPortal: { loginUrl: string; email: string; temporaryPassword?: string };
}

export function OrderConfirmModal({
  order,
  onClose,
}: {
  order: PublicOrderRow | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [branchId, setBranchId] = useState("");
  const [subBranchId, setSubBranchId] = useState("");
  const [financialAccountId, setFinancialAccountId] = useState("");
  const [assignedToUserId, setAssignedToUserId] = useState("");
  const [assignedTeamId, setAssignedTeamId] = useState("");
  const [paymentMode, setPaymentMode] = useState("UPI");
  const [paymentReference, setPaymentReference] = useState("");
  const [amountReceived, setAmountReceived] = useState("");
  const [adminNotes, setAdminNotes] = useState("");
  const [sendClientEmail, setSendClientEmail] = useState(true);
  const [targetOverrides, setTargetOverrides] = useState<Record<string, ServiceDeliveryTarget>>({});
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [confirmedResult, setConfirmedResult] = useState<ConfirmResult | null>(null);

  const visible = Boolean(order);

  const { data: branches = [] } = useQuery({
    queryKey: ["topbar-branches"],
    enabled: visible,
    queryFn: async () =>
      (
        await apiClient.get<
          Array<{ id: string; name: string; branchCode: string; subBranches?: Array<{ id: string; name: string; subBranchCode: string }> }>
        >("/api/org/branches")
      ).data,
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ["erp-fin-accounts"],
    enabled: visible,
    queryFn: async () =>
      (
        await apiClient.get<Array<{ id: string; accountName: string; accountType: string; bankName?: string | null; isDefaultGst: boolean; isDefaultNonGst: boolean }>>(
          "/api/billing/accounts"
        , { all: "true" })
      ).data,
  });

  const { data: users = [] } = useQuery({
    queryKey: ["rbac-users"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users", { all: "true" })).data,
  });

  const { data: teams = [] } = useQuery({
    queryKey: ["rbac-teams"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>("/api/rbac/teams", { all: "true" })).data,
  });

  useEffect(() => {
    if (!order) {
      setConfirmedResult(null);
      setRejectMode(false);
      setRejectReason("");
      return;
    }
    setConfirmedResult(null);
    setRejectMode(false);
    setRejectReason("");
    setBranchId(order.branchId || "");
    setSubBranchId(order.subBranchId || "");
    setPaymentMode(order.paymentMode || "UPI");
    setPaymentReference(order.paymentReference || order.gatewayPaymentId || "");
    setAmountReceived(String(Number(order.amountReceived || 0) > 0 ? Number(order.amountReceived) : Number(order.payableNowAmount || order.grandTotal)));
    setAdminNotes("");
    setAssignedToUserId("");
    setAssignedTeamId("");
    setSendClientEmail(true);

    const initialTargets: Record<string, ServiceDeliveryTarget> = {};
    (order.itemsJson ?? []).forEach((it, idx) => {
      initialTargets[String(idx)] = it.deliveryTarget || "PROJECT";
    });
    setTargetOverrides(initialTargets);
  }, [order]);

  useEffect(() => {
    if (!order || accounts.length === 0 || financialAccountId) return;
    const pref = order.billingType === "GST" ? accounts.find((a) => a.isDefaultGst) : accounts.find((a) => a.isDefaultNonGst);
    setFinancialAccountId(pref?.id || accounts[0].id);
  }, [order, accounts, financialAccountId]);

  const confirmMut = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error("No order selected");
      return (
        await apiClient.post<ConfirmResult>(`/api/ecommerce/orders/${order.id}/confirm`, {
          branchId: branchId || order.branchId,
          subBranchId: subBranchId || null,
          financialAccountId: financialAccountId || null,
          assignedToUserId: assignedToUserId || null,
          assignedTeamId: assignedTeamId || null,
          paymentMode,
          paymentReference: paymentReference.trim(),
          amountReceived: Number(amountReceived),
          deliveryTargetOverrides: targetOverrides,
          adminNotes: adminNotes.trim() || null,
          sendClientEmail,
        })
      ).data;
    },
    onSuccess: (res) => {
      setConfirmedResult(res);
      qc.invalidateQueries({ queryKey: ["erp-ecommerce-summary"] });
      qc.invalidateQueries({ queryKey: ["erp-ecommerce-orders"] });
      qc.invalidateQueries({ queryKey: ["erp-projects"] });
      qc.invalidateQueries({ queryKey: ["erp-engagements"] });
      qc.invalidateQueries({ queryKey: ["erp-invoices"] });
      qc.invalidateQueries({ queryKey: ["erp-clients"] });
      qc.invalidateQueries({ queryKey: ["erp-legal-records"] });
      qc.invalidateQueries({ queryKey: ["erp-dashboard-summary"] });
      toast.success(`Payment verified! Created Client ${res.client.clientCode}, Invoice ${res.invoice.invoiceNo} & ${res.provisioned.length} delivery record(s)!`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Confirmation failed"),
  });

  const rejectMut = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error("No order selected");
      return apiClient.post(`/api/ecommerce/orders/${order.id}/reject`, { reason: rejectReason.trim() });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-ecommerce-summary"] });
      qc.invalidateQueries({ queryKey: ["erp-ecommerce-orders"] });
      toast.success("Order payment rejected & customer notified");
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Reject failed"),
  });

  if (!order) return null;

  const isAlreadyFulfilled = order.status === "CONFIRMED_FULFILLED";
  const selectedBranch = branches.find((b) => b.id === branchId);
  const items = order.itemsJson ?? [];

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title={
        confirmedResult
          ? `Order Fulfilled — Complete Circle Live (${confirmedResult.orderNo})`
          : isAlreadyFulfilled
            ? `Order Complete-Circle Audit — ${order.orderNo}`
            : `Verify Payment & Confirm Fulfillment — ${order.orderNo}`
      }
      subtitle={`${order.companyName || order.customerName} • ${order.email} • ${order.phone}`}
      size="xl"
      footer={
        confirmedResult || isAlreadyFulfilled ? (
          <Button size="sm" onClick={onClose}>Done</Button>
        ) : rejectMode ? (
          <>
            <Button size="sm" variant="danger" isLoading={rejectMut.isPending} disabled={rejectReason.trim().length < 3} onClick={() => rejectMut.mutate()}>
              Confirm Rejection &amp; Notify Customer
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setRejectMode(false)}>Back</Button>
          </>
        ) : (
          <>
            <Button
              size="sm"
              variant="danger"
              onClick={() => setRejectMode(true)}
              className="mr-auto"
            >
              <XCircle size={13} /> Reject Payment
            </Button>
            <Button
              size="sm"
              variant="success"
              isLoading={confirmMut.isPending}
              disabled={!paymentReference.trim() || Number(amountReceived) <= 0}
              onClick={() => confirmMut.mutate()}
            >
              <ShieldCheck size={14} /> Verify Payment &amp; Provision All Modules
            </Button>
            <Button size="sm" variant="secondary" onClick={onClose}>Cancel</Button>
          </>
        )
      }
    >
      {/* CASE 1: Just Confirmed Success Screen */}
      {confirmedResult ? (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-sm border border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-2">
            <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200 font-black text-sm">
              <CheckCircle2 size={18} /> Payment Verified &amp; Complete Circle Provisioned!
            </div>
            <p className="text-muted-foreground">
              Every purchased service is now live inside its ERP delivery module, financial ledger is credited, QR invoice &amp; receipt are registered, and the Client 360° Portal is active.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Link href={`/clients/${confirmedResult.client.id}`} className="p-3 rounded-sm border border-border bg-surface hover:border-primary space-y-1">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">1. Client 360°</p>
              <p className="font-mono font-extrabold text-primary">{confirmedResult.client.clientCode}</p>
              <p className="font-semibold truncate">{confirmedResult.client.companyName}</p>
            </Link>
            <Link href={`/invoices/${confirmedResult.invoice.id}`} className="p-3 rounded-sm border border-border bg-surface hover:border-primary space-y-1">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">2. GST / Non-GST Invoice</p>
              <p className="font-mono font-extrabold text-primary">{confirmedResult.invoice.invoiceNo}</p>
              <p className="text-muted-foreground">Status: <strong>{confirmedResult.invoice.status}</strong> • Due: ₹{confirmedResult.invoice.balanceDue}</p>
            </Link>
            <div className="p-3 rounded-sm border border-border bg-surface space-y-1">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">3. Payment Receipt</p>
              <p className="font-mono font-extrabold text-emerald-600">{confirmedResult.receipt?.receiptNo || "—"}</p>
              {confirmedResult.receipt?.verifyUrl && (
                <a href={confirmedResult.receipt.verifyUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-1">
                  Open Public QR Receipt <ExternalLink size={10} />
                </a>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <SectionHeading title={`4. Auto-Provisioned Delivery Modules (${confirmedResult.provisioned.length})`} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {confirmedResult.provisioned.map((art) => {
                const meta = DELIVERY_TARGET_META[art.module];
                return (
                  <Link
                    key={`${art.entityType}-${art.id}`}
                    href={art.href}
                    className="p-3 rounded-sm border border-border bg-surface hover:border-primary flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Badge tone={meta?.tone ?? "blue"}>{meta?.shortLabel ?? art.entityType}</Badge>
                        <span className="font-mono font-extrabold text-primary">{art.code}</span>
                      </div>
                      <p className="font-bold truncate mt-1">{art.title}</p>
                    </div>
                    <ArrowRight size={14} className="text-primary shrink-0" />
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="p-3 rounded-sm border border-blue-200 bg-blue-50/50 dark:bg-blue-950/20 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-extrabold text-foreground">Client 360° Portal Access Activated</p>
              <p className="font-mono text-[11px] text-muted-foreground">
                URL: {confirmedResult.clientPortal.loginUrl} • Email: {confirmedResult.clientPortal.email}
                {confirmedResult.clientPortal.temporaryPassword ? ` • Temp Pass: ${confirmedResult.clientPortal.temporaryPassword}` : " (existing password preserved)"}
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(
                  `Client Portal: ${confirmedResult.clientPortal.loginUrl}\nEmail: ${confirmedResult.clientPortal.email}${confirmedResult.clientPortal.temporaryPassword ? `\nPassword: ${confirmedResult.clientPortal.temporaryPassword}` : ""}`
                );
                toast.success("Portal credentials copied!");
              }}
            >
              <Copy size={12} /> Copy Portal Info
            </Button>
          </div>
        </div>
      ) : isAlreadyFulfilled ? (
        /* CASE 2: Viewing an Already Fulfilled Order's Complete Circle */
        <div className="space-y-4 text-xs">
          <div className="p-3 rounded-sm border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusBadge status={order.status} />
              <span>Verified by <strong>{order.verifiedBy?.fullName || "Admin"}</strong> on {order.verifiedAt ? new Date(order.verifiedAt).toLocaleString("en-IN") : "—"}</span>
            </div>
            <span className="font-mono font-extrabold text-emerald-700">
              Received: ₹{Number(order.amountReceived || 0).toLocaleString("en-IN")} ({order.paymentMode} • {order.paymentReference || "—"})
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {order.clientId && (
              <Link href={`/clients/${order.clientId}`}><Button size="sm" variant="secondary">Open Client 360° <ExternalLink size={12} /></Button></Link>
            )}
            {order.invoiceId && (
              <Link href={`/invoices/${order.invoiceId}`}><Button size="sm" variant="secondary">Open Linked Invoice <ExternalLink size={12} /></Button></Link>
            )}
          </div>

          <SectionHeading title={`Provisioned Modules (${order.fulfillmentSummaryJson?.length ?? 0})`} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(order.fulfillmentSummaryJson ?? []).map((art) => {
              const meta = DELIVERY_TARGET_META[art.module];
              return (
                <Link key={`${art.entityType}-${art.id}`} href={art.href} className="p-3 rounded-sm border border-border bg-surface hover:border-primary flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={meta?.tone ?? "blue"}>{meta?.shortLabel ?? art.entityType}</Badge>
                      <span className="font-mono font-extrabold text-primary">{art.code}</span>
                    </div>
                    <p className="font-bold mt-1">{art.title}</p>
                  </div>
                  <ArrowRight size={14} className="text-primary" />
                </Link>
              );
            })}
          </div>
        </div>
      ) : rejectMode ? (
        /* CASE 3: Reject Payment Reason Form */
        <div className="space-y-3 text-xs">
          <p className="text-rose-600 font-bold">Reject payment verification for {order.orderNo} ({order.companyName || order.customerName})</p>
          <div>
            <Label required>Rejection Reason (sent to customer via Email &amp; WhatsApp)</Label>
            <Textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. UTR number not found in HDFC bank statement / short payment received..."
            />
          </div>
        </div>
      ) : (
        /* CASE 4: Active Payment Verification & Complete-Circle Dispatch Form */
        <div className="space-y-4 text-xs">
          {/* Customer + Payment Proof Strip */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="lg:col-span-2 p-3 rounded-sm border border-border bg-muted/30 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold text-sm">{order.companyName || order.customerName}</span>
                <div className="flex items-center gap-1.5">
                  <Badge tone={order.billingType === "GST" ? "blue" : "slate"}>{order.billingType}</Badge>
                  <Badge tone="purple">{order.paymentOption === "SPLIT_50_50" ? "50/50 Split" : "100% Full"}</Badge>
                  <StatusBadge status={order.status} />
                </div>
              </div>
              <p className="text-muted-foreground">
                Contact: <strong>{order.customerName}</strong> • {order.phone} • {order.email}
                {order.gstin ? ` • GSTIN: ${order.gstin}` : ""}
              </p>
              <p className="font-mono">
                Grand Total: <strong>₹{Number(order.grandTotal).toLocaleString("en-IN")}</strong> • Payable Now:{" "}
                <strong className="text-emerald-700">₹{Number(order.payableNowAmount).toLocaleString("en-IN")}</strong> • Gateway:{" "}
                <strong>{order.gateway}</strong>
              </p>
            </div>

            <div className="p-3 rounded-sm border border-border bg-surface flex flex-col justify-between">
              <p className="text-[10.5px] font-bold uppercase text-muted-foreground inline-flex items-center gap-1">
                <ImageIcon size={12} /> Customer Payment Proof
              </p>
              {order.paymentProofUrl ? (
                <a
                  href={resolveUploadUrl(order.paymentProofUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 font-bold text-primary hover:underline"
                >
                  View Uploaded Screenshot / Receipt <ExternalLink size={12} />
                </a>
              ) : (
                <p className="text-[11px] text-muted-foreground mt-1">
                  {order.gatewayPaymentId
                    ? `Razorpay Payment Verified (${order.gatewayPaymentId})`
                    : "No screenshot attached — verify UTR in your bank/UPI app before confirming."}
                </p>
              )}
            </div>
          </div>

          {/* Per-Item Complete-Circle Delivery Routing */}
          <SectionHeading title={`1. Complete-Circle Delivery Routing (${items.length} Purchased Service(s))`} />
          <div className="border border-border rounded-sm overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted border-b border-border">
                <tr>
                  <th className="p-2 text-left">Purchased Service &amp; Plan</th>
                  <th className="p-2 text-center">Qty</th>
                  <th className="p-2 text-right">Total (₹)</th>
                  <th className="p-2 text-left">Auto-Provision Into Module</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {items.map((it, idx) => {
                  const chosen = targetOverrides[String(idx)] ?? it.deliveryTarget ?? "PROJECT";
                  const meta = DELIVERY_TARGET_META[chosen];
                  return (
                    <tr key={`${it.serviceId}-${idx}`}>
                      <td className="p-2">
                        <p className="font-bold">{it.serviceName}</p>
                        <p className="text-[10.5px] text-muted-foreground font-mono">
                          {it.serviceCode} • {it.planName || "Standard"} ({it.billingCycle})
                        </p>
                      </td>
                      <td className="p-2 text-center font-mono font-bold">{it.quantity}</td>
                      <td className="p-2 text-right font-mono font-bold">₹{Number(it.totalAmount).toLocaleString("en-IN")}</td>
                      <td className="p-2 min-w-[230px]">
                        <select
                          value={chosen}
                          onChange={(e) => setTargetOverrides((prev) => ({ ...prev, [String(idx)]: e.target.value as ServiceDeliveryTarget }))}
                          className="inputField h-8 text-xs font-semibold"
                        >
                          {(Object.keys(DELIVERY_TARGET_META) as ServiceDeliveryTarget[]).map((k) => (
                            <option key={k} value={k}>{DELIVERY_TARGET_META[k].label}</option>
                          ))}
                        </select>
                        <p className="text-[10px] text-muted-foreground mt-0.5">{meta.description}</p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Payment Verification & Team Assignment */}
          <SectionHeading title="2. Payment Verification, Ledger Credit & Delivery Ownership" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <Label required>Verified Payment Ref / UTR / Razorpay ID</Label>
              <Input
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="e.g. UTR435192837123 / pay_Q..."
                className="font-mono"
              />
            </div>
            <div>
              <Label required>Amount Received (₹)</Label>
              <Input
                type="number"
                step="0.01"
                min={1}
                value={amountReceived}
                onChange={(e) => setAmountReceived(e.target.value)}
                className="font-mono font-bold"
              />
            </div>
            <div>
              <Label required>Payment Mode</Label>
              <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)} className="inputField">
                <option value="UPI">UPI</option>
                <option value="RAZORPAY">Razorpay Online</option>
                <option value="BANK_TRANSFER">NEFT / IMPS / RTGS</option>
                <option value="CARD">Credit / Debit Card</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
            <div>
              <Label required>Credit To Financial Account</Label>
              <select value={financialAccountId} onChange={(e) => setFinancialAccountId(e.target.value)} className="inputField">
                <option value="">Default Branch Account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.accountName} ({a.accountType})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label required>Target Branch</Label>
              <select value={branchId} onChange={(e) => { setBranchId(e.target.value); setSubBranchId(""); }} className="inputField">
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.branchCode} — {b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <Label>Sub-Branch (Optional)</Label>
              <select value={subBranchId} onChange={(e) => setSubBranchId(e.target.value)} className="inputField">
                <option value="">Entire Branch</option>
                {(selectedBranch?.subBranches ?? []).map((sb) => (
                  <option key={sb.id} value={sb.id}>{sb.subBranchCode} — {sb.name}</option>
                ))}
              </select>
            </div>
            <div>
              <Label>Assign Delivery Lead / Staff (Auto-Assigned)</Label>
              <SearchableSelect
                value={assignedToUserId}
                onChange={setAssignedToUserId}
                options={users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))}
                placeholder="Assign owner to Project/DM/Legal..."
              />
            </div>
            <div>
              <Label>Or Assign Team Pod</Label>
              <SearchableSelect
                value={assignedTeamId}
                onChange={setAssignedTeamId}
                options={teams.map((t) => ({ value: t.id, label: t.name }))}
                placeholder="Optional team pod..."
              />
            </div>
            <div>
              <Label>Internal Verification Note</Label>
              <Input value={adminNotes} onChange={(e) => setAdminNotes(e.target.value)} placeholder="Verified in HDFC statement..." />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
            <input type="checkbox" checked={sendClientEmail} onChange={(e) => setSendClientEmail(e.target.checked)} className="accent-primary" />
            <span>Email &amp; WhatsApp confirmation with Invoice, QR Receipt &amp; Client 360° Portal credentials</span>
          </label>
        </div>
      )}
    </AppPopup>
  );
}
