"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Lock, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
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

export default function ClientLoginPage() {
  const router = useRouter();
  const setSession = useTenantStore((s) => s.setSession);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.includes("@") || password.length < 4) {
      toast.error("Enter your valid client portal email and password");
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient.post<{
        token: string;
        user: TenantUser;
        activeRole: TenantRole;
        company: TenantCompany;
        permissions: RolePermissionItem[];
      }>("/api/auth/client-login", { email: email.trim(), password });

      setSession(res.data);
      toast.success(`Welcome back, ${res.data.user.fullName}!`);
      router.replace("/dashboard");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid login credentials");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative bg-gradient-to-br from-[#070d1f] via-[#0f1f44] to-[#1d4ed8] flex items-center justify-center p-4 overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-blue-500/20 blur-[120px]" />
        <div className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-indigo-500/25 blur-[120px]" />
      </div>
      <div className="relative z-10 w-full max-w-md rounded-2xl bg-white/98 dark:bg-slate-900/95 backdrop-blur-xl border border-white/80 dark:border-slate-700/70 p-7 sm:p-9 space-y-5 shadow-[0_32px_80px_-16px_rgba(0,0,0,0.65),0_12px_30px_-8px_rgba(37,99,235,0.3),inset_0_1px_0_rgba(255,255,255,1)]">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <img
              src="/saampark-logo.png"
              alt="Saampark Technology & Research"
              className="h-14 w-auto object-contain drop-shadow-[0_6px_18px_rgba(37,99,235,0.28)]"
            />
          </div>
          <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-white">Client 360° Portal Sign In</h1>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Track your projects, monthly deliverables, invoices, receipts, certificates &amp; support tickets.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <Label required>Client Portal Email</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="accounts@yourcompany.com"
              leftIcon={<Mail size={14} />}
              required
            />
          </div>
          <div>
            <Label required>Password</Label>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter portal password"
              leftIcon={<Lock size={14} />}
              required
            />
          </div>
          <Button type="submit" className="w-full" isLoading={loading}>
            <KeyRound size={14} /> Sign In to Client Portal
          </Button>
        </form>

        <p className="text-[11px] text-center text-muted-foreground pt-2 border-t border-border">
          Staff &amp; Admin member? <a href="/login" className="font-bold text-primary hover:underline">Sign in directly here</a>
        </p>
      </div>
    </div>
  );
}
