"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Building2, ExternalLink, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiClient, getTenantDomain, resolveUploadUrl } from "@/common/utility/apiClient";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import {
  useTenantStore,
  type RolePermissionItem,
  type TenantCompany,
  type TenantRole,
  type TenantUser,
} from "@/store/useTenantStore";

interface CompanyBranding {
  companyName: string;
  legalName: string;
  tagline: string;
  logoUrl: string | null;
  domain: string;
  primaryColor: string;
}

export function DirectCompanyLoginIndex() {
  const router = useRouter();
  const setSession = useTenantStore((s) => s.setSession);
  const existingToken = useTenantStore((s) => s.token);
  const existingUser = useTenantStore((s) => s.user);
  const hydrated = useTenantStore((s) => s.hydrated);

  const [branding, setBranding] = useState<CompanyBranding | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated && existingToken && existingUser) router.replace("/dashboard");
  }, [hydrated, existingToken, existingUser, router]);

  useEffect(() => {
    const domain = getTenantDomain();
    apiClient.get<CompanyBranding>("/api/auth/branding", undefined, { skipAuth: true, domain })
      .then((res) => { if (res.data) setBranding(res.data); })
      .catch(() => null);
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.includes("@") || password.length < 4) {
      setErrorMsg("Enter a valid company email and password.");
      return;
    }
    setLoading(true);
    try {
      const domain = getTenantDomain();
      const res = await apiClient.post<{
        token: string; user: TenantUser; activeRole: TenantRole; company: TenantCompany; permissions: RolePermissionItem[];
      }>("/api/auth/login", { email: email.trim(), password, domain }, undefined, { skipAuth: true, domain });
      setSession(res.data);
      toast.success(`Welcome back, ${res.data.user.fullName}!`);
      router.replace("/dashboard");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Invalid email or password";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const groupLoginUrl = process.env.NEXT_PUBLIC_GROUP_LOGIN_URL || "";

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0A1128] via-[#132952] to-[#1d4ed8] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-7 space-y-5">
        <div className="text-center space-y-2">
          {branding?.logoUrl ? (
            <img src={resolveUploadUrl(branding.logoUrl)} alt={branding.companyName} className="h-12 max-w-[180px] object-contain mx-auto" />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white mx-auto flex items-center justify-center shadow-md">
              <Building2 size={22} />
            </div>
          )}
          <div>
            <h1 className="text-lg font-black tracking-tight text-foreground">{branding?.companyName || "Saampark ERP"}</h1>
            <p className="text-xs text-muted-foreground mt-0.5">{branding?.tagline || "Staff & Admin Direct Workspace Sign In"}</p>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-200 text-xs flex items-start gap-2">
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <Label required>Work Email</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" leftIcon={<Mail size={14} />} autoComplete="email" required />
          </div>
          <div>
            <Label required>Password</Label>
            <div className="relative">
              <Input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" leftIcon={<Lock size={14} />} autoComplete="current-password" className="pr-9" required />
              <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer" tabIndex={-1}>
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
          <Button type="submit" className="w-full" isLoading={loading}>
            <KeyRound size={14} /> Sign In to Workspace
          </Button>
        </form>

        <div className="pt-3 border-t border-border space-y-2 text-[11.5px] text-center text-muted-foreground">
          <p>
            Are you a client?{" "}
            <Link href="/client-login" className="font-bold text-primary hover:underline inline-flex items-center gap-1">
              <ShieldCheck size={12} /> Client 360° Portal Login
            </Link>
          </p>
          {groupLoginUrl && (
            <p className="text-[11px]">
              Multi-company executive?{" "}
              <a href={groupLoginUrl} className="text-muted-foreground hover:text-primary hover:underline inline-flex items-center gap-0.5">
                Group SSO <ExternalLink size={10} />
              </a>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
