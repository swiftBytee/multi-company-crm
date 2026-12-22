"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, ShoppingCart, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useTenantStore } from "@/store/useTenantStore";
import type { StorefrontServiceRow } from "../types";

export function ManualOrderModal({
  visible,
  services,
  onClose,
}: {
  visible: boolean;
  services: StorefrontServiceRow[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const purchasableServices = useMemo(() => services.filter((s) => s.plans.length > 0), [services]);

  const [lines, setLines] = useState<Array<{ serviceId: string; planId: string; quantity: number }>>([]);
  const [customerName, setCustomerName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [gstin, setGstin] = useState("");
  const [state, setState] = useState("West Bengal");
  const [billingType, setBillingType] = useState<"GST" | "NON_GST">("GST");
  const [paymentOption, setPaymentOption] = useState<"FULL" | "SPLIT_50_50">("FULL");
  const [paymentMode, setPaymentMode] = useState("UPI");
  const [paymentReference, setPaymentReference] = useState("");

  useEffect(() => {
    if (!visible) return;
    const first = purchasableServices[0];
    setLines(first ? [{ serviceId: first.id, planId: first.plans[0]?.id || "", quantity: 1 }] : []);
    setCustomerName("");
    setCompanyName("");
    setEmail("");
    setPhone("");
    setGstin("");
    setState("West Bengal");
    setBillingType("GST");
    setPaymentOption("FULL");
    setPaymentMode("UPI");
    setPaymentReference("");
  }, [visible, purchasableServices]);

  const createMut = useMutation({
    mutationFn: async () =>
      apiClient.post("/api/ecommerce/orders/manual", {
        branchId: activeBranchId || null,
        items: lines.map((l) => ({ serviceId: l.serviceId, planId: l.planId || null, quantity: Math.max(1, l.quantity) })),
        billingType,
        paymentOption,
        customerName: customerName.trim(),
        companyName: companyName.trim() || null,
        email: email.trim(),
        phone: phone.trim(),
        gstin: gstin.trim() || null,
        state: state.trim() || null,
        paymentMode,
        paymentReference: paymentReference.trim() || null,
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["erp-ecommerce-summary"] });
      qc.invalidateQueries({ queryKey: ["erp-ecommerce-orders"] });
      toast.success(res.message || "Storefront order logged — click Verify & Confirm to complete circle!");
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to create order"),
  });

  const canSubmit = lines.length > 0 && customerName.trim().length >= 2 && email.includes("@") && phone.trim().length >= 6;

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title="Log / Simulate Public Storefront Order"
      subtitle="Creates a public checkout order (ORD-...) so you can verify payment and test the complete circle into Projects, DM, Retainers & Legal."
      size="lg"
      footer={
        <>
          <Button size="sm" isLoading={createMut.isPending} disabled={!canSubmit} onClick={() => createMut.mutate()}>
            <ShoppingCart size={13} /> Create Storefront Order
          </Button>
          <Button size="sm" variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label required>Purchased Service(s) &amp; Plans</Label>
            <Button
              size="sm"
              variant="secondary"
              disabled={purchasableServices.length === 0}
              onClick={() => {
                const s = purchasableServices[0];
                if (s) setLines((p) => [...p, { serviceId: s.id, planId: s.plans[0]?.id || "", quantity: 1 }]);
              }}
            >
              <Plus size={12} /> Add Item
            </Button>
          </div>
          {purchasableServices.length === 0 ? (
            <p className="text-rose-600 font-semibold p-3 rounded-sm border border-rose-200 bg-rose-50">
              Create at least one Service with an active Pricing Plan in Service Catalog (/services) first.
            </p>
          ) : (
            lines.map((ln, idx) => {
              const srv = purchasableServices.find((s) => s.id === ln.serviceId) ?? purchasableServices[0];
              return (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_72px_auto] gap-2 items-center p-2 rounded-sm border border-border bg-muted/20">
                  <select
                    value={ln.serviceId}
                    onChange={(e) => {
                      const nextSrv = purchasableServices.find((s) => s.id === e.target.value);
                      setLines((p) => p.map((r, i) => (i === idx ? { ...r, serviceId: e.target.value, planId: nextSrv?.plans[0]?.id || "" } : r)));
                    }}
                    className="inputField h-8 text-xs"
                  >
                    {purchasableServices.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.resolvedDeliveryTarget.replaceAll("_", " ")})</option>
                    ))}
                  </select>
                  <select
                    value={ln.planId}
                    onChange={(e) => setLines((p) => p.map((r, i) => (i === idx ? { ...r, planId: e.target.value } : r)))}
                    className="inputField h-8 text-xs"
                  >
                    {(srv?.plans ?? []).map((pl) => (
                      <option key={pl.id} value={pl.id}>{pl.name} — ₹{Number(pl.basePrice).toLocaleString("en-IN")} ({pl.billingCycle})</option>
                    ))}
                  </select>
                  <Input
                    type="number"
                    min={1}
                    max={36}
                    value={ln.quantity}
                    onChange={(e) => setLines((p) => p.map((r, i) => (i === idx ? { ...r, quantity: Math.max(1, Number(e.target.value) || 1) } : r)))}
                    className="h-8 text-center"
                  />
                  {lines.length > 1 && (
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-danger" onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}>
                      <Trash2 size={12} />
                    </Button>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div><Label required>Buyer Full Name</Label><Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Arjun Roy" /></div>
          <div><Label>Company / Brand Name</Label><Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Roy Motors Pvt Ltd" /></div>
          <div><Label required>Buyer Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="arjun@roymotors.in" /></div>
          <div><Label required>Phone</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9830012345" /></div>
          <div><Label>GSTIN (Optional)</Label><Input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} className="font-mono uppercase" placeholder="19ABCDE1234F1Z5" /></div>
          <div><Label>State</Label><Input value={state} onChange={(e) => setState(e.target.value)} /></div>
          <div>
            <Label>Tax Mode</Label>
            <select value={billingType} onChange={(e) => setBillingType(e.target.value as "GST" | "NON_GST")} className="inputField">
              <option value="GST">GST Invoice</option>
              <option value="NON_GST">Non-GST Bill</option>
            </select>
          </div>
          <div>
            <Label>Checkout Payment Option</Label>
            <select value={paymentOption} onChange={(e) => setPaymentOption(e.target.value as "FULL" | "SPLIT_50_50")} className="inputField">
              <option value="FULL">100% Full Payment</option>
              <option value="SPLIT_50_50">50% Kickoff Advance + 50% On Delivery</option>
            </select>
          </div>
          <div>
            <Label>Payment Mode</Label>
            <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)} className="inputField">
              <option value="UPI">UPI</option>
              <option value="RAZORPAY">Razorpay</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <Label>Customer Submitted UTR / Payment Ref (Leave blank for PENDING_PAYMENT, fill for PAYMENT_SUBMITTED)</Label>
            <Input value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder="e.g. UTR435198765432" className="font-mono" />
          </div>
        </div>
      </div>
    </AppPopup>
  );
}
