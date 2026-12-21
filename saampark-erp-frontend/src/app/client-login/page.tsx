"use client";

import * as React from "react";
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
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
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
    <div className="min-h-screen bg-gradient-to-br from-[#0A1128] via-[#132952] to-[#1d4ed8] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-sm shadow-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="text-center space-y-1.5">
          <div className="w-12 h-12 rounded-sm bg-gradient-to-br from-blue-600 to-indigo-600 text-white mx-auto flex items-center justify-center shadow-md">
            <ShieldCheck size={24} />
          </div>
          <h1 className="text-lg font-black tracking-tight text-foreground">Client 360° Portal Sign In</h1>
          <p className="text-xs text-muted-foreground">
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
          Staff &amp; Admin members sign in via the Group SSO Portal.
        </p>
      </div>
    </div>
  );
}
