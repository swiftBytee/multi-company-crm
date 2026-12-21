"use client";

import * as React from "react";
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
  const [tab, setTab] = React.useState("billing");

  const { data: branches = [] } = useQuery({
    queryKey: ["settings-branches"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string }>>("/api/org/branches")).data,
  });
  const { data: smtpList = [] } = useQuery({
    queryKey: ["settings-smtp"],
    queryFn: async () =>
      (await apiClient.get<Array<{ id: string; scopeLevel: string; purpose: string; fromEmail: string; isActive: boolean }>>("/api/org/smtp")).data,
  });

  // Theme state
  const [primaryHex, setPrimaryHex] = React.useState("#2563eb");
  const [sidebarBgHex, setSidebarBgHex] = React.useState("#0a1128");
  const [accentHex, setAccentHex] = React.useState("#6366f1");
  const [scopeBranchId, setScopeBranchId] = React.useState("");

  // SMTP state
  const [smtpPurpose, setSmtpPurpose] = React.useState("DEFAULT");
  const [smtpHost, setSmtpHost] = React.useState("smtp.hostinger.com");
  const [smtpPort, setSmtpPort] = React.useState(587);
  const [smtpUser, setSmtpUser] = React.useState("");
  const [smtpPass, setSmtpPass] = React.useState("");
  const [smtpFrom, setSmtpFrom] = React.useState("");
  const [testTo, setTestTo] = React.useState("");
  const [unitName, setUnitName] = React.useState("");
  const [unitCode, setUnitCode] = React.useState("");
  const [minDmMonths, setMinDmMonths] = React.useState(3);

  const { data: units = [] } = useQuery({
    queryKey: ["org-units"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; code: string }>>("/api/org/units")).data,
  });
  const { data: genSettings } = useQuery({
    queryKey: ["org-gen-settings"],
    queryFn: async () => (await apiClient.get<{ clientLeadsMinDmMonths?: number } | null>("/api/org/settings")).data,
  });
  React.useEffect(() => {
    if (genSettings?.clientLeadsMinDmMonths) setMinDmMonths(genSettings.clientLeadsMinDmMonths);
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
        </div>
      )}
    </div>
  );
}
