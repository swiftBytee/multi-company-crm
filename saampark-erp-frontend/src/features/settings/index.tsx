"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Mail, Palette, Receipt, Send, Settings as SettingsIcon, Upload } from "lucide-react";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/common/components/ui/card";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { StatusBadge } from "@/common/components/StatusBadge";

export function SettingsIndex() {
  const qc = useQueryClient();
  const [tab, setTab] = React.useState("theme");

  const { data: branches = [] } = useQuery({
    queryKey: ["settings-branches"],
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string }>>("/api/org/branches")).data,
  });
  const { data: billingProfiles = [] } = useQuery({
    queryKey: ["settings-billing"],
    queryFn: async () =>
      (await apiClient.get<Array<Record<string, string | null>>>("/api/org/billing-profiles")).data,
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

  const uploadBillingAsset = async (profileId: string, assetField: string, file?: File | null) => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      await apiClient.post(`/api/org/billing-profiles/${profileId}/upload/${assetField}`, fd);
      qc.invalidateQueries({ queryKey: ["settings-billing"] });
      toast.success(`${assetField} uploaded`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <SettingsIcon size={18} className="text-primary" /> Organization Studio
          </h1>
          <p className="text-xs text-muted-foreground">Dynamic Theme Palettes, Multi-Level SMTP Fallback &amp; GST/Non-GST Billing Assets.</p>
        </div>
        <select value={scopeBranchId} onChange={(e) => setScopeBranchId(e.target.value)} className="inputField w-56">
          <option value="">Company Scope (Default)</option>
          {branches.map((b) => <option key={b.id} value={b.id}>Branch: {b.branchCode} — {b.name}</option>)}
        </select>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "theme", label: "Theme Palette" },
          { id: "smtp", label: "Multi-Level SMTP" },
          { id: "billing", label: "Billing Design Studio" },
        ]}
      />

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

      {tab === "billing" && (
        <div className="space-y-3">
          {billingProfiles.map((p) => (
            <Card key={String(p.id)}>
              <CardHeader>
                <div>
                  <CardTitle className="inline-flex items-center gap-1.5"><Receipt size={15} /> {String(p.profileName)}</CardTitle>
                  <CardDescription>
                    GST Prefix: {String(p.gstInvoicePrefix)} ({String(p.gstLayoutStyle)}) • Non-GST Prefix: {String(p.nonGstInvoicePrefix)} ({String(p.nonGstLayoutStyle)})
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {["invoiceLogoUrl", "gstPaymentQrUrl", "nonGstPaymentQrUrl", "signatureImageUrl", "companyStampUrl"].map((field) => (
                  <div key={field} className="border border-border rounded-sm p-2.5 space-y-2 bg-muted/20">
                    <p className="text-[11px] font-bold text-foreground truncate">{field.replace("Url", "")}</p>
                    {p[field] ? (
                      <img src={resolveUploadUrl(String(p[field]))} alt={field} className="h-16 w-full object-contain bg-white border border-border rounded-sm" />
                    ) : (
                      <div className="h-16 flex items-center justify-center text-[10px] text-muted-foreground bg-surface border border-dashed border-border rounded-sm">
                        Not uploaded
                      </div>
                    )}
                    <label className="inline-flex items-center justify-center gap-1 w-full h-7 text-[11px] font-semibold border border-border rounded-sm bg-surface hover:bg-surface-hover cursor-pointer">
                      <Upload size={11} /> Upload
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => uploadBillingAsset(String(p.id), field, e.target.files?.[0])}
                      />
                    </label>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
