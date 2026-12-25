"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Lock, Mail, Palette, Plus, Ruler, Send, Settings as SettingsIcon, Trash2 } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/common/components/ui/card";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { StatusBadge } from "@/common/components/StatusBadge";
import dynamic from "next/dynamic";
import { PageShellSkeleton } from "@/common/components/Skeleton";

const BillingStudioTab = dynamic(
  () => import("./components/BillingStudioTab").then((m) => m.BillingStudioTab),
  { ssr: false, loading: () => <PageShellSkeleton /> }
);

export function SettingsIndex() {
  const qc = useQueryClient();
  const [tab, setTab] = useState("billing");

  const { data: branches = [] } = useQuery({
    queryKey: ["settings-branches"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string }>>("/api/org/branches", { all: "true" })).data,
  });
  const { data: smtpList = [] } = useQuery({
    queryKey: ["settings-smtp"],
    queryFn: async () =>
      (await apiClient.get<Array<{ id: string; scopeLevel: string; purpose: string; fromEmail: string; isActive: boolean }>>("/api/org/smtp")).data,
  });

  // Theme state
  const [primaryHex, setPrimaryHex] = useState("#2563eb");
  const [sidebarBgHex, setSidebarBgHex] = useState("#0a1128");
  const [accentHex, setAccentHex] = useState("#6366f1");
  const [scopeBranchId, setScopeBranchId] = useState("");

  // SMTP state
  const [smtpPurpose, setSmtpPurpose] = useState("DEFAULT");
  const [smtpHost, setSmtpHost] = useState("smtp.hostinger.com");
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpFrom, setSmtpFrom] = useState("");
  const [testTo, setTestTo] = useState("");
  const [unitName, setUnitName] = useState("");
  const [unitCode, setUnitCode] = useState("");
  const [minDmMonths, setMinDmMonths] = useState(3);
  const [kycPolicy, setKycPolicy] = useState<"SOFT_WARNING" | "HARD_BLOCK">("HARD_BLOCK");

  const { data: units = [] } = useQuery({
    queryKey: ["org-units"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; code: string }>>("/api/org/units")).data,
  });
  const { data: genSettings } = useQuery({
    queryKey: ["org-gen-settings"],
    queryFn: async () => (await apiClient.get<{ clientLeadsMinDmMonths?: number; kycPayoutPolicy?: "SOFT_WARNING" | "HARD_BLOCK" } | null>("/api/org/settings")).data,
  });
  useEffect(() => {
    if (genSettings?.clientLeadsMinDmMonths) setMinDmMonths(genSettings.clientLeadsMinDmMonths);
    if (genSettings?.kycPayoutPolicy) setKycPolicy(genSettings.kycPayoutPolicy);
  }, [genSettings]);

  const saveTheme = async () => {
    try {
      await apiClient.put("/api/org/theme", {
        scopeLevel: scopeBranchId ? "BRANCH" : "COMPANY",
        branchId: scopeBranchId || null,
        paletteName: scopeBranchId ? "Branch Custom Palette" : "Company Default Palette",
        themeMode: "LIGHT",
        primaryHex,
        accentHex,
        sidebarBgHex,
        sidebarActiveBgHex: primaryHex,
      });
      qc.invalidateQueries({ queryKey: ["effective-theme"] });
      toast.success("Theme palette saved & applied");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save theme");
    }
  };

  const saveSmtp = async () => {
    try {
      await apiClient.put("/api/org/smtp", {
        scopeLevel: scopeBranchId ? "BRANCH" : "COMPANY",
        branchId: scopeBranchId || null,
        purpose: smtpPurpose,
        host: smtpHost,
        port: Number(smtpPort),
        secure: false,
        username: smtpUser,
        password: smtpPass,
        fromName: "Saampark ERP",
        fromEmail: smtpFrom || smtpUser,
        isActive: true,
      });
      qc.invalidateQueries({ queryKey: ["settings-smtp"] });
      toast.success("SMTP saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save SMTP");
    }
  };

  const sendTestSmtp = async () => {
    if (!testTo) return toast.error("Enter a recipient email");
    try {
      await apiClient.post("/api/org/smtp/test", {
        toEmail: testTo,
        branchId: scopeBranchId || null,
        purpose: smtpPurpose,
      });
      toast.success(`Test sent to ${testTo}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "SMTP test failed");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <SettingsIcon size={18} className="text-primary" /> Organization Studio
          </h1>
          <p className="text-xs text-muted-foreground">
            Separate GST &amp; Non-GST Billing Design Studio, Dynamic Theme Palettes &amp; Multi-Level SMTP Fallback.
          </p>
        </div>
        {tab !== "billing" && (
          <select value={scopeBranchId} onChange={(e) => setScopeBranchId(e.target.value)} className="inputField w-56">
            <option value="">Company Scope (Default)</option>
            {branches.map((b) => <option key={b.id} value={b.id}>Branch: {b.branchCode} — {b.name}</option>)}
          </select>
        )}
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "billing", label: "Billing Design Studio (GST / Non-GST)" },
          { id: "theme", label: "App Theme Palette" },
          { id: "smtp", label: "Multi-Level SMTP" },
          { id: "masters", label: `Units & Client Portal (${units.length})` },
        ]}
      />

      {tab === "billing" && <BillingStudioTab />}

      {tab === "theme" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="inline-flex items-center gap-1.5"><Palette size={15} /> Color Palette Config</CardTitle>
              <CardDescription>Overrides CSS custom properties live per Company or Branch.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-2xl">
              {[
                { label: "Primary Color", val: primaryHex, set: setPrimaryHex },
                { label: "Sidebar Navy", val: sidebarBgHex, set: setSidebarBgHex },
                { label: "Accent Color", val: accentHex, set: setAccentHex },
              ].map((c) => (
                <div key={c.label}>
                  <Label>{c.label}</Label>
                  <div className="flex gap-2">
                    <input type="color" value={c.val} onChange={(e) => c.set(e.target.value)} className="h-9 w-11 border border-border rounded-sm p-0.5 cursor-pointer" />
                    <Input value={c.val} onChange={(e) => c.set(e.target.value)} />
                  </div>
                </div>
              ))}
            </div>
            <Button onClick={saveTheme}><Palette size={14} /> Save &amp; Apply Palette</Button>
          </CardContent>
        </Card>
      )}

      {tab === "smtp" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="inline-flex items-center gap-1.5"><Mail size={15} /> Configure SMTP</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label>Purpose</Label>
                  <select value={smtpPurpose} onChange={(e) => setSmtpPurpose(e.target.value)} className="inputField">
                    {["DEFAULT", "SALES_QUOTATION", "BILLING_INVOICE", "HR_PAYROLL", "SUPPORT", "MARKETING"].map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div><Label>Host</Label><Input value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} /></div>
                <div><Label>Port</Label><Input type="number" value={smtpPort} onChange={(e) => setSmtpPort(Number(e.target.value))} /></div>
                <div><Label>Username</Label><Input value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} /></div>
                <div><Label>Password</Label><Input type="password" value={smtpPass} onChange={(e) => setSmtpPass(e.target.value)} /></div>
                <div><Label>From Email</Label><Input type="email" value={smtpFrom} onChange={(e) => setSmtpFrom(e.target.value)} /></div>
              </div>
              <Button onClick={saveSmtp}><Mail size={14} /> Save SMTP</Button>
            </CardContent>
          </Card>
          <div className="space-y-4">
            <Card>
              <CardHeader><CardTitle>Test Fallback Chain</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <Input type="email" placeholder="recipient@example.com" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
                <Button variant="secondary" className="w-full" onClick={sendTestSmtp}><Send size={13} /> Send Test</Button>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Configured SMTPs ({smtpList.length})</CardTitle></CardHeader>
              <CardContent className="space-y-1.5">
                {smtpList.map((s) => (
                  <div key={s.id} className="p-2 border border-border rounded-sm flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold">{s.scopeLevel} • {s.purpose}</p>
                      <p className="text-[11px] text-muted-foreground">{s.fromEmail}</p>
                    </div>
                    <StatusBadge status={s.isActive ? "ACTIVE" : "INACTIVE"} />
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
      {tab === "masters" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="inline-flex items-center gap-1.5"><Ruler size={15} /> Billing Unit Master ({units.length})</CardTitle>
              <CardDescription>Units available in Invoice line items (e.g., Project, Monthly, Weekly, Nos).</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-2">
                <Input value={unitName} onChange={(e) => setUnitName(e.target.value)} placeholder="Unit Name (e.g. Retainer)" />
                <Input value={unitCode} onChange={(e) => setUnitCode(e.target.value)} placeholder="CODE" className="w-24 uppercase" />
                <Button size="sm" disabled={!unitName.trim() || !unitCode.trim()} onClick={async () => { try { await apiClient.post("/api/org/units", { name: unitName.trim(), code: unitCode.trim() }); qc.invalidateQueries({ queryKey: ["org-units"] }); setUnitName(""); setUnitCode(""); toast.success("Unit added"); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}><Plus size={13} /> Add</Button>
              </div>
              <div className="divide-y divide-border/70 text-xs">
                {units.map((u) => (
                  <div key={u.id} className="py-2 flex items-center justify-between">
                    <span><strong>{u.name}</strong> <span className="font-mono text-muted-foreground">({u.code})</span></span>
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-danger" onClick={async () => { await apiClient.delete(`/api/org/units/${u.id}`); qc.invalidateQueries({ queryKey: ["org-units"] }); toast.success("Unit removed"); }}><Trash2 size={13} /></Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="inline-flex items-center gap-1.5"><Lock size={15} /> Exclusive Client Private Leads Rule</CardTitle>
              <CardDescription>Auto-unlock the private Client Leads CRM when a client purchases a Digital Marketing package of at least this many months.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <Label>Minimum Digital Marketing Package Duration (Months)</Label>
                <Input type="number" min={1} max={60} value={minDmMonths} onChange={(e) => setMinDmMonths(Math.max(1, Number(e.target.value) || 1))} className="w-40" />
              </div>
              <Button size="sm" onClick={async () => { try { await apiClient.put("/api/org/settings", { clientLeadsMinDmMonths: minDmMonths }); qc.invalidateQueries({ queryKey: ["org-gen-settings"] }); toast.success(`Threshold set to ${minDmMonths} DM months`); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>Save Threshold</Button>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="inline-flex items-center gap-1.5"><Lock size={15} className="text-rose-600" /> Unverified Team KYC Payout Policy (Payroll &amp; Commissions)</CardTitle>
              <CardDescription>Choose whether unverified KYC shows a soft warning banner only or hard-blocks salary &amp; commission disbursement until Admin/SuperAdmin verifies KYC.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setKycPolicy("HARD_BLOCK")}
                  className={`p-3 rounded-sm border text-left cursor-pointer space-y-1 ${kycPolicy === "HARD_BLOCK" ? "border-rose-500 bg-rose-50/70 dark:bg-rose-950/30" : "border-border"}`}
                >
                  <p className="font-extrabold text-foreground">HARD BLOCK + Warning Banner (Recommended)</p>
                  <p className="text-muted-foreground">Blocks Payroll Disbursement &amp; Commission Paid actions for unverified staff until KYC is approved (SuperAdmin can override if urgent).</p>
                </button>
                <button
                  type="button"
                  onClick={() => setKycPolicy("SOFT_WARNING")}
                  className={`p-3 rounded-sm border text-left cursor-pointer space-y-1 ${kycPolicy === "SOFT_WARNING" ? "border-amber-500 bg-amber-50/70 dark:bg-amber-950/30" : "border-border"}`}
                >
                  <p className="font-extrabold text-foreground">SOFT WARNING Only</p>
                  <p className="text-muted-foreground">Displays visible amber KYC warning banners on Payroll &amp; Commissions while allowing disbursement without blocking.</p>
                </button>
              </div>
              <Button
                size="sm"
                onClick={async () => {
                  try {
                    await apiClient.put("/api/org/settings", { kycPayoutPolicy: kycPolicy });
                    qc.invalidateQueries({ queryKey: ["org-gen-settings"] });
                    qc.invalidateQueries({ queryKey: ["kyc-review-queue"] });
                    toast.success(`KYC Payout Policy saved: ${kycPolicy.replaceAll("_", " ")}`);
                  } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
                }}
              >
                Save KYC Payout Policy
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
