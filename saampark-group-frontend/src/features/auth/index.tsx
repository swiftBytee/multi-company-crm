"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { useAuthStore, type GroupCompanyChoice, type GroupRoleChoice } from "@/store/useAuthStore";
import { loginSchema, type LoginFormValues } from "./schemas/login.schema";
import { loginFormDefaults } from "./constants/loginFormDefaults";
import { useGroupLogin, useSelectContext } from "./hooks/useGroupAuth";
import { CompanyPickerModal } from "./components/CompanyPickerModal";
import { RolePickerModal } from "./components/RolePickerModal";

export function LoginIndex() {
  const router = useRouter();
  const { token, user, hydrated, setSession } = useAuthStore();

  React.useEffect(() => {
    if (hydrated && token && user?.isSuperAdmin) {
      router.replace("/dashboard");
    }
  }, [hydrated, token, user, router]);
  const loginMutation = useGroupLogin();
  const selectContextMutation = useSelectContext();

  const [showPassword, setShowPassword] = React.useState(false);
  const [companyPickerOpen, setCompanyPickerOpen] = React.useState(false);
  const [rolePickerOpen, setRolePickerOpen] = React.useState(false);
  const [companies, setCompanies] = React.useState<GroupCompanyChoice[]>([]);
  const [isSuperAdmin, setIsSuperAdmin] = React.useState(false);
  const [selectedCompany, setSelectedCompany] = React.useState<GroupCompanyChoice | null>(null);
  const [roleChoices, setRoleChoices] = React.useState<GroupRoleChoice[]>([]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: loginFormDefaults,
  });

  const onSubmit = async (values: LoginFormValues) => {
    try {
      const data = await loginMutation.mutateAsync(values);
      setSession(data.token, data.user, data.companies);
      setCompanies(data.companies);
      setIsSuperAdmin(data.user.isSuperAdmin);
      toast.success(`Welcome back, ${data.user.fullName}`);

      if (data.user.isSuperAdmin) {
        router.push("/dashboard");
      } else {
        setCompanyPickerOpen(true);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Login failed");
    }
  };

  const handleSelectCompany = async (choice: GroupCompanyChoice) => {
    setSelectedCompany(choice);
    try {
      const res = await selectContextMutation.mutateAsync({
        companyId: choice.company.id,
        targetDomain: choice.company.primaryDomain,
      });
      if (res.requiresRolePicker && res.roles) {
        setRoleChoices(res.roles);
        setCompanyPickerOpen(false);
        setRolePickerOpen(true);
        return;
      }
      if (res.redirectUrl) {
        toast.success(`Redirecting to ${choice.company.name}...`);
        window.location.href = res.redirectUrl;
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to open company");
    }
  };

  const handleSelectRole = async (role: GroupRoleChoice) => {
    if (!selectedCompany) return;
    try {
      const res = await selectContextMutation.mutateAsync({
        companyId: selectedCompany.company.id,
        roleId: role.id,
        targetDomain: selectedCompany.company.primaryDomain,
      });
      if (res.redirectUrl) {
        toast.success(`Opening ${selectedCompany.company.name} as ${role.name}...`);
        window.location.href = res.redirectUrl;
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to issue SSO handoff");
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-4 bg-gradient-to-br from-[#060b19] via-[#0c1838] to-[#13295c] overflow-hidden">
      {/* Ambient 3D depth glows */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-[18%] -left-[10%] w-[560px] h-[560px] rounded-full bg-blue-500/25 blur-[140px]" />
        <div className="absolute -bottom-[18%] -right-[10%] w-[560px] h-[560px] rounded-full bg-indigo-500/25 blur-[140px]" />
        <div className="absolute inset-0 bg-auth-grid opacity-30" />
      </div>

      <div className="relative z-10 w-full max-w-md rounded-2xl bg-white/98 dark:bg-slate-900/95 backdrop-blur-xl border border-white/80 dark:border-slate-700/70 p-7 sm:p-9 shadow-[0_32px_80px_-16px_rgba(0,0,0,0.65),0_12px_30px_-8px_rgba(37,99,235,0.3),inset_0_1px_0_rgba(255,255,255,1)]">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="mb-3 flex items-center justify-center">
            <img
              src="/saampark-logo.png"
              alt="Saampark Group"
              className="h-14 w-auto object-contain drop-shadow-[0_6px_18px_rgba(37,99,235,0.28)]"
            />
          </div>
          <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-white">SAAMPARK GROUP</h1>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-blue-600 dark:text-blue-400 mt-1">
            Aspire For Optimum Excellence
          </p>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-1.5">
            Single Sign-On for all companies &amp; Control Plane
          </p>
          <div className="inline-flex items-center gap-1.5 mt-3 px-3.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60 text-[11px] font-bold shadow-xs">
            <ShieldCheck size={13} /> Central Auth Portal
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <Label htmlFor="email" required>Email Address</Label>
            <Input
              id="email"
              type="email"
              placeholder="superadmin@saampark.com"
              leftIcon={<Mail size={14} />}
              {...register("email")}
            />
            {errors.email && <p className="text-[11px] text-danger mt-1">{errors.email.message}</p>}
          </div>

          <div>
            <Label htmlFor="password" required>Password</Label>
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              placeholder="Enter password"
              leftIcon={<Lock size={14} />}
              rightIcon={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              }
              {...register("password")}
            />
            {errors.password && <p className="text-[11px] text-danger mt-1">{errors.password.message}</p>}
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full h-11 rounded-xl text-sm font-bold shadow-[0_10px_24px_-4px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.35)] hover:-translate-y-0.5 transition-all"
            isLoading={loginMutation.isPending}
          >
            Sign In to Saampark Group
          </Button>
        </form>

        <p className="text-[11px] font-medium text-center text-slate-600 dark:text-slate-400 mt-5 pt-4 border-t border-slate-200 dark:border-slate-800">
          After login, choose your company workspace. If multiple roles are assigned, you&apos;ll pick one next.
        </p>
      </div>

      <CompanyPickerModal
        visible={companyPickerOpen}
        onClose={() => setCompanyPickerOpen(false)}
        companies={companies}
        isSuperAdmin={isSuperAdmin}
        isLoading={selectContextMutation.isPending}
        onSelectCompany={handleSelectCompany}
        onEnterControlPlane={() => router.push("/dashboard")}
      />

      <RolePickerModal
        visible={rolePickerOpen}
        onClose={() => setRolePickerOpen(false)}
        companyName={selectedCompany?.company.name || ""}
        roles={roleChoices}
        isLoading={selectContextMutation.isPending}
        onSelectRole={handleSelectRole}
      />
    </div>
  );
}
