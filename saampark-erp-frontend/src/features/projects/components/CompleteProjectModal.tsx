"use client";

import * as React from "react";
import { Calendar, CheckCircle2, Gift, Globe, Plus, Server, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { SectionHeading } from "@/common/components/SectionHeading";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Textarea } from "@/common/components/ui/textarea";
import {
  type ComplimentaryOfferPayload,
  useAddProjectComplimentaryOffers,
  useCompleteProject,
} from "../hooks/useProjects";

const OFFER_TYPE_OPTIONS: Array<{
  value: ComplimentaryOfferPayload["offerType"];
  label: string;
  defaultTitle: string;
}> = [
  { value: "DOMAIN_AND_SERVER", label: "Domain + Server Hosting (Bundled)", defaultTitle: "Free Domain & Server Hosting" },
  { value: "DOMAIN", label: "Domain Name Only", defaultTitle: "Free Domain Registration" },
  { value: "SERVER", label: "Cloud Server / VPS Hosting Only", defaultTitle: "Free Server / Cloud Hosting" },
  { value: "SSL", label: "SSL Security Certificate", defaultTitle: "Free SSL Certificate" },
  { value: "EMAIL_HOSTING", label: "Business Email Hosting", defaultTitle: "Free Business Email Hosting" },
  { value: "AMC_MAINTENANCE", label: "Free AMC / Technical Support", defaultTitle: "Complimentary AMC & Maintenance" },
  { value: "OTHER", label: "Other Complimentary Offer", defaultTitle: "Complimentary Add-on Offer" },
];

interface OfferDraft {
  offerType: ComplimentaryOfferPayload["offerType"];
  title: string;
  startDate: string;
  durationMonths: number;
  domainName: string;
  registrar: string;
  serverProvider: string;
  serverIpOrPanel: string;
  sslStatus: string;
  postFreeRenewalPrice: string;
  renewalBillingCycle: "YEARLY" | "HALF_YEARLY" | "QUARTERLY" | "MONTHLY";
  vendorCostPaid: string;
  vendorPaymentMode: string;
  notes: string;
}

function makeDefaultOffer(startIso: string, type: ComplimentaryOfferPayload["offerType"] = "DOMAIN_AND_SERVER"): OfferDraft {
  const opt = OFFER_TYPE_OPTIONS.find((o) => o.value === type) ?? OFFER_TYPE_OPTIONS[0];
  return {
    offerType: type,
    title: opt.defaultTitle,
    startDate: startIso,
    durationMonths: 12,
    domainName: "",
    registrar: "",
    serverProvider: "",
    serverIpOrPanel: "",
    sslStatus: "Auto-SSL (Let's Encrypt)",
    postFreeRenewalPrice: "",
    renewalBillingCycle: "YEARLY",
    vendorCostPaid: "",
    vendorPaymentMode: "BANK_TRANSFER",
    notes: "",
  };
}

