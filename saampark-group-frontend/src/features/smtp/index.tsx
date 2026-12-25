"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Lock, Mail, Send, ShieldCheck } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { useAuthStore } from "@/store/useAuthStore";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/common/components/ui/card";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { StatusBadge } from "@/common/components/StatusBadge";
import { FormSelect } from "@/common/components/FormSelect";
import { groupSmtpSchema, type GroupSmtpValues } from "./schemas/smtp.schema";
import { useGroupSmtpList, useTestGroupSmtp, useUpsertGroupSmtp } from "./hooks/useGroupSmtp";

const PURPOSE_OPTIONS = [
  { label: "DEFAULT (Fallback)", value: "DEFAULT" },
  { label: "OTP_AUTH", value: "OTP_AUTH" },
  { label: "ONBOARDING", value: "ONBOARDING" },
  { label: "ALERTS", value: "ALERTS" },
];

const SMTP_UNLOCK_KEY = "saampark_smtp_reauth_until";

export function GroupSmtpIndex() {
  const authUser = useAuthStore((s) => s.user);
  const [unlocked, setUnlocked] = React.useState(false);
  const [reauthEmail, setReauthEmail] = React.useState(authUser?.email || "");
  const [reauthPassword, setReauthPassword] = React.useState("");
  const [showPwd, setShowPwd] = React.useState(false);
  const [verifying, setVerifying] = React.useState(false);

  React.useEffect(() => {
    if (authUser?.email && !reauthEmail) setReauthEmail(authUser.email);
  }, [authUser?.email, reauthEmail]);

  React.useEffect(() => {
    try {
      const until = Number(sessionStorage.getItem(SMTP_UNLOCK_KEY) || "0");
      if (until > Date.now()) setUnlocked(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleSecondLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reauthEmail.trim() || !reauthPassword) {
      toast.error("Enter Super Admin email and password to unlock SMTP");
      return;
    }
    setVerifying(true);
    try {
      await apiClient.post("/api/auth/reauth", {
        email: reauthEmail.trim(),
        password: reauthPassword,
      });
      sessionStorage.setItem(SMTP_UNLOCK_KEY, String(Date.now() + 15 * 60 * 1000));
      setUnlocked(true);
      setReauthPassword("");
      toast.success("Second login verified — SMTP unlocked for 15 minutes");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Second login verification failed");
    } finally {
      setVerifying(false);
    }
  };

  const lockSmtp = () => {
    try { sessionStorage.removeItem(SMTP_UNLOCK_KEY); } catch { /* ignore */ }
    setUnlocked(false);
    toast.info("Group SMTP locked");
  };

  const { data: configs = [] } = useGroupSmtpList(unlocked);
  const upsertMutation = useUpsertGroupSmtp();
  const testMutation = useTestGroupSmtp();
  const [testEmail, setTestEmail] = React.useState("");

  const { control, register, handleSubmit, reset, watch, formState: { errors } } = useForm<GroupSmtpValues>({
    resolver: zodResolver(groupSmtpSchema),
    defaultValues: {
      purpose: "DEFAULT",
      host: "smtp.hostinger.com",
      port: 587,
      secure: false,
      username: "",
      password: "",
      fromName: "Saampark Group",
      fromEmail: "",
      replyToEmail: "",
      isActive: true,
    },
  });

  const onSubmit = async (values: GroupSmtpValues) => {
    try {
      await upsertMutation.mutateAsync(values);
      toast.success(`Saved Group SMTP (${values.purpose})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save SMTP");
    }
  };

  const handleTest = async () => {
    if (!testEmail) return toast.error("Enter a test recipient email");
    try {
      await testMutation.mutateAsync({ purpose: watch("purpose"), toEmail: testEmail });
      toast.success(`Test email dispatched to ${testEmail}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Test email failed");
    }
  };

  if (!unlocked) {
    return (
      <div className="max-w-md mx-auto mt-10">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 border border-amber-500/30 flex items-center justify-center shrink-0">
                <Lock size={18} />
              </div>
              <div>
                <CardTitle>2nd Login Required — Group SMTP</CardTitle>
                <CardDescription>Re-authenticate with Super Admin credentials to view or edit mail server settings.</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSecondLogin} className="space-y-3.5">
              <div>
                <Label required>Super Admin Email</Label>
                <Input
                  type="email"
                  value={reauthEmail}
                  onChange={(e) => setReauthEmail(e.target.value)}
                  placeholder="superadmin@saampark.com"
                  required
                />
              </div>
              <div>
                <Label required>Password</Label>
                <div className="relative">
                  <Input
                    type={showPwd ? "text" : "password"}
                    value={reauthPassword}
                    onChange={(e) => setReauthPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="pr-9"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPwd ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>
              <Button type="submit" className="w-full" isLoading={verifying}>
                <ShieldCheck size={14} /> Verify 2nd Login &amp; Unlock SMTP
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-foreground tracking-tight">Group SMTP Configuration</h1>
          <p className="text-xs text-muted-foreground">Passwords are encrypted with AES-256-GCM and never exposed back in API responses.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={lockSmtp}>
          <Lock size={13} /> Lock SMTP
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Configure Mail Server</CardTitle>
              <CardDescription>Upsert credentials per purpose.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label required>Purpose</Label>
                  <FormSelect name="purpose" control={control} options={PURPOSE_OPTIONS} />
                </div>
                <div>
                  <Label required>Host</Label>
                  <Input {...register("host")} />
                </div>
                <div>
                  <Label required>Port</Label>
                  <Input type="number" {...register("port", { valueAsNumber: true })} />
                </div>
                <div>
                  <Label required>Username</Label>
                  <Input {...register("username")} />
                </div>
                <div>
                  <Label required>Password</Label>
                  <Input type="password" {...register("password")} placeholder="SMTP password" />
                  {errors.password && <p className="text-[11px] text-danger mt-0.5">{errors.password.message}</p>}
                </div>
                <div>
                  <Label required>From Name</Label>
                  <Input {...register("fromName")} />
                </div>
                <div>
                  <Label required>From Email</Label>
                  <Input type="email" {...register("fromEmail")} />
                </div>
                <div>
                  <Label>Reply-To Email</Label>
                  <Input type="email" {...register("replyToEmail")} />
                </div>
                <div className="flex items-end gap-4 pb-2">
                  <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                    <input type="checkbox" {...register("secure")} className="accent-primary" /> SSL/TLS
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                    <input type="checkbox" {...register("isActive")} className="accent-primary" /> Active
                  </label>
                </div>
              </div>
              <div className="flex justify-end pt-2">
                <Button type="submit" isLoading={upsertMutation.isPending}>
                  <Mail size={14} /> Save SMTP Config
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Send Test Email</CardTitle></CardHeader>
            <CardContent className="space-y-2.5">
              <Input type="email" placeholder="recipient@example.com" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} />
              <Button variant="secondary" className="w-full" onClick={handleTest} isLoading={testMutation.isPending}>
                <Send size={14} /> Test ({watch("purpose")})
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Saved Configs ({configs.length})</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {configs.length === 0 ? (
                <p className="text-xs text-muted-foreground">No SMTP configs saved yet.</p>
              ) : (
                configs.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      reset({
                        purpose: c.purpose,
                        host: c.host,
                        port: c.port,
                        secure: c.secure,
                        username: c.username,
                        password: "",
                        fromName: c.fromName,
                        fromEmail: c.fromEmail,
                        replyToEmail: c.replyToEmail ?? "",
                        isActive: c.isActive,
                      })
                    }
                    className="w-full text-left p-2.5 border border-border rounded-sm hover:bg-surface-hover cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-foreground">{c.purpose}</span>
                      <StatusBadge status={c.isActive ? "ACTIVE" : "INACTIVE"} />
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate mt-0.5">{c.fromEmail}</p>
                  </button>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