function calcExpiryDate(startIso: string, months: number): string {
  const d = new Date(startIso + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return "—";
  d.setUTCMonth(d.getUTCMonth() + Math.max(1, months));
  return d.toISOString().slice(0, 10);
}

export function CompleteProjectModal({
  visible,
  mode,
  project,
  onClose,
}: {
  visible: boolean;
  mode: "complete" | "add-offer";
  project: { id: string; projectCode: string; title: string; repoOrLiveUrl?: string | null; client: { companyName: string } } | null;
  onClose: () => void;
}) {
  const completeMut = useCompleteProject();
  const addOffersMut = useAddProjectComplimentaryOffers();

  const todayIso = React.useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [handoverDate, setHandoverDate] = React.useState(todayIso);
  const [liveUrl, setLiveUrl] = React.useState("");
  const [handoverNotes, setHandoverNotes] = React.useState("");
  const [includeFreeOffers, setIncludeFreeOffers] = React.useState(true);
  const [offers, setOffers] = React.useState<OfferDraft[]>([makeDefaultOffer(todayIso)]);

  React.useEffect(() => {
    if (!visible || !project) return;
    const nowIso = new Date().toISOString().slice(0, 10);
    setHandoverDate(nowIso);
    setLiveUrl(project.repoOrLiveUrl || "");
    setHandoverNotes("");
    setIncludeFreeOffers(true);
    setOffers([makeDefaultOffer(nowIso, "DOMAIN_AND_SERVER")]);
  }, [visible, project]);

  if (!project) return null;

  const isBusy = completeMut.isPending || addOffersMut.isPending;

  const updateOffer = <K extends keyof OfferDraft>(idx: number, key: K, val: OfferDraft[K]) => {
    setOffers((prev) => prev.map((row, i) => (i === idx ? { ...row, [key]: val } : row)));
  };

  const buildPayloadOffers = (): ComplimentaryOfferPayload[] => {
    if (mode === "complete" && !includeFreeOffers) return [];
    return offers.map((o) => ({
      offerType: o.offerType,
      title: o.title.trim() || "Complimentary Offer",
      startDate: o.startDate || handoverDate,
      durationMonths: Math.max(1, Number(o.durationMonths || 12)),
      domainName: o.domainName.trim() || null,
      registrar: o.registrar.trim() || null,
      serverProvider: o.serverProvider.trim() || null,
      serverIpOrPanel: o.serverIpOrPanel.trim() || null,
      sslStatus: o.sslStatus.trim() || null,
      postFreeRenewalPrice: Math.max(0, Number(o.postFreeRenewalPrice || 0)),
      renewalBillingCycle: o.renewalBillingCycle,
      vendorCostPaid: Math.max(0, Number(o.vendorCostPaid || 0)),
      vendorPaymentMode: o.vendorPaymentMode || "BANK_TRANSFER",
      notes: o.notes.trim() || null,
    }));
  };

  const handleSubmit = async () => {
    const payloadOffers = buildPayloadOffers();
    if (mode === "add-offer" && payloadOffers.length === 0) {
      toast.error("Add at least one complimentary offer to register");
      return;
    }
    for (const o of payloadOffers) {
      if (o.title.trim().length < 2) {
        toast.error("Please enter a valid title for every complimentary offer");
        return;
      }
    }

    try {
      if (mode === "complete") {
        const res = await completeMut.mutateAsync({
          id: project.id,
          handoverDate,
          repoOrLiveUrl: liveUrl.trim() || null,
          handoverNotes: handoverNotes.trim() || null,
          complimentaryOffers: payloadOffers,
        });
        toast.success(
          res.complimentaryEngagements.length > 0
            ? `Project completed & ${res.complimentaryEngagements.length} free offer(s) registered with 60-day renewal alerts!`
            : "Project marked COMPLETED & commissions synced!"
        );
      } else {
        const res = await addOffersMut.mutateAsync({
          id: project.id,
          offers: payloadOffers,
        });
        toast.success(`${res.length} complimentary offer(s) registered under Retainers & AMC with 60-day renewal alerts!`);
      }
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    }
  };

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title={
        mode === "complete"
          ? `Complete & Hand Over Project — ${project.projectCode}`
          : `Register Complimentary Free Offers — ${project.projectCode}`
      }
      subtitle={`${project.title} • Client: ${project.client.companyName}`}
      size="xl"
      footer={
        <>
          <div className="mr-auto text-[11px] text-muted-foreground hidden sm:block">
            {mode === "complete" && !includeFreeOffers
              ? "Marks project 100% COMPLETED & unlocks developer commission eligibility."
              : "Creates ₹0 Complimentary Retainer(s) + 60/30/15/7/3/1/0-day Client & Admin renewal alerts."}
          </div>
          <Button size="sm" variant="success" isLoading={isBusy} onClick={() => void handleSubmit()}>
            <CheckCircle2 size={14} />
            {mode === "complete"
              ? includeFreeOffers
                ? `Complete Project & Register ${offers.length} Offer(s)`
                : "Mark Project Completed"
              : `Register ${offers.length} Free Offer(s)`}
          </Button>
          <Button size="sm" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {mode === "complete" && (
          <>
            <SectionHeading title="1. Project Closure & Handover Details" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label required>Handover / Go-Live Date</Label>
                <Input type="date" value={handoverDate} onChange={(e) => setHandoverDate(e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <Label>Live Production Website / App URL</Label>
                <Input value={liveUrl} onChange={(e) => setLiveUrl(e.target.value)} placeholder="https://clientdomain.in" />
              </div>
              <div className="sm:col-span-3">
                <Label>Handover Notes (Optional)</Label>
                <Textarea value={handoverNotes} onChange={(e) => setHandoverNotes(e.target.value)} placeholder="Credentials handed over, training completed, client sign-off received..." />
              </div>
            </div>

            <div className="p-3 rounded-sm border border-emerald-200 bg-emerald-50/60 dark:bg-emerald-950/20 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-extrabold text-emerald-900 dark:text-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeFreeOffers}
                  onChange={(e) => setIncludeFreeOffers(e.target.checked)}
                  className="accent-emerald-600"
                />
                <Gift size={15} className="text-emerald-600" />
                <span>Include Complimentary Free Offers (Free Domain, Cloud Server, SSL, Email Hosting or AMC)</span>
              </label>
              <Badge tone="emerald">₹0 Invoice • Auto 60d Renewal Alerts</Badge>
            </div>
          </>
        )}

        {(mode === "add-offer" || includeFreeOffers) && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionHeading
                title={
                  mode === "complete"
                    ? `2. Complimentary Free Offers (${offers.length})`
                    : `Complimentary Free Offers (${offers.length})`
                }
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setOffers((prev) => [...prev, makeDefaultOffer(handoverDate, "SERVER")])}
              >
                <Plus size={13} /> Add Another Free Offer
              </Button>
            </div>

            {offers.map((offer, idx) => {
              const expiryIso = calcExpiryDate(offer.startDate || handoverDate, offer.durationMonths);
              const showDomain = ["DOMAIN", "DOMAIN_AND_SERVER", "SSL", "EMAIL_HOSTING"].includes(offer.offerType);
              const showServer = ["SERVER", "DOMAIN_AND_SERVER", "EMAIL_HOSTING"].includes(offer.offerType);

              return (
                <div key={idx} className="p-3.5 rounded-sm border border-border bg-muted/20 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                    <div className="flex items-center gap-2">
                      <Badge tone="purple">Offer #{idx + 1}</Badge>
                      <span className="text-xs font-bold text-foreground inline-flex items-center gap-1">
                        <Calendar size={12} className="text-primary" /> Free Until:{" "}
                        <strong className="font-mono text-rose-600">{expiryIso}</strong>
                      </span>
                    </div>
                    {offers.length > 1 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-danger"
                        onClick={() => setOffers((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 size={12} /> Remove
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <Label required>Offer Category / Type</Label>
                      <select
                        value={offer.offerType}
                        onChange={(e) => {
                          const nextType = e.target.value as ComplimentaryOfferPayload["offerType"];
                          const found = OFFER_TYPE_OPTIONS.find((x) => x.value === nextType);
                          updateOffer(idx, "offerType", nextType);
                          if (found) updateOffer(idx, "title", found.defaultTitle);
                        }}
                        className="inputField"
                      >
                        {OFFER_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <Label required>Offer Title</Label>
                      <Input
                        value={offer.title}
                        onChange={(e) => updateOffer(idx, "title", e.target.value)}
                        placeholder="e.g. Free Domain & Cloud Hosting (1 Year)"
                      />
                    </div>

                    <div>
                      <Label required>Free Term Start Date</Label>
                      <Input
                        type="date"
                        value={offer.startDate}
                        onChange={(e) => updateOffer(idx, "startDate", e.target.value)}
                      />
                    </div>

                    <div>
                      <Label required>Free Duration (Months)</Label>
                      <div className="flex gap-1.5">
                        <Input
                          type="number"
                          min={1}
                          max={60}
                          value={offer.durationMonths}
                          onChange={(e) => updateOffer(idx, "durationMonths", Math.max(1, Number(e.target.value) || 1))}
                          className="w-20"
                        />
                        <div className="flex gap-1">
                          {[6, 12].map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => updateOffer(idx, "durationMonths", m)}
                              className={`px-2 py-1 rounded-sm text-[11px] font-bold border cursor-pointer ${
                                offer.durationMonths === m
                                  ? "bg-primary text-white border-primary"
                                  : "bg-surface border-border hover:border-primary/60"
                              }`}
                            >
                              {m === 12 ? "1 Yr" : "6 Mo"}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div>
                      <Label>Post-Free Renewal Rate (₹)</Label>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={offer.postFreeRenewalPrice}
                        onChange={(e) => updateOffer(idx, "postFreeRenewalPrice", e.target.value)}
                        placeholder="e.g. 6500"
                      />
                    </div>

                    <div>
                      <Label>Renewal Cycle After Free Term</Label>
                      <select
                        value={offer.renewalBillingCycle}
                        onChange={(e) =>
                          updateOffer(idx, "renewalBillingCycle", e.target.value as OfferDraft["renewalBillingCycle"])
                        }
                        className="inputField"
                      >
                        <option value="YEARLY">Yearly</option>
                        <option value="HALF_YEARLY">Half-Yearly (6M)</option>
                        <option value="QUARTERLY">Quarterly (3M)</option>
                        <option value="MONTHLY">Monthly</option>
                      </select>
                    </div>

                    {showDomain && (
                      <>
                        <div>
                          <Label>Domain Name</Label>
                          <Input
                            value={offer.domainName}
                            onChange={(e) => updateOffer(idx, "domainName", e.target.value)}
                            placeholder="clientdomain.in"
                            leftIcon={<Globe size={12} />}
                          />
                        </div>
                        <div>
                          <Label>Domain Registrar</Label>
                          <Input
                            value={offer.registrar}
                            onChange={(e) => updateOffer(idx, "registrar", e.target.value)}
                            placeholder="GoDaddy / Hostinger / Namecheap"
                          />
                        </div>
                      </>
                    )}

                    {showServer && (
                      <>
                        <div>
                          <Label>Server / Hosting Provider</Label>
                          <Input
                            value={offer.serverProvider}
                            onChange={(e) => updateOffer(idx, "serverProvider", e.target.value)}
                            placeholder="Hostinger VPS / AWS / DigitalOcean"
                            leftIcon={<Server size={12} />}
                          />
                        </div>
                        <div>
                          <Label>Server IP / Control Panel</Label>
                          <Input
                            value={offer.serverIpOrPanel}
                            onChange={(e) => updateOffer(idx, "serverIpOrPanel", e.target.value)}
                            placeholder="e.g. 145.223.x.x / cPanel"
                            className="font-mono"
                          />
                        </div>
                      </>
                    )}

                    <div>
                      <Label>SSL / Security Status</Label>
                      <Input
                        value={offer.sslStatus}
                        onChange={(e) => updateOffer(idx, "sslStatus", e.target.value)}
                        placeholder="Auto-SSL / Cloudflare"
                      />
                    </div>

                    <div>
                      <Label>Your Vendor Cost Paid (₹ — Auto Expense)</Label>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={offer.vendorCostPaid}
                        onChange={(e) => updateOffer(idx, "vendorCostPaid", e.target.value)}
                        placeholder="Optional (logs to Expenses)"
                      />
                    </div>

                    <div>
                      <Label>Vendor Payment Mode</Label>
                      <select
                        value={offer.vendorPaymentMode}
                        onChange={(e) => updateOffer(idx, "vendorPaymentMode", e.target.value)}
                        className="inputField"
                      >
                        <option value="BANK_TRANSFER">Bank Transfer / Card</option>
                        <option value="UPI">UPI</option>
                        <option value="CARD">Company Card</option>
                        <option value="CASH">Cash</option>
                      </select>
                    </div>

                    <div>
                      <Label>Offer Notes</Label>
                      <Input
                        value={offer.notes}
                        onChange={(e) => updateOffer(idx, "notes", e.target.value)}
                        placeholder="DNS notes, auto-renew off, etc."
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppPopup>
  );
}
